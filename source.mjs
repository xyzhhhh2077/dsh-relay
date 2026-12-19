// Read the original conversation, not the model's compacted request or stream.
export async function snapshot(ctx, agent) {
  if (agent.status !== 'idle') throw new Error('BUSY')
  const { session } = agent
  if (ctx.workingDirectory.host(session)) throw new Error('REMOTE')
  const root = ctx.workingDirectory.get(session)
  const { seq } = session
  const events = await session.readEvents()
  if (ctx.agents.get(agent.id) !== agent || agent.status !== 'idle' || session.seq !== seq ||
      ctx.workingDirectory.host(session) || ctx.workingDirectory.get(session) !== root) {
    throw new Error('CHANGED')
  }
  const messages = []
  for (const event of events) {
    if (event.surfaceOp !== 'append') continue
    const human = event.type === 'user/message'
    if (!human && event.type !== 'assistant/message') continue
    const message = human ? event.data : event.data.message
    if (message.source?.kind !== (human ? 'user' : 'model')) continue
    const text = message.content.filter(block => block.type === 'text').map(block => block.text).join('')
    if (text.trim()) messages.push({ role: human ? 'user' : 'assistant', text })
  }
  if (!messages.length) throw new Error('EMPTY')
  return { root, messages }
}
