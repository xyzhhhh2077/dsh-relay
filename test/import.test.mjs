import test from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import { createRequire } from 'node:module'

const relay = await import('../import.mjs').catch(error => {
  if (error.code !== 'ERR_MODULE_NOT_FOUND' || error.url !== new URL('../import.mjs', import.meta.url).href) throw error
  return {}
})

// Under DSH Desktop's ELECTRON_RUN_AS_NODE use the shipped validator, never a live profile.
const host = (process.versions.electron || process.env.RELAY_CHECK_WEB==='1') && process.env.DSH_INSTALL_DIR
  ? createRequire(path.join(process.env.DSH_INSTALL_DIR, 'package.json')) : null
const cwd = path.resolve('relay-fixture')
const messages = [{ role: 'user', text: '继续设计' }, { role: 'assistant', text: '紫色。' }]

function fixture() {
  const workspace = {
    path: path.resolve('canonical-fixture'), sessionIds: [],
    async attachSession(id) { this.sessionIds.push(id) },
  }
  const saved = new Map()
  const ctx = {
    workspaceRegistry: { async create(dir) { assert.equal(dir, cwd); return workspace } },
    sessionData: { async create(header, { seed, signal }) {
      if (host) host('@deepseek-ai/dsh-session-store').validateSessionLog(header, seed)
      return { header, seed, signal }
    } },
    agents: { async createFromData(data, { mode, signal }) {
      assert.equal(mode, 'create')
      assert.equal(signal, data.signal)
      return { async dispose() { saved.set(data.header.id, data) } }
    } },
  }
  return { ctx, saved, workspace }
}

test('a resumed chat is saved under its new canonical workspace, without sending a prompt', async () => {
  assert.equal(typeof relay.resume, 'function', 'resume is not implemented')
  assert.deepEqual([...relay.dependencies].sort(), ['agents', 'sessionData', 'sessionPersistence', 'workspaceRegistry'])
  const { ctx, saved, workspace } = fixture()
  const signal = new AbortController().signal
  const id = await relay.resume(ctx, cwd, messages, signal)
  assert.match(id, /^[0-9a-f-]{36}$/)
  assert.deepEqual(workspace.sessionIds, [id])
  const data = saved.get(id)
  assert.equal(data.signal, signal)
  const { header, seed } = data
  assert.deepEqual(header, { version: 4, id, cwd: workspace.path, createdAt: seed[0].time, isSeeded: false })
  assert.deepEqual(seed.map(e => e.type), ['turn/start', 'step/start', 'system/message', 'user/message', 'assistant/message', 'step/end', 'turn/end'])
  assert.deepEqual(seed[2].data.message.content, [])
  assert.equal(seed[2].data.message.source.kind, 'system-prompt')
  assert.deepEqual(seed[3].data.content, [{ type: 'text', text: '继续设计' }])
  assert.deepEqual(seed[4].data.message.content, [{ type: 'text', text: '紫色。' }])
  assert.equal(seed[6].data.reason.kind, 'completed')
})

test('consecutive messages, a leading answer and a trailing question survive in order without invented responses', async () => {
  const { ctx, saved } = fixture()
  const transcript = [
    { role: 'assistant', text: '先前回复' },
    { role: 'user', text: '补充' }, ...messages,
    { role: 'assistant', text: '还有蓝色' },
    { role: 'user', text: '下一步？' },
  ]
  const id = await relay.resume(ctx, cwd, transcript, new AbortController().signal)
  const { seed } = saved.get(id)
  const history = seed.filter(e => ['assistant/message', 'user/message'].includes(e.type))
    .map(e => e.data.message ?? e.data)
  assert.deepEqual(history.map(m => ({ role: m.role, text: m.content[0].text })), transcript)
  assert.equal(new Set(history.map(m => m.id)).size, transcript.length)
  assert.deepEqual(seed.filter(e => e.type === 'turn/end').map(e => e.data.turn), [1, 2, 3])
  assert.equal(seed.at(-1).data.reason.kind, 'interrupted')
})

test('mobile session has a searchable transfer code instead of the first prompt',async()=>{
  const {ctx,saved}=fixture()
  const id=await relay.resume(ctx,cwd,messages,undefined,'0123456789ab')
  const title=saved.get(id).seed.find(e=>e.type==='session/title')
  assert.equal(title?.data.title,'远端接力 · 0123456789ab')
})

test('cancelled imports do not register a workspace', async () => {
  const { ctx } = fixture()
  ctx.workspaceRegistry.create = () => assert.fail('workspace was created')
  await assert.rejects(relay.resume(ctx, cwd, messages, AbortSignal.abort()), { name: 'AbortError' })
})

test('rejects empty or non-chat history before registering a workspace', async () => {
  const { ctx } = fixture()
  ctx.workspaceRegistry.create = () => assert.fail('workspace was created')
  for (const input of [[], [{ role: 'system', text: 'not chat' }], [{ role: 'user', text: {} }]]) {
    await assert.rejects(relay.resume(ctx, cwd, input), TypeError)
  }
})

test('a failed workspace attachment identifies the already stored session', async () => {
  const { ctx, saved, workspace } = fixture()
  const failure = new Error('registration lost')
  workspace.attachSession = async () => { throw failure }
  await assert.rejects(relay.resume(ctx, cwd, messages), error => {
    const [id] = saved.keys()
    assert.ok(id && error.message.includes(id))
    assert.equal(error.cause, failure)
    return true
  })
})
