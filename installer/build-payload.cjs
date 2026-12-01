#!/usr/bin/env node
/**
 * MOFENG-RDP · Windows 安装包载荷组装（可复现 / 源仓库全程只读）
 *
 * 用法：node installer/build-payload.cjs <注入版前端 dist 目录>
 *   <dist> 必须是 `VITE_API_BASE='' npx vite build` 的产物。
 *
 * 判定原则（与项目铁律一致）：
 *   R1 注入校验 fail-closed：产物 JS 中不得残留 127.0.0.1:8787，且必须有 /api/ 相对路径。
 *   R2 只读源仓库：server/data 演示数据仅复制为只读副本，绝不改写。
 *   R3 白名单复制后端：明确排除 server/data/（PIT-04）。
 *   R4 组装范围仅限 installer/ 新目录，不触碰任何既有资产。
 *
 * 产物：installer/payload/{runtime/node,server,web,seed,tools,docs,conf}
 *       installer/evidence/PAYLOAD-MANIFEST-2026-12-01.json
 */
'use strict'
const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')

const ROOT = path.resolve(__dirname, '..')
const OUT = path.join(ROOT, 'installer', 'payload')
const EVIDENCE = path.join(ROOT, 'installer', 'evidence')
const SRC = process.argv[2]

function sha256(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')
}
function fail(msg) {
  console.error('[build-payload] FAIL: ' + msg)
  process.exit(1)
}

if (!SRC || !fs.existsSync(SRC)) fail('缺少注入构建产物目录参数')
if (!fs.existsSync(path.join(SRC, 'index.html'))) fail('注入构建产物缺少 index.html')

// —— R1 注入校验（fail-closed，空样本不通过）——
const assets = path.join(SRC, 'assets')
if (!fs.existsSync(assets)) fail('注入构建产物缺少 assets/')
let hardcode = 0, apiHits = 0, jsCount = 0
for (const f of fs.readdirSync(assets)) {
  if (!f.endsWith('.js')) continue
  jsCount++
  const s = fs.readFileSync(path.join(assets, f), 'utf8')
  hardcode += (s.match(/127\.0\.0\.1:8787/g) || []).length
  apiHits += (s.match(/\/api\//g) || []).length
}
if (hardcode !== 0) fail(`注入失败：仍有 ${hardcode} 处硬编码 127.0.0.1:8787（PIT-01）`)
if (jsCount === 0 || apiHits === 0) fail('注入产物为空样本 / 无 /api/ 相对路径，fail-closed')

for (const d of ['runtime/node', 'server', 'web', 'seed', 'tools', 'docs', 'conf']) {
  fs.mkdirSync(path.join(OUT, d), { recursive: true })
}

function copyDir(src, dst) {
  fs.mkdirSync(dst, { recursive: true })
  for (const ent of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, ent.name)
    const t = path.join(dst, ent.name)
    if (ent.isDirectory()) copyDir(s, t)
    else fs.copyFileSync(s, t)
  }
}
function copyFile(src, dst) {
  fs.mkdirSync(path.dirname(dst), { recursive: true })
  fs.copyFileSync(src, dst)
}

// 1) 注入版前端（PIT-01）
copyDir(SRC, path.join(OUT, 'web'))

// 2) 后端零依赖代码（白名单，明确排除 server/data/，PIT-04）
for (const f of ['index.js', 'security.js', '.env.example']) {
  const s = path.join(ROOT, 'server', f)
  if (!fs.existsSync(s)) fail('server 缺少 ' + f)
  copyFile(s, path.join(OUT, 'server', f))
}

// 3) 随包 Node 运行时（本机只读复制；可用 MOFENG_NODE_EXE 覆盖）
const NODE_CANDIDATES = [
  process.env.MOFENG_NODE_EXE || '',
  'C:/Users/Administrator/.workbuddy/binaries/node/versions/22.22.2-6/node.exe'
].filter(Boolean)
const nodeExe = NODE_CANDIDATES.find((p) => fs.existsSync(p))
if (!nodeExe) fail('未找到 node.exe（可设 MOFENG_NODE_EXE 指定）')
copyFile(nodeExe, path.join(OUT, 'runtime', 'node', 'node.exe'))

// 4) 演示数据只读副本（源仓库零改写；目标机首次启动可选导入）
const seedBaseline = {}
for (const f of ['state-T-1001.json', 'audit-T-1001.json']) {
  const s = path.join(ROOT, 'server', 'data', f)
  if (!fs.existsSync(s)) fail('演示数据缺少 ' + f)
  seedBaseline[f] = sha256(s)
  copyFile(s, path.join(OUT, 'seed', f))
}

// 5) 随包使用指南与安装包方案
for (const f of ['USER-GUIDE-2026-12-01.md', 'WINDOWS-SETUP-PACKAGE-2026-12-01.md']) {
  copyFile(path.join(ROOT, 'docs', f), path.join(OUT, 'docs', f))
}

// 6) nginx 模板仅作参考：本载荷改用 Node 零依赖 serve.js，不随包携带 nginx.exe
copyFile(path.join(ROOT, 'deploy', 'nginx.conf.template'), path.join(OUT, 'conf', 'nginx.conf.template'))

// —— 清单：逐文件 sha256 + 零污染源基线 ——
function walk(dir, base = dir) {
  const out = []
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, ent.name)
    if (ent.isDirectory()) out.push(...walk(p, base))
    else out.push({ rel: path.relative(base, p).replace(/\\/g, '/'), size: fs.statSync(p).size, sha256: sha256(p) })
  }
  return out
}
fs.mkdirSync(EVIDENCE, { recursive: true })
const files = walk(OUT).sort((a, b) => a.rel.localeCompare(b.rel))
const manifest = {
  verdict: 'PAYLOAD_ASSEMBLED_INJECTED_BUILD_VERIFIED',
  assembledAt: new Date().toISOString(),
  injectedDist: String(SRC),
  injection: { jsFiles: jsCount, hardcode8787Hits: hardcode, apiRelativeHits: apiHits, passed: true },
  seedSourceSha256: seedBaseline,
  zeroPollution: {
    note: '源仓库 server/data 仅只读复制；组装脚本不写入任何既有路径',
    stateSha256: sha256(path.join(ROOT, 'server', 'data', 'state-T-1001.json')),
    auditSha256: sha256(path.join(ROOT, 'server', 'data', 'audit-T-1001.json'))
  },
  fileCount: files.length,
  totalBytes: files.reduce((n, f) => n + f.size, 0),
  files
}
fs.writeFileSync(
  path.join(EVIDENCE, 'PAYLOAD-MANIFEST-2026-12-01.json'),
  JSON.stringify(manifest, null, 2) + '\n',
  'utf8'
)
console.log('[build-payload] OK  verdict=' + manifest.verdict)
console.log('[build-payload] injection: jsFiles=' + jsCount + ' hardcode8787=' + hardcode + ' apiHits=' + apiHits)
console.log('[build-payload] files=' + files.length + ' totalBytes=' + manifest.totalBytes)
console.log('[build-payload] source state sha256=' + manifest.zeroPollution.stateSha256)
