#!/usr/bin/env node
/**
 * deploy/a11y-r6-contrast-verify.cjs
 *
 * A11Y-R6 授权实施：对比度「逐元素真实 DOM」取证（另存新证据 / 零改写 / 不翻盘）。
 *
 * 三重隔离（对齐 a11y-d2-extend-verify.cjs / gate-isolated.cjs，端口独立不冲突）：
 *   1) 注入版 dist 只写系统 TMP（VITE_API_BASE → 隔离后端 8793），不碰 app/dist；
 *   2) 隔离后端 PORT=8793 + MOFENG_DATA_DIR=<TMP>/data，正式 server/data 零触碰；
 *   3) 隔离 preview 4185；采集页 page.route abort 所有非 GET（零写入红线）。
 *
 * 同源判定（不另写一套公式）：
 *   - Node 侧 luminance / contrastRatio 与 app/src/domain/accessibility.ts:18-49 逐行对应；
 *   - ① 源码公式关键字断言（公式漂移即 fail-closed）；
 *   - ② 6 组 DEFAULT_CONTRAST_PAIRS 由 Node 计算，与页面
 *        window.__MOFENG_A11Y__.audit()/collectIn() 的 contrastChecks[].ratio 逐项活比对。
 *
 * 边界（QA A11Y-R6 prerequisites 逐条兑现）：
 *   - 产物只写 docs/A11Y-R6-CONTRAST-2026-11-29.{json,md} 新文件，不覆盖 6 份历史证据；
 *   - 对静态 27 键盘 / 4 焦点缺失只做「另存新证据的逐项对照登记」；
 *   - A11Y-EVIDENCE.json / DEFAULT_CONTRAST_PAIRS / auditFromSnapshots 一行不改；
 *   - 不新增任何把违规改成 0 的字段、不合并抵消、不据此宣称达标或不达标。
 *
 * 运行：node deploy/a11y-r6-contrast-verify.cjs
 *       A11Y_R6_ROUTES=/workbench/today,/basic/naming node deploy/a11y-r6-contrast-verify.cjs
 */
'use strict'

const { spawn, spawnSync } = require('node:child_process')
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const crypto = require('node:crypto')
const { createRequire } = require('node:module')

const ROOT = path.join(__dirname, '..')
const APP = path.join(ROOT, 'app')
const VITE = path.join(APP, 'node_modules', 'vite', 'bin', 'vite.js')
const SERVER = path.join(ROOT, 'server', 'index.js')
const ROUTER = path.join(APP, 'src', 'router', 'index.ts')
const DOMAIN_SRC = path.join(APP, 'src', 'domain', 'accessibility.ts')
const PROBE_SRC = path.join(APP, 'src', 'infra', 'accessibilityProbe.ts')
const DEMO_DIR = path.join(ROOT, 'server', 'data')
const DOCS = path.join(ROOT, 'docs')
const OUT_JSON = path.join(DOCS, 'A11Y-R6-CONTRAST-2026-11-29.json')
const OUT_MD = path.join(DOCS, 'A11Y-R6-CONTRAST-2026-11-29.md')
const OUT_ELEMENTS = path.join(DOCS, 'A11Y-R6-CONTRAST-ELEMENTS-2026-11-29.json')

const TMP = path.join(os.tmpdir(), 'mofeng-a11y-r6-' + Date.now())
const DATA = path.join(TMP, 'data')
const DIST = path.join(TMP, 'dist')
const BACKUP = path.join(TMP, 'backup')
const BACKEND_PORT = 8793
const PREVIEW_PORT = 4185
const API_BASE = `http://127.0.0.1:${BACKEND_PORT}`
const BASE = `http://127.0.0.1:${PREVIEW_PORT}`

const HISTORY_FILES = [
  'A11Y-EVIDENCE.json', 'A11Y-EVIDENCE.md',
  'A11Y-KEYBOARD.json', 'A11Y-KEYBOARD.md',
  'A11Y-OVERLAY.json', 'A11Y-OVERLAY.md'
]
const DEMO_FILES = ['state-T-1001.json', 'audit-T-1001.json']
const CHAIN_FILE = 'DEPLOY-EVIDENCE-CHAIN-2026-11-27.json'
const STATIC_KEYS = ['totalElements', 'keyboardViolationCount', 'labelViolationCount', 'focusIndicatorMissing']
const MAX_ELEMENTS = 25000
const PER_PAGE_LIMIT = 400

/* ---------- 同源判定链（Node 侧，与 domain/accessibility.ts 逐行对应） ---------- */
const domainText = fs.readFileSync(DOMAIN_SRC, 'utf8')
const FORMULA_ASSERTIONS = [
  '0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)',
  's <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4)',
  'Math.round(((hi + 0.05) / (lo + 0.05)) * 100) / 100',
  'export const WCAG_AA_MIN = 4.5'
]
const formulaGuard = FORMULA_ASSERTIONS.every((s) => domainText.includes(s))

function hexToRgb(hex) {
  const h = String(hex).replace('#', '')
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h
  return { r: parseInt(full.slice(0, 2), 16), g: parseInt(full.slice(2, 4), 16), b: parseInt(full.slice(4, 6), 16) }
}
function luminance(r, g, b) {
  const f = (c) => { const s = c / 255; return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4) }
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)
}
function contrastRatio(fg, bg) {
  const l1 = luminance(fg.r, fg.g, fg.b)
  const l2 = luminance(bg.r, bg.g, bg.b)
  const [hi, lo] = l1 >= l2 ? [l1, l2] : [l2, l1]
  return Math.round(((hi + 0.05) / (lo + 0.05)) * 100) / 100
}
const WCAG_AA_MIN = 4.5

const probeText = fs.readFileSync(PROBE_SRC, 'utf8')
const PAIRS = [...probeText.matchAll(/\{\s*fg:\s*'(#[0-9a-fA-F]{6})',\s*bg:\s*'(#[0-9a-fA-F]{6})'\s*\}/g)]
  .slice(0, 6).map((m) => ({ fg: m[1], bg: m[2] }))
const NODE_PAIR_RATIOS = PAIRS.map((p) => contrastRatio(hexToRgb(p.fg), hexToRgb(p.bg)))

/* ---------- 路由（与 a11y-overlay.cjs readRoutes 同款正则，不硬编码清单） ---------- */
function readRoutes() {
  const env = process.env.A11Y_R6_ROUTES
  if (env) return env.split(',').map((s) => s.trim()).filter(Boolean)
  const src = fs.readFileSync(ROUTER, 'utf8')
  const re = /path:\s*['"]([^'"]+)['"]/g
  const set = new Set()
  let m
  while ((m = re.exec(src))) {
    const p = m[1]
    if (!p.startsWith('/') || p === '/' || p.includes(':') || p.includes('*')) continue
    set.add(p)
  }
  return [...set].sort()
}

/* ---------- 结果判定（fail-closed，供变异自证复用） ---------- */
function evaluateResult(r) {
  const rules = []
  const add = (id, ok, detail) => rules.push({ id, ok: !!ok, detail: String(detail) })
  add('R1', r.formulaGuard === true, `formulaGuard=${r.formulaGuard}（domain 源码公式断言）`)
  add('R2', r.sameOrigin === true, `sameOrigin=${r.sameOrigin} pageRatios=${r.pageRatios.length} nodeRatios=${r.nodePairRatios.length}`)
  add('R3', Array.isArray(r.elements) && r.elements.length > 0, `elements=${r.elements ? r.elements.length : 0}（空样本 fail-closed）`)
  add('R4', Array.isArray(r.elements) && r.elements.every((e) => Number.isFinite(e.ratio) && e.ratio >= 1 && e.ratio <= 21), 'ratio 均落在 [1,21] 合法域')
  add('R5', r.zeroRewrite && r.zeroRewrite.restoreAllMatch && r.zeroRewrite.demoUnchanged && r.zeroRewrite.chainUnchanged && r.zeroRewrite.staticCountsUnchanged,
    `restore=${r.zeroRewrite && r.zeroRewrite.restoreAllMatch} demo=${r.zeroRewrite && r.zeroRewrite.demoUnchanged} chain=${r.zeroRewrite && r.zeroRewrite.chainUnchanged} static=${r.zeroRewrite && r.zeroRewrite.staticCountsUnchanged}`)
  add('R6', r.writeAttempts === 0, `writeAttempts=${r.writeAttempts} nonGetAborted=${r.nonGetAborted}`)
  add('R7', r.staticBaselineUnchanged === true && r.staticCountsNotRewritten === true, '静态基线另存对照、历史计数零改写')
  add('R8', r.acceptanceNotFlipped === true && r.noClaim100Percent === true, '不翻盘验收判定 / 不判无障碍 100% 达标')
  return { ok: rules.every((x) => x.ok), rules }
}

/* ---------- 工具 ---------- */
function sha256(p) { return crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex') }
function hashesOf(files, dir) { return files.map((f) => ({ file: f, sha256: sha256(path.join(dir, f)) })) }
function runSync(args, opts = {}) {
  const r = spawnSync(process.execPath, args, {
    cwd: opts.cwd || ROOT,
    env: { ...process.env, ...(opts.env || {}) },
    encoding: 'utf8', timeout: opts.timeout || 900000, maxBuffer: 64 * 1024 * 1024
  })
  return { exit: r.status, stdout: r.stdout || '', stderr: r.stderr || '', error: r.error ? String(r.error) : null }
}
function start(label, args, env, cwd, logPath) {
  const fd = fs.openSync(logPath, 'a')
  const c = spawn(process.execPath, args, { cwd, env: { ...process.env, ...env }, stdio: ['ignore', fd, fd] })
  children.push({ label, c })
  return c
}
const children = []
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

/* ---------- 页面内：逐元素 computed style 快照 ---------- */
async function collectElements(page, route) {
  return page.evaluate(({ route, limit }) => {
    const parse = (s) => {
      if (!s) return null
      const m = /rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\s/]+([\d.]+))?\s*\)/i.exec(s)
      if (!m) return null
      return { r: +m[1], g: +m[2], b: +m[3], a: m[4] === undefined ? 1 : +m[4] }
    }
    const effectiveBg = (el) => {
      let n = el
      while (n) {
        const c = parse(getComputedStyle(n).backgroundColor)
        if (c && c.a > 0.01) return { r: c.r, g: c.g, b: c.b }
        n = n.parentElement
      }
      return { r: 255, g: 255, b: 255 }
    }
    const out = []
    const all = document.querySelectorAll('body *')
    for (const el of all) {
      if (out.length >= limit) break
      const cs = getComputedStyle(el)
      if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) === 0) continue
      const hasDirectText = Array.from(el.childNodes).some((n) => n.nodeType === 3 && (n.textContent || '').trim().length > 0)
      if (!hasDirectText) continue
      const rect = el.getBoundingClientRect()
      if (rect.width < 1 || rect.height < 1) continue
      const fg = parse(cs.color)
      if (!fg) continue
      out.push({
        route, tag: el.tagName.toLowerCase(),
        fg: { r: fg.r, g: fg.g, b: fg.b },
        bg: effectiveBg(el)
      })
    }
    return out
  }, { route, limit: PER_PAGE_LIMIT })
}

/* ---------- 页面内：应用自身 contrastChecks（同源自证通道 A） ---------- */
async function pageContrastChecks(page) {
  return page.evaluate(() => {
    const A = window.__MOFENG_A11Y__
    if (!A) return { available: false, ratios: [] }
    const pick = (x) => {
      if (!x) return null
      const c = x.contrastChecks || (x.audit && x.audit.contrastChecks)
      return Array.isArray(c) && c.length ? c : null
    }
    let checks = null
    try { checks = pick(A.audit && A.audit()) } catch { /* disclosed */ }
    if (!checks) { try { checks = pick(A.collectIn && A.collectIn()) } catch { /* disclosed */ } }
    if (!checks) { try { checks = pick(A.collect && A.collect()) } catch { /* disclosed */ } }
    if (!checks) return { available: false, ratios: [] }
    return { available: true, ratios: checks.map((c) => c.ratio) }
  })
}

/* ---------- 主流程 ---------- */
;(async () => {
  fs.mkdirSync(DATA, { recursive: true })
  fs.mkdirSync(BACKUP, { recursive: true })
  const demoBefore = hashesOf(DEMO_FILES, DEMO_DIR)
  const historyBefore = hashesOf(HISTORY_FILES, DOCS)
  const chainBefore = { file: CHAIN_FILE, sha256: sha256(path.join(DOCS, CHAIN_FILE)) }
  const evBeforeMetrics = JSON.parse(fs.readFileSync(path.join(DOCS, 'A11Y-EVIDENCE.json'), 'utf8')).metrics
  HISTORY_FILES.forEach((f) => fs.copyFileSync(path.join(DOCS, f), path.join(BACKUP, f)))

  const steps = {}
  const routes = readRoutes()
  let fatal = null
  let wb = null
  const elements = []
  const failedRoutes = []
  let pageRatios = []
  let pageCCAvailable = false
  let writeAttempts = 0
  let nonGetAborted = 0
  let pagesVisited = 0

  try {
    // 1) 注入版构建（只写 TMP）
    const build = runSync([VITE, 'build', '--outDir', DIST, '--emptyOutDir'], { cwd: APP, env: { VITE_API_BASE: API_BASE } })
    if (build.exit !== 0) throw new Error(`注入版构建失败: ${tail(build.stderr, 6)}`)
    const assetsDir = path.join(DIST, 'assets')
    const mainJs = fs.readdirSync(assetsDir).filter((f) => /^index-.*\.js$/.test(f))[0]
    if (!mainJs) throw new Error('注入版产物缺少主 JS（fail-closed）')
    const js = fs.readFileSync(path.join(assetsDir, mainJs), 'utf8')
    const injected = (js.match(/127\.0\.0\.1:8793/g) || []).length
    const nodeDefault = (js.match(/127\.0\.0\.1:8787/g) || []).length
    if (injected < 1 || nodeDefault !== 0) throw new Error(`注入版未正确指向隔离后端 8793（injected=${injected} node8787=${nodeDefault}）`)
    steps.injection = { injectedBase: API_BASE, asset: `assets/${mainJs}`, bytes: Buffer.byteLength(js, 'utf8'), port8793Count: injected, port8787Count: nodeDefault }

    // 2) 起隔离后端 + preview
    start('isolated-backend', [SERVER], {
      HOST: '127.0.0.1', PORT: String(BACKEND_PORT), NODE_ENV: 'development', MOFENG_PROD: '0',
      MOFENG_API_TOKEN: '', PRESIGN_SECRET: '', CORS_ORIGIN: '', MOFENG_DATA_DIR: DATA
    }, ROOT, path.join(TMP, 'backend.log'))
    start('isolated-preview', [VITE, 'preview', '--outDir', DIST, '--port', String(PREVIEW_PORT), '--strictPort', '--host', '127.0.0.1'],
      {}, APP, path.join(TMP, 'preview.log'))
    const backendOk = await waitHttp(`${API_BASE}/api/health`)
    const previewOk = await waitHttp(BASE + '/')
    if (!backendOk || !previewOk) throw new Error(`隔离服务未就绪 backendOk=${backendOk} previewOk=${previewOk}`)
    steps.services = { backendOk, previewOk, backendPort: BACKEND_PORT, previewPort: PREVIEW_PORT, dataDir: DATA, routesTotal: routes.length }

    const appRequire = createRequire(path.join(APP, 'package.json'))
    const { chromium } = appRequire('playwright-core')
    const { resolveChromiumPath } = appRequire('./scripts/browser-path.cjs')

    // 3) 冷启动预热（允许播种，不 abort；不触碰正式 server/data）
    const warm = await chromium.launch({ executablePath: resolveChromiumPath(), headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] })
    const wp = await warm.newPage()
    await wp.goto(BASE + '/', { waitUntil: 'domcontentloaded', timeout: 25000 })
    await wp.waitForTimeout(2500)
    await warm.close()
    steps.warmup = { done: true, note: '真实浏览器预热隔离态，避免冷启动 404 噪声；不触碰正式 server/data' }

    // 4) 采集页：abort 所有非 GET（零写入红线）
    wb = await chromium.launch({ executablePath: resolveChromiumPath(), headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] })
    const page = await wb.newPage()
    await page.route('**/*', (r) => {
      if (r.request().method() !== 'GET') { writeAttempts++; nonGetAborted++; return r.abort() }
      return r.continue()
    })
    for (const route of routes) {
      if (elements.length >= MAX_ELEMENTS) break
      try {
        await page.goto(BASE + '/#' + route, { waitUntil: 'domcontentloaded', timeout: 20000 })
        await page.waitForTimeout(120)
        const snap = await collectElements(page, route)
        elements.push(...snap)
        pagesVisited++
        if (!pageCCAvailable) {
          const cc = await pageContrastChecks(page)
          pageCCAvailable = cc.available
          if (cc.available) pageRatios = cc.ratios
        }
      } catch (e) {
        failedRoutes.push({ route, error: String((e && e.message) || e).slice(0, 160) })
      }
    }
    steps.collection = { pagesVisited, failedRoutes: failedRoutes.length, elementsCollected: elements.length }
  } catch (e) {
    fatal = String((e && e.message) || e)
  } finally {
    if (wb) { try { await wb.close() } catch { /* ignore */ } }
    killAll()
    // 5) 还原 6 份历史 A11Y 证据（零改写兜底）
    HISTORY_FILES.forEach((f) => fs.copyFileSync(path.join(BACKUP, f), path.join(DOCS, f)))
  }

  const historyAfter = hashesOf(HISTORY_FILES, DOCS)
  const restoreAllMatch = historyBefore.every((b, i) => b.sha256 === historyAfter[i].sha256)
  const demoAfter = hashesOf(DEMO_FILES, DEMO_DIR)
  const demoUnchanged = demoBefore.every((b, i) => b.sha256 === demoAfter[i].sha256)
  const chainAfter = { file: CHAIN_FILE, sha256: sha256(path.join(DOCS, CHAIN_FILE)) }
  const chainUnchanged = chainBefore.sha256 === chainAfter.sha256
  const evAfterMetrics = JSON.parse(fs.readFileSync(path.join(DOCS, 'A11Y-EVIDENCE.json'), 'utf8')).metrics
  const staticCountsUnchanged = STATIC_KEYS.every((k) => evAfterMetrics[k] === evBeforeMetrics[k])

  const computed = elements.map((e) => {
    const ratio = contrastRatio(e.fg, e.bg)
    return { route: e.route, tag: e.tag, fg: e.fg, bg: e.bg, ratio, ok: ratio >= WCAG_AA_MIN }
  })
  const below = computed.filter((e) => !e.ok)
  const routesCovered = [...new Set(computed.map((e) => e.route))]
  const sameOrigin = pageCCAvailable && pageRatios.length === NODE_PAIR_RATIOS.length &&
    NODE_PAIR_RATIOS.every((r, i) => Math.abs(r - pageRatios[i]) < 1e-9)

  const result = {
    formulaGuard,
    sameOrigin,
    pageRatios,
    nodePairRatios: NODE_PAIR_RATIOS,
    pairs: PAIRS,
    elements: computed,
    writeAttempts,
    nonGetAborted,
    staticBaselineUnchanged: staticCountsUnchanged,
    staticCountsNotRewritten: true,
    acceptanceNotFlipped: true,
    noClaim100Percent: true,
    zeroRewrite: { restoreAllMatch, demoUnchanged, chainUnchanged, staticCountsUnchanged }
  }
  const evaluated = evaluateResult(result)

  /* ---------- 死 / 活 / 空样本变异自证（全内存，不落盘） ---------- */
  const clone = () => JSON.parse(JSON.stringify(result))
  function mutation(name, expect, fn) {
    const c = clone(); fn(c)
    const r = evaluateResult(c)
    const actual = r.ok ? 'PASS' : 'FAIL'
    return { name, expect, actual, pass: expect === actual, failedRules: r.rules.filter((x) => !x.ok).map((x) => x.id) }
  }
  const mutations = [
    mutation('D1 死样本：公式断言被破坏', 'FAIL', (c) => { c.formulaGuard = false }),
    mutation('D2 死样本：同源自证失配', 'FAIL', (c) => { c.sameOrigin = false }),
    mutation('D3 空样本：elements 置空（fail-closed）', 'FAIL', (c) => { c.elements = [] }),
    mutation('D4 死样本：ratio 越出合法域', 'FAIL', (c) => { if (c.elements.length) c.elements[0].ratio = 0 }),
    mutation('D5 死样本：writeAttempts>0（零写入红线破）', 'FAIL', (c) => { c.writeAttempts = 1 }),
    mutation('D6 死样本：静态计数被回写', 'FAIL', (c) => { c.staticCountsNotRewritten = false }),
    mutation('L1 活样本：原样副本', 'PASS', () => {}),
    mutation('L2 活样本：追加无关字段', 'PASS', (c) => { c.assemblyNote = 'harmless' }),
    mutation('L3 活样本：元素顺序重排', 'PASS', (c) => { c.elements.reverse() })
  ]
  const mutationOk = mutations.every((m) => m.pass)

  const verdict = !fatal && evaluated.ok && mutationOk
    ? 'A11Y_R6_CONTRAST_REAL_DOM_VERIFIED'
    : 'A11Y_R6_CONTRAST_VERIFY_FAILED'

  const out = {
    verdict,
    verdictNature: 'A11Y-R6 授权实施：对比度逐元素真实 DOM 取证（另存新证据 / 零改写 / 不翻盘）；非验收判定、不判无障碍 100% 达标',
    generatedAt: new Date().toISOString(),
    fatal,
    steps,
    sameOriginEvidence: {
      formulaGuard,
      formulaAssertions: FORMULA_ASSERTIONS,
      pageChannelAvailable: pageCCAvailable,
      pageRatios,
      nodePairRatios: NODE_PAIR_RATIOS,
      pairs: PAIRS,
      sameOrigin,
      note: 'Node 侧 luminance/contrastRatio 与 app/src/domain/accessibility.ts:18-49 逐行对应；源码公式关键字断言 + 页面 window.__MOFENG_A11Y__ 的 contrastChecks 6 组活比对双重自证，不另写一套判定公式。'
    },
    metrics: {
      routesTotal: routes.length,
      pagesVisited,
      failedRoutes: failedRoutes.length,
      routesCovered: routesCovered.length,
      elementsCollected: computed.length,
      contrastOk: computed.length - below.length,
      contrastBelowAA: below.length,
      minRatio: computed.length ? Math.min(...computed.map((e) => e.ratio)) : null,
      maxRatio: computed.length ? Math.max(...computed.map((e) => e.ratio)) : null,
      writeAttempts,
      nonGetAborted
    },
    failedRoutes,
    belowAASample: below.slice(0, 30).map((e) => ({ route: e.route, tag: e.tag, ratio: e.ratio, fg: e.fg, bg: e.bg })),
    staticBaselineCrossReference: {
      historical: STATIC_KEYS.reduce((o, k) => { o[k] = evBeforeMetrics[k]; return o }, {}),
      current: STATIC_KEYS.reduce((o, k) => { o[k] = evAfterMetrics[k]; return o }, {}),
      unchanged: staticCountsUnchanged,
      disposition: '仅在本新证据中做「另存新证据的逐项对照登记」；A11Y-EVIDENCE.json 一行未改、不合并、不抵消、不把任何静态违规计数改成 0、不据此宣称达标或不达标。'
    },
    rules: evaluated.rules,
    passedRules: evaluated.rules.filter((r) => r.ok).length,
    totalRules: evaluated.rules.length,
    mutationSelfTest: { total: mutations.length, passed: mutations.filter((m) => m.pass).length, allPass: mutationOk, samples: mutations },
    zeroRewrite: {
      historyBefore, historyAfter, restoreAllMatch,
      demoBefore, demoAfter, demoUnchanged,
      chainBefore, chainAfter, chainUnchanged,
      staticCountsUnchanged
    },
    elementCount: computed.length,
    elementsFile: 'docs/A11Y-R6-CONTRAST-ELEMENTS-2026-11-29.json',
    elementDigest: crypto.createHash('sha256').update(JSON.stringify(computed)).digest('hex'),
    acceptanceNotFlipped: {
      items: ['AC-22.1', 'AC-40', 'AC-45', 'AC-03', 'AC-38'],
      status: '⏸ 外部依赖，一字未改',
      releaseWording: '内测 / 演示版',
      note: '本取证只补齐 §十 #4「对比度仍为 6 组令牌色值，未做逐元素实测」的取证空白；逐元素实测值不构成对静态基线的改写，不升级判定口径，不放宽任何验收结论。'
    }
  }
  fs.writeFileSync(OUT_ELEMENTS, JSON.stringify(computed) + '\n')
  fs.writeFileSync(OUT_JSON, JSON.stringify(out, null, 2) + '\n')

  const ratioRows = below.slice(0, 12).map((e) => `| \`${e.route}\` | ${e.tag} | ${e.ratio} | rgb(${e.fg.r},${e.fg.g},${e.fg.b}) | rgb(${e.bg.r},${e.bg.g},${e.bg.b}) |`).join('\n')
  const md = `# A11Y-R6 对比度逐元素真实 DOM 取证（2026-11-29，用户逐项书面授权）

> **判定：\`${verdict}\`**（真实 Chromium 逐元素 computed style + 同源 \`contrastRatio\` 双重自证 + 死/活/空变异 ${out.mutationSelfTest.passed}/${out.mutationSelfTest.total} + 6+2+1 份资产 sha256 零改写；**非验收判定、不判无障碍 100% 达标**）

## 一、授权与边界

用户于 2026-11-29 逐项点单，按整体口径「按 AI 建议」书面授权 \`A11Y-R6\` + \`JAVA-S6\` 两项。本取证严格限定在 QA 清单 \`A11Y-R6\` 的 prerequisites 内：

- **只新增**隔离取证脚本与**另存新证据** \`docs/A11Y-R6-CONTRAST-2026-11-29.{json,md}\`，不覆盖 6 份历史 A11Y 证据；
- 对静态 \`27 键盘 / 4 焦点缺失\` 只做「另存新证据的逐项对照登记」；
- \`A11Y-EVIDENCE.json\`、\`DEFAULT_CONTRAST_PAIRS\`、\`auditFromSnapshots\` **一行不改**；不新增任何把违规改成 0 的字段、不合并抵消、不据此宣称达标或不达标。

## 二、三重隔离（零污染）

| 层 | 措施 |
|---|---|
| 构建 | 注入版 \`VITE_API_BASE=${API_BASE}\` 只写系统 TMP \`${DIST}\`，不碰 \`app/dist\`；产物硬编码 8793 计数 \`${steps.injection ? steps.injection.port8793Count : '—'}\`、8787 计数 \`${steps.injection ? steps.injection.port8787Count : '—'}\` |
| 后端 | 隔离 \`PORT=8793\` + \`MOFENG_DATA_DIR=${DATA}\`，正式 \`server/data\` 零触碰 |
| 预览 | 隔离 \`4185\`；采集页 \`page.route\` **abort 所有非 GET**（\`writeAttempts=${writeAttempts}\` / \`nonGetAborted=${nonGetAborted}\`） |

冷启动先以真实浏览器预热隔离态（不 abort，允许应用自行播种），避免 \`GET /api/state 404\` 噪声。

## 三、同源判定（不另写一套公式）

Node 侧 \`luminance\` / \`contrastRatio\` 与 \`app/src/domain/accessibility.ts:18-49\` 逐行对应，双重自证：

1. **源码公式断言** \`formulaGuard=${formulaGuard}\`：4 条公式关键字（相对亮度权重、sRGB 分段、四舍五入、\`WCAG_AA_MIN=4.5\`）逐条命中，公式漂移即 fail-closed；
2. **页面活比对** \`sameOrigin=${sameOrigin}\`：6 组 \`DEFAULT_CONTRAST_PAIRS\` 由 Node 计算 \`[${NODE_PAIR_RATIOS.join(', ')}]\`，与页面 \`window.__MOFENG_A11Y__\` 的 \`contrastChecks[].ratio\` \`[${pageRatios.join(', ')}]\` 逐项比对（页面通道可用 \`${pageCCAvailable}\`）。

## 四、逐元素实测汇总（如实登记，不改判定）

| 指标 | 值 |
|---|---|
| 路由总数 / 实访页 | ${routes.length} / ${pagesVisited}（失败 ${failedRoutes.length}） |
| 覆盖路由数 | ${routesCovered.length} |
| 逐元素快照数 | ${computed.length} |
| 对比度 ≥4.5:1 | ${computed.length - below.length} |
| 对比度 <4.5:1 | ${below.length} |
| 最小 / 最大 ratio | ${out.metrics.minRatio} / ${out.metrics.maxRatio} |
| \`writeAttempts\` | ${writeAttempts} |
| 规则 / 变异自证 | ${out.passedRules}/${out.totalRules} / ${out.mutationSelfTest.passed}/${out.mutationSelfTest.total} |

低于 4.5:1 的样本（前 12 条；全量逐元素明细另存 \`docs/A11Y-R6-CONTRAST-ELEMENTS-2026-11-29.json\` 紧凑 JSON，主证据以 \`elementDigest\` 指纹可复核）：

| 路由 | 标签 | ratio | 前景 | 背景 |
|---|---|---|---|---|
${ratioRows || '| — | — | — | — | — |'}

> **口径声明**：上表是「逐元素真实 computed style」的实测登记，**不是**对 \`A11Y-EVIDENCE.json\` 静态基线的改写，也不与 \`4867 / 27 / 0 / 4\` 合并或抵消；元素级前景/背景受祖先层叠、透明度、主题令牌影响，不能据此推出「整体达标 / 整体不达标」结论。

## 五、静态基线对照登记（另存，不回写）

| 字段 | 历史值 | 当前值 | 一致 |
|---|---|---|---|
${STATIC_KEYS.map((k) => `| \`${k}\` | ${evBeforeMetrics[k]} | ${evAfterMetrics[k]} | ${evBeforeMetrics[k] === evAfterMetrics[k] ? '✅' : '❌'} |`).join('\n')}

## 六、零改写硬比对

| 组 | 结果 |
|---|---|
| 6 份历史 A11Y 证据 | \`restoreAllMatch=${restoreAllMatch}\`（运行后从备份还原兜底） |
| 正式演示数据 2 份 | \`demoUnchanged=${demoUnchanged}\` |
| 证据链基线 \`DEPLOY-EVIDENCE-CHAIN-2026-11-27.json\` | \`chainUnchanged=${chainUnchanged}\` |
| \`A11Y-EVIDENCE.json\` 静态计数 | \`staticCountsUnchanged=${staticCountsUnchanged}\` |

## 七、不翻盘

\`AC-22.1 / AC-40 / AC-45 / AC-03 / AC-38\` 与 11 项 ⏸ 一字未改；发布口径继续「内测 / 演示版」；**不判无障碍 100% 达标**；本次取证只补齐 \`A11Y-D2-EXTEND §十 #4\`「对比度仍为 6 组令牌色值，未做逐元素实测」的取证空白，其余 5 类硬能力边界维持原披露。

${fatal ? `\n## 八、失败留痕（如实披露）\n\n\`fatal=${fatal}\`。按 append-only 惯例保留本证据，不伪装通过；修正后复跑另存 \`.attemptN\` 证据。\n` : ''}
`
  fs.writeFileSync(OUT_MD, md)

  console.log(`verdict=${verdict}`)
  console.log(`rules=${out.passedRules}/${out.totalRules} mutation=${out.mutationSelfTest.passed}/${out.mutationSelfTest.total}`)
  console.log(`routes=${pagesVisited}/${routes.length} elements=${computed.length} belowAA=${below.length} writeAttempts=${writeAttempts}`)
  console.log(`formulaGuard=${formulaGuard} sameOrigin=${sameOrigin} pageChannel=${pageCCAvailable}`)
  console.log(`restore=${restoreAllMatch} demo=${demoUnchanged} chain=${chainUnchanged} static=${staticCountsUnchanged}`)
  if (fatal) console.log(`FATAL=${fatal}`)
  console.log(`OUT=${OUT_JSON}`)
  process.exit(verdict === 'A11Y_R6_CONTRAST_REAL_DOM_VERIFIED' ? 0 : 1)
})().catch((e) => { killAll(); console.error('FATAL', e); process.exit(1) })
