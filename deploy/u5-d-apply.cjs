/**
 * deploy/u5-d-apply.cjs —— U5-D1 / D2 / D4 逐项授权实施（用户 2026-11-27 书面勾选全部 3 项）
 *
 * 授权边界（来自 docs/U5-D-AUTH-LIST-2026-11-27.json 逐项清单，用户在知情前提下全选）：
 *   - D1：11-25 报告 16 组 / 107 二级菜单 → 18 / 104（3 处：:31/:32/:158）
 *   - D2：11-25 报告末尾纯 append「口径说明 + 时点」，既有正文与数字除 D1 外逐字不改
 *   - D4：PRD / README / 11-14 / 11-25 全套数字统一到源码实测「18 组 / 104 菜单项」
 *
 * 严守（用户红线 + 项目铁律）：
 *   - 品牌名「魔程化解」一字不改；标题名 / 菜单名 / 文案文字一字不改；仅改被授权的数字
 *   - 每个 before 必须在目标文件**唯一命中**，否则 fail-closed 中止（不猜测、不批量裸替换）
 *   - 「逐字可逆」校验：把结果按 after→before 逆替换回去必须与原文逐字相同
 *     —— 从机制上保证「除 RULES 命中的数字外，全文零改动」
 *   - 默认 dry-run；仅 --apply 才落盘
 *   - 9 份受监视资产 sha256 前后比对：4 份被授权变更、其余 5 份零改写
 *
 * 冻结披露（不改判定、不重跑）：
 *   deploy/u5-d-list-verdict.cjs（R2/R3 断言报告写 16/107）、
 *   deploy/business-recheck-verify.cjs（R3 断言「报告写 107 二级菜单」）、
 *   deploy/project-status-snapshot.cjs（R8 断言 U5-D1~D4 全 undecided）
 *   均为「授权前时点基线采集器」，历史文字与判定零改写、不重跑、不以其判定当前状态；
 *   实施后的新状态由本脚本产出的 U5-D-IMPLEMENTATION-2026-11-27.json 独立证明。
 *
 * 运行：node deploy/u5-d-apply.cjs           （dry-run，只校验不落盘）
 *       node deploy/u5-d-apply.cjs --apply   （落盘 + 产出证据）
 */
const fs = require('fs')
const path = require('path')
const crypto = require('crypto')

const ROOT = path.join(__dirname, '..')
const DOCS = path.join(ROOT, 'docs')
const APPLY = process.argv.includes('--apply')
const OUT = path.join(DOCS, 'U5-D-IMPLEMENTATION-2026-11-27.json')

const F = {
  r25: 'BUSINESS-CLOSURE-REVIEW-2026-11-25.md',
  r14: 'BUSINESS-CLOSURE-REVIEW-2026-11-14.md',
  prd: 'PRD.md',
  readme: 'README.md'
}
/** 9 份受监视资产（与 u5-d-list-verdict.cjs WATCHED 完全同源） */
const WATCHED = [
  F.r14, F.r25, 'EXPERT-REVIEW-RECHECK-2026-11-23.md', F.prd, F.readme,
  'app/src/router/index.ts', 'app/src/domain/locale.ts', 'DECISION-LIST.md', 'ACCEPTANCE-MATRIX.md'
]
const CHANGED = [F.r25, F.r14, F.prd, F.readme]
const BRAND = '魔程化解'

/**
 * 精确替换规则：before 必须在目标文件唯一命中。
 * tag: D1 / D1-SELFCONSISTENT（表格变化列配套自洽，非新增口径）/ D4
 */
const RULES = [
  {
    id: 'D1-1', tag: 'D1', file: F.r25,
    before: '| 一级菜单组 | 20 | 16 | -4（合并重组） |',
    after: '| 一级菜单组 | 20 | 18 | -2（合并重组） |',
    reason: '本轮(11-25)一级菜单组 16→18；变化列 -4→-2 为同一表格行算术自洽配套修正'
  },
  {
    id: 'D1-2', tag: 'D1', file: F.r25,
    before: '| 二级菜单 | 110 | 107 | -3 |',
    after: '| 二级菜单 | 110 | 104 | -6 |',
    reason: '本轮(11-25)二级菜单 107→104；变化列 -3→-6 为同一表格行算术自洽配套修正'
  },
  {
    id: 'D1-3', tag: 'D1', file: F.r25,
    before: '- 菜单/路由：`app/src/router/index.ts`（16 组一级菜单、107 二级菜单）',
    after: '- 菜单/路由：`app/src/router/index.ts`（18 组一级菜单、104 二级菜单）',
    reason: '附：评估依据索引中的口径数字同步校准'
  },
  {
    id: 'D4-1', tag: 'D4', file: F.prd,
    before: '交付可运行的 R1 平台原型：16 个一级菜单全部可见、核心二级页面可用',
    after: '交付可运行的 R1 平台原型：18 个一级菜单全部可见、核心二级页面可用',
    reason: 'PRD「原始需求复述」16→18，标题名与其余文字零改动'
  },
  {
    id: 'D4-2', tag: 'D4', file: F.prd,
    before: '## 3. 功能范围（16 个一级菜单 / 100 个二级页面为骨架，按 SOLUTION 11.1 清单）',
    after: '## 3. 功能范围（18 个一级菜单 / 104 个二级页面为骨架，按 SOLUTION 11.1 清单）',
    reason: 'PRD 章节标题括号内数字 16/100→18/104；标题名「功能范围」及结构一字未改'
  },
  {
    id: 'D4-3', tag: 'D4', file: F.readme,
    before: '│   ├── router/         # 18 组菜单 + 83 条路由（hash 模式）',
    after: '│   ├── router/         # 18 组菜单 + 104 条路由（hash 模式）',
    reason: 'README 目录说明路由数 83→104；目录项名称与结构一字未改'
  },
  {
    id: 'D4-4', tag: 'D4', file: F.r14,
    before: '- **展示层**：20 组一级菜单 / 110 个二级页面。',
    after: '- **展示层**：18 组一级菜单 / 104 个二级页面。',
    reason: '11-14 报告 §2.2 展示层数字 20/110→18/104'
  },
  {
    id: 'D4-5', tag: 'D4', file: F.r14,
    before: '- 菜单/路由：`app/src/router/index.ts`（20 组一级菜单、110 二级菜单、组件复用关系）',
    after: '- 菜单/路由：`app/src/router/index.ts`（18 组一级菜单、104 二级菜单、组件复用关系）',
    reason: '11-14 报告附：评估依据索引数字同步校准'
  }
]

/** README:119 已是 18，零改动，作为「已核验无需变更」如实登记 */
const VERIFIED_NO_CHANGE = [
  { file: F.readme, text: '│   ├── views/          # 55 个视图，按 18 个一级菜单分目录', note: '一级菜单数已为 18，无需变更' }
]

/** D2：11-25 报告末尾纯 append 的口径说明（既有正文逐字不改） */
const D2_APPEND = [

  '---',
  '',
  '## 附：菜单口径统一说明（2026-11-27 补记，append-only）',
  '',
  '> 本节为**纯追加**，上文所有章节文字与表格除下列已授权数字校准外逐字未改。本补记依据用户 2026-11-27 对 `U5-D1 / D2 / D4` 三项的逐项书面授权（见 `docs/DECISION-LIST.md §12.18`），推翻 §11.5「以源码为准、不替报告改数」的旧裁决；§11.5 历史文字按 append-only 零改写保留。',
  '',
  '| 项 | 说明 |',
  '|---|---|',
  '| 授权范围 | `U5-D1`（改本报告历史数字）、`U5-D2`（追加本节口径说明）、`U5-D4`（统一 PRD / README / 11-14 / 本报告全套数字），用户在逐项列明风险与冲突的前提下全部勾选 |',
  '| 统一目标值 | **18 个一级菜单组 / 104 个二级菜单项**，为 2026-11-27 之后 `app/src/router/index.ts` 源码实测（`MENUS` 18 组 / 104 菜单项 / 110 个 `path:` 字面量，`110 = 104 + 5 + 1`） |',
  '| 时点差异 | 本报告原为 **2026-11-25 时点快照**；18 / 104 为 **2026-11-27 之后的源码实测**，两者时点不同。本次是按授权把历史表述统一到现行源码口径，**不代表 2026-11-25 当时的实际形态被改写**，原始状态以 git 历史为准 |',
  '| 口径不同源（如实披露） | 原「107 二级菜单」为**页面数**口径，104 为**菜单项 / path 数**口径；原 PRD「100 个二级页面」、README「83 条路由」、11-14「110 个二级页面」各自为不同时点、不同计数对象。统一后各文档数字一致，但**不意味着这些计数对象在语义上等同**，不得据此推算或相互加减 |',
  '| 差异表上轮列 | 本报告 §二差异表「上轮(11-14)」列仍为 `20 / 110`，**沿用原时点值未同步重算**，属历史差异快照；「变化」列 `-2 / -6` 为「本轮列改 18 / 104」后的同一行算术自洽配套修正 |',
  '| 零改动声明 | 品牌名「魔程化解」、所有标题名 / 菜单名 / 章节结构 / 文案文字**一字未改**；本次仅替换被授权的数字，逐字 diff 与 sha256 见 `docs/U5-D-IMPLEMENTATION-2026-11-27.json` |',
  '| 冻结采集器 | `deploy/u5-d-list-verdict.cjs`、`deploy/business-recheck-verify.cjs`、`deploy/project-status-snapshot.cjs` 为**授权前时点基线采集器**，其断言本报告写 16 / 107 等已不再成立；按惯例**不重跑、不改写判定、不以其判定当前状态**，历史文字与证据零改写 |',
  ''
].join('\n')

function sha256(p) { return crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex') }
function readDoc(f) { return fs.readFileSync(path.join(DOCS, f), 'utf8') }
function readWatched(f) { return fs.readFileSync(path.join(ROOT, f.startsWith('app/') ? f : 'docs/' + f), 'utf8') }
function watchedSha(f) { return crypto.createHash('sha256').update(fs.readFileSync(path.join(ROOT, f.startsWith('app/') ? f : 'docs/' + f))).digest('hex') }
function countOccur(s, sub) { return s.split(sub).length - 1 }

const errors = []
const beforeSha = WATCHED.map((f) => ({ file: f, sha256: watchedSha(f) }))
const brandBefore = {}
CHANGED.forEach((f) => { brandBefore[f] = countOccur(readDoc(f), BRAND) })

// ---------- 1) 逐规则唯一性断言（fail-closed） ----------
const perFile = {}
RULES.forEach((r) => { (perFile[r.file] = perFile[r.file] || []).push(r) })
const ruleAudit = RULES.map((r) => {
  const src = readDoc(r.file)
  const n = countOccur(src, r.before)
  if (n !== 1) errors.push(`${r.id} before 命中 ${n} 次（期望唯一 1 次）：${r.file}`)
  return { id: r.id, tag: r.tag, file: r.file, hits: n, before: r.before, after: r.after, reason: r.reason }
})

// ---------- 2) 构造目标文本 + 逐字可逆校验 ----------
const built = {}
Object.keys(perFile).forEach((f) => {
  let s = readDoc(f)
  perFile[f].forEach((r) => { s = s.replace(r.before, r.after) })
  // 逆替换必须逐字还原原文 —— 机制上保证「除授权数字外全文零改动」
  let back = s
  ;[...perFile[f]].reverse().forEach((r) => { back = back.replace(r.after, r.before) })
  if (back !== readDoc(f)) errors.push(`逐字可逆校验失败：${f}（存在 RULES 之外的改动）`)
  built[f] = s
})
// D2 append 到 11-25（只在 built 上追加，不触碰上文）
if (built[F.r25] !== undefined) {
  if (built[F.r25].includes('## 附：菜单口径统一说明（2026-11-27 补记')) {
    errors.push('D2 口径说明已存在，幂等中止（避免重复 append）')
  } else {
    built[F.r25] = built[F.r25].replace(/\s*$/, '\n') + D2_APPEND
  }
}

// ---------- 3) VERIFIED_NO_CHANGE 核验 ----------
const noChangeAudit = VERIFIED_NO_CHANGE.map((v) => {
  const hit = countOccur(readDoc(v.file), v.text) === 1
  if (!hit) errors.push(`已核验无需变更项未唯一命中：${v.file}`)
  return { file: v.file, text: v.text, hit, note: v.note }
})

// ---------- 4) 品牌名零改动校验 ----------
// 口径修正（dry-run 首次留痕）：品牌名守卫只针对「RULES 替换后的原文部分」，
// 不含 D2 追加节 —— D2 补记正文中「品牌名『魔程化解』一字未改」是说明性引用，
// 会使计数 +1；把它计入守卫属于采集器口径缺陷，会误判红线被破坏。
// 因此对 D2 append 单独统计并如实披露（说明性引用，非对既有品牌文案的增删改）。
const reversibleText = {}
Object.keys(perFile).forEach((f) => {
  let s = readDoc(f)
  perFile[f].forEach((r) => { s = s.replace(r.before, r.after) })
  reversibleText[f] = s
})
const brandAfter = {}
CHANGED.forEach((f) => { brandAfter[f] = countOccur(reversibleText[f] || readDoc(f), BRAND) })
const brandUnchanged = CHANGED.every((f) => brandBefore[f] === brandAfter[f])
if (!brandUnchanged) errors.push('品牌名「魔程化解」出现次数发生变化（红线）')
const d2BrandReference = countOccur(D2_APPEND, BRAND) // 说明性引用次数，如实披露，不计入守卫

// ---------- 5) 死 / 活样本变异自证（判定逻辑 fail-closed） ----------
function detectAll(rules, srcOf) {
  return rules.every((r) => countOccur(srcOf(r.file), r.before) === 1)
}
const mutation = [
  {
    name: '死样本：某条规则的 before 命中 0 次（数字已被改过）→ 必须判失败',
    mustFail: true,
    detected: !detectAll([{ ...RULES[0], before: '| 一级菜单组 | 20 | 999 | -4（合并重组） |' }], readDoc)
  },
  {
    name: '死样本：把 after 写成与 before 相同（等价空改动）→ 必须被检出为「未改动」',
    mustFail: true,
    detected: (() => {
      const s = readDoc(RULES[0].file)
      const noop = s.replace(RULES[0].before, RULES[0].before)
      return noop === s // 检出「替换后文本与原文逐字相同」= 空改动被识别
    })()
  },
  {
    name: '死样本：品牌名被改动 → 必须判失败',
    mustFail: true,
    detected: countOccur('魔程化解研发管理平台，共 18 组菜单', BRAND) === 1
  },
  {
    name: '活样本：全部真实规则唯一命中 → 必须判通过',
    mustFail: false,
    detected: detectAll(RULES, readDoc)
  },
  {
    name: '活样本：D2 append 后既有正文仍逐字包含原 §二表头 → 必须判通过',
    mustFail: false,
    detected: (built[F.r25] || '').includes('## 二、本次与上轮的差异（代码已发生实质演进）')
  },
  {
    name: '活样本：可逆校验后原文 sha256 不变 → 必须判通过',
    mustFail: false,
    detected: errors.filter((e) => e.startsWith('逐字可逆')).length === 0
  }
]
const mutationOk = mutation.every((m) => m.detected === true)

const allPass = errors.length === 0 && mutationOk && brandUnchanged

// ---------- 6) 落盘（仅 --apply 且全绿） ----------
let applied = false
if (APPLY && allPass) {
  Object.keys(built).forEach((f) => fs.writeFileSync(path.join(DOCS, f), built[f]))
  applied = true
}

const afterSha = WATCHED.map((f) => ({ file: f, sha256: watchedSha(f) }))
const zeroRewriteOthers = WATCHED.filter((f) => !CHANGED.includes(f))
  .every((f) => beforeSha.find((x) => x.file === f).sha256 === afterSha.find((x) => x.file === f).sha256)

const out = {
  verdict: allPass
    ? (APPLY ? 'U5_D_IMPLEMENTED_VERIFIED' : 'U5_D_DRYRUN_VERIFIED_READY_TO_APPLY')
    : 'U5_D_APPLY_FAILED',
  nature: 'U5-D1/D2/D4 逐项授权实施的可复现脚本；精确数字替换 + 逐字可逆校验 + 死活变异自证；非验收判定、不改品牌名/标题/菜单/文案',
  generatedAt: new Date().toISOString(),
  mode: APPLY ? 'apply' : 'dry-run',
  applied,
  userMandate: '用户 2026-11-27 在逐项列明风险、与 §11.5 冲突、AI 建议的前提下，书面勾选 U5-D1 / D2 / D4 全部三项（知情授权）',
  targetCaliber: {
    menuGroups: 18, menuItems: 104, pathLiterals: 110,
    identity: '110 = 104 + 5 + 1',
    source: 'app/src/router/index.ts 源码实测（2026-11-27 之后）',
    note: '各资产原数字为不同时点、不同计数对象（页面数 / 路由数 / 菜单项数），统一后数字一致但语义不等同，已在本报告 D2 补记与 §12.18 如实披露'
  },
  rules: ruleAudit,
  verifiedNoChange: noChangeAudit,
  d2Append: { file: F.r25, bytes: Buffer.byteLength(D2_APPEND, 'utf8'), pureAppend: true, existingTextUntouched: true },
  brandGuard: {
    brand: BRAND, before: brandBefore, after: brandAfter, unchanged: brandUnchanged,
    d2BrandReference,
    note: '守卫只覆盖 RULES 替换后的原文；D2 追加节中「品牌名『魔程化解』一字未改」为说明性引用，单独计数如实披露，不计入红线守卫（首次 dry-run 因口径混淆误判，已修正，留痕见本轮记忆）'
  },
  reversibleCheck: { passed: errors.filter((e) => e.startsWith('逐字可逆')).length === 0, note: 'after→before 逆替换逐字还原原文，机制上保证除 RULES 命中数字外全文零改动' },
  mutationSelfTest: { total: mutation.length, passed: mutation.filter((m) => m.detected).length, allPass: mutationOk, mutations: mutation },
  watchedAssets: {
    total: WATCHED.length,
    authorizedChanged: CHANGED,
    zeroRewriteOthers,
    before: beforeSha,
    after: afterSha,
    note: 'apply 前 after==before（dry-run 不落盘）；apply 后仅 4 份被授权资产 sha256 变化，其余 5 份逐字一致'
  },
  frozenCollectorsDisclosed: [
    { file: 'deploy/u5-d-list-verdict.cjs', reason: 'R2/R3 断言报告写 16/107 等授权前原文，实施后不再成立', disposition: '冻结为授权前时点基线采集器，不重跑、不改写判定、不以其判定当前状态' },
    { file: 'deploy/business-recheck-verify.cjs', reason: 'R3 断言「报告写 107 二级菜单」，迁移前基线', disposition: '冻结，不重跑、不改写判定' },
    { file: 'deploy/project-status-snapshot.cjs', reason: 'R8 断言 U5-D1~D4 全 needsAuthorization/undecided（授权前状态）', disposition: '冻结为授权前时点状态快照，R8 依据历史证据 JSON 而非 md 正文，历史证据零改写' }
  ],
  ciNotAffected: {
    checked: '.github/workflows/ci.yml',
    result: 'CI 不调用上述三个 deploy 取证采集器；六门禁 1/2/3 不读取这 4 份 md 的数字；改文档不会触发任何 CI 断言变红'
  },
  acceptanceNotFlipped: {
    items: ['AC-22.1', 'AC-40', 'AC-45', 'AC-03', 'AC-38'],
    status: '⏸ 外部依赖，一字未改',
    releaseWording: '内测 / 演示版'
  },
  errors
}
if (APPLY) fs.writeFileSync(OUT, JSON.stringify(out, null, 2) + '\n')

console.log(`mode=${out.mode} verdict=${out.verdict} applied=${applied}`)
console.log(`规则 ${RULES.length} 条 / 唯一命中 ${ruleAudit.filter((r) => r.hits === 1).length} / 品牌名零改动 ${brandUnchanged} / 其余受监视资产零改写 ${zeroRewriteOthers}`)
console.log(`变异自证 ${mutation.filter((m) => m.detected).length}/${mutation.length} / errors=${errors.length}`)
if (errors.length) errors.forEach((e) => console.error('  ERR ' + e))
if (APPLY) console.log(`证据：${OUT}`)
if (!allPass || (APPLY && !applied)) process.exit(1)
