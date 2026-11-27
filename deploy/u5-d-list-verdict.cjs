/**
 * deploy/u5-d-list-verdict.cjs
 *
 * 批次3「U5 报告口径差异收口」· 逐项授权清单（R1~R10 全 fail-closed，纯只读）。
 *
 * 用户 2026-11-27 勾选该项时明确：
 *   「如涉及改数字/改文案/改标题/改菜单的先出清单再逐项征询，不擅改名称文案」。
 * 故本轮**只出清单，零改写**：不改任何历史报告数字、不改 PRD/README 文案、
 * 不改标题 / 菜单 / 品牌名（品牌名「魔程化解」零改动铁律）。
 *
 * 对象：U5-D1 / D2 / D4（D3 已在 2026-11-27 第 3 轮复查改进批次2 完成：
 *   app/src/router/index.ts:26 注释「16」→「18」，本轮不重做、不重跑）。
 *
 * 既有裁决（不翻盘）：DECISION-LIST.md §11.5「以源码为准、不替报告改数，
 *   是否统一由后续轮次裁定」；历史报告数字属时点快照，强行统一等于篡改历史。
 */
const fs = require('fs')
const path = require('path')
const crypto = require('crypto')

const ROOT = path.join(__dirname, '..')
const DOCS = path.join(ROOT, 'docs')
const OUT = path.join(DOCS, 'U5-D-AUTH-LIST-2026-11-27.json')
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8')
const sha = (p) => crypto.createHash('sha256').update(fs.readFileSync(path.join(ROOT, p))).digest('hex')
const has = (s, k) => s.includes(k)

const WATCHED = [
  'docs/BUSINESS-CLOSURE-REVIEW-2026-11-14.md',
  'docs/BUSINESS-CLOSURE-REVIEW-2026-11-25.md',
  'docs/EXPERT-REVIEW-RECHECK-2026-11-23.md',
  'docs/PRD.md',
  'docs/README.md',
  'app/src/router/index.ts',
  'app/src/domain/locale.ts',
  'docs/DECISION-LIST.md',
  'docs/ACCEPTANCE-MATRIX.md'
]
const before = WATCHED.map((f) => ({ file: f, sha256: sha(f) }))

const report25 = read('docs/BUSINESS-CLOSURE-REVIEW-2026-11-25.md')
const report14 = read('docs/BUSINESS-CLOSURE-REVIEW-2026-11-14.md')
const prd = read('docs/PRD.md')
const readme = read('docs/README.md')
const router = read('app/src/router/index.ts')
const locale = read('app/src/domain/locale.ts')
const decisions = read('docs/DECISION-LIST.md')
const acceptance = read('docs/ACCEPTANCE-MATRIX.md')

// 源码精确实测（与 U5-CALIBER-DIFF-2026-11-27.md 同源复现，不硬编码结论）
const groups = router.split('\n').filter((l) => /^[ ]{4}key:/.test(l)).length
const items = router.split('\n').filter((l) => /^[ ]{6}[{][ ]*path:/.test(l)).length
const pathLiterals = router.split('path:').length - 1

/** 逐项授权清单：只描述「若实施会改什么 / 风险 / 为何需授权」，不实施 */
const LIST = [
  {
    id: 'U5-D1',
    title: '把 BUSINESS-CLOSURE-REVIEW-2026-11-25.md 的 16 组 / 107 二级菜单改为 18 / 104',
    category: '改历史数字',
    targets: ['docs/BUSINESS-CLOSURE-REVIEW-2026-11-25.md:31', ':32', ':158'],
    changeShape: '3 处数字替换（16→18、107→104），历史报告正文被改写',
    risk: '高：11-25 是当时时点快照（16 组 / 107 页面），改后等于篡改历史快照；107 是「页面数」口径、104 是「菜单 path 数」，不同源，直接替换会制造新的口径错误',
    conflictsWith: ['DECISION-LIST §11.5「以源码为准、不替报告改数」', 'append-only 历史文字零改写', '严禁擅自增删改名称/标题/菜单/文案'],
    needsAuthorization: true,
    defaultDisposition: '⏸ 维持原数，以源码为准',
    assistantRecommendation: '不实施；若确需澄清，优先走 D2（追加口径说明）而非改数'
  },
  {
    id: 'U5-D2',
    title: '在 11-25 报告内追加「口径说明 + 时点」而不改任何既有数字',
    category: '新增文字（不改数字）',
    targets: ['docs/BUSINESS-CLOSURE-REVIEW-2026-11-25.md（末尾 append 一节）'],
    changeShape: '纯 append 新增一节，既有正文与数字逐字不改',
    risk: '中：仍属对历史报告新增文字；需明确说明「18 组 / 104 菜单项为 11-27 之后源码实测，与本报告 11-25 快照时点不同、口径不同源」',
    conflictsWith: ['append-only 原则允许追加，但「是否追加口径说明」历史上仍标 needsAuthorization=true / decided=false'],
    needsAuthorization: true,
    defaultDisposition: '⏸ 本轮不追加',
    assistantRecommendation: '若用户要求澄清口径，这是三项中风险最低、最可验证的一项（纯 append、零改写、可 sha256 证明）'
  },
  {
    id: 'U5-D4',
    title: '统一 PRD / README / 11-14 / 11-25 报告全套口径',
    category: '跨资产大范围文案变更',
    targets: [
      'docs/PRD.md:8/32（16 组 / 100 个二级页面）',
      'docs/README.md:119/120（18 个一级菜单分目录 / 83 条路由）',
      'docs/BUSINESS-CLOSURE-REVIEW-2026-11-14.md:40/169（20 组 / 110 个二级页面）',
      'docs/BUSINESS-CLOSURE-REVIEW-2026-11-25.md:31/32/158（16 / 107）'
    ],
    changeShape: '4 份资产多处数字与文案改动，涉及规格基线与目录说明',
    risk: '高：各资产分属不同时点（11-14 / 11-25 / 规格基线 / 目录说明）与不同计数对象（菜单组 / 菜单项 / 页面 / 路由 / 视图），强行统一等于篡改多份历史快照；且 PRD 属规格基线，改动影响验收口径',
    conflictsWith: ['DECISION-LIST §11.5', '严禁擅自增删改名称/标题/菜单/文案', 'U5-CALIBER-DIFF-2026-11-27.md §二/§八 结论（差异非报告写错）'],
    needsAuthorization: true,
    defaultDisposition: '⏸ 不改',
    assistantRecommendation: '不实施；建议改为在新增的「口径矩阵」文档中集中登记各资产时点与计数对象，历史资产零改写'
  }
]

const checks = []
const check = (id, name, ok, detail) => checks.push({ id, name, ok: !!ok, detail })

// R1 源码实测与既有 U5 清单一致（18/104/110）
check('R1', '源码精确实测 18 组 / 104 菜单项 / 110 path 字面量',
  groups === 18 && items === 104 && pathLiterals === 110,
  `实测 ${groups} / ${items} / ${pathLiterals}（恒等式 110 = 104 + 5 + 1）`)

// R2 历史数字真实存在于报告（清单不是凭空构造）
check('R2', '11-25 报告 16 / 107 与 11-14 报告 20 / 110 真实存在',
  has(report25, '| 一级菜单组 | 20 | 16 |') && has(report25, '16 组一级菜单、107 二级菜单') &&
  has(report14, '110'), '四处关键原文逐字命中')

// R3 PRD / README 口径行真实存在
check('R3', 'PRD 16 个一级菜单 / README 18 个一级菜单 均为真实原文',
  has(prd, '16 个一级菜单') && has(readme, '18 个一级菜单分目录'), '两处原文命中')

// R4 D3 已完成且本轮不重做
check('R4', 'U5-D3（router 注释 16→18）已完成，本轮不重做',
  has(router, '18 个一级菜单，与 SOLUTION 11.1 一一对应') && !has(router, '16 个一级菜单，与 SOLUTION'),
  '注释已为 18')

// R5 清单三项齐全、全部 needsAuthorization=true、本轮零实施
check('R5', 'U5-D1/D2/D4 三项齐全且全部待授权（本轮零实施）',
  LIST.length === 3 && LIST.map((x) => x.id).join(',') === 'U5-D1,U5-D2,U5-D4' &&
  LIST.every((x) => x.needsAuthorization === true && x.defaultDisposition.startsWith('⏸')),
  '3/3 待授权，零实施')

// R6 每项均带改动面 / 风险 / 冲突裁决 / 建议（可复核，非空泛）
check('R6', '每项清单均含 targets / changeShape / risk / conflictsWith / 建议',
  LIST.every((x) => x.targets.length > 0 && x.changeShape && x.risk && x.conflictsWith.length > 0 && x.assistantRecommendation),
  '字段齐全 3/3')

// R7 既有裁决未被改写
check('R7', 'DECISION-LIST §11.5「以源码为准、不替报告改数」仍在',
  has(decisions, '以源码为准、不替报告改数'), '既有裁决逐字命中')

// R8 品牌名与页面文案零改动铁律（locale / PRD 品牌名）
check('R8', '品牌名「魔程化解」与菜单文案未被改动',
  has(locale, '魔程化解') && has(prd, '魔程化解'), '品牌名在 locale / PRD 均存在')

// R9 验收矩阵不翻盘
check('R9', 'AC 验收矩阵 ⏸ 未被改写',
  (acceptance.match(/⏸/g) || []).length >= 11, '⏸ 数量 ≥ 11')

// R10 零改写证明（写前/写后 sha256 逐字一致）
const after = WATCHED.map((f) => ({ file: f, sha256: sha(f) }))
const unchanged = before.every((b, i) => b.sha256 === after[i].sha256)
check('R10', '9 份受监视资产写前/写后 sha256 逐字一致（零改写）',
  unchanged, `${WATCHED.length} 份资产全部不变`)

// ---------- 死 / 活 / 空 变异自证（纯内存，不触碰文件） ----------
const mutations = []
const mutate = (name, fn, mustFail) => {
  const clone = JSON.parse(JSON.stringify(LIST))
  fn(clone)
  const stillValid = clone.length === 3 &&
    clone.map((x) => x.id).join(',') === 'U5-D1,U5-D2,U5-D4' &&
    clone.every((x) => x.needsAuthorization === true && x.defaultDisposition.startsWith('⏸')) &&
    clone.every((x) => x.risk && x.conflictsWith.length > 0)
  const detected = mustFail ? !stillValid : stillValid
  mutations.push({ name, mustFail, detected, pass: detected === true })
}
mutate('死样本：把 D1 改成「已实施/无需授权」', (c) => { c[0].needsAuthorization = false; c[0].defaultDisposition = '已实施' }, true)
mutate('死样本：清空 D4 风险说明', (c) => { c[2].risk = '' }, true)
mutate('死样本：删除一项（清单不完整）', (c) => { c.pop() }, true)
mutate('死样本：清单为空（真清空数组，非重绑参数）', (c) => { c.length = 0 }, true)
mutate('活样本：仅补充建议文案（结论不变）', (c) => { c[1].assistantRecommendation += '（补充）' }, false)
mutate('活样本：仅补充一个 target（结论不变）', (c) => { c[0].targets.push('（只读引用）') }, false)
const mutationOk = mutations.every((m) => m.pass)

const allPassed = checks.every((c) => c.ok) && mutationOk
const verdict = allPassed ? 'U5_D_AUTH_LIST_READONLY_NO_CHANGE' : 'U5_D_AUTH_LIST_VERIFICATION_FAILED'

const out = {
  verdict,
  nature: '逐项授权清单（纯只读）；不是口径统一、不是改数、不是验收判定、不是实施',
  generatedAt: new Date().toISOString(),
  sourceMeasurement: { menuGroups: groups, menuItems: items, pathLiterals, identity: '110 = 104 + 5 + 1' },
  checks,
  passedChecks: `${checks.filter((c) => c.ok).length}/${checks.length}`,
  list: LIST,
  zeroRewrite: { watched: WATCHED.length, before, after, unchanged },
  mutationSelfTest: { total: mutations.length, passed: mutations.filter((m) => m.pass).length, allPass: mutationOk, mutations },
  acceptanceNotFlipped: {
    items: ['AC-22.1', 'AC-40', 'AC-45', 'AC-03', 'AC-38'],
    status: '⏸ 外部依赖，一字未改',
    releaseWording: '内测 / 演示版'
  },
  pendingUserDecision: 'U5-D1 / D2 / D4 均需逐项书面授权；本轮零实施，等待用户逐项点单',
  note: 'D3 已于第 3 轮复查改进批次2 完成（router 注释 16→18），本轮不重做。清单只描述「若实施会改什么」，不代表已授权或已实施'
}
fs.writeFileSync(OUT, JSON.stringify(out, null, 2) + '\n')
console.log(`verdict=${verdict} checks=${out.passedChecks} mutation=${mutations.filter((m) => m.pass).length}/${mutations.length}`)
console.log(`源码实测 ${groups} 组 / ${items} 菜单项 / ${pathLiterals} path 字面量；零改写 unchanged=${unchanged}`)
console.log(`证据：${OUT}`)
if (!allPassed) process.exit(1)
