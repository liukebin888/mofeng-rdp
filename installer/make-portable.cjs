#!/usr/bin/env node
/**
 * MOFENG-RDP · 绿色便携版 ZIP 打包（Node 内置 zlib，零第三方依赖 / 零外部 exe）
 *
 * 输出：installer/green/MOFENG-RDP-Portable-2.1.0.zip
 * 自检：重新解析 ZIP central directory，逐条目 inflateRawSync 并与源文件 sha256 比对，
 *       任一不符即 fail-closed 删除产物并 exit 1（绝不留下损坏/占位包）。
 *
 * 明确边界：产物是 .zip，不是 .exe；本脚本不会把 zip 改名冒充 Setup.exe。
 */
'use strict'
const fs = require('node:fs')
const path = require('node:path')
const zlib = require('node:zlib')
const crypto = require('node:crypto')

const ROOT = path.resolve(__dirname, '..')
const PAYLOAD = path.join(__dirname, 'payload')
const GREEN = path.join(__dirname, 'green')
const EVIDENCE = path.join(__dirname, 'evidence')
const ZIP_PATH = path.join(GREEN, 'MOFENG-RDP-Portable-2.1.0.zip')
const PREFIX = 'MOFENG-RDP/'

function sha256(b) { return crypto.createHash('sha256').update(b).digest('hex') }

const CRC_TABLE = (() => {
  const t = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1)
    t[n] = c >>> 0
  }
  return t
})()
function crc32(buf) {
  let c = 0xFFFFFFFF
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xFF] ^ (c >>> 8)
  return (c ^ 0xFFFFFFFF) >>> 0
}
function dosDateTime(d) {
  const time = ((d.getHours() & 31) << 11) | ((d.getMinutes() & 63) << 5) | ((d.getSeconds() / 2) & 31)
  const date = (((d.getFullYear() - 1980) & 127) << 9) | (((d.getMonth() + 1) & 15) << 5) | (d.getDate() & 31)
  return { time, date }
}

function walk(dir, base = dir) {
  const out = []
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, ent.name)
    if (ent.isDirectory()) out.push(...walk(p, base))
    else out.push({ abs: p, rel: path.relative(base, p).replace(/\\/g, '/') })
  }
  return out.sort((a, b) => a.rel.localeCompare(b.rel))
}

fs.mkdirSync(GREEN, { recursive: true })
fs.mkdirSync(EVIDENCE, { recursive: true })

const entries = walk(PAYLOAD)
if (entries.length === 0) { console.error('[make-portable] FAIL: payload 为空'); process.exit(1) }

const now = dosDateTime(new Date())
const chunks = []
const central = []
let offset = 0
const manifest = []

for (const e of entries) {
  const raw = fs.readFileSync(e.abs)
  const comp = zlib.deflateRawSync(raw, { level: 6 })
  const useDeflate = comp.length < raw.length
  const data = useDeflate ? comp : raw
  const method = useDeflate ? 8 : 0
  const crc = crc32(raw)
  const nameBuf = Buffer.from(PREFIX + e.rel, 'utf8')

  const local = Buffer.alloc(30)
  local.writeUInt32LE(0x04034b50, 0)
  local.writeUInt16LE(20, 4)             // version needed
  local.writeUInt16LE(0, 6)              // flags
  local.writeUInt16LE(method, 8)
  local.writeUInt16LE(now.time, 10)
  local.writeUInt16LE(now.date, 12)
  local.writeUInt32LE(crc, 14)
  local.writeUInt32LE(data.length, 18)
  local.writeUInt32LE(raw.length, 22)
  local.writeUInt16LE(nameBuf.length, 26)
  local.writeUInt16LE(0, 28)
  const localOffset = offset
  chunks.push(local, nameBuf, data)
  offset += local.length + nameBuf.length + data.length

  const cd = Buffer.alloc(46)
  cd.writeUInt32LE(0x02014b50, 0)
  cd.writeUInt16LE(20, 4)                // version made by
  cd.writeUInt16LE(20, 6)                // version needed
  cd.writeUInt16LE(0, 8)                 // flags
  cd.writeUInt16LE(method, 10)
  cd.writeUInt16LE(now.time, 12)
  cd.writeUInt16LE(now.date, 14)
  cd.writeUInt32LE(crc, 16)
  cd.writeUInt32LE(data.length, 20)
  cd.writeUInt32LE(raw.length, 24)
  cd.writeUInt16LE(nameBuf.length, 28)
  cd.writeUInt16LE(0, 30)                // extra len
  cd.writeUInt16LE(0, 32)                // comment len
  cd.writeUInt16LE(0, 34)                // disk start
  cd.writeUInt16LE(0, 36)                // internal attrs
  cd.writeUInt32LE(0, 38)                // external attrs
  cd.writeUInt32LE(localOffset, 42)
  central.push(Buffer.concat([cd, nameBuf]))
  manifest.push({ name: PREFIX + e.rel, size: raw.length, method, sha256: sha256(raw) })
}

const cdStart = offset
const cdBuf = Buffer.concat(central)
chunks.push(cdBuf)
const cdSize = cdBuf.length

const eocd = Buffer.alloc(22)
eocd.writeUInt32LE(0x06054b50, 0)
eocd.writeUInt16LE(0, 4)
eocd.writeUInt16LE(0, 6)
eocd.writeUInt16LE(entries.length, 8)
eocd.writeUInt16LE(entries.length, 10)
eocd.writeUInt32LE(cdSize, 12)
eocd.writeUInt32LE(cdStart, 16)
eocd.writeUInt16LE(0, 20)
chunks.push(eocd)

const zipBuf = Buffer.concat(chunks)
fs.writeFileSync(ZIP_PATH, zipBuf)

// —— 自检：解析 ZIP 并逐条目还原 sha256（fail-closed）——
function verifyZip(buf) {
  const eocdSig = 0x06054b50
  let pos = -1
  for (let i = buf.length - 22; i >= 0; i--) {
    if (buf.readUInt32LE(i) === eocdSig) { pos = i; break }
  }
  if (pos < 0) throw new Error('EOCD 未找到')
  const count = buf.readUInt16LE(pos + 10)
  const cdOff = buf.readUInt32LE(pos + 16)
  let p = cdOff, ok = 0
  const seen = {}
  for (let i = 0; i < count; i++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error('central directory 签名错误 @' + i)
    const method = buf.readUInt16LE(p + 10)
    const crc = buf.readUInt32LE(p + 16)
    const compSize = buf.readUInt32LE(p + 20)
    const uncompSize = buf.readUInt32LE(p + 24)
    const nameLen = buf.readUInt16LE(p + 28)
    const extraLen = buf.readUInt16LE(p + 30)
    const commentLen = buf.readUInt16LE(p + 32)
    const localOff = buf.readUInt32LE(p + 42)
    const name = buf.slice(p + 46, p + 46 + nameLen).toString('utf8')
    if (buf.readUInt32LE(localOff) !== 0x04034b50) throw new Error('local header 签名错误: ' + name)
    const lNameLen = buf.readUInt16LE(localOff + 26)
    const lExtraLen = buf.readUInt16LE(localOff + 28)
    const dataStart = localOff + 30 + lNameLen + lExtraLen
    const comp = buf.slice(dataStart, dataStart + compSize)
    const raw = method === 8 ? zlib.inflateRawSync(comp) : comp
    if (raw.length !== uncompSize) throw new Error('解压长度不符: ' + name)
    if (crc32(raw) !== crc) throw new Error('CRC 不符: ' + name)
    seen[name] = sha256(raw)
    ok++
    p += 46 + nameLen + extraLen + commentLen
  }
  return { count, ok, seen }
}

let verify
try {
  verify = verifyZip(zipBuf)
  for (const m of manifest) {
    if (verify.seen[m.name] !== m.sha256) throw new Error('sha256 不符: ' + m.name)
  }
} catch (err) {
  fs.unlinkSync(ZIP_PATH)
  console.error('[make-portable] FAIL 自检未通过，产物已删除：' + err.message)
  process.exit(1)
}

const evidence = {
  verdict: 'PORTABLE_ZIP_BUILT_AND_SELFVERIFIED',
  builtAt: new Date().toISOString(),
  zipPath: 'installer/green/MOFENG-RDP-Portable-2.1.0.zip',
  zipBytes: zipBuf.length,
  zipSha256: sha256(zipBuf),
  entryCount: verify.count,
  verifiedEntries: verify.ok,
  sourceTotalBytes: manifest.reduce((n, m) => n + m.size, 0),
  zipPrefix: PREFIX,
  entryPoint: PREFIX + 'START-PORTABLE.bat',
  note: 'ZIP 由 Node 内置 zlib 生成并逐条目 inflate + CRC + sha256 自检；非占位文件，非 exe 冒充。',
  entries: manifest
}
fs.writeFileSync(path.join(EVIDENCE, 'PORTABLE-BUILD-2026-12-01.json'), JSON.stringify(evidence, null, 2) + '\n', 'utf8')
console.log('[make-portable] OK ' + evidence.verdict)
console.log('[make-portable] entries=' + verify.count + ' verified=' + verify.ok)
console.log('[make-portable] zipBytes=' + zipBuf.length + ' sha256=' + evidence.zipSha256)
