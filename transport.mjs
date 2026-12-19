import {spawn} from 'node:child_process'
import {randomUUID} from 'node:crypto'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import {MAX_PACKET,decode,extract,hash} from './parcel.mjs'

const inbox = '.dsh-relay-inbox'
const validId = /^[a-f0-9]{32}-[a-f0-9]{64}$/
const validAlias = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/

export function hostChoices(config) {
  const seen = new Map()
  for (const line of config.split(/\r?\n/)) {
    const group = /^\s*Host(?:\s*=\s*|\s+)([^#]+)/i.exec(line)
    if (!group) continue
    for (const entry of group[1].trim().split(/\s+/)) {
      const alias = entry.replace(/^"([^"]+)"$/,'$1')
      if (validAlias.test(alias) && !seen.has(alias.toLowerCase())) seen.set(alias.toLowerCase(),alias)
    }
  }
  return {aliases:[...seen.values()],preferred:''}
}

export async function configuredHosts() {
  const file = path.join(os.homedir(),'.ssh','config')
  try {
    const stat = await fs.stat(file)
    if (stat.isFile() && stat.size <= 1048576) return hostChoices(await fs.readFile(file,'utf8'))
  } catch { /* Manual aliases remain available when no user config is readable. */ }
  return hostChoices('')
}

function run({args,cwd,batch,signal}) {
  return new Promise((resolve,reject)=>{
    const child = spawn('sftp',args,{cwd,signal,timeout:120000,windowsHide:true,stdio:['pipe','ignore','pipe']})
    let failure = 'SFTP', stderr = ''
    child.stderr.on('data',chunk=>{ if (stderr.length < 4096) stderr += chunk })
    child.on('error',e=>{ failure = e.code === 'ENOENT' ? 'INSTALL' : 'SFTP' })
    child.on('close',code=>{
      if (code === 0) return resolve()
      if (/host key verification|identification has changed/i.test(stderr)) failure = 'TRUST'
      else if (/permission denied/i.test(stderr)) failure = 'DENIED'
      reject(Error(failure))
    })
    child.stdin.on('error',()=>{})
    child.stdin.end(batch)
  })
}

const namespace='dsh-relay.handoff.v1'
const signingFile=(home,alias)=>path.join(home,'.ssh','dsh-relay-signing',alias.toLowerCase()+'.sign')
function signature(args,id) {
  return new Promise((resolve,reject)=>{
    const child=spawn('ssh-keygen',['-Y',...args,'-n',namespace],{windowsHide:true,timeout:10000,stdio:['pipe','pipe','ignore']})
    const output=[]
    child.stdout.on('data',b=>output.push(b))
    child.on('error',()=>reject(Error('SIGN')))
    child.on('close',code=>code===0?resolve(Buffer.concat(output)):reject(Error('SIGN')))
    child.stdin.on('error',()=>{})
    child.stdin.end(id)
  })
}

export async function paired(alias,home=os.homedir()) {
  if(typeof alias!=='string'||!validAlias.test(alias))return false
  const file=signingFile(home,alias)
  try {return (await fs.lstat(file)).isFile()} catch(e){if(e.code==='ENOENT')return false;throw e}
}

export async function send(alias,packet,signal,execute=run,home=os.homedir()) {
  if (typeof alias !== 'string' || !validAlias.test(alias)) throw Error('ALIAS')
  const id = randomUUID().replaceAll('-','') + '-' + hash(packet)
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(),'dsh-relay-'))
  const file = path.join(cwd,'packet')
  try {
    await fs.writeFile(file,packet,{mode:0o600,flag:'wx'})
    const args = ['-q','-b','-','-o','BatchMode=yes','-o','StrictHostKeyChecking=yes','-o','ConnectTimeout=12','-o','ClearAllForwardings=yes','-o','ForwardAgent=no',alias]
    let proof=''
    if(await paired(alias,home)) {
      const key=signingFile(home,alias)
      const signed=await signature(['sign','-f',key],id)
      if(!signed.length)throw Error('SIGN')
      await fs.writeFile(path.join(cwd,'signature'),signed,{flag:'wx',mode:0o600})
      proof=`put signature ${id}.sig\n`
    }
    const batch = `-mkdir ${inbox}\n-chmod 700 ${inbox}\ncd ${inbox}\nput packet ${id}.part\n${proof}rename ${id}.part ${id}.relay\n`
    await execute({args,cwd,batch,signal})
    return id
  } finally {
    await fs.rm(file,{force:true})
    await fs.rm(path.join(cwd,'signature'),{force:true})
    await fs.rmdir(cwd)
  }
}

async function directory(home,name,create=false) {
  const dir = path.join(home,name)
  if (create) await fs.mkdir(dir,{recursive:true,mode:0o700})
  if (!(await fs.lstat(dir)).isDirectory()) throw Error('INVALID')
  return dir
}

export async function list(home) {
  let dir
  try { dir = await directory(home,inbox) }
  catch(e) { if (e.code==='ENOENT') return []; throw e }
  const items = []
  for (const file of await fs.readdir(dir)) {
    const id = file.slice(0,-6)
    if (!file.endsWith('.relay') || !validId.test(id)) continue
    const s = await fs.lstat(path.join(dir,file)).catch(()=>null)
    if (s?.isFile() && s.nlink === 1 && s.size <= MAX_PACKET) items.push({id,size:s.size,time:s.mtimeMs})
  }
  return items.sort((a,b)=>b.time-a.time).slice(0,100)
}

export async function receive(home,id,resume,auto=false) {
  if (typeof id !== 'string' || !validId.test(id)) throw Error('INVALID')
  const dir = await directory(home,inbox)
  const file = path.join(dir,id+'.relay')
  const lock = file+'.lock'
  await fs.mkdir(lock,{mode:0o700}).catch(()=>{throw Error('LOCK')})
  try {
    const receipt=path.join(dir,id+'.receipt')
    if(await fs.lstat(receipt).catch(e=>{if(e.code!=='ENOENT')throw e})) throw Error('LOCK')
    const s = await fs.lstat(file)
    if (!s.isFile() || s.nlink !== 1 || s.size > MAX_PACKET) throw Error('INVALID')
    const packet = await fs.readFile(file)
    if (hash(packet) !== id.slice(33)) throw Error('INVALID')
    let data
    try { data = decode(packet) } catch { throw Error('INVALID') }
    // A permanent claim prevents a crash after persistence from creating duplicate sessions.
    if(auto)await fs.writeFile(receipt,'pending',{flag:'wx',mode:0o600})
    const parent = await directory(home,'DSH-Relay-Projects',true)
    const cwd = await extract(parent,data,id.slice(0,12))
    const sessionId = await resume(cwd,data.messages,id)
    if(auto)await fs.writeFile(receipt,JSON.stringify({sessionId,cwd}),{mode:0o600})
    // The persistent session already exists. Never ask the user to retry an import on cleanup failure.
    const retained = await fs.unlink(file).then(()=>false,()=>true)
    if (retained) return {cwd,sessionId,retained:true}
    return {cwd,sessionId}
  } finally { await fs.rmdir(lock).catch(()=>{}) }
}

export async function drain(home,resume,signal) {
  const trust=path.join(home,'.dsh-relay-trust')
  const key=await fs.lstat(trust).catch(()=>null)
  if(!key?.isFile() || (process.platform!=='win32' && (key.uid!==process.getuid() || (key.mode & 0o022))))return
  for(const {id} of await list(home)) {
    if(signal?.aborted)return
    const base=path.join(home,inbox,id)
    const sig=await fs.lstat(base+'.sig').catch(()=>null)
    if(!sig?.isFile() || sig.size>4096 || await fs.lstat(base+'.receipt').catch(()=>null))continue
    try {await signature(['verify','-f',trust,'-I','desktop','-s',base+'.sig'],id)}
    catch {continue}
    signal?.throwIfAborted()
    try { await receive(home,id,resume,true) }
    catch(e) {if(e.message!=='LOCK') console.warn('[dsh-relay] import failed:',id.slice(0,12)); continue}
    await fs.unlink(base+'.sig').catch(()=>{})
  }
}
