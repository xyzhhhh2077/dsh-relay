import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import os from 'node:os'
import {execFileSync} from 'node:child_process'
import * as api from '../transport.mjs'

test('headless receiver imports only paired transfers and remembers the signed id across restarts',async t=>{
  assert.equal(typeof api.drain,'function')
  const home=await fs.mkdtemp(path.join(os.tmpdir(),'relay-auto-'))
  t.after(async()=>{assert.equal(path.dirname(home),os.tmpdir());assert.ok(path.basename(home).startsWith('relay-auto-'));await fs.rm(home,{recursive:true})})
  const inbox=path.join(home,'.dsh-relay-inbox')
  const keys=path.join(home,'.ssh')
  await fs.mkdir(inbox);await fs.mkdir(keys)
  const signing=path.join(keys,'dsh-relay-signing')
  await fs.mkdir(signing)
  const key=path.join(signing,'example-host.sign')
  execFileSync('ssh-keygen',['-q','-t','ed25519','-N','','-f',key])
  const trust=path.join(home,'.dsh-relay-trust')
  await fs.writeFile(trust,'desktop '+await fs.readFile(key+'.pub','utf8'),{mode:0o600})
  const messages=[{role:'user',text:'test'}]
  const packet=Buffer.from(JSON.stringify({version:1,messages,files:[]}))
  const transfer=async ({cwd,batch})=>{
    const id=batch.match(/put packet ([a-f0-9-]+)\.part/)[1]
    await fs.copyFile(path.join(cwd,'packet'),path.join(inbox,id+'.relay'))
    if(batch.includes('put signature '))await fs.copyFile(path.join(cwd,'signature'),path.join(inbox,id+'.sig'))
  }
  const plain=await api.send('lab',packet,undefined,transfer,home)
  assert.equal(await api.paired('lab',home),false)
  assert.equal(await api.paired('EXAMPLE-HOST',home),true)
  assert.equal(await api.paired('../example-host',home),false)
  const signed=await api.send('example-host',packet,undefined,transfer,home)
  const proof=await fs.readFile(path.join(inbox,signed+'.sig'))
  await fs.copyFile(path.join(inbox,signed+'.sig'),path.join(inbox,plain+'.sig'))
  const seen=[]
  const accept=async(cwd,history,id)=>{assert.deepEqual(history,messages);seen.push(id);return 'session-1'}
  await api.drain(home,accept)
  assert.deepEqual(seen,[signed])
  assert.equal((await api.list(home))[0].id,plain)
  await fs.writeFile(path.join(inbox,signed+'.relay'),packet)
  await fs.writeFile(path.join(inbox,signed+'.sig'),proof)
  await api.drain(home,accept)
  assert.deepEqual(seen,[signed])
})

test('host starts a disposable receiver with a startup check',async()=>{
  const {watchInbox}=await import('../index.js')
  assert.equal(typeof watchInbox,'function')
  let scans=0
  const stop=watchInbox(async()=>{scans++},10)
  assert.equal(scans,1)
  stop()
  await new Promise(resolve=>setTimeout(resolve,30))
  assert.equal(scans,1)
})

test('Linux DSH Go activates the inbox from the actual web profile without DSH_PROFILE',async()=>{
  const {apply}=await import('../index.js')
  const old=process.env.DSH_PROFILE
  try {
    delete process.env.DSH_PROFILE
    for(const name of ['web','desktop']){
      const effects=[]
      apply({get:k=>k==='profileContext'?{name}:undefined,effect:fn=>effects.push(fn)})
      assert.equal(effects.length,process.platform==='linux'&&name==='web'?2:1)
    }
  } finally {if(old!==undefined)process.env.DSH_PROFILE=old}
})
