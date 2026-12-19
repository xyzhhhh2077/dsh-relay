import fs from 'node:fs/promises'
import path from 'node:path'
import os from 'node:os'
import {createHash} from 'node:crypto'

const MiB = 1024 ** 2
export const MAX_PACKET = 50 * MiB
const MAX_FILE = 16 * MiB, MAX_TOTAL = 32 * MiB, MAX_COUNT = 2000
export const hash = data => createHash('sha256').update(data).digest('hex')
const excluded = /^(?:\.|node_modules$|__pycache__$|venv$|dist$|build$|target$|coverage$|id_(rsa|ed25519|ecdsa|dsa)|dsh-relay-projects$)|(?:secret|credential|password|token|api[_-]?key)|\.(?:pem|pfx|p12|key|keystore|jks|kdbx|ppk|env|log|sqlite\d*|db|relay)$/i
const safe = name => typeof name === 'string' && name.length <= 512 && name.split('/').length <= 32 && name.split('/').every(part =>
  part && !excluded.test(part) && !/[\\:*?"<>|\x00-\x1f\u202a-\u202e\u2066-\u2069]|[. ]$/.test(part) && !/^(?:con|prn|aux|nul|com\d|lpt\d)(?:\.|$)/i.test(part))

function checkMessages(messages) {
  if (!Array.isArray(messages) || !messages.length || messages.length > 5000 || messages[0]?.role !== 'user' ||
    messages.some(m=>!['user','assistant'].includes(m?.role) || typeof m.text !== 'string' || !m.text.trim()) ||
    Buffer.byteLength(JSON.stringify(messages)) > 2 * MiB) throw Error('HISTORY')
  return messages.map(({role,text})=>({role,text}))
}

export async function preview(root, messages) {
  const base = await fs.realpath(root)
  if (base === path.parse(base).root || base === await fs.realpath(os.homedir()) || !path.isAbsolute(root)) throw Error('ROOT')
  const history = checkMessages(messages)
  const files = []
  let skipped = 0, visited = 0
  async function walk(dir, prefix) {
    const entries = await fs.readdir(dir, {withFileTypes:true})
    for (const entry of entries) {
      if (++visited > 15000) throw Error('COUNT')
      const name = prefix + entry.name
      if (!safe(name) || entry.isSymbolicLink()) { skipped++; continue }
      const full = path.join(dir,entry.name)
      const stat = await fs.lstat(full)
      if (stat.isDirectory()) await walk(full, name + '/')
      else if (stat.isFile() && stat.nlink === 1 && stat.size <= MAX_FILE) {
        if (files.length >= MAX_COUNT) throw Error('COUNT')
        files.push({name, size:stat.size, stamp:stat.ctimeMs, ino:stat.ino})
      } else skipped++
    }
  }
  await walk(base,'')
  files.sort((a,b)=>a.name < b.name ? -1 : 1)
  return {root:base, id:hash(JSON.stringify([base,history,files])), count:history.length, skipped, files}
}

export async function pack(root,messages,id,names) {
  const view = await preview(root,messages)
  if (view.id !== id) throw Error('CHANGED')
  const chosen = new Set(names)
  const selected = view.files.filter(f=>chosen.has(f.name))
  if (selected.length !== names.length) throw Error('SELECTION')
  if (selected.reduce((sum,f)=>sum+f.size,0) > MAX_TOTAL) throw Error('SIZE')
  const files = []
  for (const f of selected) {
    const full = path.join(view.root,f.name)
    if (await fs.realpath(full) !== full) throw Error('CHANGED')
    const handle = await fs.open(full,'r')
    try {
      const verify = async () => {
        const s = await handle.stat()
        if (!s.isFile() || s.nlink !== 1 || s.ino !== f.ino || s.ctimeMs !== f.stamp || s.size !== f.size) throw Error('CHANGED')
      }
      await verify()
      const bytes = await handle.readFile()
      await verify()
      files.push({name:f.name, body:bytes.toString('base64')})
    } finally { await handle.close() }
  }
  const packet = Buffer.from(JSON.stringify({version:1,messages:checkMessages(messages),files}))
  if (packet.length > MAX_PACKET) throw Error('SIZE')
  return packet
}

export function decode(packet) {
  if (packet.length > MAX_PACKET) throw Error('SIZE')
  const {version,messages,files} = JSON.parse(packet.toString('utf8'))
  if (version !== 1 || !Array.isArray(files) || files.length > MAX_COUNT) throw Error('INVALID')
  const seen = new Set()
  let total = 0
  const items = files.map(({name,body})=>{
    if (!safe(name) || typeof body !== 'string' || seen.has(name.toLowerCase())) throw Error('INVALID')
    seen.add(name.toLowerCase())
    const bytes = Buffer.from(body,'base64')
    total += bytes.length
    if (bytes.length > MAX_FILE || total > MAX_TOTAL || bytes.toString('base64') !== body) throw Error('INVALID')
    return {name,bytes}
  })
  return {messages:checkMessages(messages),files:items}
}

export async function extract(parent,data,code='') {
  const dir = await fs.mkdtemp(path.join(parent,code?`relay-${code}-`:'relay-'))
  for (const {name,bytes} of data.files) {
    const dest = path.join(dir,name)
    await fs.mkdir(path.dirname(dest), {recursive:true, mode:0o700})
    await fs.writeFile(dest, bytes, {flag:'wx',mode:0o600})
  }
  return dir
}
