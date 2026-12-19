import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

async function folder(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'relay-test-'))
  t.after(async () => {
    assert.equal(path.dirname(root), os.tmpdir())
    assert.ok(path.basename(root).startsWith('relay-test-'))
    await fs.rm(root, {recursive:true, force:true})
  })
  return root
}
const messages = [{role:'user',text:'继续设计'}, {role:'assistant',text:'上次确认了紫色。'}]

test('preview excludes private files and dependencies; only checked files arrive intact in a fresh workspace', async t => {
  const root = await folder(t)
  for (const [file, text] of [['app/甲.txt','中文'],['b','other'],['.env.local','secret'],['id_rsa','key'],['node_modules/lib','deps'],['.git/config','private'],['private.pem','secret']]) {
    await fs.mkdir(path.dirname(path.join(root,file)),{recursive:true})
    await fs.writeFile(path.join(root,file),text)
  }
  const relay = await import('../parcel.mjs').catch(e=>{ if(e.code !== 'ERR_MODULE_NOT_FOUND') throw e; return {} })
  assert.equal(typeof relay.preview, 'function', 'project preview is not implemented')
  const view = await relay.preview(root, messages)
  assert.deepEqual(view.files.map(x=>x.name).sort(), ['app/甲.txt','b'])
  const parcel = await relay.pack(root,messages,view.id,['app/甲.txt'])
  const data = relay.decode(parcel)
  assert.deepEqual(data.messages,messages)
  const out = await relay.extract(await folder(t),data)
  assert.deepEqual(await fs.readdir(out),['app'])
  assert.equal(await fs.readFile(path.join(out,'app/甲.txt'),'utf8'),'中文')
})

test('SFTP batch commits by rename; inbox accepts only verified parcels once',async t=>{
  const dst = await folder(t)
  const root = await folder(t)
  const {preview,pack} = await import('../parcel.mjs')
  const packet = await pack(root,messages,(await preview(root,messages)).id,[])
  const api = await import('../transport.mjs').catch(e=>{if(e.code!=='ERR_MODULE_NOT_FOUND')throw e;return {}})
  assert.equal(typeof api.send,'function','missing SFTP transport')
  let local
  const id = await api.send('lab',packet,undefined,async ({args,cwd,batch})=>{
    assert.ok(args.includes('StrictHostKeyChecking=yes'))
    assert.match(batch,/-chmod 700 .dsh-relay-inbox/)
    assert.equal(args.at(-1),'lab')
    local = path.join(cwd,'packet')
    assert.deepEqual(await fs.readFile(local),packet)
    const inbox = path.join(dst,'.dsh-relay-inbox')
    await fs.mkdir(inbox)
    const [,tmp,final] = batch.match(/put packet ([\w.-]+)\nrename \1 ([\w.-]+)\n/)
    await fs.copyFile(local,path.join(inbox,tmp))
    assert.deepEqual(await api.list(dst),[])
    await fs.rename(path.join(inbox,tmp),path.join(inbox,final))
  },root)
  await assert.rejects(fs.stat(local),{code:'ENOENT'})
  assert.equal((await api.list(dst))[0].id,id)
  const accept = ()=>api.receive(dst,id,async (cwd,items)=>{assert.deepEqual(items,messages);return 'session1'})
  const results = await Promise.allSettled([accept(),accept()])
  assert.equal(results.filter(x=>x.value?.sessionId==='session1').length,1)
  assert.deepEqual(await api.list(dst),[])
})

test('reject unsafe aliases, stale previews, links, traversal and mismatched checksum',async t=>{
  const {preview,pack,decode} = await import('../parcel.mjs')
  const api = await import('../transport.mjs')
  const root = await folder(t)
  await fs.writeFile(path.join(root,'normal'),'one')
  await fs.link(path.join(root,'normal'),path.join(root,'copy'))
  const view = await preview(root,messages)
  assert.equal(view.files.length,0)
  await fs.writeFile(path.join(root,'more'),'two')
  await assert.rejects(pack(root,messages,view.id,[]),/CHANGED/)
  for (const name of ['../foo','a/../../foo','C:/bad','foo\\bar','CON.txt','.dsh/config','a/.env','/root']) {
    assert.throws(()=>decode(Buffer.from(JSON.stringify({version:1,messages,files:[{name,body:''}]}))),/INVALID/)
  }
  for (const host of ['-x','a:b','a b','a\nput']) await assert.rejects(api.send(host,Buffer.alloc(0),undefined,assert.fail),/ALIAS/)
  const dir = path.join(root,'.dsh-relay-inbox')
  await fs.mkdir(dir)
  const id = 'a'.repeat(32)+'-'+'b'.repeat(64)
  await fs.writeFile(path.join(dir,id+'.relay'),'broken')
  await assert.rejects(api.receive(root,id,assert.fail),/INVALID/)
  assert.equal((await api.list(root)).length,1)
})

test('human command previews just the invoking session, rejects guests, hides chat and disposes',async t=>{
  const root = await folder(t)
  await fs.writeFile(path.join(root,'index.js'),'//body')
  const events = [{type:'user/message',surfaceOp:'append',data:{role:'user',source:{kind:'user'},content:[{type:'text',text:'not in the log'}]}}]
  const agent = {id:'self',status:'idle',session:{id:'self',seq:1,readEvents:async()=>events}}
  let command,dispose
  const ctx = {commands:{register(c){command=c;return ()=>{command=null}}},effect(f){dispose=f()},agents:{get:()=>agent},workingDirectory:{get:()=>root,host:()=>undefined}}
  const plugin=await import('../index.js').catch(e=>{if(e.code!=='ERR_MODULE_NOT_FOUND')throw e;return {}})
  assert.equal(typeof plugin.apply,'function','missing command')
  plugin.apply(ctx)
  assert.equal(command.recordInput,false)
  const preview=()=>command.handler({agent,rawInput:' {"action":"preview"}',signal:new AbortController().signal})
  ctx.invocation={peer:{principal:{kind:'guest'}}}
  assert.equal((await preview()).kind,'error')
  ctx.invocation.peer.principal.kind='owner'
  const result=await preview()
  assert.equal(result.kind,'success',result.text)
  assert.ok(!result.text.includes('not in the log'))
  assert.deepEqual(JSON.parse(result.text).files,[{name:'index.js',size:6}])
  dispose()
  assert.equal(command,null)
})
