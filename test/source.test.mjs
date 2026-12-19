import test from 'node:test'
import assert from 'node:assert/strict'
import { snapshot } from '../source.mjs'

const text = text => ({ type: 'text', text })
const user = (kind, ...content) => ({
  type: 'user/message', surfaceOp: 'append', data: { role: 'user', source: { kind }, content },
})
const assistant = (...content) => ({
  type: 'assistant/message', surfaceOp: 'append',
  data: { message: { role: 'assistant', source: { kind: 'model' }, content }, stream: ['private'] },
})

function fixture(events = [user('user', text('hello'))]) {
  const session = { id: 'a', header: { cwd: '/old' }, seq: events.length, readEvents: async () => events }
  const agent = { id: session.id, session, status: 'idle' }
  const ctx = {
    agents: { get: id => id === agent.id ? agent : undefined },
    workingDirectory: { get: s => s === session ? '/project' : '/wrong', host: () => undefined },
  }
  return { agent, ctx }
}

test('snapshot returns only the original human and model text, in order, with the current cwd', async () => {
  const { agent, ctx } = fixture([
    { type: 'system/message', surfaceOp: 'append', data: { message: { content: [text('system')] } } },
    user('user', text('你好'), { type: 'file', attachment: { name: 'secret' } }, text('！')),
    user('system-reminder', text('not user')),
    user('session-reference', text('other session')),
    { type: 'assistant/attempt', data: { stream: ['discarded'] } },
    assistant({ type: 'reasoning', text: 'private' }, text('答复'), { type: 'tool-call', arguments: 'private' }),
    { type: 'tool/result', surfaceOp: 'append', data: { message: { content: [text('result')] } } },
    { ...user('user', text('replacement')), surfaceOp: { op: 'replace', startSeq: 1, endSeq: 5 } },
    assistant({ type: 'reasoning', text: 'hidden' }),
    user('user', text('  ')),
    user('user', text('  保留换行\n')),
  ])
  assert.deepEqual(await snapshot(ctx, agent), {
    root: '/project', messages: [
      { role: 'user', text: '你好！' }, { role: 'assistant', text: '答复' }, { role: 'user', text: '  保留换行\n' },
    ],
  })
})

test('a running agent cannot be snapshotted', async () => {
  const { agent, ctx } = fixture()
  agent.status = 'running'
  await assert.rejects(snapshot(ctx, agent), { message: 'BUSY' })
})

test('a remote session never falls back to the local project', async () => {
  const { agent, ctx } = fixture()
  ctx.workingDirectory.host = () => ({ id: 'remote', cwd: '/remote' })
  await assert.rejects(snapshot(ctx, agent), { message: 'REMOTE' })
})

test('nothing but injected context and reasoning is an empty conversation', async () => {
  const { agent, ctx } = fixture([user('context', text('private')), assistant({ type: 'reasoning', text: 'private' })])
  await assert.rejects(snapshot(ctx, agent), { message: 'EMPTY' })
})

test('snapshot is rejected if the session stops being the same idle local revision during the read', async () => {
  for (const change of [
    ({ agent }) => { agent.session.seq++ },
    ({ agent }) => { agent.status = 'running' },
    ({ ctx }) => { ctx.agents.get = () => undefined },
    ({ ctx }) => { ctx.workingDirectory.get = () => '/moved' },
    ({ ctx }) => { ctx.workingDirectory.host = () => ({ id: 'remote', cwd: '/remote' }) },
  ]) {
    const input = fixture()
    const result = snapshot(input.ctx, input.agent)
    change(input)
    await assert.rejects(result, { message: 'CHANGED' })
  }
})
