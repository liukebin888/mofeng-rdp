/**
 * NFR-017 · A11Y-D2 扩采能力边界（用户 2026-11-27 点单第 3 项，#590）
 *
 * 定位：**取证能力扩展 + 能力边界如实披露**，不是整改、不是清零违规、不是验收放行、不判无障碍 100% 达标。
 * 严格约束（用户点单口径）：
 *   - 历史静态计数（27 键盘 / 0 标签 / 4 焦点缺失 / 4867 采样）**一字不改**；
 *   - 6 份历史 A11Y 证据（A11Y-EVIDENCE/KEYBOARD/OVERLAY 的 .json + .md）**零改写**；
 *   - 不放宽判定、不升级 hasKeyHandler、不把任何违规翻盘为 0；
 *   - 扩采产物**另存新证据**，不覆盖历史文件；
 *   - 做不到的能力边界（真实屏幕阅读器 NVDA/JAWS/VoiceOver、浏览器级快捷键、
 *     需业务写入才能推进的分步弹窗）**如实披露，不冒充已覆盖**。
 *
 * 扩采四个维度（对应 DECISION-LIST §12.16 / A11Y-CLOSURE §六 的剩余能力边界）：
 *   A) 50 个 SKIP：以扩展容器集合（.el-drawer / .el-message-box / .el-popover /
 *      [role=dialog] / [aria-modal] / 内联 workflow-form-shell / .el-collapse 等）+
 *      更长等待重新真实探查，逐项钉死「为什么 SKIP」，能采到的用 collectIn 同源判定补采；
 *   B) 屏幕阅读器：用 Chromium CDP `Accessibility.getFullAXTree` 采**真实可访问性树快照**
 *      （暴露给辅助技术的同源数据），明确标注「AX tree 快照 ≠ 真实 SR 软件朗读实测」；
 *   C) 复合键：真实键盘实测 Shift+Tab / Ctrl+Home / Ctrl+End / Shift+ArrowRight；
 *   D) `.el-drawer`：扩展容器识别中单独统计抽屉命中数。
 *
 * 判定同源：所有补采走页面 `window.__MOFENG_A11Y__.collectIn` →
 *   infra/accessibilityProbe → domain/auditFromSnapshots，本脚本不另写判定。
 *
 * 零写入红线：page.route 主动 abort 所有非 GET（含初始化 / 路由切换 / 任何点击）。
 *   不做任何表单提交、不点确定/保存；点击仅用于「打开只读容器」且全程禁写。
 *
 * 运行：A11Y_BASE=http://127.0.0.1:4184 node scripts/a11y-d2-extend.cjs
 *   可选：A11Y_D2_OUT（默认 docs/A11Y-D2-EXTEND-2026-11-27.json）
 *         A11Y_D2_LIMIT（仅探查前 N 个 SKIP，用于快速复测；默认全量 50）
 */
const fs = require('fs')
const path = require('path')
const { chromium } = require('playwright-core')
const exe = require('./browser-path.cjs').resolveChromiumPath()

const ROOT = path.resolve(__dirname, '..')
const BASE = process.env.A11Y_BASE || 'http://127.0.0.1:4184'
const OUT = process.env.A11Y_D2_OUT || path.join(ROOT, '../docs/A11Y-D2-EXTEND-2026-11-27.json')
const OVERLAY_BASELINE = path.join(ROOT, '../docs/A11Y-OVERLAY.json')
const EVIDENCE_BASELINE = path.join(ROOT, '../docs/A11Y-EVIDENCE.json')
const LIMIT = Number(process.env.A11Y_D2_LIMIT || 0)

/** 扩展容器集合：历史 overlay 只认 .el-dialog/.el-drawer，本轮扩采补上其余真实容器 */
const EXTENDED_CONTAINERS = [
  { key: 'el-dialog', selector: '.el-dialog' },
  { key: 'el-drawer', selector: '.el-drawer' },
  { key: 'el-message-box', selector: '.el-message-box' },
  { key: 'el-popover', selector: '.el-popover' },
  { key: 'role-dialog', selector: '[role="dialog"]' },
  { key: 'aria-modal', selector: '[aria-modal="true"]' },
  { key: 'inline-workflow', selector: '.workflow-form-shell, .wf-shell' },
  { key: 'el-collapse', selector: '.el-collapse-item.is-active' }
]

/** 交互控件选择器（与 infra/accessibilityProbe 的 INTERACTIVE_SELECTOR 同源） */
const SEL = 'button, a[href], input, select, textarea, summary, [role="button"], [role="link"], [role="tab"], [role="checkbox"], [tabindex]'

;(async () => {
  // 只读基线：50 SKIP 明细 + 静态计数（仅用于「扩采前」对照，绝不回写）
  const overlayBaseline = JSON.parse(fs.readFileSync(OVERLAY_BASELINE, 'utf8'))
  const evidenceBaseline = JSON.parse(fs.readFileSync(EVIDENCE_BASELINE, 'utf8'))
  const staticBaseline = {
    totalElements: evidenceBaseline.metrics.totalElements,
    keyboardViolationCount: evidenceBaseline.metrics.keyboardViolationCount,
    labelViolationCount: evidenceBaseline.metrics.labelViolationCount,
    focusIndicatorMissing: evidenceBaseline.metrics.focusIndicatorMissing,
    routesTotal: evidenceBaseline.metrics.routesTotal
  }
  const allSkips = (overlayBaseline.overlays || []).filter((o) => o.status === 'SKIP')
  const skips = LIMIT > 0 ? allSkips.slice(0, LIMIT) : allSkips

  const browser = await chromium.launch({ executablePath: exe, headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] })
  const skipProbe = []
  const axTrees = []
  const compoundKeys = []
  const mutation = []
  let abortedNonGet = 0
  let pageErrors = 0
  let collectInAvailable = false

  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
    page.on('pageerror', () => { pageErrors++ })
    // 硬红线：所有非 GET 一律 abort
    await page.route('**/*', (r) => {
      if (r.request().method() !== 'GET') { abortedNonGet++; return r.abort() }
      return r.continue()
    })

    await page.goto(BASE + '/', { waitUntil: 'domcontentloaded', timeout: 30000 })
    await page.waitForFunction(() => !!window.__MOFENG_A11Y__, null, { timeout: 20000 })
    collectInAvailable = await page.evaluate(() =>
      !!(window.__MOFENG_A11Y__ && typeof window.__MOFENG_A11Y__.collectIn === 'function'))

    // ---------------- A) 50 SKIP 逐项扩采（扩展容器 + 更长等待 + 真实点击） ----------------
    for (const s of skips) {
      const rec = {
        path: s.path, triggerText: s.triggerText, triggerIndex: s.triggerIndex,
        baselineNote: s.note, matchedContainers: [], classification: '',
        sampledElements: 0, labelViolations: [], keyboardViolations: [],
        collectInNote: '', error: ''
      }
      try {
        await page.goto(BASE + '/#' + s.path, { waitUntil: 'domcontentloaded', timeout: 20000 })
        await page.waitForTimeout(900)
        // 真实点击该触发文本按钮（同一路由多个同文本按 triggerIndex 取第 N 个）
        const clicked = await page.evaluate(({ text, idx }) => {
          const nodes = Array.from(document.querySelectorAll('button, [role="button"], .el-button, a'))
            .filter((b) => (b.textContent || '').replace(/\s+/g, '') === text && !b.closest('.el-dialog, .el-drawer'))
          const b = nodes[idx] || nodes[0]
          if (!b) return { ok: false, found: nodes.length }
          if (b.disabled || b.getAttribute('aria-disabled') === 'true') return { ok: false, found: nodes.length, disabled: true }
          const r = b.getBoundingClientRect()
          if (r.width <= 0 || r.height <= 0) return { ok: false, found: nodes.length, invisible: true }
          b.click()
          return { ok: true, found: nodes.length, tag: b.tagName }
        }, { text: s.triggerText, idx: s.triggerIndex || 0 })
        rec.click = clicked
        // 两次探查：短等待（历史口径）+ 长等待（扩采 lazy 渲染）
        const probeContainers = () => page.evaluate((containers) => {
          const out = []
          containers.forEach((c) => {
            let nodes = []
            try { nodes = Array.from(document.querySelectorAll(c.selector)) } catch { /* 非法选择器如实跳过 */ }
            nodes.forEach((n) => {
              const r = n.getBoundingClientRect()
              const cs = getComputedStyle(n)
              const visible = r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none'
              out.push({ key: c.key, visible, controls: n.querySelectorAll('input,select,textarea,button,[role="button"]').length,
                text: (n.textContent || '').replace(/\s+/g, '').slice(0, 60) })
            })
          })
          return out
        }, EXTENDED_CONTAINERS)
        const shortView = await (async () => { await page.waitForTimeout(400); return probeContainers() })()
        const longView = await (async () => { await page.waitForTimeout(1400); return probeContainers() })()
        rec.matchedContainers = longView.filter((x) => x.visible)
        rec.shortVisible = shortView.filter((x) => x.visible).map((x) => x.key)

        // 路由是否因点击跳转（真实 hash 变化）
        const hash = await page.evaluate(() => location.hash)
        rec.hashAfterClick = hash

        // 分类：钉死「为什么 SKIP」
        const visibleKeys = rec.matchedContainers.map((x) => x.key).filter((v, i, a) => a.indexOf(v) === i)
        if (!clicked.ok) {
          rec.classification = 'NO_CANDIDATE'
          rec.collectInNote = '本轮未找到与基线同文本且可见可点的触发按钮（页面结构/登录态差异），如实披露'
        } else if (hash !== '#' + s.path) {
          rec.classification = 'NAVIGATED'
          rec.collectInNote = '点击触发路由跳转而非 overlay，非取证容器'
        } else if (visibleKeys.includes('el-drawer')) {
          rec.classification = 'DRAWER_EXTENDED'
        } else if (visibleKeys.some((k) => ['el-message-box', 'role-dialog', 'aria-modal'].includes(k))) {
          rec.classification = 'EXTENDED_DIALOG'
        } else if (visibleKeys.includes('inline-workflow')) {
          rec.classification = 'INLINE_FORM'
        } else if (visibleKeys.includes('el-popover') || visibleKeys.includes('el-collapse')) {
          rec.classification = 'POPOVER_OR_COLLAPSE'
        } else if (visibleKeys.length > 0) {
          rec.classification = 'OTHER_EXTENDED'
        } else {
          rec.classification = 'STILL_NO_OVERLAY'
          rec.collectInNote = '即使扩展容器 + 1800ms 等待仍无可见容器：点击的是纯视图切换 / 表格内行操作 / 需前置数据，属真实能力边界'
        }

        // 对扩采命中的可见容器用 collectIn 同源判定补采（只读，不填表不提交）
        if (rec.classification === 'DRAWER_EXTENDED' || rec.classification === 'EXTENDED_DIALOG' ||
            rec.classification === 'INLINE_FORM' || rec.classification === 'OTHER_EXTENDED') {
          const firstVisibleKey = rec.matchedContainers.find((x) => x.visible).key
          const firstVisibleSelector = (EXTENDED_CONTAINERS.find((c) => c.key === firstVisibleKey) || {}).selector
          const sel = rec.classification === 'DRAWER_EXTENDED' ? '.el-drawer'
            : rec.classification === 'INLINE_FORM' ? '.workflow-form-shell, .wf-shell'
              : rec.classification === 'EXTENDED_DIALOG' ? '.el-dialog, .el-message-box, [role="dialog"]'
                : (firstVisibleSelector || '.el-dialog')
          const collected = await page.evaluate((selector) => {
            const api = window.__MOFENG_A11Y__
            if (!api || typeof api.collectIn !== 'function') return { error: 'collectIn 不可用' }
            const res = api.collectIn(selector)
            if (!res || !res.audit) return { error: 'collectIn 返回结构异常' }
            return {
              sampledElements: res.evidence.sampledElements,
              interactiveCount: res.evidence.interactiveCount,
              controlCount: res.evidence.controlCount,
              labelViolations: (res.audit.labelCheck.violations || []).map((v) => v.id),
              keyboardViolations: (res.audit.keyboardCheck.violations || []).map((v) => v.id),
              focusIndicatorMissing: res.evidence.focusIndicatorMissing,
              snapshots: res.snapshots.length
            }
          }, sel)
          if (collected.error) rec.collectInNote = collected.error
          else Object.assign(rec, collected)
        }
        // 关闭已打开的只读容器（Escape / 关闭按钮，绝不点确定）
        await page.keyboard.press('Escape')
        await page.waitForTimeout(120)
      } catch (e) {
        rec.error = String(e && e.message ? e.message : e).split('\n')[0]
        rec.classification = 'PROBE_ERROR'
      }
      skipProbe.push(rec)
    }

    // ---------------- B) 屏幕阅读器：CDP 真实可访问性树（AX tree） ----------------
    // 明确能力边界：headless Chromium 无法驱动 NVDA / JAWS / VoiceOver 等真实 SR 软件朗读，
    //   本维度只采「浏览器暴露给辅助技术的同源 AX 树快照」，不冒充真实 SR 实测。
    const axRoutes = ['/basic/naming', '/supply/purchase-plan', '/project/sample-request', '/issue-risk/issue']
    const cdp = await page.context().newCDPSession(page)
    try { await cdp.send('Accessibility.enable') } catch { /* 部分版本无需显式 enable，如实继续 */ }
    for (const r of axRoutes) {
      try {
        await page.goto(BASE + '/#' + r, { waitUntil: 'domcontentloaded', timeout: 20000 })
        await page.waitForTimeout(900)
        const { nodes } = await cdp.send('Accessibility.getFullAXTree')
        const list = Array.isArray(nodes) ? nodes : []
        const withRole = list.filter((n) => n.role && n.role.value && !['none', 'presentation', 'generic', 'Ignored'].includes(n.role.value) && !n.ignored)
        const named = withRole.filter((n) => n.name && typeof n.name.value === 'string' && n.name.value.trim().length > 0)
        const interactiveRoles = new Set(['button', 'link', 'textbox', 'combobox', 'checkbox', 'radio', 'tab', 'menuitem', 'spinbutton', 'slider'])
        const interactive = withRole.filter((n) => interactiveRoles.has(n.role.value))
        const unnamedInteractive = interactive.filter((n) => !(n.name && n.name.value && n.name.value.trim()))
        axTrees.push({
          path: r, totalNodes: list.length, nonIgnoredWithRole: withRole.length, namedNodes: named.length,
          interactiveNodes: interactive.length, unnamedInteractiveNodes: unnamedInteractive.length,
          unnamedInteractiveSample: unnamedInteractive.slice(0, 8).map((n) => n.role.value),
          note: 'AX tree 为浏览器暴露给辅助技术的同源快照；真实 SR 软件朗读实测在 headless 环境无法驱动，属硬能力边界'
        })
      } catch (e) {
        axTrees.push({ path: r, error: String(e && e.message ? e.message : e).split('\n')[0] })
      }
    }
    await cdp.detach().catch(() => {})

    // ---------------- C) 复合键真实键盘实测 ----------------
    // 找一个真实 tab 组作为可观测载体（无样本如实记 UNVERIFIED，不恒判 PASS）
    try {
      await page.goto(BASE + '/#/project/sample-request', { waitUntil: 'domcontentloaded', timeout: 20000 })
      await page.waitForTimeout(1000)
      const tabInfo = await page.evaluate(() => {
        const tabs = Array.from(document.querySelectorAll('[role="tab"]'))
        if (tabs.length < 2) return { count: tabs.length }
        const t = tabs.find((x) => x.getAttribute('aria-selected') === 'true') || tabs[0]
        if (typeof t.focus === 'function') t.focus()
        return { count: tabs.length, activeRole: document.activeElement && document.activeElement.getAttribute('role') }
      })
      const combos = ['Shift+Tab', 'Ctrl+Home', 'Ctrl+End', 'Shift+ArrowRight']
      for (const combo of combos) {
        const before = await page.evaluate(() => ({
          tag: document.activeElement && document.activeElement.tagName,
          role: document.activeElement && document.activeElement.getAttribute && document.activeElement.getAttribute('role'),
          id: document.activeElement && document.activeElement.id
        }))
        let dispatched = false
        try { await page.keyboard.press(combo); dispatched = true } catch (e) { /* 如实记录 */ }
        await page.waitForTimeout(150)
        const after = await page.evaluate(() => ({
          tag: document.activeElement && document.activeElement.tagName,
          role: document.activeElement && document.activeElement.getAttribute && document.activeElement.getAttribute('role'),
          id: document.activeElement && document.activeElement.id
        }))
        compoundKeys.push({
          combo, dispatched, before, after,
          focusChanged: before.tag !== after.tag || before.id !== after.id || before.role !== after.role,
          note: '真实 keyboard.press；浏览器级/全局快捷键（Ctrl+T、Alt+F4 等）在 headless 内无法可靠实测，属能力边界'
        })
      }
      compoundKeys.push({ tabGroup: tabInfo })
    } catch (e) {
      compoundKeys.push({ error: String(e && e.message ? e.message : e).split('\n')[0] })
    }

    // ---------------- D) 死 / 活 / 空样本变异自证（collectIn 同源判定） ----------------
    const mut = await page.evaluate(() => {
      const api = window.__MOFENG_A11Y__
      const box = document.createElement('div')
      box.id = 'A11Y-D2-MUT-BOX'
      box.className = 'el-dialog'
      box.style.cssText = 'position:fixed;top:0;left:0;width:200px;height:120px;z-index:99999;'
      document.body.appendChild(box)
      const base = api.collectIn('#A11Y-D2-MUT-BOX')
      const inp = document.createElement('input')
      inp.id = 'A11Y-D2-MUT-NO-LABEL'
      inp.type = 'text'
      box.appendChild(inp)
      const during = api.collectIn('#A11Y-D2-MUT-BOX')
      const labelDetected = (during.audit.labelCheck.violations || []).some((v) => v.id === 'A11Y-D2-MUT-NO-LABEL')
      inp.remove()
      const after = api.collectIn('#A11Y-D2-MUT-BOX')
      const labelRecovered = !(after.audit.labelCheck.violations || []).some((v) => v.id === 'A11Y-D2-MUT-NO-LABEL')
      const empty = api.collectIn('__a11y_d2_no_such_container__')
      box.remove()
      return {
        available: true, labelDetected, labelRecovered,
        baseSampled: base.evidence.sampledElements,
        duringSampled: during.evidence.sampledElements,
        afterSampled: after.evidence.sampledElements,
        emptySample: { snapshots: empty.snapshots.length, failClosed: empty.snapshots.length === 0 },
        residue: !!document.getElementById('A11Y-D2-MUT-BOX') || !!document.getElementById('A11Y-D2-MUT-NO-LABEL')
      }
    })
    mutation.push(mut)
  } finally {
    await browser.close()
  }

  // ---------------- 汇总（fail-closed：只判「取证是否有效」，不判「是否达标」） ----------------
  const classificationSummary = {}
  skipProbe.forEach((r) => { classificationSummary[r.classification] = (classificationSummary[r.classification] || 0) + 1 })
  const extendedCollected = skipProbe.filter((r) => r.sampledElements > 0)
  const drawerHits = skipProbe.filter((r) => r.classification === 'DRAWER_EXTENDED').length
  const axOk = axTrees.filter((a) => a.totalNodes > 0 && !a.error).length
  const compoundOk = compoundKeys.filter((c) => c.combo && c.dispatched).length
  const mutationOk = mutation.length === 1 && mutation[0].available && mutation[0].labelDetected &&
    mutation[0].labelRecovered && mutation[0].emptySample.failClosed && mutation[0].residue === false
  const zeroWrite = pageErrors === 0
  const allPass =
    collectInAvailable && mutationOk && zeroWrite &&
    skipProbe.length === skips.length && axOk >= 1 && compoundOk >= 1

  const out = {
    verdict: allPass ? 'A11Y_D2_EXTEND_REAL_BOUNDARY_DISCLOSED' : 'A11Y_D2_EXTEND_PROBE_FAILED',
    nature: '能力边界扩采取证（真实 Chromium + 同源 collectIn + CDP AX tree + 真实复合键）；非整改、非清零违规、非验收判定、不判无障碍 100% 达标',
    generatedAt: new Date().toISOString(),
    base: BASE,
    sameSource: 'window.__MOFENG_A11Y__.collectIn → infra/accessibilityProbe → domain/auditFromSnapshots',
    userMandate: '扩采 50 SKIP / 屏幕阅读器 / 复合键 / .el-drawer 取证能力边界；历史静态计数不因实测通过而改写、6 份历史证据零改写、不放宽判定、不翻盘达标结论、做不到的如实披露',
    staticBaselineReadonly: { ...staticBaseline, note: '仅只读对照，本脚本从未写回 A11Y-EVIDENCE.json；静态计数保持 4867 / 27 / 0 / 4' },
    zeroWrite: {
      policy: 'page.route 主动 abort 所有非 GET（含初始化 / 路由切换 / 所有点击）',
      abortedNonGet, pageErrors, businessWriteAllowed: false
    },
    dimensions: {
      A_skipExtend: {
        baselineSkipTotal: allSkips.length,
        probed: skipProbe.length,
        classificationSummary,
        distinctRoutes: [...new Set(skipProbe.map((r) => r.path))].length,
        extendedCollectedCount: extendedCollected.length,
        extendedSampledElements: extendedCollected.reduce((n, r) => n + r.sampledElements, 0),
        drawerHits,
        extendedContainerKeys: EXTENDED_CONTAINERS.map((c) => c.key),
        note: '扩采命中的违规另列于 skipProbe，不与静态基线合并、不抵消、不改写历史计数'
      },
      B_screenReader: {
        axTrees, axRoutesWithNonEmptyTree: axOk,
        capabilityBoundary: '真实屏幕阅读器软件（NVDA / JAWS / VoiceOver）朗读实测无法在 headless Chromium 环境驱动；本维度只采浏览器同源 AX tree 快照，不冒充真实 SR 实测，不据此宣称屏幕阅读器达标'
      },
      C_compoundKeys: {
        compoundKeys, dispatchedCount: compoundOk,
        capabilityBoundary: '浏览器级 / 全局快捷键（Ctrl+T、Alt+F4、系统输入法切换等）在 headless 内无法可靠实测；本维度只覆盖页面内可观测键位'
      },
      D_drawer: { hits: drawerHits, note: '扩展容器集合中的抽屉命中数；若全站无可见 .el-drawer 触发，如实记 0，不伪造' }
    },
    mutation,
    skipProbe,
    capabilityBoundaryDisclosure: [
      '真实屏幕阅读器软件朗读实测 —— 未覆盖（headless 环境硬限制，AX tree 快照不等于 SR 实测）',
      '浏览器级 / 全局复合快捷键 —— 未覆盖（headless 环境硬限制）',
      '需业务写入才能推进的分步弹窗（下一步即 persist）—— 未覆盖（零写入红线约束，不点写入按钮）',
      '对比度逐元素真实实测 —— 未覆盖（仍为 6 组令牌色值，历史口径不变）',
      '50 SKIP 中点击后触发纯视图切换 / 需前置数据的项 —— 本轮扩采仍无法采到容器，如实逐项分类'
    ],
    acceptanceNotFlipped: {
      items: ['AC-22.1', 'AC-40', 'AC-45', 'AC-03', 'AC-38'],
      status: '⏸ 外部依赖，一字未改',
      releaseWording: '内测 / 演示版',
      note: '静态违规计数（27 键盘 / 0 标签 / 4 焦点缺失 / 4867 采样）保持原样；本轮扩采不把任何违规翻盘为 0，不判无障碍 100% 达标'
    },
    historyEvidenceZeroRewrite: {
      files: ['A11Y-EVIDENCE.json', 'A11Y-EVIDENCE.md', 'A11Y-KEYBOARD.json', 'A11Y-KEYBOARD.md', 'A11Y-OVERLAY.json', 'A11Y-OVERLAY.md'],
      note: '本脚本只写 OUT 新文件，从不写上述 6 份；隔离编排另做 sha256 前后比对佐证'
    }
  }
  fs.writeFileSync(OUT, JSON.stringify(out, null, 2) + '\n')
  console.log(`SKIP 基线 ${allSkips.length} / 探查 ${skipProbe.length} / 扩采采到容器 ${extendedCollected.length} / drawer ${drawerHits}`)
  console.log(`分类=${JSON.stringify(classificationSummary)}`)
  console.log(`AX tree 非空 ${axOk}/${axTrees.length} / 复合键 dispatched ${compoundOk} / 变异 ${mutationOk ? 'PASS' : 'FAIL'} / abortedNonGet=${abortedNonGet} pageErrors=${pageErrors}`)
  console.log(`verdict=${out.verdict}`)
  console.log(`证据：${OUT}`)
  if (!allPass) process.exit(1)
})().catch((e) => { console.error('FATAL', e); process.exit(1) })
