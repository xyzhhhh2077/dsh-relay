import os from 'node:os'
import {preview,pack} from './parcel.mjs'
import {list,receive,send,configuredHosts,paired,drain} from './transport.mjs'
import {snapshot} from './source.mjs'
import {dependencies,resume} from './import.mjs'

export const inject = ['commands','workingDirectory',...dependencies]
const codes = new Set('BUSY REMOTE EMPTY CHANGED ROOT HISTORY COUNT SELECTION SIZE ALIAS INSTALL TRUST DENIED SFTP LOCK INVALID OWNER SIGN'.split(' '))

export function watchInbox(scan,delay=5000) {
  const controller=new AbortController()
  let timer
  async function tick(){
    try {await scan(controller.signal)}catch{if(!controller.signal.aborted)console.warn('[dsh-relay] inbox unavailable')}
    if(!controller.signal.aborted){timer=setTimeout(tick,delay);timer.unref()}
  }
  void tick()
  return ()=>{controller.abort();clearTimeout(timer)}
}

export function apply(ctx) {
  const active = new Set()
  const accept=signal=>(cwd,messages,id)=>resume(ctx,cwd,messages,signal,id.slice(0,12))
  // DSH Go launches the Web profile directly, without exporting DSH_PROFILE.
  const profile=ctx.get?.('profileContext')?.name ?? process.env.DSH_PROFILE
  if(process.platform==='linux' && profile==='web'){
    ctx.effect(()=>watchInbox(signal=>drain(os.homedir(),accept(signal),signal)))
  }
  async function dispatch(agent,req,signal) {
    if (req.action === 'inbox') return list(os.homedir())
    if (req.action === 'receive' && req.confirm === true) {
      return receive(os.homedir(),req.id,accept(signal))
    }
    if (req.action === 'preview') {
      const {root,messages} = await snapshot(ctx,agent)
      const view = await preview(root,messages)
      return {...view, ...await configuredHosts(), files:view.files.map(({name,size})=>({name,size}))}
    }
    if (req.action !== 'send' || req.confirm !== true || !Array.isArray(req.files)) throw Error('INVALID')
    if (active.has(agent.id)) throw Error('BUSY')
    active.add(agent.id)
    try {
      const {root,messages} = await snapshot(ctx,agent)
      const packet = await pack(root,messages,req.id,req.files)
      const after = await snapshot(ctx,agent)
      if (after.root !== root || JSON.stringify(after.messages)!==JSON.stringify(messages)) throw Error('CHANGED')
      signal.throwIfAborted()
      return {auto:await paired(req.alias),id:await send(req.alias,packet,signal)}
    } finally { active.delete(agent.id) }
  }
  // Human approval transfers private data. Do not expose a model-callable tool.
  ctx.effect(()=>ctx.commands.register({
    name:'dsh-relay',recordInput:false,description:'远端接力 · 请使用会话标题栏按钮 / Use the handoff button',
    async handler({agent,rawInput,signal}) {
      try {
        if (ctx.invocation && ctx.invocation.peer?.principal?.kind !== 'owner') throw Error('OWNER')
        if (!rawInput.trim()) return {kind:'error',text:'请从会话标题栏打开「远端接力」 / Use the session header.'}
        const result = await dispatch(agent,JSON.parse(rawInput),signal)
        return {kind:'success',text:JSON.stringify(result)}
      } catch(e) { return {kind:'error',text:codes.has(e.message) ? e.message : 'FAILED'} }
    }
  }))
}
