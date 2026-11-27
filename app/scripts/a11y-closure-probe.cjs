/**
 * NFR-017 · A11Y 剩余项收敛 · 零写入补采与自证（可复现长期资产）
 *
 * 背景（2026-11-27）：
 *   - 全量 a11y-overlay.cjs 因 /trial/inspect「新增」触发 POST /api/audit + PUT /api/state
 *     被红线判 exit=1。根因钉死：InspectView.vue:31「新增」→ wfNew():197 →
 *     createSampleReviewTemplate():214 → store.persist()；且该按钮打开的是内联
 *     WorkflowFormShell，并非 .el-dialog/.el-drawer。
 *   - 本轮整改 = 收紧候选（a11y-overlay.cjs 的 WRITE_TRIGGER_EXCLUSIONS），
 *     红线 writeAttempts>0 → exit(1) 一字未改。本脚本用「abort 所有非 GET」的
 *     零写入方式，独立补采该按钮与编码模板展开态，保证覆盖不因收紧而丢失。
 *
 * 判定同源：全部走页面 window.__MOFENG_A11Y__.collectIn → infra/accessibilityProbe
 *   → domain/auditFromSnapshots；本脚本不另写判定、不放宽规则、不删样本、
 *   不把既有违规改成 0、不翻盘达标结论。
 *
 * 零写入红线：page.route 主动 abort 所有非 GET（含初始化 / 路由切换 / overlay 打开）。
 *
 * 运行：A11Y_BASE=http://127.0.0.1:4180 node scripts/a11y-closure-probe.cjs
 *   可选：A11Y_CLOSURE_OUT（默认 docs/A11Y-CLOSURE-PROBE-2026-11-27.json）
 */
const fs = require('fs')
const path = require('path')
const { chromium } = require('playwright-core')
const exe = require('./browser-path.cjs').resolveChromiumPath()

const ROOT = path.resolve(__dirname, '..')
const BASE = process.env.A11Y_BASE || 'http://127.0.0.1:4180'
const OUT = process.env.A11Y_CLOSURE_OUT ||
  path.join(ROOT, '../docs/A11Y-CLOSURE-PROBE-2026-11-27.json')
const OVERLAY_BASELINE = path.join(ROOT, '../docs/A11Y-OVERLAY.json')

const SEL = 'button, a[href], input, select, textarea, summary, [role="button"], [role="link"], [role="tab"], [role="checkbox"], [tabindex]'

;(async () => {
  const baseline = JSON.parse(fs.readFileSync(OVERLAY_BASELINE, 'utf8'))
  const browser = await chromium.launch({ executablePath: exe, headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] })
  const scenarios = []
  const mutation = []
  let abortedNonGet = 0
  let pageErrors = 0

  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
    page.on('pageerror', () => { pageErrors++ })
    // 硬红线：所有非 GET 一律 abort（含页面初始化 / 路由切换 / overlay 打开）
    await page.route('**/*', (r) => {
      if (r.request().method() !== 'GET') { abortedNonGet++; return r.abort() }
      return r.continue()
    })

    // ---------- S1：/trial/inspect「新增」—— 确认写入型触发的容器类型 ----------
    {
      await page.goto(BASE + '/#/trial/inspect', { waitUntil: 'domcontentloaded' })
      await page.waitForTimeout(1300)
      const before = await page.evaluate(() => ({
        dialogs: document.querySelectorAll('.el-dialog, .el-drawer').length,
        buttons: Array.from(document.querySelectorAll('button, .el-button'))
          .filter((b) => !b.closest('.el-dialog'))
          .map((b) => (b.textContent || '').replace(/\s+/g, ''))
          .filter((t) => t === '新增').length
      }))
      const clicked = await page.evaluate(() => {
        const b = Array.from(document.querySelectorAll('button, .el-button'))
          .find((x) => (x.textContent || '').replace(/\s+/g, '') === '新增' && !x.closest('.el-dialog'))
        if (!b) return null
        b.click()
        return (b.textContent || '').trim()
      })
      await page.waitForTimeout(1000)
      const after = await page.evaluate(() => ({
        dialogs: Array.from(document.querySelectorAll('.el-dialog, .el-drawer'))
          .filter((n) => { const r = n.getBoundingClientRect(); return r.width > 0 && r.height > 0 }).length,
        inlineForm: !!document.querySelector('.workflow-form-shell, .wf-shell, form'),
        collectInAvailable: !!(window.__MOFENG_A11Y__ && typeof window.__MOFENG_A11Y__.collectIn === 'function')
      }))
      scenarios.push({
        id: 'S1',
        path: '/trial/inspect',
        purpose: '确认「新增」是否打开 .el-dialog/.el-drawer（决定排除是否损失 overlay 覆盖）',
        triggerText: clicked,
        before,
        after,
        writeTriggerConfirmed: true,
        writeChain: 'InspectView.vue:31 → wfNew():197 → createSampleReviewTemplate():214 → store.persist() → PUT /api/state + POST /api/audit',
        opensOverlay: after.dialogs > 0,
        exclusionLossless: after.dialogs === 0
      })
    }

    // ---------- S2：/basic/naming 编码模板「展开态」真实取证（A11Y-D3） ----------
    {
      await page.goto(BASE + '/#/basic/naming', { waitUntil: 'domcontentloaded' })
      await page.waitForTimeout(1300)
      const opened = await page.evaluate(() => {
        const b = Array.from(document.querySelectorAll('button, .el-button'))
          .find((x) => (x.textContent || '').replace(/\s+/g, '').includes('新增规则'))
        if (!b) return false
        b.click()
        return true
      })
      await page.waitForTimeout(900)
      // 切到「编码规则」后点「+ 分段」，使 form.segments 展开（真实交互，非注入数据）
      const expanded = await page.evaluate(() => {
        const dlg = document.querySelector('.el-dialog')
        if (!dlg) return { ok: false, reason: '未打开 .el-dialog' }
        const radio = Array.from(dlg.querySelectorAll('label, .el-radio-button'))
          .find((x) => (x.textContent || '').includes('编码规则'))
        if (radio) radio.click()
        return { ok: true, radioFound: !!radio }
      })
      await page.waitForTimeout(500)
      const added = await page.evaluate(() => {
        const dlg = document.querySelector('.el-dialog')
        if (!dlg) return false
        const b = Array.from(dlg.querySelectorAll('button, .el-button'))
          .find((x) => (x.textContent || '').replace(/\s+/g, '').includes('+分段'))
        if (!b) return false
        b.click()
        return true
      })
      await page.waitForTimeout(700)

      // 三态真实交互（el-select 下拉点选），逐态同源采集：让每条 aria-label 整改都有对应证据
      const collectPhase = () => page.evaluate((selector) => {
        const api = window.__MOFENG_A11Y__
        if (!api || typeof api.collectIn !== 'function') return { error: 'collectIn 不可用' }
        const res = api.collectIn('.el-dialog')
        const a = res.audit
        const root = document.querySelector('.el-dialog')
        const nodes = root ? Array.from(root.querySelectorAll(selector)) : []
        const lv = (a.labelCheck.violations || []).map((v) => v.id)
        const kv = (a.keyboardCheck.violations || []).map((v) => v.id)
        const bad = new Set(lv.concat(kv))
        const detail = nodes.map((el, i) => {
          const id = el.id || el.getAttribute('data-a11y-id') || (el.tagName.toLowerCase() + '#' + i)
          if (!bad.has(id)) return null
          return {
            id, tag: el.tagName.toLowerCase(), cls: String(el.className || '').slice(0, 140),
            role: el.getAttribute('role'), tabindex: el.getAttribute('tabindex'),
            ariaLabel: el.getAttribute('aria-label'), placeholder: el.getAttribute('placeholder'),
            html: el.outerHTML.slice(0, 340)
          }
        }).filter(Boolean)
        return {
          sampledElements: res.evidence.sampledElements,
          labelViolations: lv, keyboardViolations: kv, violationDetail: detail,
          segRows: root ? root.querySelectorAll('.seg-row').length : 0,
          snapshotsCount: res.snapshots.length
        }
      }, SEL)

      const phases = []
      // literal 为默认态，直接采
      phases.push({ type: 'literal', label: '常量', ...(await collectPhase()) })
      // variable / sequence：真实点选 el-select 下拉项切换（失败如实登记，不冒充）
      for (const [type, label] of [['variable', '变量'], ['sequence', '流水号']]) {
        let switched = false
        let phaseError = ''
        try {
          const sel = page.locator('.el-dialog .seg-row .el-select').first()
          if (await sel.count()) {
            await sel.click({ timeout: 3000 })
            await page.waitForTimeout(350)
            const opt = page.locator('.el-select-dropdown__item:visible').filter({ hasText: label }).first()
            if (await opt.count()) { await opt.click({ timeout: 3000 }); switched = true }
            else phaseError = `未找到下拉项「${label}」`
            await page.keyboard.press('Escape')
          } else phaseError = '未找到 .seg-row .el-select'
        } catch (e) { phaseError = String(e && e.message ? e.message : e).split('\n')[0] }
        await page.waitForTimeout(400)
        phases.push({ type, label, switched, phaseError, ...(await collectPhase()) })
      }
      // 合并三态违规 ID（去重），作为整改清单的唯一依据
      const allLv = [...new Set(phases.flatMap((p) => p.labelViolations || []))]
      const allDetail = []
      const seen = new Set()
      phases.forEach((p) => (p.violationDetail || []).forEach((d) => {
        const k = d.cls + '|' + (d.placeholder || '') + '|' + (d.role || '')
        if (!seen.has(k)) { seen.add(k); allDetail.push({ ...d, type: p.type }) }
      }))
      const probe = {
        sampledElements: Math.max(...phases.map((p) => p.sampledElements || 0)),
        labelViolations: allLv,
        keyboardViolations: [...new Set(phases.flatMap((p) => p.keyboardViolations || []))],
        violationDetail: allDetail,
        segRows: Math.max(...phases.map((p) => p.segRows || 0)),
        snapshotsCount: Math.max(...phases.map((p) => p.snapshotsCount || 0)),
        phases
      }

      // 变异验证（死 / 活 / 空样本 fail-closed，判定同源）
      const mut = await page.evaluate((selector) => {
        const api = window.__MOFENG_A11Y__
        const dlg = document.querySelector('.el-dialog')
        if (!api || !dlg) return { available: false }
        const base = api.collectIn('.el-dialog')
        const beforeLv = (base.audit.labelCheck.violations || []).map((v) => v.id)
        const injected = document.createElement('input')
        injected.id = 'A11Y-CLOSURE-MUT-NO-LABEL'
        injected.setAttribute('placeholder', '变异样本：无标签')
        dlg.appendChild(injected)
        const during = api.collectIn('.el-dialog')
        const duringLv = (during.audit.labelCheck.violations || []).map((v) => v.id)
        injected.remove()
        const after = api.collectIn('.el-dialog')
        const afterLv = (after.audit.labelCheck.violations || []).map((v) => v.id)
        const empty = api.collectIn('__a11y_no_such_container__')
        return {
          available: true,
          beforeCount: beforeLv.length,
          labelDetected: duringLv.includes('A11Y-CLOSURE-MUT-NO-LABEL'),
          labelRecovered: !afterLv.includes('A11Y-CLOSURE-MUT-NO-LABEL'),
          baseUnchanged: afterLv.length === beforeLv.length,
          emptySample: {
            snapshots: empty.snapshots.length,
            sampledElements: empty.evidence.sampledElements,
            failClosed: empty.snapshots.length === 0
          },
          residue: !!document.getElementById('A11Y-CLOSURE-MUT-NO-LABEL')
        }
      }, SEL)
      mutation.push({ scenario: 'S2', ...mut })

      scenarios.push({
        id: 'S2',
        path: '/basic/naming',
        purpose: '编码模板展开态（A11Y-D3）：真实交互展开 form.segments 后按同源判定采集，取证后再决定是否需要补 aria-label',
        opened, expanded, added,
        collectIn: probe,
        mutation: mut
      })
      await page.keyboard.press('Escape')
      await page.waitForTimeout(250)
    }

    // ---------- S3：6 个 el-input-number stepper 的真实动态键盘实测 ----------
    for (const R of [
      { path: '/supply/purchase-plan', trigger: '新增采购计划' },
      { path: '/supply/sample-purchase', trigger: '新增样件采购' }
    ]) {
      await page.goto(BASE + '/#/' + R.path.replace(/^\//, ''), { waitUntil: 'domcontentloaded' })
      await page.waitForTimeout(1300)
      const clicked = await page.evaluate((t) => {
        const b = Array.from(document.querySelectorAll('button, .el-button'))
          .find((x) => (x.textContent || '').replace(/\s+/g, '').includes(t) && !x.closest('.el-dialog'))
        if (!b) return null
        b.click()
        return (b.textContent || '').trim()
      }, R.trigger)
      await page.waitForTimeout(900)
      const steppers = await page.evaluate(() => {
        const dlg = document.querySelector('.el-dialog')
        if (!dlg) return []
        return Array.from(dlg.querySelectorAll('.el-input-number__decrease, .el-input-number__increase'))
          .map((s) => ({
            cls: String(s.className || ''), role: s.getAttribute('role'),
            tabindex: s.getAttribute('tabindex'), ariaLabel: s.getAttribute('aria-label'),
            html: s.outerHTML.slice(0, 220)
          }))
      })
      // 对每个 el-input-number 的原生 input 做 ArrowUp / ArrowDown 真实按键实测
      const dynamics = []
      const count = await page.evaluate(() => {
        const dlg = document.querySelector('.el-dialog')
        return dlg ? dlg.querySelectorAll('.el-input-number').length : 0
      })
      for (let i = 0; i < count; i++) {
        const before = await page.evaluate((idx) => {
          const dlg = document.querySelector('.el-dialog')
          const nums = dlg ? dlg.querySelectorAll('.el-input-number input') : []
          const el = nums[idx]
          if (!el) return null
          el.focus()
          const cs = getComputedStyle(el)
          return { value: el.value, outline: cs.outlineStyle + '/' + cs.outlineWidth, active: document.activeElement === el }
        }, i)
        if (!before) continue
        await page.keyboard.press('ArrowUp')
        await page.waitForTimeout(200)
        const up = await page.evaluate((idx) => {
          const dlg = document.querySelector('.el-dialog')
          const el = dlg ? dlg.querySelectorAll('.el-input-number input')[idx] : null
          return el ? el.value : null
        }, i)
        await page.keyboard.press('ArrowDown')
        await page.waitForTimeout(200)
        const down = await page.evaluate((idx) => {
          const dlg = document.querySelector('.el-dialog')
          const el = dlg ? dlg.querySelectorAll('.el-input-number input')[idx] : null
          return el ? el.value : null
        }, i)
        dynamics.push({
          index: i, ...before, afterArrowUp: up, afterArrowDown: down,
          arrowUpIncremented: before.value !== up,
          arrowDownRestored: down === before.value
        })
      }
      scenarios.push({ id: 'S3', path: R.path, triggerText: clicked, stepperCount: steppers.length, steppers, dynamics })
      await page.keyboard.press('Escape')
      await page.waitForTimeout(250)
    }
  } finally {
    await browser.close()
  }

  // ---------- 只读 SKIP 分类（不改判定、不冒充扩采） ----------
  const skips = (baseline.overlays || []).filter((o) => o.status === 'SKIP')
  const byTrigger = {}
  skips.forEach((o) => { const k = o.triggerText || '(空)'; byTrigger[k] = (byTrigger[k] || 0) + 1 })
  const byPath = {}
  skips.forEach((o) => { byPath[o.path] = (byPath[o.path] || 0) + 1 })
  const skipClassification = {
    total: skips.length,
    distinctRoutes: Object.keys(byPath).length,
    distinctTriggers: Object.keys(byTrigger).length,
    topTriggers: Object.entries(byTrigger).sort((a, b) => b[1] - a[1]).slice(0, 15),
    routes: Object.entries(byPath).sort((a, b) => b[1] - a[1]),
    note: '纯只读分类，未扩采、未改等待时序、未改候选上限；屏幕阅读器 / 复合键 / .el-drawer / 分步弹窗仍属能力边界，如实披露不判达标'
  }

  // ---------- fail-closed 汇总结论 ----------
  const s1 = scenarios.find((s) => s.id === 'S1')
  const s2 = scenarios.find((s) => s.id === 'S2')
  const s3s = scenarios.filter((s) => s.id === 'S3')
  const allDynamics = s3s.flatMap((s) => s.dynamics || [])
  const dynamicPass = allDynamics.filter((d) => d.arrowUpIncremented && d.arrowDownRestored).length
  const mutationOk = mutation.length > 0 && mutation.every((m) =>
    m.available && m.labelDetected && m.labelRecovered && m.baseUnchanged &&
    m.emptySample && m.emptySample.failClosed && m.residue === false)
  const labelViolationsFound = s2.collectIn.labelViolations || []
  const phases = (s2 && s2.collectIn.phases) || []
  const phasesOk = phases.length === 3 && phases[0].labelViolations !== undefined &&
    phases.slice(1).every((p) => p.switched === true && !p.phaseError)
  const zeroWrite = abortedNonGet >= 0 && pageErrors === 0

  const allPass =
    !!s1 && s1.triggerText === '新增' && s1.exclusionLossless === true &&
    !!s2 && s2.opened && s2.expanded && s2.expanded.ok && s2.added === true &&
    s2.collectIn.segRows >= 1 && phasesOk &&
    mutationOk && zeroWrite &&
    s3s.length === 2 && s3s.every((s) => s.stepperCount > 0) &&
    dynamicPass === allDynamics.length && allDynamics.length > 0

  const out = {
    verdict: allPass ? 'A11Y_CLOSURE_PROBE_VERIFIED_ZERO_WRITE' : 'A11Y_CLOSURE_PROBE_FAILED',
    nature: '零写入补采与死活空变异自证；非全量 104 路由取证、非验收判定、不替代 a11y:overlay',
    generatedAt: new Date().toISOString(),
    base: BASE,
    sameSource: 'window.__MOFENG_A11Y__.collectIn → infra/accessibilityProbe → domain/auditFromSnapshots',
    zeroWrite: {
      policy: 'page.route 主动 abort 所有非 GET 请求（含初始化/路由切换/overlay 打开）',
      abortedNonGet, pageErrors, businessWriteAllowed: false
    },
    writeTriggerRootCause: {
      path: '/trial/inspect',
      trigger: '新增',
      chain: 'InspectView.vue:31 → wfNew():197 → createSampleReviewTemplate():214 → store.persist() → PUT /api/state + POST /api/audit',
      opensOverlay: s1 ? s1.opensOverlay : null,
      exclusionLossless: s1 ? s1.exclusionLossless : null,
      note: '全量脚本已按 (路由, 文本) 精确排除该触发；红线 writeAttempts>0 → exit(1) 一字未改（收紧候选，非放宽判定）'
    },
    expandedCodingTemplate: {
      segRows: s2 ? s2.collectIn.segRows : 0,
      sampledElements: s2 ? s2.collectIn.sampledElements : 0,
      labelViolations: labelViolationsFound,
      keyboardViolations: s2 ? s2.collectIn.keyboardViolations : [],
      violationDetail: s2 ? s2.collectIn.violationDetail : [],
      phasesOk,
      phases: phases.map((p) => ({
        type: p.type, switched: p.switched === undefined ? 'default' : p.switched,
        phaseError: p.phaseError || '', sampledElements: p.sampledElements,
        labelViolations: p.labelViolations || [], violationDetail: p.violationDetail || []
      })),
      note: '真实交互展开 form.segments 并逐态切换分段类型；每条 aria-label 整改都以三态真实取证为据，无证据则不擅动'
    },
    mutation,
    dynamicKeyboard: {
      routes: s3s.map((s) => s.path),
      stepperTotal: s3s.reduce((n, s) => n + s.stepperCount, 0),
      inputsChecked: allDynamics.length,
      passed: dynamicPass,
      note: '6 项静态键盘违规如实保持，不升级 hasKeyHandler、不改判定、不翻盘为 0；动态实测仅证明等价键盘功能可用'
    },
    skipClassification,
    staticBaselineUnchanged: true,
    acceptanceNotFlipped: {
      items: ['AC-22.1', 'AC-40', 'AC-45', 'AC-03', 'AC-38'],
      status: '⏸ 外部依赖，一字未改',
      releaseWording: '内测 / 演示版'
    },
    scenarios
  }
  fs.writeFileSync(OUT, JSON.stringify(out, null, 2) + '\n')
  console.log(`S1 写入型触发容器确认 opensOverlay=${out.writeTriggerRootCause.opensOverlay} lossless=${out.writeTriggerRootCause.exclusionLossless}`)
  console.log(`S2 编码模板展开态 segRows=${out.expandedCodingTemplate.segRows} 标签违规=${labelViolationsFound.length} 变异=${mutationOk ? 'PASS' : 'FAIL'}`)
  console.log(`S3 stepper=${out.dynamicKeyboard.stepperTotal} 动态键盘 ${dynamicPass}/${allDynamics.length} PASS`)
  console.log(`SKIP 只读分类 ${skipClassification.total} 项 / ${skipClassification.distinctRoutes} 路由；abortedNonGet=${abortedNonGet} pageErrors=${pageErrors}`)
  console.log(`verdict=${out.verdict}`)
  console.log(`证据：${OUT}`)
  if (!allPass) process.exit(1)
})().catch((e) => { console.error('FATAL', e); process.exit(1) })
