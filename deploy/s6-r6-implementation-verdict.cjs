#!/usr/bin/env node
/**
 * deploy/s6-r6-implementation-verdict.cjs
 *
 * 用途：对 2026-11-29 用户逐项书面授权的 A11Y-R6 + JAVA-S6 两项实施结果做
 *       可复现的 fail-closed 校验，证明：
 *         - 授权范围只有 2 项（原始点单冲突与消解如实留痕）
 *         - A11Y-R6 全量逐元素真实 DOM 取证结果未被篡改（含明细指纹复核）
 *         - JAVA-S6 为纯 append-only 只读登记（10 条口径矩阵全 rewriteAction=none）
 *         - 9 份受监视资产 / 6 份历史 A11Y 证据 / 4 份演示与证据链基线零改写
 *         - 11 份新增资产字节未被改写、冻结采集器未被偷偷改判定
 *         - DECISION-LIST.md 为纯 append（历史前缀 sha256 硬编码证明，不依赖 git 状态）
 *         - 不翻盘验收判定 / 不越权扩大授权范围
 *
 * 纪律：
 *   - 只读校验：不改写任何既有证据 / 源码 / 配置 / 数据。
 *   - 唯一写入是本领域新证据 docs/S6-R6-IMPLEMENTATION-VERDICT-2026-11-29.json。
 *   - --check-only 模式完全不写文件，可任意复跑。
 *   - 全部基线为 2026-11-29 实施轮定稿时点硬编码值，不读取 git 工作区状态；
 *     因此提交前 / 提交后 --check-only 判定不变。
 *   - 变异自证全部在内存副本上执行，不触碰磁盘。
 *   - 新增文件不带 DEPLOY- 前缀，避免进入 evidence-chain-probe.cjs R3 扫描域。
 *   - 不重跑被冻结的 deploy/feasibility-list-verdict.cjs，仅校验其字节未被改写。
 *
 * 运行：node deploy/s6-r6-implementation-verdict.cjs
 *       node deploy/s6-r6-implementation-verdict.cjs --check-only
 */
'use strict'

const fs = require('fs')
const path = require('path')
const crypto = require('crypto')

const ROOT = path.resolve(__dirname, '..')
const rp = (p) => path.join(ROOT, p)
const OUT = rp('docs/S6-R6-IMPLEMENTATION-VERDICT-2026-11-29.json')
const CHECK_ONLY = process.argv.includes('--check-only')

const R6_JSON = 'docs/A11Y-R6-CONTRAST-2026-11-29.json'
const R6_ELEMENTS = 'docs/A11Y-R6-CONTRAST-ELEMENTS-2026-11-29.json'
const S6_JSON = 'docs/JAVA-SNAPSHOT-CALIBER-MATRIX-2026-11-29.json'
const DECISION_LIST = 'docs/DECISION-LIST.md'
const FROZEN_COLLECTOR = 'deploy/feasibility-list-verdict.cjs'

/* ---------- 2026-11-29 实施轮定稿时点基线（硬编码，保证可复现） ---------- */
/* 9 份受监视历史资产：DECISION-LIST.md 取 §12.20 纯 append 后的定稿时点值 */
const WATCHED_BASELINE = {
  'docs/PRD.md': '0c1a56da36970d6ce93472558221152b312172704381bec7a5530825c62985b2',
  'docs/README.md': '075751a74f300bac25efc2b15018471593fffbe9dad39fb250f742e84ba892a2',
  'docs/BUSINESS-CLOSURE-REVIEW-2026-11-14.md': '1b441ef0c52988b974c70002077128794bf0ac44f1f28aa1c7c6c8cb838f25b1',
  'docs/BUSINESS-CLOSURE-REVIEW-2026-11-25.md': '421b49968788f156184053d987e20d19fe14e6d5a18d08f8fa3c8d8b3345da20',
  'docs/DECISION-LIST.md': 'adf0e9ac5df55b9ba77cc2514500da103c82391a694ccc4d5b534eea32e227d3',
  'docs/ACCEPTANCE-MATRIX.md': '0cf244acb73e33695f561c0beddb19d038dd7bb02f5d27c79f81b5bbbdb0e9e3',
  'app/src/router/index.ts': '7ac28ca803a449a398b1fc00dacc10821ea911dfbbdf7ef77331927d3f599650',
  'app/src/domain/locale.ts': '6db8a3c123a723893d4884e1bf7775f644994791868c88835acff7524083648d',
  'docs/EXPERT-REVIEW-RECHECK-2026-11-23.md': 'cafe5dfb48124dcb61f2a8ef4e42ce069e195a43bf9b534bc05332225cd585c4'
}
const A11Y_EVIDENCE_BASELINE = {
  'docs/A11Y-EVIDENCE.json': '342903f3066285ee217ee31cdb833401df5cb88853c5ece8a63f995eed1c1c59',
  'docs/A11Y-EVIDENCE.md': 'b2d9059ad8e522ed0cade738df56351c88f3d72fa4c18f4be622ce6a60dde69c',
  'docs/A11Y-KEYBOARD.json': '332bc29ca042b79cf0fea91dafce99a0ad36837c3f3286b7a307daa6dbc236f6',
  'docs/A11Y-KEYBOARD.md': 'e6699978aedb68fe1bde55f881121e74bb38f758a4122965d0563a5bbd11a7b0',
  'docs/A11Y-OVERLAY.json': '725224752ec01d83b477b045920128e322a253d9e717fa91fbf8677ec70e778a',
  'docs/A11Y-OVERLAY.md': 'c344985ff5426b40b493496cf43817f401c73f616f2d8e72745d42f227e78ecb'
}
const DEMO_BASELINE = {
  'server/data/state-T-1001.json': '85af15a8c8e8a92fd5985303072116a53cf5f66d99c44d160a689af1759a3b4f',
  'server/data/audit-T-1001.json': '3727251ba41fa006609f2b9ce6fb3dd5925d84dd0026402dfc39b066b7cb85c5',
  'docs/DEPLOY-EVIDENCE-CHAIN-2026-11-27.json': '1ec190427f18a56818892a08508d5a658be163c7bf1f00ac01773bb0e7470544',
  'docs/DEPLOY-GATE-ISOLATED-2026-11-26.json': '7745733dcccc1c2ae99e9826ab0139562294b57621f8abfebf969393a0a15003'
}
/* 11 份新增资产字节基线（上一轮 5 份清单资产 + 本轮 6 份 R6/S6 资产）。
   不含本采集器 / 判定 JSON / 实施主报告 / 记忆文件 —— 避免自指。 */
const NEW_ASSET_BASELINE = {
  'docs/A11Y-REMAINING-FEASIBILITY-2026-11-29.json': 'df57342cc9666ae824c476d56d4d5e59be998a36d8163c6cf9eb945572a0835e',
  'docs/JAVA-SNAPSHOT-FEASIBILITY-2026-11-29.json': 'd69443ff104f9e982186ccc8e7ed00c82833ab98340b4240734dba019181c091',
  'docs/FEASIBILITY-LISTS-2026-11-29.md': 'f1e38a534a342659a2acdc215a90e2534b93cc5b6a47374c775af1b06b599f4a',
  'docs/FEASIBILITY-LIST-VERDICT-2026-11-29.json': 'ec66a1bf3176d2c84e798115cf137ca2ce1831a908cbd3a78c826d4b9ac4afca',
  'deploy/feasibility-list-verdict.cjs': 'ac46b9965fbe29d4ed6585b7ee1acb14d1261178f8e88b6ebbb134e8d2ec3c7c',
  'deploy/a11y-r6-contrast-verify.cjs': '0eb5202a9fb2c9768e969b8aae96f82b9eb84d0a18ef478a329990f43cb1e44f',
  'docs/A11Y-R6-CONTRAST-2026-11-29.json': '93f935ece592f9ea985d08d37a3f3d8e869db4319253333ed9fc636dfdbeb79d',
  'docs/A11Y-R6-CONTRAST-2026-11-29.md': 'fdb6fd613d60101e03510396938d9cb4472cd935c94055fcf0eda0e62c8d8a54',
  'docs/A11Y-R6-CONTRAST-ELEMENTS-2026-11-29.json': 'bc858cfb356c8e71ffc5823583644dce35c697138a7e3c72bc75294038f2f6a3',
  'docs/JAVA-SNAPSHOT-CALIBER-MATRIX-2026-11-29.json': '5d42ddb76018f6622553e8190fdffb686a078344b48a8b641ce4fcb6d79fe4ef',
  'docs/JAVA-SNAPSHOT-CALIBER-MATRIX-2026-11-29.md': '50e5099e87da578c5e03677f7697d284917b072aae456e037659536a3097b997'
}
/* §12.19 版（HEAD 9bc655b）DECISION-LIST.md 全文 sha256 与字符数。
   与冻结采集器 deploy/feasibility-list-verdict.cjs 的 WATCHED_BASELINE 登记值一致。 */
const DECISION_LIST_HISTORY_SHA256 = '167f401efe0959a10b702d682adaa49cbe3cfa011c920384abc5bfd21e42bc4f'
const DECISION_LIST_HISTORY_LEN = 57787
const DECISION_LIST_CURRENT_LEN = 61005
const ELEMENT_DIGEST = 'a61dd9308c10f962956d11f552fd532e9ee822698b30ee3d6852118b39b4ce8d'
const JSONCOUNT_BASELINE = 17
const GRANTED_SCOPE = ['A11Y-R6', 'JAVA-S6']
const CAL_IDS = Array.from({ length: 10 }, (_, i) => 'CAL-' + String(i + 1).padStart(2, '0'))
const ZERO_KEYS = ['historicalReportsRewritten', 'historicalNumbersRewritten', 'historicalEvidenceJsonRewritten', 'configChanges', 'srcChanges', 'composeChanges', 'openapiChanges', 'gateReruns', 'runtimeV1Requests']
const NEW_FILES = [
  'docs/A11Y-REMAINING-FEASIBILITY-2026-11-29.json',
  'docs/JAVA-SNAPSHOT-FEASIBILITY-2026-11-29.json',
  'docs/FEASIBILITY-LISTS-2026-11-29.md',
  'docs/FEASIBILITY-LIST-VERDICT-2026-11-29.json',
  'deploy/feasibility-list-verdict.cjs',
  '.workbuddy/memory/2026-11-29.md',
  'deploy/a11y-r6-contrast-verify.cjs',
  'docs/A11Y-R6-CONTRAST-2026-11-29.json',
  'docs/A11Y-R6-CONTRAST-2026-11-29.md',
  'docs/A11Y-R6-CONTRAST-ELEMENTS-2026-11-29.json',
  'docs/JAVA-SNAPSHOT-CALIBER-MATRIX-2026-11-29.json',
  'docs/JAVA-SNAPSHOT-CALIBER-MATRIX-2026-11-29.md',
  'docs/S6-R6-IMPLEMENTATION-2026-11-29.md',
  'docs/S6-R6-IMPLEMENTATION-VERDICT-2026-11-29.json',
  'deploy/s6-r6-implementation-verdict.cjs'
]

/* ---------- 工具 ---------- */
function sha256File(p) {
  return crypto.createHash('sha256').update(fs.readFileSync(rp(p))).digest('hex')
}
function shaText(s) {
  return crypto.createHash('sha256').update(Buffer.from(s, 'utf8')).digest('hex')
}
function readJson(p) {
  return JSON.parse(fs.readFileSync(rp(p), 'utf8'))
}
function shaMap(files) {
  const o = {}
  files.forEach((f) => { o[f] = fs.existsSync(rp(f)) ? sha256File(f) : 'MISSING' })
  return o
}
function eqSet(a, b) {
  const x = Array.isArray(a) ? a : []
  const y = Array.isArray(b) ? b : []
  return x.length === y.length && x.slice().sort().join('|') === y.slice().sort().join('|')
}

/* ---------- 判定（纯函数，供变异自证在内存副本上复跑） ---------- */
function evaluate(p) {
  const rules = []
  const add = (id, ok, detail) => rules.push({ id, ok: !!ok, detail: String(detail) })
  const r6 = p.r6 || {}
  const s6 = p.s6 || {}
  const m = r6.metrics || {}
  const so = r6.sameOriginEvidence || {}
  const z = r6.zeroRewrite || {}
  const au = s6.authorization || {}
  const cm = Array.isArray(s6.caliberMatrix) ? s6.caliberMatrix : []
  const zd = s6.zeroRewriteDeclaration || {}
  const sr = s6.standingRulings || {}
  const ac = r6.acceptanceNotFlipped || {}

  /* R1 授权链：仅 2 项、原始冲突如实登记、AI 未代拍板、其余 10 项维持 undecided */
  add('R1',
    s6.verdict === 'JAVA_S6_CALIBER_MATRIX_APPEND_ONLY_NO_REWRITE' &&
    eqSet(au.grantedScope, GRANTED_SCOPE) &&
    au.othersMaintained === 10 && (au.othersIds || []).length === 10 &&
    au.conflictDeclared === true && au.aiDidNotDecide === true &&
    au.rawBallot && au.rawBallot.Q4_overall === '按 AI 建议 (Recommended)' &&
    /decided=false/.test(au.undecidedMaintained || ''),
    `scope=${JSON.stringify(au.grantedScope)} others=${au.othersMaintained} conflict=${au.conflictDeclared}`)

  /* R2 A11Y-R6 全量取证指标 + 8/8 + 9/9 + 零写入 */
  add('R2',
    r6.verdict === 'A11Y_R6_CONTRAST_REAL_DOM_VERIFIED' &&
    r6.passedRules === 8 && r6.totalRules === 8 &&
    r6.mutationSelfTest && r6.mutationSelfTest.total === 9 && r6.mutationSelfTest.passed === 9 && r6.mutationSelfTest.allPass === true &&
    m.routesTotal === 104 && m.pagesVisited === 104 && m.failedRoutes === 0 && m.routesCovered === 104 &&
    m.elementsCollected === 20560 && m.contrastOk === 19787 && m.contrastBelowAA === 773 &&
    m.writeAttempts === 0 && m.nonGetAborted === 0,
    `routes=${m.routesTotal}/${m.pagesVisited} elements=${m.elementsCollected} belowAA=${m.contrastBelowAA} writes=${m.writeAttempts} rules=${r6.passedRules}/${r6.totalRules}`)

  /* R3 同源双证 + 6 组令牌活比对 + 静态基线零改写 + 三份还原兜底 */
  const sb = r6.staticBaselineCrossReference || {}
  const sbc = sb.current || {}
  add('R3',
    so.formulaGuard === true && so.sameOrigin === true && so.pageChannelAvailable === true &&
    Array.isArray(so.pageRatios) && so.pageRatios.length === 6 &&
    JSON.stringify(so.pageRatios) === JSON.stringify(so.nodePairRatios) &&
    (so.pairs || []).length === 6 &&
    z.restoreAllMatch === true && z.demoUnchanged === true && z.chainUnchanged === true && z.staticCountsUnchanged === true &&
    sb.unchanged === true && sbc.totalElements === 4867 && sbc.keyboardViolationCount === 27 &&
    sbc.labelViolationCount === 0 && sbc.focusIndicatorMissing === 4,
    `formula=${so.formulaGuard} sameOrigin=${so.sameOrigin} pageChannel=${so.pageChannelAvailable} pairs=${(so.pairs || []).length} restore=${z.restoreAllMatch}`)

  /* R4 明细指纹：按 R6 脚本原算法 sha256(JSON.stringify(JSON.parse(明细))) 复核，非文件字节 */
  add('R4',
    r6.elementDigest === ELEMENT_DIGEST &&
    p.elementDigestRecomputed === ELEMENT_DIGEST &&
    p.elementCount === 20560 && r6.elementCount === 20560,
    `digest=${String(r6.elementDigest).slice(0, 12)}… recomputed=${String(p.elementDigestRecomputed).slice(0, 12)}… count=${p.elementCount}`)

  /* R5 JAVA-S6 口径矩阵 10 条全 none + 零改写声明全 0 + 权威裁决口径不变 */
  add('R5',
    cm.length === 10 && eqSet(cm.map((x) => x && x.id), CAL_IDS) &&
    cm.every((x) => x && x.rewriteAction === 'none' && x.historicalValuePreserved === true) &&
    ZERO_KEYS.every((k) => zd[k] === 0) &&
    /Node/.test(sr.productionBackend || '') && /8787/.test(sr.productionBackend || '') &&
    /不宣称/.test(sr.noClaim || '') &&
    !!(s6.distinctionFromPriorRound && s6.distinctionFromPriorRound.thisRound),
    `caliber=${cm.length} none=${cm.filter((x) => x && x.rewriteAction === 'none').length} zeros=${ZERO_KEYS.filter((k) => zd[k] === 0).length}/9`)

  /* R6 9 份受监视历史资产 sha256 零改写（DECISION-LIST 取 §12.20 定稿时点） */
  const watchedOk = Object.keys(WATCHED_BASELINE).every((f) => p.watched[f] === WATCHED_BASELINE[f])
  add('R6', watchedOk,
    `watchedZeroRewrite=${Object.keys(WATCHED_BASELINE).filter((f) => p.watched[f] === WATCHED_BASELINE[f]).length}/9`)

  /* R7 6 份历史 A11Y 证据 sha256 零改写 */
  const evOk = Object.keys(A11Y_EVIDENCE_BASELINE).every((f) => p.a11yEvidence[f] === A11Y_EVIDENCE_BASELINE[f])
  add('R7', evOk,
    `a11yEvidenceZeroRewrite=${Object.keys(A11Y_EVIDENCE_BASELINE).filter((f) => p.a11yEvidence[f] === A11Y_EVIDENCE_BASELINE[f]).length}/6`)

  /* R8 4 份演示数据 / 证据链基线 sha256 零改写 */
  const demoOk = Object.keys(DEMO_BASELINE).every((f) => p.baseline[f] === DEMO_BASELINE[f])
  add('R8', demoOk,
    `demoAndChainZeroRewrite=${Object.keys(DEMO_BASELINE).filter((f) => p.baseline[f] === DEMO_BASELINE[f]).length}/4`)

  /* R9 11 份新增资产字节零改写 + 冻结采集器仍登记 §12.19 授权前时点基线（未被偷偷改写判定） */
  const assetOk = Object.keys(NEW_ASSET_BASELINE).every((f) => p.assets[f] === NEW_ASSET_BASELINE[f])
  add('R9', assetOk && p.frozenCollectorBaselineIntact === true,
    `newAssetZeroRewrite=${Object.keys(NEW_ASSET_BASELINE).filter((f) => p.assets[f] === NEW_ASSET_BASELINE[f]).length}/11 frozenIntact=${p.frozenCollectorBaselineIntact}`)

  /* R10 append-only 证明：硬编码历史前缀 sha256，不依赖 git 状态，提交后仍可复跑 */
  add('R10',
    p.decisionListPrefixSha === DECISION_LIST_HISTORY_SHA256 &&
    p.decisionListLen === DECISION_LIST_CURRENT_LEN &&
    p.decisionListLen > DECISION_LIST_HISTORY_LEN &&
    p.decisionListHas1220 === true,
    `historySha=${String(p.decisionListPrefixSha).slice(0, 12)}… len=${p.decisionListLen}/${DECISION_LIST_HISTORY_LEN} has12.20=${p.decisionListHas1220}`)

  /* R11 命名约束：新增文件不带 DEPLOY- 前缀，jsonCount 维持 17 */
  const noDeployPrefix = (p.newFileNames || []).every((f) => !/^docs\/DEPLOY-/.test(f))
  add('R11', noDeployPrefix && p.jsonCount === JSONCOUNT_BASELINE,
    `noDeployPrefix=${noDeployPrefix} jsonCount=${p.jsonCount}/${JSONCOUNT_BASELINE}`)

  /* R12 不翻盘 / 不越权 / 待拍板 10 项 */
  add('R12',
    /非验收判定/.test(r6.verdictNature || '') &&
    /不翻盘/.test(s6.note || '') &&
    /⏸/.test(ac.status || '') && ac.releaseWording === '内测 / 演示版' &&
    /10 项/.test(s6.pendingUserDecision || ''),
    `acceptanceHold=${/⏸/.test(ac.status || '')} release=${ac.releaseWording} pending10=${/10 项/.test(s6.pendingUserDecision || '')}`)

  return {
    ok: rules.every((r) => r.ok),
    rules,
    metrics: {
      grantedScope: Array.isArray(au.grantedScope) ? au.grantedScope.length : 0,
      othersMaintained: au.othersMaintained,
      r6Routes: m.routesTotal,
      r6Elements: m.elementsCollected,
      r6BelowAA: m.contrastBelowAA,
      r6WriteAttempts: m.writeAttempts,
      r6Rules: `${r6.passedRules}/${r6.totalRules}`,
      r6Mutation: r6.mutationSelfTest ? `${r6.mutationSelfTest.passed}/${r6.mutationSelfTest.total}` : 'n/a',
      s6CaliberEntries: cm.length,
      s6RewriteNone: cm.filter((x) => x && x.rewriteAction === 'none').length,
      watchedZeroRewrite: Object.keys(WATCHED_BASELINE).filter((f) => p.watched[f] === WATCHED_BASELINE[f]).length,
      a11yEvidenceZeroRewrite: Object.keys(A11Y_EVIDENCE_BASELINE).filter((f) => p.a11yEvidence[f] === A11Y_EVIDENCE_BASELINE[f]).length,
      demoAndChainZeroRewrite: Object.keys(DEMO_BASELINE).filter((f) => p.baseline[f] === DEMO_BASELINE[f]).length,
      newAssetZeroRewrite: Object.keys(NEW_ASSET_BASELINE).filter((f) => p.assets[f] === NEW_ASSET_BASELINE[f]).length,
      elementDigestMatch: p.elementDigestRecomputed === r6.elementDigest,
      decisionListHistoryPrefixSha: p.decisionListPrefixSha,
      decisionListCurrentSha: p.watched['docs/DECISION-LIST.md'],
      jsonCount: p.jsonCount
    }
  }
}

/* ---------- 采集（只读） ---------- */
const decisionText = fs.readFileSync(rp(DECISION_LIST), 'utf8')
const elementsArr = JSON.parse(fs.readFileSync(rp(R6_ELEMENTS), 'utf8'))
const frozenSrc = fs.readFileSync(rp(FROZEN_COLLECTOR), 'utf8')

const payload = {
  r6: readJson(R6_JSON),
  s6: readJson(S6_JSON),
  watched: shaMap(Object.keys(WATCHED_BASELINE)),
  a11yEvidence: shaMap(Object.keys(A11Y_EVIDENCE_BASELINE)),
  baseline: shaMap(Object.keys(DEMO_BASELINE)),
  assets: shaMap(Object.keys(NEW_ASSET_BASELINE)),
  elementDigestRecomputed: crypto.createHash('sha256').update(JSON.stringify(elementsArr)).digest('hex'),
  elementCount: elementsArr.length,
  decisionListLen: decisionText.length,
  decisionListPrefixSha: shaText(decisionText.slice(0, DECISION_LIST_HISTORY_LEN)),
  decisionListHas1220: decisionText.includes('### 12.20'),
  frozenCollectorBaselineIntact: frozenSrc.includes(`'docs/DECISION-LIST.md': '${DECISION_LIST_HISTORY_SHA256}'`),
  newFileNames: NEW_FILES,
  jsonCount: fs.readdirSync(rp('docs')).filter((f) => /^DEPLOY-.*\.json$/.test(f) && !/^DEPLOY-EVIDENCE-CHAIN-/.test(f)).length
}

/* ---------- 死 / 活 / 空样本变异自证（全内存，不落盘） ---------- */
const clone = () => JSON.parse(JSON.stringify(payload))
function mutation(name, expect, fn) {
  const c = clone()
  fn(c)
  const r = evaluate(c)
  const actual = r.ok ? 'PASS' : 'FAIL'
  return { name, expect, actual, pass: expect === actual, failedRules: r.rules.filter((x) => !x.ok).map((x) => x.id) }
}
const mutations = [
  mutation('D1 死样本：writeAttempts 改 1（零写入红线破）', 'FAIL', (c) => { c.r6.metrics.writeAttempts = 1 }),
  mutation('D2 死样本：elementDigest 被篡改（明细与主证据失配）', 'FAIL', (c) => { c.r6.elementDigest = '00'.repeat(32) }),
  mutation('D3 死样本：授权范围偷偷加入 JAVA-S5（越权改变生产拓扑）', 'FAIL', (c) => { c.s6.authorization.grantedScope.push('JAVA-S5') }),
  mutation('D4 死样本：历史 A11Y 证据 sha256 被改写', 'FAIL', (c) => { c.a11yEvidence['docs/A11Y-EVIDENCE.json'] = '00'.repeat(32) }),
  mutation('D5 死样本：DECISION-LIST.md 定稿时点漂移（模拟再追加新节）', 'FAIL', (c) => { c.watched['docs/DECISION-LIST.md'] = '00'.repeat(32) }),
  mutation('D6 空样本：R6 主证据置空对象（fail-closed）', 'FAIL', (c) => { c.r6 = {} }),
  mutation('L1 活样本：原样副本', 'PASS', () => {}),
  mutation('L2 活样本：追加无关字段', 'PASS', (c) => { c.s6.assemblyNote = 'harmless' }),
  mutation('L3 活样本：口径矩阵重排（按 id 集合判定，不依赖顺序）', 'PASS', (c) => { c.s6.caliberMatrix.reverse() })
]
const mutationOk = mutations.every((x) => x.pass)
const verdict = evaluate(payload)

const result = {
  verdict: verdict.ok && mutationOk ? 'S6_R6_IMPLEMENTATION_APPEND_ONLY_VERIFIED' : 'S6_R6_IMPLEMENTATION_VERIFY_FAILED',
  verdictNature: 'A11Y-R6 + JAVA-S6 逐项授权实施结果的可复现只读校验；非验收判定、非整改、非翻盘、非放行',
  implementationDate: '2026-11-29',
  generatedAt: new Date().toISOString(),
  authorizationChain: {
    rawBallot: payload.s6.authorization.rawBallot,
    conflictDeclared: payload.s6.authorization.conflictDeclared,
    conflictResolutionRule: payload.s6.authorization.conflictResolutionRule,
    grantedScope: payload.s6.authorization.grantedScope,
    othersMaintained: payload.s6.authorization.othersMaintained,
    othersIds: payload.s6.authorization.othersIds,
    userConfirmation: payload.s6.authorization.userConfirmation,
    aiDidNotDecide: payload.s6.authorization.aiDidNotDecide,
    disclosure: payload.s6.authorization.disclosure
  },
  rules: verdict.rules,
  passedRules: verdict.rules.filter((r) => r.ok).length,
  totalRules: verdict.rules.length,
  metrics: verdict.metrics,
  mutationSelfTest: {
    total: mutations.length,
    passed: mutations.filter((m) => m.pass).length,
    allPass: mutationOk,
    samples: mutations
  },
  appendOnlyEvidence: {
    mechanism: '硬编码 §12.19 版全文 sha256 + 当前全文 sha256 双基线，不读取 git 工作区状态',
    historySha256: DECISION_LIST_HISTORY_SHA256,
    historyLength: DECISION_LIST_HISTORY_LEN,
    currentSha256: WATCHED_BASELINE['docs/DECISION-LIST.md'],
    currentLength: DECISION_LIST_CURRENT_LEN,
    addedChars: DECISION_LIST_CURRENT_LEN - DECISION_LIST_HISTORY_LEN,
    startsWithHistoryPrefix: payload.decisionListPrefixSha === DECISION_LIST_HISTORY_SHA256,
    gitDiffNumstatAtCapture: '22 / 0',
    gitDiffNote: '采集时点 git diff --numstat -- docs/DECISION-LIST.md = 22/0（仅新增行、零删除行）；此为时点事实登记，采集器不依赖它。提交后该 diff 归零，但历史前缀 sha256 与当前全文 sha256 两条硬基线仍成立，故 --check-only 判定不变。',
    sections: ['§12.19 两份只读可行性清单汇编（已在 9bc655b 提交）', '§12.20 A11Y-R6 + JAVA-S6 逐项授权实施（本轮纯 append）']
  },
  frozenCollectorNote: {
    file: FROZEN_COLLECTOR,
    sha256: NEW_ASSET_BASELINE[FROZEN_COLLECTOR],
    baselineRegistered: DECISION_LIST_HISTORY_SHA256,
    intact: payload.frozenCollectorBaselineIntact,
    disposition: '因 §12.20 纯 append 使 DECISION-LIST.md 由 167f401e… 变为 adf0e9ac…，按 §12.18 先例冻结为「授权前时点基线采集器」：不重跑 / 不改写判定 / 不以其判定当前状态。本采集器 R9 额外证明其字节与基线登记值均未被改写（防止偷偷把基线改成当前时点来制造「翻盘」）。'
  },
  zeroChange: {
    implementationBeyondGrantedScope: 0,
    historicalEvidenceRewritten: 0,
    historicalNumbersRewritten: 0,
    staticBaselineRewritten: 0,
    serverDataTouched: false,
    appSrcChanged: false,
    ciConfigChanged: false,
    backendTopologyChanged: false,
    acceptanceConclusionFlipped: 0,
    runtimeV1Requests: 0
  },
  caliberNotes: [
    'R4 明细指纹按 R6 脚本原算法 sha256(JSON.stringify(JSON.parse(明细))) 复核；明细文件字节 sha256 为 bc858cfb…，与 elementDigest 不同属正常（序列化口径不同），不得误判为失配。',
    'R9 的 11 份新增资产不含本采集器 / 判定 JSON / 实施主报告 / 记忆文件，避免自指；本采集器只写 docs/S6-R6-IMPLEMENTATION-VERDICT-2026-11-29.json。',
    '新增文件均不带 DEPLOY- 前缀，evidence-chain-probe.cjs R3 扫描域 jsonCount 维持 17；deploy/*.cjs 由 26→27→28，evidence-chain-verdict.cjs 为下界断言不受影响；本轮不重跑 evidence-chain-probe.cjs / 三件套 / 六门禁。',
    'DECISION-LIST.md §12.20 表格已预告本采集器与判定证据；本采集器 R10 用硬编码历史前缀 sha256 证明 append-only，比 git diff --numstat 更抗提交后漂移。'
  ],
  reproductionNote: '复跑会因 generatedAt 产生不同字节，但 R1~R12 判定字段、2 项授权范围、104/104 路由 / 20560 元素 / 773 低于 AA 的指标、9+6+4+11 份资产 sha256 活比对与 9/9 变异自证结果保持不变。全部基线为硬编码定稿时点值，不读取 git 状态，故提交前后 --check-only 判定一致。--check-only 模式完全不写文件。',
  pendingUserDecision: '其余 10 项（A11Y-R1~R5、JAVA-S1~S5）维持 needsAuthorization=true / decided=false；A11Y-D4、EVM-D4-A/B/C、Java 历史未决快照、5 项外部依赖、#121 均维持原状。AI 未代替项目方拍板，未把 (b)/(c) 类动作包装成可实施项。'
}

if (!CHECK_ONLY) {
  fs.writeFileSync(OUT, JSON.stringify(result, null, 2) + '\n')
}

console.log(`VERDICT=${result.verdict}`)
console.log(`RULES=${result.passedRules}/${result.totalRules} MUTATION=${result.mutationSelfTest.passed}/${result.mutationSelfTest.total}`)
console.log(`METRICS=${JSON.stringify(result.metrics)}`)
if (!verdict.ok) console.log('FAILED_RULES=' + verdict.rules.filter((r) => !r.ok).map((r) => r.id + ':' + r.detail).join(' | '))
if (!mutationOk) console.log('FAILED_MUTATIONS=' + mutations.filter((m) => !m.pass).map((m) => m.name).join(' | '))
console.log(`OUT=${CHECK_ONLY ? '(check-only, 未写文件)' : 'docs/S6-R6-IMPLEMENTATION-VERDICT-2026-11-29.json'}`)
process.exit(verdict.ok && mutationOk ? 0 : 1)
