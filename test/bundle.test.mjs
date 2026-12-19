import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import manifest from '../package.json' with {type:'json'}

test('preview offers only explicit OpenSSH aliases and never selects an arbitrary destination',async()=>{
  const {hostChoices}=await import('../transport.mjs')
  assert.equal(typeof hostChoices,'function')
  assert.deepEqual(hostChoices('Host lab "office" # skip\r\n Host=example-host lab\n  HostName private\n  User ignored\nhost * !lab -i *.com\nMatch host other'),{aliases:['lab','office','example-host'],preferred:''})
  assert.deepEqual(hostChoices('Host lab'),{aliases:['lab'],preferred:''})
  assert.deepEqual(hostChoices(''),{aliases:[],preferred:''})
  assert.equal(manifest.engines.dsh,'0.3.0-rc.2 || 0.3.0-rc.3')
})

test('client entry matches bundle and registers a header action with localized metadata',async t=>{
  const entry = new URL('../client.js', import.meta.url)
  assert.ok(await fs.stat(entry).catch(()=>null),'client not yet provided')
  let definition
  globalThis.window={__ModuleLoader__:{load(def){definition=def}}}
  t.after(()=>delete globalThis.window)
  await import(entry.href)
  assert.equal(definition.id,manifest.name)
  const code=await fs.readFile(entry,'utf8')
  assert.doesNotMatch(code,/if\(data.files\)select\(new Set/,'refresh must not automatically select files')
  assert.match(code,/t\('sending'\)/)
  const plugin=definition.factory(name=>{assert.equal(name,'react');return {}})
  const slots=[]
  plugin.apply({effect:f=>f(),locale:{register(ns,labels){assert.ok(labels.zh.title && labels.en.title)}},slots:{inject:(key,fn)=>fn(),register:(opts,component)=>slots.push([opts.name,typeof component])}})
  assert.deepEqual(slots,[['conversation.session.header.utilities','function'],['conversation.chat.commandview','function']])
  for(const lang of ['en','zh']) {
    const {meta}=JSON.parse(await fs.readFile(new URL(`../locale/${lang}.json`,import.meta.url)))
    assert.ok(meta.title && meta.description.includes('SFTP'))
  }
})
