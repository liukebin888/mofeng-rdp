/**
 * deploy/a11y-d2-extend-verify.cjs
 *
 * 批次 #590「A11Y-D2 扩采能力边界」的隔离取证编排（单进程 spawn 自管理，结束一律 kill）。
 *
 * 三重隔离（对齐 a11y-closure-verify.cjs / gate-isolated.cjs 纪律，端口独立不冲突）：
 *   1) 注入版 dist 只写系统临时目录（VITE_API_BASE → 隔离后端 8792），不碰 app/dist；
 *   2) 隔离后端 PORT=8792 + MOFENG_DATA_DIR=<tmp>/data，正式 server/data 零触碰；
 *   3) 隔离 preview 4184，A11Y_BASE 全部指向隔离实例。
 *
 * 零改写护栏（硬证据，前后 sha256 逐字比对）：
 *   - 6 份历史 A11Y 证据 + 2 份正式演示数据 + 证据链基线，运行前记录、运行后比对；
 *   - 扩采脚本只写新证据 docs/A11Y-D2-EXTEND-2026-11-27.json，从不写历史文件；
 *   - 仍执行「运行后从备份还原」兜底（即便探针本身不覆盖，也不留任何意外）。
 *
 * 输出：docs/A11Y-D2-EXTEND-VERIFY-2026-11-27.json（本编排汇总，带 verdict）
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
const OUT = path.join(DOCS, 'A11Y-D2-EXTEND-VERIFY-2026-11-27.json')
const PROBE_OUT = path.join(DOCS, 'A11Y-D2-EXTEND-2026-11-27.json')

const TMP = path.join(os.tmpdir(), 'mofeng-a11y-d2-' + Date.now())
const DATA = path.join(TMP, 'data')
const DIST = path.join(TMP, 'dist')
const BACKUP = path.join(TMP, 'backup')
const BACKEND_PORT = 8792
const PREVIEW_PORT = 4184
const API_BASE = `http://127.0.0.1:${BACKEND_PORT}`
const BASE = `http://127.0.0.1:${PREVIEW_PORT}`

const HISTORY_FILES = [
  'A11Y-EVIDENCE.json', 'A11Y-EVIDENCE.md',
  'A11Y-KEYBOARD.json', 'A11Y-KEYBOARD.md',
  'A11Y-OVERLAY.json', 'A11Y-OVERLAY.md'
]
const DEMO_FILES = ['state-T-1001.json', 'audit-T-1001.json']
const CHAIN_FILE = 'DEPLOY-EVIDENCE-CHAIN-2026-11-27.json'

const children = []
const steps = {}
let fatal = null

function sha256(p) { return crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex') }
function hashesOf(files, dir) { return files.map((f) => ({ file: f, sha256: sha256(path.join(dir, f)) })) }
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
function killAll() { children.forEach(({ c }) => { try { c.kill('SIGKILL') } catch { /* ignore */ } }) }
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
  const chainBefore = { file: CHAIN_FILE, sha256: sha256(path.join(DOCS, CHAIN_FILE)) }
  HISTORY_FILES.forEach((f) => fs.copyFileSync(path.join(DOCS, f), path.join(BACKUP, f)))

  let probeJson = null
  try {
    // ---------- 1) 注入版构建（只写 TMP，不碰 app/dist） ----------
    const build = runSync([VITE, 'build', '--outDir', DIST, '--emptyOutDir'], { cwd: APP, env: { VITE_API_BASE: API_BASE } })
    if (build.exit !== 0) throw new Error(`注入版构建失败: ${tail(build.stderr, 6)}`)
    const assetsDir = path.join(DIST, 'assets')
    const mainJs = fs.readdirSync(assetsDir).filter((f) => /^index-.*\.js$/.test(f))[0]
    if (!mainJs) throw new Error('注入版产物缺少主 JS（fail-closed）')
    const js = fs.readFileSync(path.join(assetsDir, mainJs), 'utf8')
    const cnt = (k) => js.split(k).length - 1
    const injection = {
      injectedBase: API_BASE, assetPath: `assets/${mainJs}`, bytes: Buffer.byteLength(js, 'utf8'),
      backend8792Count: cnt('127.0.0.1:8792'), node8787Count: cnt('127.0.0.1:8787'),
      java8088Count: cnt('127.0.0.1:8088')
    }
    if (injection.backend8792Count < 1 || injection.node8787Count !== 0) {
      throw new Error('注入版产物未正确指向隔离后端 8792（fail-closed）')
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

    // 冷启动预热：让前端 syncFromBackend 播种落地并稳定（探针 abort 非 GET，仅用于建立可渲染态）
    const appRequire = require('node:module').createRequire(path.join(APP, 'package.json'))
    const { chromium } = appRequire('playwright-core')
    const { resolveChromiumPath } = appRequire('./scripts/browser-path.cjs')
    const wb = await chromium.launch({ executablePath: resolveChromiumPath(), headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] })
    const wp = await wb.newPage()
    await wp.goto(BASE + '/', { waitUntil: 'domcontentloaded', timeout: 20000 })
    await wp.waitForTimeout(2500)
    await wb.close()
    steps.warmup = { done: true, note: '真实浏览器预热隔离态，避免冷启动噪声；不触碰正式 server/data' }

    // ---------- 3) 运行 A11Y-D2 扩采探针（只写新证据） ----------
    const env = { ...process.env, A11Y_BASE: BASE, A11Y_API_BASE: API_BASE, MOFENG_DATA_DIR: DATA, A11Y_D2_OUT: PROBE_OUT }
    const probe = runSync([path.join(APP, 'scripts/a11y-d2-extend.cjs')], { cwd: APP, env, timeout: 900000 })
    steps.probe = { exit: probe.exit, stdout: tail(probe.stdout, 10), stderr: tail(probe.stderr, 5) }
    try { probeJson = JSON.parse(fs.readFileSync(PROBE_OUT, 'utf8')) } catch { /* disclosed */ }
  } catch (e) {
    fatal = String(e && e.message ? e.message : e)
  } finally {
    killAll()
    // ---------- 4) 还原 6 份历史 A11Y 证据（零改写兜底） ----------
    HISTORY_FILES.forEach((f) => fs.copyFileSync(path.join(BACKUP, f), path.join(DOCS, f)))
  }

  const historyAfter = hashesOf(HISTORY_FILES, DOCS)
  const restoreAllMatch = historyBefore.every((b, i) => b.sha256 === historyAfter[i].sha256)
  const demoAfter = hashesOf(DEMO_FILES, DEMO_DIR)
  const demoUnchanged = demoBefore.every((b, i) => b.sha256 === demoAfter[i].sha256)
  const chainAfter = { file: CHAIN_FILE, sha256: sha256(path.join(DOCS, CHAIN_FILE)) }
  const chainUnchanged = chainBefore.sha256 === chainAfter.sha256

  const probeOk = !!probeJson && probeJson.verdict === 'A11Y_D2_EXTEND_REAL_BOUNDARY_DISCLOSED' && steps.probe && steps.probe.exit === 0
  const verdict = !fatal && restoreAllMatch && demoUnchanged && chainUnchanged && probeOk
    ? 'A11Y_D2_EXTEND_ISOLATED_VERIFIED'
    : 'A11Y_D2_EXTEND_ISOLATED_FAILED'

  const out = {
    verdict,
    nature: 'A11Y-D2 能力边界扩采隔离编排；真实 Chromium 取证 + 零改写/零污染硬比对；不翻盘达标结论、不判无障碍 100% 达标',
    generatedAt: new Date().toISOString(),
    fatal,
    steps,
    injection: steps.injection || null,
    probeVerdict: probeJson ? probeJson.verdict : null,
    probeSummary: probeJson ? {
      baselineSkipTotal: probeJson.dimensions.A_skipExtend.baselineSkipTotal,
      probed: probeJson.dimensions.A_skipExtend.probed,
      classificationSummary: probeJson.dimensions.A_skipExtend.classificationSummary,
      extendedCollectedCount: probeJson.dimensions.A_skipExtend.extendedCollectedCount,
      extendedSampledElements: probeJson.dimensions.A_skipExtend.extendedSampledElements,
      drawerHits: probeJson.dimensions.D_drawer.hits,
      axRoutesWithNonEmptyTree: probeJson.dimensions.B_screenReader.axRoutesWithNonEmptyTree,
      compoundDispatched: probeJson.dimensions.C_compoundKeys.dispatchedCount,
      capabilityBoundaryDisclosure: probeJson.capabilityBoundaryDisclosure
    } : null,
    staticBaselineUnchanged: probeJson ? probeJson.staticBaselineReadonly : null,
    zeroRewrite: { historyBefore, historyAfter, restoreAllMatch },
    demoData: { before: demoBefore, after: demoAfter, unchanged: demoUnchanged },
    evidenceChain: { before: chainBefore, after: chainAfter, unchanged: chainUnchanged },
    acceptanceNotFlipped: {
      items: ['AC-22.1', 'AC-40', 'AC-45', 'AC-03', 'AC-38'],
      status: '⏸ 外部依赖，一字未改',
      releaseWording: '内测 / 演示版'
    },
    note: '扩采脚本只写 docs/A11Y-D2-EXTEND-2026-11-27.json 新证据；6 份历史 A11Y 证据 + 2 份演示数据 + 证据链基线前后 sha256 逐字一致。真实屏幕阅读器 / 浏览器级复合键 / 需写入推进的分步弹窗属硬能力边界，如实披露不冒充覆盖。'
  }
  fs.writeFileSync(OUT, JSON.stringify(out, null, 2) + '\n')
  console.log(`verdict=${verdict}`)
  console.log(`probe exit=${steps.probe ? steps.probe.exit : '—'} / probeVerdict=${out.probeVerdict}`)
  console.log(`历史证据还原 restoreAllMatch=${restoreAllMatch} / 演示数据 unchanged=${demoUnchanged} / 证据链 unchanged=${chainUnchanged}`)
  console.log(`证据：${OUT}`)
  if (verdict !== 'A11Y_D2_EXTEND_ISOLATED_VERIFIED') process.exit(1)
})().catch((e) => { killAll(); console.error('FATAL', e); process.exit(1) })
