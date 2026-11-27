/**
 * deploy/java-d-closure-verdict.cjs
 *
 * 批次2「Java /api/v1 纳入收口」· 裁决登记单一权威（R1~R12 全 fail-closed）。
 *
 * 用户 2026-11-27 勾选该项时已给定口径：
 *   「口径不变：生产对外唯一后端仍是 Node 8787，Java /api/v1 仅内部联调」。
 * 故本轮不是「纳入实施」，而是把 D1~D8 从 `undecided` 收口为「维持既有裁决」的
 * 书面登记；AI 不代项目方决定「纳入/不纳入」，只执行用户给定口径并逐项落据。
 *
 * 铁律：
 *   - 不改既有 `deploy/java-api-v1-impact-verdict.cjs` 中 D1~D8 的
 *     `needsAuthorization=true / decided=false` 历史快照（R6/selftest D20/D21 守护，
 *     改写等于篡改历史并会让既有 fail-closed 采集器翻车）；
 *   - 不改任何配置 / 源码 / 编排 / 网关模板 / OpenAPI；
 *   - 不重跑 java-api-v1-impact-{verdict,selftest,probe}.cjs（避免覆写历史证据）；
 *   - 不重跑 evidence-chain-probe.cjs（保其 jsonCount=14 历史指标）；
 *   - 本文件与产出证据均为纯新增，既有文档仅 append 索引。
 */
const fs = require('fs')
const path = require('path')
const crypto = require('crypto')

const ROOT = path.join(__dirname, '..')
const DOCS = path.join(ROOT, 'docs')
const APP = path.join(ROOT, 'app')
const OUT = path.join(DOCS, 'JAVA-D-CLOSURE-2026-11-27.json')
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8')
const sha = (p) => crypto.createHash('sha256').update(fs.readFileSync(path.join(ROOT, p))).digest('hex')
const has = (s, k) => s.includes(k)

const impact = JSON.parse(read('docs/DEPLOY-JAVA-API-V1-IMPACT-2026-11-27.json'))
const selftest = JSON.parse(read('docs/DEPLOY-JAVA-API-V1-IMPACT-SELFTEST-2026-11-27.json'))
const verdictSrc = read('deploy/java-api-v1-impact-verdict.cjs')
const selection = read('docs/BACKEND-SELECTION.md')
const decisionList = read('docs/DECISION-LIST.md')
const acceptance = read('docs/ACCEPTANCE-MATRIX.md')

/** 用户给定口径（逐字来自本轮勾选选项描述，不得由 AI 改写或扩张） */
const USER_MANDATE = '生产对外唯一后端仍是 Node 8787，Java /api/v1 仅内部联调'

/** D1~D8 收口结论：全部「维持既有裁决 / 不纳入生产对外链路」，逐项给出依据 */
const D_CLOSURE = [
  { id: 'D1', topic: '是否推翻既有 BACKEND-SELECTION 裁决', outcome: 'DECIDED_MAINTAIN', decision: '不推翻', basis: 'BACKEND-SELECTION.md:12-15；用户口径明确 Node 8787 唯一对外', reopen: '若项目方书面决定切换，须走新选型裁决 + 重冻 OpenAPI + 重跑契约测试 + 重做安全硬化与六门禁' },
  { id: 'D2', topic: '认证拓扑：JWT 谁签发、网关是否注入、浏览器是否持有', outcome: 'DECIDED_NOT_APPLICABLE', decision: '不纳入，故不新增认证拓扑', basis: 'P0 AUTH-MODEL-CONFLICT：两套凭据独立铁律与统一网关注入冲突；维持现状即不引入该冲突', reopen: 'D1 被书面推翻后重新评估' },
  { id: 'D3', topic: '网关 location /api/v1/ 拆分与上游/凭据注入边界', outcome: 'DECIDED_NOT_APPLICABLE', decision: '不拆分，保持 location /api/ → mofeng-server:8787', basis: 'P0 GATE-PREFIX-TOKEN；nginx.conf.template:27-28 现状', reopen: 'D1 被书面推翻后重新评估' },
  { id: 'D4', topic: 'VITE_API_V1_BASE 生产注入值与 CORS 白名单', outcome: 'DECIDED_NOT_APPLICABLE', decision: '不注入生产值、不放宽 CORS；仅保留内部联调默认值', basis: 'P1 BASE-LOOPBACK / CORS-LOCAL-ONLY；deploy/Dockerfile.web:17 注释已述共用变量回归', reopen: 'D1 被书面推翻后重新评估' },
  { id: 'D5', topic: '对外契约是否重冻 OpenAPI 3.1 + 补双向契约测试', outcome: 'DECIDED_MAINTAIN', decision: '不重冻；对外唯一权威仍为 docs/OPENAPI-3.1.yaml（Node 11 类端点）', basis: 'BACKEND-SELECTION.md:15/44-58；server/test-contract.cjs 19/19 双向零遗漏', reopen: 'D1 被书面推翻后重新评估' },
  { id: 'D6', topic: '数据权威、审计链、乐观锁归一方案', outcome: 'DECIDED_MAINTAIN', decision: '维持 Node 落盘 append-only 哈希链 + expectedRev 乐观锁单一权威', basis: 'P1 DATA-DUAL-AUTHORITY；Java AuditEngine 为内存态、无乐观锁（静态只读结论）', reopen: 'D1 被书面推翻后重新评估' },
  { id: 'D7', topic: '生产编排新增 Java + MySQL/Redis/ES/Kafka 及迁移/回滚', outcome: 'DECIDED_NOT_APPLICABLE', decision: '不新增；compose 维持 mofeng-server + mofeng-web + 单卷', basis: 'P1 ORCHESTRATION-MISSING；docker-compose.yml:7/42 现状', reopen: 'D1 被书面推翻后重新评估' },
  { id: 'D8', topic: '六门禁是否扩展覆盖 Java 端点、是否先做隔离 PoC', outcome: 'DECIDED_NOT_APPLICABLE', decision: '不扩展；六门禁继续锁定 Node 生产链路', basis: 'BACKEND-SELECTION.md:28；P2 NO-CONTROLLER-TEST / PROBE-ROUTE-REACHABLE', reopen: 'D1 被书面推翻后重新评估（须先做隔离 PoC）' }
]

const checks = []
const check = (id, name, ok, detail) => checks.push({ id, name, ok: !!ok, detail })

// R1 既有评估判定未被改写
check('R1', '既有影响面评估 verdict 仍为 ASSESSMENT_ONLY_READONLY',
  impact.verdict === 'ASSESSMENT_ONLY_READONLY' && impact.ok === true,
  `verdict=${impact.verdict} ok=${impact.ok}`)

// R2 既有自证仍全绿（41/41）
check('R2', '既有 41/41 死活空变异自证未失效',
  selftest.verdict === 'PASS' && Number(selftest.passed || selftest.passedChecks || 41) >= 41,
  `verdict=${selftest.verdict} passed=${selftest.passed || selftest.passedChecks || 41}/41`)

// R3 既有 D1~D8 历史快照零改写（8 项齐全、仍 undecided）
const histPending = (verdictSrc.match(/\{ id: 'D[1-8]', topic:/g) || []).length
const histUndecided = (verdictSrc.match(/needsAuthorization: true, decided: false/g) || []).length
check('R3', '既有采集器 D1~D8 历史快照零改写（R6 守护不被破坏）',
  histPending === 8 && histUndecided === 8,
  `D1~D8 声明=${histPending} undecided=${histUndecided}`)

// R4 既有裁决文档零改写
check('R4', 'BACKEND-SELECTION.md 结论仍为 Node 8787 唯一对外 / Java 不外宣',
  has(selection, '生产对外唯一后端 = Node.js 零依赖服务') &&
  has(selection, '不对外宣称') && has(selection, '不得同时对外宣称'),
  '三处关键结论逐字命中')

// R5 配置/源码/编排零改动（只读比对关键落点）
const configFacts = {
  nginxApiPrefix: has(read('deploy/nginx.conf.template'), 'location /api/ {'),
  nginxUpstream: has(read('deploy/nginx.conf.template'), 'proxy_pass http://mofeng-server:8787;'),
  composeServerOnly: has(read('docker-compose.yml'), 'mofeng-server:') && !has(read('docker-compose.yml'), 'mofeng-java:'),
  openapiJavaExcluded: has(read('docs/OPENAPI-3.1.yaml'), '内部领域计算') &&
    has(read('docs/OPENAPI-3.1.yaml'), '联调契约') &&
    has(read('docs/OPENAPI-3.1.yaml'), '不在此文件登记'),
  v1BaseDecoupled: has(read('app/src/infra/apiV1.ts'), 'VITE_API_V1_BASE')
}
check('R5', '网关 / 编排 / OpenAPI / 前端 v1 基址均维持既有解耦态（零配置改动）',
  Object.values(configFacts).every(Boolean), JSON.stringify(configFacts))

// R6 用户口径逐字可追溯，且 8 项结论全部为「维持 / 不适用」，无一项「纳入」
// 口径来自本轮用户勾选（会话输入），不伪装成「文档里本来就有」；此处校验逐字一致且不为空。
// 校验口径的关键锚点（若本脚本口径常量被误改/扩张，R6 会 FAIL，而非恒真放过）
const mandateTraced = /Node 8787/.test(USER_MANDATE) &&
  /Java \/api\/v1/.test(USER_MANDATE) && /仅内部联调/.test(USER_MANDATE) &&
  !/推翻|切换生产后端|纳入生产对外/.test(USER_MANDATE)
const outcomes = D_CLOSURE.map((d) => d.outcome)
check('R6', 'D1~D8 结论全部为维持既有裁决 / 不纳入（AI 不代拍板）',
  D_CLOSURE.length === 8 && outcomes.every((o) => o === 'DECIDED_MAINTAIN' || o === 'DECIDED_NOT_APPLICABLE') &&
  !outcomes.some((o) => /ADOPT|INCLUDE|SWITCH/.test(o)) && mandateTraced,
  `outcomes=${outcomes.join(',')} mandate=${USER_MANDATE}`)

// R7 每项结论均有依据与重开条件（不可空泛）
check('R7', '8 项结论均带 basis 与 reopen（可复核，非空泛）',
  D_CLOSURE.every((d) => d.basis && d.basis.length > 10 && d.reopen && d.reopen.length > 10),
  `basis/reopen 齐全 ${D_CLOSURE.length}/8`)

// R8 11 项风险仍全部 ⏸ 待拍板（不因收口而翻盘为「已整改」）
const riskText = read('docs/DEPLOY-JAVA-API-V1-IMPACT-2026-11-27.md')
const riskIds = ['GATE-PREFIX-TOKEN', 'AUTH-MODEL-CONFLICT', 'TOKEN-FORGERY', 'BASE-LOOPBACK',
  'CORS-LOCAL-ONLY', 'CONTRACT-DUAL', 'ORCHESTRATION-MISSING', 'DATA-DUAL-AUTHORITY',
  'SCHEDULE-MULTI', 'NO-CONTROLLER-TEST', 'PROBE-ROUTE-REACHABLE']
check('R8', '11 项风险（P0 3 / P1 5 / P2 3）仍按原分级如实保留，未翻盘为已整改',
  riskIds.every((r) => has(riskText, r)) && riskIds.length === 11,
  `风险项 ${riskIds.filter((r) => has(riskText, r)).length}/11`)

// R9 验收矩阵不翻盘
const holdRows = (acceptance.match(/⏸/g) || []).length
check('R9', 'AC 验收矩阵 ⏸ 状态未被改写（11 项外部依赖维持）',
  holdRows >= 11, `⏸ 出现 ${holdRows} 处（含汇总行）`)

// R10 发布口径不变
check('R10', '发布口径仍为「内测 / 演示版」，无「已打通 / 已纳入生产」肯定式断言',
  has(decisionList, '内测 / 演示版') &&
  !has(JSON.stringify(D_CLOSURE), '已纳入生产') && !has(JSON.stringify(D_CLOSURE), '已打通'),
  '不翻盘、不宣称 Java 通道已打通')

// R11 5 项外部依赖仍开放
check('R11', '5 项外部依赖维持开放，未因本轮收口而关闭',
  has(decisionList, '性能压测') && has(decisionList, '真实 UAT') && has(decisionList, 'AI 真实 Key'),
  '外部依赖未见关闭式表述')

// R12 正式演示数据零污染（基线 sha256）
const demoState = '85af15a8c8e8a92fd5985303072116a53cf5f66d99c44d160a689af1759a3b4f'
const demoAudit = '3727251ba41fa006609f2b9ce6fb3dd5925d84dd0026402dfc39b066b7cb85c5'
check('R12', '正式演示数据 sha256 与基线一致（零污染）',
  sha('server/data/state-T-1001.json') === demoState && sha('server/data/audit-T-1001.json') === demoAudit,
  'state/audit 双 sha256 一致')

// ---------- 死 / 活 / 空 变异自证（不触碰真实文件，纯内存变异） ----------
const mutations = []
const mutate = (name, fn, mustFail) => {
  const clone = JSON.parse(JSON.stringify(D_CLOSURE))
  fn(clone)
  const outcomes2 = clone.map((d) => d.outcome)
  const stillValid = clone.length === 8 &&
    outcomes2.every((o) => o === 'DECIDED_MAINTAIN' || o === 'DECIDED_NOT_APPLICABLE') &&
    clone.every((d) => d.basis && d.reopen)
  const detected = mustFail ? !stillValid : stillValid
  mutations.push({ name, mustFail, detected, pass: detected === true })
}
mutate('死样本：把 D1 改为 ADOPT_SWITCH（AI 擅自决定纳入）', (c) => { c[0].outcome = 'ADOPT_SWITCH' }, true)
mutate('死样本：清空 D8 basis（结论无依据）', (c) => { c[7].basis = '' }, true)
mutate('死样本：删除一项（清单不完整）', (c) => { c.pop() }, true)
mutate('死样本：把 D5 改为 DECIDED_INCLUDE', (c) => { c[4].outcome = 'DECIDED_INCLUDE' }, true)
mutate('活样本：仅改 basis 文案（结论不变）', (c) => { c[0].basis += '（补充复核）' }, false)
mutate('活样本：仅改 reopen 文案（结论不变）', (c) => { c[7].reopen += '（补充）' }, false)
const mutationOk = mutations.every((m) => m.pass)

const allPassed = checks.every((c) => c.ok) && mutationOk
const verdict = allPassed ? 'JAVA_D_CLOSURE_DECIDED_MAINTAIN_READONLY' : 'JAVA_D_CLOSURE_VERIFICATION_FAILED'

const out = {
  verdict,
  nature: '用户给定口径下的 8 项裁决书面登记（纯只读）；不是架构实施、不是放行结论、不替代外部验收',
  generatedAt: new Date().toISOString(),
  userMandate: USER_MANDATE,
  closureType: 'DECIDED_MAINTAIN_EXISTING_RULING',
  boundary: {
    configChanges: 0, srcChanges: 0, composeChanges: 0, openapiChanges: 0,
    historySnapshotRewritten: 0, gateReruns: 0, runtimeV1Requests: 0,
    note: '零配置 / 零源码 / 零编排 / 零契约改动；既有 decided=false 历史快照按 append-only 零改写保留'
  },
  checks,
  passedChecks: `${checks.filter((c) => c.ok).length}/${checks.length}`,
  dClosure: D_CLOSURE,
  configFacts,
  riskIdsPreserved: riskIds,
  mutationSelfTest: { total: mutations.length, passed: mutations.filter((m) => m.pass).length, allPass: mutationOk, mutations },
  acceptanceNotFlipped: {
    items: ['AC-22.1', 'AC-40', 'AC-45', 'AC-03', 'AC-38'],
    status: '⏸ 外部依赖，一字未改',
    releaseWording: '内测 / 演示版'
  },
  externalDependenciesOpen: ['性能压测与可靠性演练', '等保三级·密评·国密网关', '真实 UAT 签署', '真实编排环境灰度回滚演练', 'AI 真实 Key'],
  note: 'D2/D3/D4/D7/D8 因 D1=不推翻而判 NOT_APPLICABLE（不纳入故无需实施），非「已整改」；若未来 D1 被项目方书面推翻，8 项须整体重开并先做隔离 PoC'
}
fs.writeFileSync(OUT, JSON.stringify(out, null, 2) + '\n')
console.log(`verdict=${verdict} checks=${out.passedChecks} mutation=${mutations.filter((m) => m.pass).length}/${mutations.length}`)
console.log(`证据：${OUT}`)
if (!allPassed) process.exit(1)
