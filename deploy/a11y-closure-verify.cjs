/**
 * deploy/a11y-closure-verify.cjs
 *
 * 批次1「A11Y 剩余项收敛」的隔离取证编排（单进程 spawn 自管理，结束一律 kill）。
 *
 * 三重隔离（对齐 deploy/gate-isolated.cjs 纪律）：
 *   1) 注入版 dist 只写系统临时目录（VITE_API_BASE → 隔离后端 8791），不碰 app/dist；
 *   2) 隔离后端 PORT=8791 + MOFENG_DATA_DIR=<tmp>/data，正式 server/data 零触碰；
 *   3) 隔离 preview 4183，A11Y_BASE / A11Y_API_BASE 全部指向隔离实例。
 *
 * 零改写护栏：全量 a11y:overlay / a11y-evidence / a11y-keyboard 会覆盖 6 份历史
 *   A11Y 证据，运行前备份到 TMP、运行后逐一还原并 sha256 比对；本轮证据另立新文件。
 *
 * 输出：docs/A11Y-CLOSURE-PROBE-2026-11-27.json（补采，脚本自身写）
 *       docs/A11Y-OVERLAY-CLOSURE-2026-11-27.json（本编排汇总）
 */
const { spawn, spawnSync } = require('node:child_process')
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const crypto = require('node:crypto')

const ROOT = path.join(__dirname, '..')
const APP = path.join(ROOT, 'app')
const VITE = path.join(APP, 'node_modules', 'vite', 'bin', 'vite.js')
const SERVER = path.join(ROOT, 'server', 'index.js')
const DEMO_DIR = path.join(ROOT, 'server', 'data')
const DOCS = path.join(ROOT, 'docs')
const PROBE_ONLY = process.env.A11Y_CLOSURE_PROBE_ONLY === '1'
const OUT = PROBE_ONLY
  ? path.join(DOCS, 'A11Y-CLOSURE-PROBE-ONLY-2026-11-27.json')
  : path.join(DOCS, 'A11Y-OVERLAY-CLOSURE-2026-11-27.json')

const TMP = path.join(os.tmpdir(), 'mofeng-a11y-closure-' + Date.now())
const DATA = path.join(TMP, 'data')
const DIST = path.join(TMP, 'dist')
const BACKUP = path.join(TMP, 'backup')
const BACKEND_PORT = 8791
const PREVIEW_PORT = 4183
const API_BASE = `http://127.0.0.1:${BACKEND_PORT}`
const BASE = `http://127.0.0.1:${PREVIEW_PORT}`

const HISTORY_FILES = [
  'A11Y-EVIDENCE.json', 'A11Y-EVIDENCE.md',
  'A11Y-KEYBOARD.json', 'A11Y-KEYBOARD.md',
  'A11Y-OVERLAY.json', 'A11Y-OVERLAY.md'
]
const DEMO_FILES = ['state-T-1001.json', 'audit-T-1001.json']

const children = []
const steps = {}
let fatal = null

function sha256(p) { return crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex') }
function hashesOf(files, dir) {
  return files.map((f) => ({ file: f, sha256: sha256(path.join(dir, f)) }))
}
function runSync(args, opts = {}) {
  const r = spawnSync(process.execPath, args, {
    cwd: opts.cwd || ROOT,
    env: { ...process.env, ...(opts.env || {}) },
    encoding: 'utf8',
    timeout: opts.timeout || 900000,
    maxBuffer: 64 * 1024 * 1024
  })
  return { exit: r.status, stdout: r.stdout || '', stderr: r.stderr || '', error: r.error ? String(r.error) : null }
}
function start(label, args, env, cwd, logPath) {
  const fd = fs.openSync(logPath, 'a')
  const c = spawn(process.execPath, args, { cwd, env: { ...process.env, ...env }, stdio: ['ignore', fd, fd] })
  children.push({ label, c })
  return c
}
function killAll() {
  children.forEach(({ c }) => { try { c.kill('SIGKILL') } catch { /* ignore */ } })
}
async function waitHttp(url, ms = 30000) {
  const end = Date.now() + ms
  while (Date.now() < end) {
    try { const r = await fetch(url); if (r.status < 500) return true } catch { /* retry */ }
    await new Promise((r) => setTimeout(r, 300))
  }
  return false
}
function tail(s, n = 6) { return (s || '').trim().split('\n').slice(-n).join(' | ') }

;(async () => {
  fs.mkdirSync(DATA, { recursive: true })
  fs.mkdirSync(BACKUP, { recursive: true })
  const demoBefore = hashesOf(DEMO_FILES, DEMO_DIR)
  const historyBefore = hashesOf(HISTORY_FILES, DOCS)
  HISTORY_FILES.forEach((f) => fs.copyFileSync(path.join(DOCS, f), path.join(BACKUP, f)))

  try {
    // ---------- 1) 注入版构建（只写 TMP，不碰 app/dist） ----------
    const build = runSync([VITE, 'build', '--outDir', DIST, '--emptyOutDir'], {
      cwd: APP, env: { VITE_API_BASE: API_BASE }
    })
    if (build.exit !== 0) throw new Error(`注入版构建失败: ${tail(build.stderr, 6)}`)
    const assetsDir = path.join(DIST, 'assets')
    const mainJs = fs.readdirSync(assetsDir).filter((f) => /^index-.*\.js$/.test(f))[0]
    if (!mainJs) throw new Error('注入版产物缺少主 JS（fail-closed）')
    const js = fs.readFileSync(path.join(assetsDir, mainJs), 'utf8')
    const cnt = (k) => js.split(k).length - 1
    const injection = {
      injectedBase: API_BASE, assetPath: `assets/${mainJs}`, bytes: Buffer.byteLength(js, 'utf8'),
      backend8791Count: cnt('127.0.0.1:8791'), node8787Count: cnt('127.0.0.1:8787'),
      java8088Count: cnt('127.0.0.1:8088')
    }
    if (injection.backend8791Count < 1 || injection.node8787Count !== 0) {
      throw new Error('注入版产物未正确指向隔离后端 8791（fail-closed）')
    }
    steps.injection = injection

    // ---------- 2) 起隔离后端 + preview ----------
    start('isolated-backend', [SERVER], {
      HOST: '127.0.0.1', PORT: String(BACKEND_PORT), NODE_ENV: 'development', MOFENG_PROD: '0',
      MOFENG_API_TOKEN: '', PRESIGN_SECRET: '', CORS_ORIGIN: '', MOFENG_DATA_DIR: DATA
    }, ROOT, path.join(TMP, 'backend.log'))
    start('isolated-preview', [VITE, 'preview', '--outDir', DIST, '--port', String(PREVIEW_PORT), '--strictPort', '--host', '127.0.0.1'],
      {}, APP, path.join(TMP, 'preview.log'))
    const backendOk = await waitHttp(`${API_BASE}/api/health`)
    const previewOk = await waitHttp(BASE + '/')
    if (!backendOk || !previewOk) throw new Error(`隔离服务未就绪 backendOk=${backendOk} previewOk=${previewOk}`)
    steps.services = { backendOk, previewOk, backendPort: BACKEND_PORT, previewPort: PREVIEW_PORT, dataDir: DATA }

    // 冷启动预热：让前端 syncFromBackend 播种落地并稳定（对齐正式后端「已有 state」基准态）
    const appRequire = require('node:module').createRequire(path.join(APP, 'package.json'))
    const { chromium } = appRequire('playwright-core')
    const { resolveChromiumPath } = appRequire('./scripts/browser-path.cjs')
    const wb = await chromium.launch({ executablePath: resolveChromiumPath(), headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] })
    const wp = await wb.newPage()
    await wp.goto(BASE + '/', { waitUntil: 'domcontentloaded', timeout: 20000 })
    await wp.waitForTimeout(2500)
    await wb.close()
    steps.warmup = { done: true, note: '真实浏览器预热隔离态，避免冷启动 404 噪声；不触碰正式 server/data' }

    const env = { ...process.env, A11Y_BASE: BASE, A11Y_API_BASE: API_BASE, MOFENG_DATA_DIR: DATA }

    // ---------- 3) 本轮零写入补采（新证据，独立文件） ----------
    const probe = runSync([path.join(APP, 'scripts/a11y-closure-probe.cjs')], { cwd: APP, env })
    steps.closureProbe = { exit: probe.exit, stdout: tail(probe.stdout, 8), stderr: tail(probe.stderr, 4) }

    // probe-only：仅取三态基线（整改前取证用），跳过全量 overlay 与四件套
    if (process.env.A11Y_CLOSURE_PROBE_ONLY === '1') {
      steps.probeOnly = true
    } else {
    // ---------- 4) 全量 a11y:overlay（验证收紧候选后红线不再触发） ----------
    const overlay = runSync([path.join(APP, 'scripts/a11y-overlay.cjs')], { cwd: APP, env, timeout: 900000 })
    steps.overlay = { exit: overlay.exit, stdout: tail(overlay.stdout, 10), stderr: tail(overlay.stderr, 4) }
    // 本轮运行产物在「还原历史证据」之前另存（否则读到的是历史基线，属口径缺陷）
    const AFTER = path.join(DOCS, 'A11Y-OVERLAY-AFTER-EXCLUSION-2026-11-27.json')
    if (fs.existsSync(path.join(DOCS, 'A11Y-OVERLAY.json'))) {
      fs.copyFileSync(path.join(DOCS, 'A11Y-OVERLAY.json'), AFTER)
    }
    steps.overlayAfterCopy = { path: 'docs/A11Y-OVERLAY-AFTER-EXCLUSION-2026-11-27.json', saved: fs.existsSync(AFTER) }

    // ---------- 5) a11y 四件套 ----------
    const gate = runSync([path.join(APP, 'scripts/a11y-gate-policy.cjs'), '--self-test'], { cwd: APP, env })
    steps.gateSelftest = { exit: gate.exit, stdout: tail(gate.stdout, 4), stderr: tail(gate.stderr, 3) }
    const keyboard = runSync([path.join(APP, 'scripts/a11y-keyboard.cjs'), '--strict'], { cwd: APP, env, timeout: 900000 })
    steps.keyboard = { exit: keyboard.exit, stdout: tail(keyboard.stdout, 5), stderr: tail(keyboard.stderr, 3) }
    const evidence = runSync([path.join(APP, 'scripts/a11y-evidence.cjs')], { cwd: APP, env, timeout: 900000 })
    steps.evidence = { exit: evidence.exit, stdout: tail(evidence.stdout, 5), stderr: tail(evidence.stderr, 3) }
    }
  } catch (e) {
    fatal = String(e && e.message ? e.message : e)
  } finally {
    killAll()
    // ---------- 6) 还原 6 份历史 A11Y 证据（零改写） ----------
    HISTORY_FILES.forEach((f) => fs.copyFileSync(path.join(BACKUP, f), path.join(DOCS, f)))
  }

  const historyAfter = hashesOf(HISTORY_FILES, DOCS)
  const restoreAllMatch = historyBefore.every((b, i) => b.sha256 === historyAfter[i].sha256)
  const demoAfter = hashesOf(DEMO_FILES, DEMO_DIR)
  const demoUnchanged = demoBefore.every((b, i) => b.sha256 === demoAfter[i].sha256)

  let probeJson = null
  let overlayJson = null
  try { probeJson = JSON.parse(fs.readFileSync(path.join(DOCS, 'A11Y-CLOSURE-PROBE-2026-11-27.json'), 'utf8')) } catch { /* disclosed */ }
  // 读「本轮运行另存产物」，不是还原后的历史基线；两者并存、如实披露差异
  try { overlayJson = JSON.parse(fs.readFileSync(path.join(DOCS, 'A11Y-OVERLAY-AFTER-EXCLUSION-2026-11-27.json'), 'utf8')) } catch { /* disclosed */ }

  const probeOnly = process.env.A11Y_CLOSURE_PROBE_ONLY === '1'
  const fullGatesOk = !!(steps.overlay && steps.overlay.exit === 0 &&
    steps.gateSelftest && steps.gateSelftest.exit === 0 &&
    steps.keyboard && steps.keyboard.exit === 0 &&
    steps.evidence && steps.evidence.exit === 0)
  const verdict =
    !fatal && restoreAllMatch && demoUnchanged &&
    probeJson && probeJson.verdict === 'A11Y_CLOSURE_PROBE_VERIFIED_ZERO_WRITE' &&
    (probeOnly ? steps.probeOnly === true : fullGatesOk)
      ? 'A11Y_CLOSURE_ISOLATED_VERIFIED'
      : 'A11Y_CLOSURE_ISOLATED_FAILED'

  const out = {
    verdict,
    nature: '隔离取证编排；零写入补采 + 全量 overlay 红线复核 + a11y 四件套；历史证据零改写；不翻盘达标结论',
    generatedAt: new Date().toISOString(),
    fatal,
    steps,
    injection: steps.injection || null,
    probeVerdict: probeJson ? probeJson.verdict : null,
    probeExpandedCodingTemplate: probeJson ? probeJson.expandedCodingTemplate : null,
    probeWriteTriggerRootCause: probeJson ? probeJson.writeTriggerRootCause : null,
    probeDynamicKeyboard: probeJson ? probeJson.dynamicKeyboard : null,
    overlayAfterExclusion: overlayJson ? {
      writeAttempts: overlayJson.metrics.writeAttempts,
      excludedWriteTriggerCount: overlayJson.metrics.excludedWriteTriggerCount,
      triggerAttempts: overlayJson.metrics.triggerAttempts,
      overlayOpened: overlayJson.metrics.overlayOpened,
      skipCount: overlayJson.metrics.skipCount,
      keyboardViolationCount: overlayJson.metrics.keyboardViolationCount,
      labelViolationCount: overlayJson.metrics.labelViolationCount,
      focusIndicatorMissing: overlayJson.metrics.focusIndicatorMissing,
      excludedTriggers: overlayJson.excludedTriggers || []
    } : null,
    zeroRewrite: { historyBefore, historyAfter, restoreAllMatch },
    demoData: { before: demoBefore, after: demoAfter, unchanged: demoUnchanged },
    acceptanceNotFlipped: {
      items: ['AC-22.1', 'AC-40', 'AC-45', 'AC-03', 'AC-38'],
      status: '⏸ 外部依赖，一字未改',
      releaseWording: '内测 / 演示版'
    },
    note: '全量 overlay 与 a11y 四件套运行期覆盖的 6 份历史证据已按 sha256 逐一还原；本轮证据见 A11Y-CLOSURE-PROBE-2026-11-27.json 与本文件'
  }
  fs.writeFileSync(OUT, JSON.stringify(out, null, 2) + '\n')
  console.log(`verdict=${verdict}`)
  console.log(`补采 ${steps.closureProbe ? steps.closureProbe.exit : '—'} / 全量 overlay ${steps.overlay ? steps.overlay.exit : '—'} / gate ${steps.gateSelftest ? steps.gateSelftest.exit : '—'} / keyboard ${steps.keyboard ? steps.keyboard.exit : '—'} / evidence ${steps.evidence ? steps.evidence.exit : '—'}`)
  console.log(`历史证据还原 restoreAllMatch=${restoreAllMatch} / 正式演示数据 unchanged=${demoUnchanged}`)
  console.log(`证据：${OUT}`)
  if (verdict !== 'A11Y_CLOSURE_ISOLATED_VERIFIED') process.exit(1)
})().catch((e) => { killAll(); console.error('FATAL', e); process.exit(1) })
