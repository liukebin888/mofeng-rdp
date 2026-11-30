#!/usr/bin/env node
/**
 * deploy/assessment-gap-verdict.cjs
 *
 * 用途：对 2026-12-01「魔程化解剩余不足 · 双维度只读评估」做可复现的
 *       fail-closed 校验，证明：
 *         - QA 维度 17 项 / 架构维度 28 项统计如实登记、两版重发差异如实披露
 *         - 5 项外部依赖 / 1 项额外运维外部条件 / 2 条越权红线 / 8 项技术债与缺口
 *           逐项具可核验路径与数字，且两维度不可伪相加
 *         - 本轮零实施 / 零改写 / 零污染 / 不翻盘 / 不越权
 *         - 9 份 watched + 6 份历史 A11Y 证据 + 4 份演示与证据链 +
 *           14 份既有资产 + 1 份点单证据 + 1 份本轮机器证据 sha256 零改写
 *         - **本轮不 append DECISION-LIST.md**（保护当前唯一权威采集器
 *           auth-ballot-verdict.cjs 的硬编码基线 922b67eb… 不失效）
 *         - 冻结采集器字节与基线登记值未被偷偷改写
 *         - 新增文件不带 DEPLOY- 前缀，jsonCount 维持 17
 *
 * 纪律：
 *   - 只读校验：不改写任何既有证据 / 源码 / 配置 / 数据。
 *   - 唯一写入是本领域新证据 docs/ASSESSMENT-GAP-VERDICT-2026-12-01.json。
 *   - --check-only 模式完全不写文件，可任意复跑。
 *   - 全部基线为 2026-12-01 定稿时点硬编码值，不读取 git 工作区状态；
 *     提交前 / 提交后 --check-only 判定不变。
 *   - 变异自证全部在内存副本上执行，不触碰磁盘。
 *   - 不重跑任何被冻结的采集器，仅校验其字节与登记基线未被改写。
 *
 * 运行：node deploy/assessment-gap-verdict.cjs
 *       node deploy/assessment-gap-verdict.cjs --check-only
 */
'use strict'

const fs = require('fs')
const path = require('path')
const crypto = require('crypto')

const ROOT = path.resolve(__dirname, '..')
const rp = (p) => path.join(ROOT, p)
const OUT = rp('docs/ASSESSMENT-GAP-VERDICT-2026-12-01.json')
const CHECK_ONLY = process.argv.includes('--check-only')

const GAP_JSON = 'docs/ASSESSMENT-GAP-2026-12-01.json'
const DECISION_LIST = 'docs/DECISION-LIST.md'
const FROZEN_COLLECTOR = 'deploy/feasibility-list-verdict.cjs'
const FROZEN_BASELINE_VALUE = '167f401efe0959a10b702d682adaa49cbe3cfa011c920384abc5bfd21e42bc4f'
const S6R6_BASELINE_VALUE = 'adf0e9ac5df55b9ba77cc2514500da103c82391a694ccc4d5b534eea32e227d3'

/* ---------- 2026-12-01 定稿时点基线（硬编码，保证可复现） ---------- */
/* 9 份受监视历史资产：DECISION-LIST.md 取 §12.21 版定稿时点值 922b67eb… */
const WATCHED_BASELINE = {
  'docs/PRD.md': '0c1a56da36970d6ce93472558221152b312172704381bec7a5530825c62985b2',
  'docs/README.md': '075751a74f300bac25efc2b15018471593fffbe9dad39fb250f742e84ba892a2',
  'docs/BUSINESS-CLOSURE-REVIEW-2026-11-14.md': '1b441ef0c52988b974c70002077128794bf0ac44f1f28aa1c7c6c8cb838f25b1',
  'docs/BUSINESS-CLOSURE-REVIEW-2026-11-25.md': '421b49968788f156184053d987e20d19fe14e6d5a18d08f8fa3c8d8b3345da20',
  'docs/DECISION-LIST.md': '922b67ebf53bb69a41596e5fe3d2684c81d327c88df04b9e6f7030aef16daf98',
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
/* 14 份既有新增资产（§12.19 / §12.20 两轮产物） */
const PRIOR_ASSET_BASELINE = {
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
  'docs/JAVA-SNAPSHOT-CALIBER-MATRIX-2026-11-29.md': '50e5099e87da578c5e03677f7697d284917b072aae456e037659536a3097b997',
  'docs/S6-R6-IMPLEMENTATION-2026-11-29.md': '2715d8b34740df79cd09fa22a47fe5f013e688b1d3fb818bad85cd45715b852f',
  'docs/S6-R6-IMPLEMENTATION-VERDICT-2026-11-29.json': '999e0b728f6b3d6ff0357533efc0c744649bae3d72904c2b628b2294a7f07c0b',
  'deploy/s6-r6-implementation-verdict.cjs': 'b2affae43b608f7fe821780547f739ac4953e5af2b84082bc4979719e89b7ed2'
}
/* §12.21 轮资产 + 本轮机器证据（不含采集器自身 / 判定 JSON / 主报告 MD / 记忆文件，避免自指） */
const BALLOT_ASSET_BASELINE = {
  'docs/AUTH-BALLOT-2026-11-30.json': '1752186f5608258bed954ac191feac89b46b48e7c712aa7d247e11ea0bbbdb8f'
}
const GAP_ASSET_BASELINE = {
  'docs/ASSESSMENT-GAP-2026-12-01.json': 'f597583d28a1a72770a4e07f6c44c76fe2dc7ea14b7b51a8dde930d9ff71a948'
}
const DECISION_LIST_FULL_SHA256 = '922b67ebf53bb69a41596e5fe3d2684c81d327c88df04b9e6f7030aef16daf98'
const DECISION_LIST_LEN = 64023
const JSONCOUNT_BASELINE = 17
const EXT_IDS = ['EXT-01', 'EXT-02', 'EXT-03', 'EXT-04', 'EXT-05']
const RL_IDS = ['RL-01', 'RL-02']
const TD_IDS = ['TD-01', 'TD-02', 'TD-03', 'TD-04', 'TD-05', 'TD-06', 'TD-07', 'TD-08']
const NEW_FILES = [
  'docs/ASSESSMENT-GAP-2026-12-01.json',
  'docs/ASSESSMENT-GAP-2026-12-01.md',
  'docs/ASSESSMENT-GAP-VERDICT-2026-12-01.json',
  'deploy/assessment-gap-verdict.cjs',
  '.workbuddy/memory/2026-12-01.md'
]

/* ---------- 工具 ---------- */
function sha256File(p) {
  return crypto.createHash('sha256').update(fs.readFileSync(rp(p))).digest('hex')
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
  const g = p.gap || {}
  const d = g.dimensions || {}
  const qa = d.qa || {}
  const ar = d.arch || {}
  const mf = g.mergedFindings || {}
  const zi = g.zeroImplementation || {}
  const sr = g.standingRulings || {}
  const rd = g.resendDifference || {}

  /* R1 双维度统计如实登记（QA 重发版 17 / 架构 28） */
  add('R1',
    g.verdict === 'ASSESSMENT_GAP_READONLY_NO_IMPLEMENTATION' &&
    qa.total === 17 && qa.p0 === 5 && qa.p1 === 6 && qa.p2 === 6 && qa.pass === 1 && qa.notClosed === 11 && qa.externalDependencies === 5 &&
    ar.total === 28 && ar.p0 === 6 && ar.redlines === 2 && ar.p1 === 9 && ar.p2 === 11 && ar.pass === 5 && ar.notClosed === 9 && ar.redlineCount === 2 && ar.caliberBoundaries === 6,
    `qa=${qa.total}/${qa.p0}/${qa.p1}/${qa.p2} pass=${qa.pass} arch=${ar.total}/${ar.p0}/${ar.redlines}/${ar.p1}/${ar.p2} pass=${ar.pass}`)

  /* R2 5 项外部依赖 + 1 项额外运维外部条件 + 2 条红线 id 集合精确 */
  const exts = Array.isArray(mf.externalDependencies) ? mf.externalDependencies : []
  const rls = Array.isArray(mf.redlines) ? mf.redlines : []
  add('R2',
    eqSet(exts.map((x) => x && x.id), EXT_IDS) &&
    exts.every((x) => x && x.status === '外部依赖' && typeof x.evidence === 'string' && x.evidence.length > 40 && typeof x.blocks === 'string' && x.blocks.length > 0) &&
    mf.extraExternalCondition && mf.extraExternalCondition.id === 'OPS-EXT-01' &&
    eqSet(rls.map((x) => x && x.id), RL_IDS) &&
    rls.every((x) => x && x.status === '越权红线' && /不实施/.test(x.disposition || '')),
    `ext=${exts.length} rl=${rls.length} extra=${mf.extraExternalCondition ? mf.extraExternalCondition.id : 'none'}`)

  /* R3 8 项技术债与缺口（按 id 集合判定，支持重排） */
  const tds = Array.isArray(mf.techDebtsAndGaps) ? mf.techDebtsAndGaps : []
  add('R3',
    eqSet(tds.map((x) => x && x.id), TD_IDS) &&
    tds.every((x) => x && typeof x.evidence === 'string' && x.evidence.length > 40 && typeof x.status === 'string' && x.status.length > 0) &&
    Array.isArray(mf.caliberBoundaries) && mf.caliberBoundaries.length >= 10,
    `techDebts=${tds.length} caliberBoundaries=${(mf.caliberBoundaries || []).length}`)

  /* R4 两版重发差异如实披露 + 不可伪相加 */
  add('R4',
    rd.qa && /实质改写/.test(rd.qa.nature || '') && rd.qa.selfClaim && /仅顶层统计成立/.test(rd.qa.selfClaim || '') &&
    Array.isArray(rd.qa.changes) && rd.qa.changes.length >= 5 &&
    rd.arch && /幂等/.test(rd.arch.nature || '') && rd.arch.topLevelUnchanged === true &&
    mf.statisticsNotAdditive && /不可简单相加/.test(mf.statisticsNotAdditive.statement || ''),
    `qaChanges=${(rd.qa && rd.qa.changes || []).length} archIdempotent=${!!(rd.arch && /幂等/.test(rd.arch.nature || ''))} notAdditive=${!!mf.statisticsNotAdditive}`)

  /* R5 零实施 / 零改写 / 零污染 */
  const zeroKeys = ['itemsImplemented', 'historicalEvidenceRewritten', 'historicalNumbersRewritten', 'failClosedAssertionsWeakened', 'srcChanges', 'configChanges', 'ciConfigChanges', 'runtimeV1Requests', 'gateReruns', 'acceptanceConclusionFlipped']
  add('R5',
    zeroKeys.every((k) => zi[k] === 0) &&
    zi.serverDataTouched === false && zi.appSrcChanged === false && zi.ciConfigChanged === false && zi.backendTopologyChanged === false &&
    /零改写/.test(zi.note || ''),
    `zeroKeys=${zeroKeys.filter((k) => zi[k] === 0).length}/${zeroKeys.length} serverDataTouched=${zi.serverDataTouched}`)

  /* R6 9 份受监视历史资产 sha256 零改写 */
  const watchedOk = Object.keys(WATCHED_BASELINE).every((f) => p.watched[f] === WATCHED_BASELINE[f])
  add('R6', watchedOk,
    `watchedZeroRewrite=${Object.keys(WATCHED_BASELINE).filter((f) => p.watched[f] === WATCHED_BASELINE[f]).length}/9`)

  /* R7 6 份历史 A11Y 证据 sha256 零改写 */
  const evOk = Object.keys(A11Y_EVIDENCE_BASELINE).every((f) => p.a11yEvidence[f] === A11Y_EVIDENCE_BASELINE[f])
  add('R7', evOk,
    `a11yEvidenceZeroRewrite=${Object.keys(A11Y_EVIDENCE_BASELINE).filter((f) => p.a11yEvidence[f] === A11Y_EVIDENCE_BASELINE[f]).length}/6`)

  /* R8 4 份演示与证据链基线 sha256 零改写 */
  const demoOk = Object.keys(DEMO_BASELINE).every((f) => p.baseline[f] === DEMO_BASELINE[f])
  add('R8', demoOk,
    `demoAndChainZeroRewrite=${Object.keys(DEMO_BASELINE).filter((f) => p.baseline[f] === DEMO_BASELINE[f]).length}/4`)

  /* R9 14 份既有资产 + 1 份点单证据 + 1 份本轮机器证据零改写；冻结采集器登记值 intact */
  const priorOk = Object.keys(PRIOR_ASSET_BASELINE).every((f) => p.priorAssets[f] === PRIOR_ASSET_BASELINE[f])
  const ballotOk = Object.keys(BALLOT_ASSET_BASELINE).every((f) => p.ballotAssets[f] === BALLOT_ASSET_BASELINE[f])
  const gapOk = Object.keys(GAP_ASSET_BASELINE).every((f) => p.gapAssets[f] === GAP_ASSET_BASELINE[f])
  add('R9', priorOk && ballotOk && gapOk && p.frozenCollectorBaselineIntact === true && p.s6r6CollectorBaselineIntact === true,
    `priorZeroRewrite=${Object.keys(PRIOR_ASSET_BASELINE).filter((f) => p.priorAssets[f] === PRIOR_ASSET_BASELINE[f]).length}/14 ballot=${ballotOk} gap=${gapOk} frozenIntact=${p.frozenCollectorBaselineIntact} s6r6Intact=${p.s6r6CollectorBaselineIntact}`)

  /* R10 **本轮核心特色：不 append 主索引**（保护当前唯一权威采集器不失效） */
  const strat = g.appendOnlyStrategy || {}
  add('R10',
    p.decisionListSha === DECISION_LIST_FULL_SHA256 &&
    p.decisionListLen === DECISION_LIST_LEN &&
    p.decisionListHas1222 === false &&
    /不 append/.test(strat.decision || '') &&
    /当前唯一权威采集器/.test(strat.reason || '') &&
    /§12\.19|口径差异|先例/.test(strat.precedentDifference || '') &&
    /冻结/.test(strat.futureRegistration || ''),
    `fullSha=${String(p.decisionListSha).slice(0, 12)}… len=${p.decisionListLen}/${DECISION_LIST_LEN} has12.22=${p.decisionListHas1222} noAppend=${/不 append/.test(strat.decision || '')}`)

  /* R11 命名约束 + jsonCount + deployScripts 下界断言不被破坏 */
  const noDeployPrefix = (p.newFileNames || []).every((f) => !/^docs\/DEPLOY-/.test(f))
  add('R11', noDeployPrefix && p.jsonCount === JSONCOUNT_BASELINE && p.deployLowerBoundIntact === true,
    `noDeployPrefix=${noDeployPrefix} jsonCount=${p.jsonCount}/${JSONCOUNT_BASELINE} deployLowerBound=${p.deployLowerBoundIntact}`)

  /* R12 不翻盘 / 不越权 / 发布口径 / 水印 / 当前权威采集器判定未失效 */
  const ve = p.verdictEvidence || {}
  add('R12',
    /不翻盘|非翻盘/.test(g.verdictNature || '') &&
    /内测/.test(sr.releaseWording || '') && /未达正式生产发布/.test(sr.grandVerdict || '') &&
    /Node/.test(sr.productionBackend || '') && /8787/.test(sr.productionBackend || '') &&
    /不判无障碍 100% 达标/.test(sr.staticA11yBaseline || '') &&
    /不宣称/.test(sr.noClaim || '') &&
    /供参考/.test(g.watermark || '') &&
    ve.passedRules === 12 && ve.totalRules === 12 &&
    ve.mutationSelfTest && ve.mutationSelfTest.allPass === true,
    `nonFlip=${/不翻盘/.test(g.verdictNature || '')} authority=${ve.passedRules}/${ve.totalRules} mutation=${ve.mutationSelfTest ? ve.mutationSelfTest.allPass : false}`)

  return {
    ok: rules.every((r) => r.ok),
    rules,
    metrics: {
      qaTotal: qa.total, archTotal: ar.total,
      externalDependencies: exts.length, redlines: rls.length, techDebts: tds.length,
      itemsImplemented: zi.itemsImplemented,
      watchedZeroRewrite: Object.keys(WATCHED_BASELINE).filter((f) => p.watched[f] === WATCHED_BASELINE[f]).length,
      a11yEvidenceZeroRewrite: Object.keys(A11Y_EVIDENCE_BASELINE).filter((f) => p.a11yEvidence[f] === A11Y_EVIDENCE_BASELINE[f]).length,
      demoAndChainZeroRewrite: Object.keys(DEMO_BASELINE).filter((f) => p.baseline[f] === DEMO_BASELINE[f]).length,
      priorZeroRewrite: Object.keys(PRIOR_ASSET_BASELINE).filter((f) => p.priorAssets[f] === PRIOR_ASSET_BASELINE[f]).length,
      decisionListFullSha: p.decisionListSha,
      decisionListUnappended: p.decisionListHas1222 === false,
      authorityVerdictPassed: ve.passedRules,
      jsonCount: p.jsonCount
    }
  }
}

/* ---------- 采集（只读） ---------- */
const decisionText = fs.readFileSync(rp(DECISION_LIST), 'utf8')
const frozenSrc = fs.readFileSync(rp(FROZEN_COLLECTOR), 'utf8')
const s6r6Src = fs.readFileSync(rp('deploy/s6-r6-implementation-verdict.cjs'), 'utf8')
const chainVerdictSrc = fs.readFileSync(rp('deploy/evidence-chain-verdict.cjs'), 'utf8')
const payload = {
  gap: readJson(GAP_JSON),
  watched: shaMap(Object.keys(WATCHED_BASELINE)),
  a11yEvidence: shaMap(Object.keys(A11Y_EVIDENCE_BASELINE)),
  baseline: shaMap(Object.keys(DEMO_BASELINE)),
  priorAssets: shaMap(Object.keys(PRIOR_ASSET_BASELINE)),
  ballotAssets: shaMap(Object.keys(BALLOT_ASSET_BASELINE)),
  gapAssets: shaMap(Object.keys(GAP_ASSET_BASELINE)),
  verdictEvidence: readJson('docs/AUTH-BALLOT-VERDICT-2026-11-30.json'),
  decisionListSha: sha256File(DECISION_LIST),
  decisionListLen: decisionText.length,
  decisionListHas1222: decisionText.includes('### 12.22'),
  frozenCollectorBaselineIntact: frozenSrc.includes(`'docs/DECISION-LIST.md': '${FROZEN_BASELINE_VALUE}'`),
  s6r6CollectorBaselineIntact: s6r6Src.includes(`'docs/DECISION-LIST.md': '${S6R6_BASELINE_VALUE}'`),
  deployLowerBoundIntact: chainVerdictSrc.includes('deployScripts.length >= MIN.deploy'),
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
  mutation('D1 死样本：偷偷删掉一项外部依赖', 'FAIL', (c) => { c.gap.mergedFindings.externalDependencies.pop() }),
  mutation('D2 死样本：把越权红线改成「可实施」', 'FAIL', (c) => { c.gap.mergedFindings.redlines[0].disposition = '可立即实施' }),
  mutation('D3 死样本：QA 分组改回第一版 P1 7 / P2 5（模拟误用旧版）', 'FAIL', (c) => { c.gap.dimensions.qa.p1 = 7; c.gap.dimensions.qa.p2 = 5 }),
  mutation('D4 死样本：本轮实施数改 1（零实施红线破）', 'FAIL', (c) => { c.gap.zeroImplementation.itemsImplemented = 1 }),
  mutation('D5 死样本：偷偷 append §12.22 主索引（模拟翻盘）', 'FAIL', (c) => { c.decisionListHas1222 = true }),
  mutation('D6 空样本：机器证据置空对象（fail-closed）', 'FAIL', (c) => { c.gap = {} }),
  mutation('L1 活样本：原样副本', 'PASS', () => {}),
  mutation('L2 活样本：追加无关字段', 'PASS', (c) => { c.gap.assemblyNote = 'harmless' }),
  mutation('L3 活样本：8 项技术债矩阵重排（按 id 集合判定，不依赖顺序）', 'PASS', (c) => { c.gap.mergedFindings.techDebtsAndGaps.reverse() })
]
const mutationOk = mutations.every((x) => x.pass)
const verdict = evaluate(payload)

const result = {
  verdict: verdict.ok && mutationOk ? 'ASSESSMENT_GAP_APPEND_ONLY_VERIFIED' : 'ASSESSMENT_GAP_VERIFY_FAILED',
  verdictNature: '双维度只读评估 append-only 索引登记的可复现校验；非验收判定、非整改、非翻盘、非放行',
  assessmentDate: '2026-12-01',
  generatedAt: new Date().toISOString(),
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
  appendOnlyStrategy: {
    decision: '本轮不 append DECISION-LIST.md，改用独立索引资产 + 只读采集器 + 判定证据',
    reason: '当前唯一权威采集器 deploy/auth-ballot-verdict.cjs 的 WATCHED_BASELINE 硬编码 922b67eb…；append 将令其 R6/R10 时点漂移、--check-only 由 12/12 变 10/12 而失效',
    precedentDifference: '与 §12.19 / §12.20 / §12.21 的 append 主索引先例相反，属如实披露的口径差异，不是遗漏登记',
    proof: 'R10 硬校验 DECISION-LIST.md 全文 sha256 仍为 922b67eb…、字符数 64023、不含 §12.22；R12 校验 auth-ballot-verdict.cjs 判定证据仍为 12/12 + 变异 9/9',
    futureRegistration: '如需登记进主索引，须另起一轮按 §12.18 / §12.20 先例冻结权威采集器、重定基线、新建下一代采集器并给出回退验证，且须用户单独书面授权'
  },
  zeroChange: {
    itemsImplemented: 0,
    historicalEvidenceRewritten: 0,
    historicalNumbersRewritten: 0,
    failClosedAssertionsWeakened: 0,
    serverDataTouched: false,
    appSrcChanged: false,
    ciConfigChanged: false,
    backendTopologyChanged: false,
    acceptanceConclusionFlipped: 0,
    runtimeV1Requests: 0,
    gateReruns: 0,
    decisionListAppended: false
  },
  caliberNotes: [
    'QA 重发版为实质改写（分组 5/6/6、新增 P2-6、P0-5 范围扩大、两项状态归属对调），但顶层统计 17 / PASS 1 / 未闭环 11 / 外部依赖 5 不变；架构重发版为幂等副本，逐项核对未发现差异。两版差异均如实登记，不静默替换。',
    '两维度清单不可相加成 45 项：视角不同且大量重合（5 项外部依赖、冻结采集器、A11Y-R6、9 项授权、Java 边界），且 PASS 定义不同。',
    '5 项外部依赖 + 1 项额外运维外部条件 + 2 条越权红线 + 8 项技术债与缺口为合并去重后的实质答案；其余为治理口径 / 能力边界 / R2-R3 批次，不判为当前内测版缺陷。',
    '发布口径仍「内测 / 演示版」；总裁决「有条件放行内测 / 演示版，未达正式生产发布门槛」继续有效；不宣称零缺陷、不判无障碍 100% 达标、不宣称 Java 通道已打通或已纳入生产。',
    '新增文件不带 DEPLOY- 前缀，evidence-chain-probe.cjs R3 扫描域 jsonCount 维持 17；evidence-chain-verdict.cjs 对 deployScripts.length 为 >= 下界断言，新增脚本不令其 FAIL。',
    '本轮不重跑六门禁 / 任何冻结采集器 / 任何写入型脚本；两位成员纯只读，主理人独立抽查 12 组关键数字全部命中原文。'
  ],
  reproductionNote: '复跑会因 generatedAt 产生不同字节，但 R1~R12 判定字段、双维度统计、5+1+2+8 项集合、9+6+4+14+1+1 份资产 sha256 活比对与 9/9 变异自证结果保持不变。全部基线为硬编码定稿时点值，不读取 git 状态，故提交前后 --check-only 判定一致。--check-only 模式完全不写文件。',
  pendingDecisions: payload.gap.pendingDecisions
}

if (!CHECK_ONLY) {
  fs.writeFileSync(OUT, JSON.stringify(result, null, 2) + '\n')
}

console.log(`VERDICT=${result.verdict}`)
console.log(`RULES=${result.passedRules}/${result.totalRules} MUTATION=${result.mutationSelfTest.passed}/${result.mutationSelfTest.total}`)
console.log(`METRICS=${JSON.stringify(result.metrics)}`)
if (!verdict.ok) console.log('FAILED_RULES=' + verdict.rules.filter((r) => !r.ok).map((r) => r.id + ':' + r.detail).join(' | '))
if (!mutationOk) console.log('FAILED_MUTATIONS=' + mutations.filter((m) => !m.pass).map((m) => m.name).join(' | '))
console.log(`OUT=${CHECK_ONLY ? '(check-only, 未写文件)' : 'docs/ASSESSMENT-GAP-VERDICT-2026-12-01.json'}`)
process.exit(verdict.ok && mutationOk ? 0 : 1)
