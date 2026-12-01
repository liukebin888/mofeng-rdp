#!/usr/bin/env node
/**
 * MOFENG-RDP · 安装包载荷隔离 dry-run 实测（fail-closed / 如实记录 / 零污染）
 *
 * 隔离铁律：
 *   - 数据目录 = 系统临时目录（MOFENG_DATA_DIR），seed 为只读副本；
 *   - 端口 = 18787（后端）/ 18080（网关），不占用运行态 8787 / 5178；
 *   - 全部进程在 finally 中终止；开发仓库 server/data 全程只读。
 *
 * 检查项 C01~C14，任一失败即 verdict=FAILED 并 exit 1，绝不伪造通过。
 * 证据：installer/evidence/SETUP-DRYRUN-2026-12-01.json
 */
'use strict'
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const crypto = require('node:crypto')
const { spawn } = require('node:child_process')

const ROOT = path.resolve(__dirname, '..')
const PAYLOAD = path.join(ROOT, 'installer', 'payload')
const EVIDENCE = path.join(ROOT, 'installer', 'evidence')
const NODE_EXE = path.join(PAYLOAD, 'runtime', 'node', 'node.exe')
const API_PORT = Number(process.env.DRYRUN_API_PORT || 18787)
const WEB_PORT = Number(process.env.DRYRUN_WEB_PORT || 18080)
const TOKEN = crypto.randomBytes(32).toString('hex')
const PRESIGN = crypto.randomBytes(32).toString('hex')
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'mofeng-setup-dryrun-'))
const DATA_DIR = path.join(TMP, 'data')

function sha256(f) { return crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex') }
const POLL_SRC = {
  state: path.join(ROOT, 'server', 'data', 'state-T-1001.json'),
  audit: path.join(ROOT, 'server', 'data', 'audit-T-1001.json')
}
const baseline = { state: sha256(POLL_SRC.state), audit: sha256(POLL_SRC.audit) }

const checks = []
function record(id, name, ok, detail) {
  checks.push({ id, name, ok: !!ok, detail })
  console.log(`  [${ok ? 'PASS' : 'FAIL'}] ${id} ${name} :: ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`)
  return !!ok
}

async function req(url, opts = {}) {
  const res = await fetch(url, { ...opts, signal: AbortSignal.timeout(8000) })
  const text = await res.text()
  let json = null
  try { json = JSON.parse(text) } catch { /* 非 JSON */ }
  return { status: res.status, ct: res.headers.get('content-type') || '', text, json }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function waitHealthy(url, tries = 40) {
  for (let i = 0; i < tries; i++) {
    try {
      const r = await req(url)
      if (r.status === 200) return true
    } catch { /* 未就绪 */ }
    await sleep(250)
  }
  return false
}

let backend = null, gateway = null
const logs = { backend: [], gateway: [] }

async function main() {
  fs.mkdirSync(DATA_DIR, { recursive: true })
  // 只读副本作为隔离种子（正式演示数据零改写）
  for (const f of ['state-T-1001.json', 'audit-T-1001.json']) {
    fs.copyFileSync(path.join(PAYLOAD, 'seed', f), path.join(DATA_DIR, f))
  }

  // —— C01 载荷完整性 ——
  const must = [
    'runtime/node/node.exe', 'web/index.html', 'server/index.js', 'server/security.js',
    'tools/serve.js', 'tools/start.bat', 'tools/stop.bat', 'tools/init-runtime.ps1',
    'tools/wait-ready.cjs', 'seed/state-T-1001.json', 'seed/audit-T-1001.json'
  ]
  const missing = must.filter((f) => !fs.existsSync(path.join(PAYLOAD, f)))
  if (!record('C01', '载荷完整性', missing.length === 0, missing.length ? 'missing=' + missing.join(',') : must.length + ' 项齐全')) return

  // —— C02 注入产物复查（PIT-01）——
  let hc = 0, js = 0, api = 0
  for (const f of fs.readdirSync(path.join(PAYLOAD, 'web', 'assets'))) {
    if (!f.endsWith('.js')) continue
    js++
    const s = fs.readFileSync(path.join(PAYLOAD, 'web', 'assets', f), 'utf8')
    hc += (s.match(/127\.0\.0\.1:8787/g) || []).length
    api += (s.match(/\/api\//g) || []).length
  }
  if (!record('C02', '注入产物零硬编码', hc === 0 && js > 0 && api > 0, `jsFiles=${js} hardcode8787=${hc} apiHits=${api}`)) return

  const backendEnv = {
    ...process.env, NODE_ENV: 'production', MOFENG_API_TOKEN: TOKEN, PRESIGN_SECRET: PRESIGN,
    MOFENG_DATA_DIR: DATA_DIR, HOST: '127.0.0.1', PORT: String(API_PORT), CORS_ORIGIN: ''
  }
  const gatewayEnv = {
    ...process.env, MOFENG_API_TOKEN: TOKEN, MOFENG_WEB_ROOT: path.join(PAYLOAD, 'web'),
    WEB_PORT: String(WEB_PORT), WEB_HOST: '127.0.0.1',
    API_HOST: '127.0.0.1', API_PORT: String(API_PORT)
  }

  backend = spawn(NODE_EXE, [path.join(PAYLOAD, 'server', 'index.js')], { env: backendEnv, cwd: path.join(PAYLOAD, 'server'), stdio: ['ignore', 'pipe', 'pipe'] })
  backend.stdout.on('data', (d) => logs.backend.push(String(d)))
  backend.stderr.on('data', (d) => logs.backend.push(String(d)))
  gateway = spawn(NODE_EXE, [path.join(PAYLOAD, 'tools', 'serve.js')], { env: gatewayEnv, cwd: path.join(PAYLOAD, 'tools'), stdio: ['ignore', 'pipe', 'pipe'] })
  gateway.stdout.on('data', (d) => logs.gateway.push(String(d)))
  gateway.stderr.on('data', (d) => logs.gateway.push(String(d)))

  const B = `http://127.0.0.1:${API_PORT}`
  const W = `http://127.0.0.1:${WEB_PORT}`

  // —— C03 后端健康（health 免鉴权）——
  const bh = await waitHealthy(`${B}/api/health`)
  let bhJson = null
  if (bh) bhJson = (await req(`${B}/api/health`)).json
  if (!record('C03', '后端进程启动', bh && bhJson && bhJson.ok === true, bh ? JSON.stringify(bhJson) : 'health 超时')) return

  // —— C04 网关静态首页 ——
  const wh = await waitHealthy(`${W}/api/health`)
  let home = null
  try { home = await req(`${W}/`) } catch { /* noop */ }
  if (!record('C04', '网关进程 + 首页品牌', wh && home && home.status === 200 && home.text.includes('<title>魔程化解</title>'),
    home ? `status=${home.status} titleHit=${home.text.includes('<title>魔程化解</title>')}` : 'gateway 超时')) return

  // —— C05 静态资源 ——
  const mainJs = fs.readdirSync(path.join(PAYLOAD, 'web', 'assets')).find((f) => /^index-.*\.js$/.test(f))
  const asset = await req(`${W}/assets/${mainJs}`)
  record('C05', '静态资源 MIME', asset.status === 200 && /javascript/.test(asset.ct), `status=${asset.status} ct=${asset.ct} file=${mainJs}`)

  // —— C06 SPA 深链回退 ——
  const deep = await req(`${W}/workbench/any-deep-link`)
  record('C06', 'SPA 深链回退', deep.status === 200 && deep.text.includes('<title>魔程化解</title>'), `status=${deep.status} fallbackHit=${deep.text.includes('<title>魔程化解</title>')}`)

  // —— C07 生产闸门 fail-closed：直连后端不带 Bearer → 401 ——
  const noAuth = await req(`${B}/api/state`)
  record('C07', '生产闸门 fail-closed', noAuth.status === 401 && noAuth.json && noAuth.json.code === 'UNAUTHORIZED', `status=${noAuth.status} code=${noAuth.json && noAuth.json.code}`)

  // —— C08 直连后端带正确 Bearer → 200 ——
  const withAuth = await req(`${B}/api/state`, { headers: { Authorization: `Bearer ${TOKEN}` } })
  record('C08', '后端 Token 校验', withAuth.status === 200 && withAuth.json && withAuth.json.ok === true,
    `status=${withAuth.status} ok=${withAuth.json && withAuth.json.ok} rev=${withAuth.json && withAuth.json.state && withAuth.json.state.rev}`)

  // —— C09 网关注入同源：浏览器不带 Token 经网关 → 200 ——
  const viaGw = await req(`${W}/api/state`)
  record('C09', '网关注入同源（Token 不下发浏览器）', viaGw.status === 200 && viaGw.json && viaGw.json.ok === true,
    `status=${viaGw.status} ok=${viaGw.json && viaGw.json.ok} rev=${viaGw.json && viaGw.json.state && viaGw.json.state.rev}`)

  // —— C10 网关覆盖客户端伪造 Authorization ——
  const forged = await req(`${W}/api/state`, { headers: { Authorization: 'Bearer FORGED-TOKEN' } })
  record('C10', '网关覆盖伪造头', forged.status === 200 && forged.json && forged.json.ok === true, `status=${forged.status} ok=${forged.json && forged.json.ok}`)

  // —— C11 审计链 ——
  const audit = await req(`${W}/api/audit`)
  record('C11', '审计链 chainOk', audit.status === 200 && audit.json && audit.json.chainOk === true && audit.json.count > 0,
    `status=${audit.status} chainOk=${audit.json && audit.json.chainOk} count=${audit.json && audit.json.count}`)

  // —— C12 写操作落隔离目录（正式数据零改写）——
  let writeOk = false, writeDetail = 'skipped'
  if (viaGw.json && viaGw.json.state) {
    const doc = { ...viaGw.json.state, expectedRev: viaGw.json.state.rev }
    const put = await req(`${W}/api/state`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(doc)
    })
    writeOk = put.status === 200 && put.json && put.json.saved === true
    writeDetail = `status=${put.status} saved=${put.json && put.json.saved} rev=${put.json && put.json.rev}`
  }
  record('C12', '写操作落隔离目录', writeOk, writeDetail)

  // —— C13 SSE 流式反代（占位降级，不宣称真实模型）——
  let sseOk = false, sseDetail = 'skipped'
  try {
    const sse = await req(`${W}/api/ai/chat`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question: 'dry-run 冒烟', tenantId: 'T-1001' })
    })
    sseOk = sse.status === 200 && /event-stream/.test(sse.ct) && sse.text.includes('event: done')
    sseDetail = `status=${sse.status} ct=${sse.ct} doneHit=${sse.text.includes('event: done')}`
  } catch (e) { sseDetail = 'error=' + e.message }
  record('C13', 'SSE 流式反代', sseOk, sseDetail)

  // —— C14 零污染终检 ——
  const after = { state: sha256(POLL_SRC.state), audit: sha256(POLL_SRC.audit) }
  record('C14', '正式演示数据零污染', after.state === baseline.state && after.audit === baseline.audit,
    `state=${after.state.slice(0, 16)}… audit=${after.audit.slice(0, 16)}…`)

  const isolatedState = path.join(DATA_DIR, 'state-T-1001.json')
  const isolatedAudit = path.join(DATA_DIR, 'audit-T-1001.json')
  return {
    apiPort: API_PORT, webPort: WEB_PORT, tmpDir: TMP,
    isolatedFiles: {
      state: { exists: fs.existsSync(isolatedState), size: fs.existsSync(isolatedState) ? fs.statSync(isolatedState).size : 0 },
      audit: { exists: fs.existsSync(isolatedAudit), size: fs.existsSync(isolatedAudit) ? fs.statSync(isolatedAudit).size : 0 }
    },
    baseline, after,
    logs: {
      backend: logs.backend.join('').slice(0, 4000),
      gateway: logs.gateway.join('').slice(0, 4000)
    }
  }
}

;(async () => {
  fs.mkdirSync(EVIDENCE, { recursive: true })
  let extra = null, fatal = null
  try {
    extra = await main()
  } catch (err) {
    fatal = err && err.stack ? err.stack : String(err)
    console.error('[dry-run] EXCEPTION ' + fatal)
  } finally {
    for (const p of [gateway, backend]) {
      if (p && !p.killed) { try { p.kill() } catch { /* noop */ } }
    }
  }
  const passed = checks.filter((c) => c.ok).length
  const failed = checks.filter((c) => !c.ok)
  const verdict = !fatal && checks.length >= 14 && failed.length === 0
    ? 'SETUP_PAYLOAD_DRYRUN_PASSED_ISOLATED'
    : 'SETUP_PAYLOAD_DRYRUN_FAILED'
  const evidence = {
    verdict, ranAt: new Date().toISOString(),
    scope: 'isolated dry-run of installer/payload (NOT a target-machine install verification)',
    checks, passed, failed: failed.length, expectedChecks: 14,
    fatal, extra
  }
  fs.writeFileSync(path.join(EVIDENCE, 'SETUP-DRYRUN-2026-12-01.json'), JSON.stringify(evidence, null, 2) + '\n', 'utf8')
  console.log(`\n[dry-run] verdict=${verdict} passed=${passed}/${checks.length} failed=${failed.length}`)
  if (fatal) console.log('[dry-run] fatal=' + fatal)
  process.exit(verdict === 'SETUP_PAYLOAD_DRYRUN_PASSED_ISOLATED' && !fatal ? 0 : 1)
})()
