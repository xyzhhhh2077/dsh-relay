import { randomUUID } from 'node:crypto'

export const dependencies = ['agents', 'sessionData', 'sessionPersistence', 'workspaceRegistry']

// DSH 0.3.0-rc.3: the same log format as dsh-deepseek-chat-import.
const SESSION_FORMAT_VERSION = 4

function seedHistory(messages, time, code) {
  const events = []
  const add = (type, data, surface = false) => {
    events.push({ type, data, seq: events.length, time, ...(surface ? { surfaceOp: 'append' } : {}) })
  }
  let turn = 0
  let step = 0
  for (const [i, { role, text }] of messages.entries()) {
    // Adjacent questions share a step. Each consecutive answer gets a separate step.
    if (i === 0 || (role === 'user' && messages[i - 1].role === 'assistant')) {
      turn++
      step = 1
      add('turn/start', { turn })
      add('step/start', { turn, step })
    } else if (role === 'assistant' && messages[i - 1].role === 'assistant') {
      add('step/end', { turn, step })
      step++
      add('step/start', { turn, step })
    }
    if (i === 0) {
      // A resumed agent replaces surface node zero with its own system prompt.
      add('system/message', { turn, step, message: {
        id: randomUUID(), role: 'system', content: [], source: { kind: 'system-prompt' },
      } }, true)
    }
    const message = { id: randomUUID(), role, content: [{ type: 'text', text }] }
    if (role === 'user') {
      message.source = { kind: 'user' }
      add('user/message', message, true)
    } else {
      message.source = { kind: 'model', provider: 'dsh-relay', model: 'imported' }
      add('assistant/message', { turn, step, message, stream: [] }, true)
    }
    if (i === messages.length - 1 || (role === 'assistant' && messages[i + 1].role === 'user')) {
      add('step/end', { turn, step })
      add('turn/end', { turn, reason: { kind: role === 'assistant' ? 'completed' : 'interrupted' } })
    }
  }
  if(code) add('session/title',{title:`远端接力 · ${code}`,messageSeqs:[],source:{kind:'user'}})
  return events
}

export async function resume(ctx, cwd, messages, signal, code) {
  signal?.throwIfAborted()
  if (!Array.isArray(messages) || !messages.length || messages.some(m =>
    (m?.role !== 'user' && m?.role !== 'assistant') || typeof m.text !== 'string')) {
    throw new TypeError('Expected a non-empty relay history of user and assistant text messages')
  }
  const createdAt = Date.now()
  const seed = seedHistory(messages, createdAt, code)
  const workspace = await ctx.workspaceRegistry.create(cwd)
  signal?.throwIfAborted()
  const id = randomUUID()
  const header = { version: SESSION_FORMAT_VERSION, id, cwd: workspace.path, createdAt, isSeeded: false }
  const data = await ctx.sessionData.create(header, { seed, signal })
  const handle = await ctx.agents.createFromData(data, { mode: 'create', signal })
  await handle.dispose()
  try {
    await workspace.attachSession(id)
  } catch (cause) {
    throw new Error(`会话 ${id} 已保存，但未能加入工作区。`, { cause })
  }
  return id
}
