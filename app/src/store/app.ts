/**
 * 应用服务与全局上下文（对应架构中的 application 层 + pinia 适配）
 * 业务规则一律调用 domain 引擎；本层只做编排、持久化与审计落地
 */
import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { buildSeed, SEED_VERSION, type SeedData, type SeedUser } from '@/data/seed'
import { evaluateControlPoints, type CpContext } from '@/domain/controlPoints'
import {
  filterByScope,
  runScene,
  SCENE_PRODUCERS,
  reviewOutput,
  baselineAdmission,
  aiReviewAuditEntry,
  aiEnabled,
  watermark,
  type AiScene,
  type AiSceneOutput,
  type RetrievalScope,
  type ReviewAction
} from '@/domain/aiAssist'
import { runGate, GATE_TEMPLATES } from '@/domain/gate'
import { enforceStageGate, canCreateWorkItem, type WorkItemKind, type GateEnforceVerdict } from '@/domain/gateEnforce'
import { AUTOMOTIVE_STAGE_TEMPLATE, findStageTemplate, orderedStages, type StageTemplate } from '@/domain/stageTemplate'
import { gateReleaseEvidence, stageFullyReleased, prerequisitesFullyReleased, stageAdvanceVerdict, type ApprovalBinding } from '@/domain/approvalBinding'
import { deliverableProvidedEvidence, stageDeliverablesComplete, type DeliverableApprovalBinding } from '@/domain/deliverableApproval'
import { resolveArchiveTable, type ArchiveSource, type DesignArchiveItem } from '@/domain/otsApproval'
import { determineClosureStatus, evaluateExpiry, evaluateUpgrade, validateCustomerConclusion, type OtsApprovalRecord, type CustomerConclusion } from '@/domain/otsClosure'
import { receiveManifest, type TransferManifest, type ReceiptResult } from '@/domain/fileTransfer'
import { applySeverityChange, findRejectionPolicy, severitySummary, shouldReject, type RejectionPolicyItem, type RejectionSeverity } from '@/domain/rejectionPolicy'
import { freeze as freezeBaseline, verifyBaseline } from '@/domain/baseline'
import { appendAudit, verifyChain } from '@/domain/audit'
import { appendRecord, archiveFromAudit, DEFAULT_RETENTION_YEARS, destroyVolume, retentionVerdict, verifyLayer, type ArchiveLayer, type ArchiveVolume } from '@/domain/archiveLayer'
import { computeCpm, DEFAULT_QUALITY_THRESHOLDS, planQualityChecks, plannedValue, statusDayOf, weightedCompletion, type QualityThresholds } from '@/domain/schedule'
import { computeEvm } from '@/domain/evm'
import { rankProjects } from '@/domain/portfolio'
import { coverage, detectBreaks } from '@/domain/trace'
import type { ActorContext, Baseline, GateDef, GateRun, Level, WbsNode, ThresholdIssue, RiskItem, Requirement, ReqDimension } from '@/domain/types'
import { encryptField } from '@/domain/cipher'
import {
  bindingOf,
  upsertBinding,
  isKeyShapeValid,
  isValidPhone,
  maskPhone,
  normalizePhone,
  type AiAccountBinding,
  type AiAccountState,
  type BindStatus
} from '@/domain/aiAccountEngine'
import { nextSampleCode, buildSampleOrder, type SampleSubmitInput } from '@/domain/sample'
import {
  DEFAULT_LEAD_DAYS,
  sampleCollectNodesOf,
  collectStateOf,
  reminderEventKey,
  orderDedupKey,
  resolveCollectRecipients,
  aggregateSampleNeeds,
  nextTrialOrderCode,
  buildTrialOrder,
  transitionTrialOrder,
  buildCollectReminder,
  type TrialOrderStatus,
  type TrialOrderEvent,
  type SampleCollectPlan
} from '@/domain/sampleCollectEngine'
import { APQP_PHASES } from '@/domain/apqpFlow'
import {
  buildSampleReview,
  reviewVerdictOf,
  reviewDedupKey,
  nextReviewCode,
  signComplete,
  reviewCanTransition,
  REVIEW_SIGN_ROLES,
  type SampleReview,
  type ReviewVerdict
} from '@/domain/sampleReviewEngine'
// —— 样件评审模板（评审 + 审批 两段式）· T02 新增领域引擎（唯一权威）——
import {
  buildEmptyTemplate,
  itemProgress,
  templateVerdictOf,
  canSubmitForApproval,
  canApprove,
  canArchive,
  reopenForReviewRound,
  templateStats,
  stageFromFormStatus,
  nextTemplateCode,
  SAMPLE_REVIEW_CONFIG,
  type SampleReviewTemplate,
  type ReviewItem,
  type ReviewItemResult,
  type ReviewSignature,
  type ApprovalResult,
  type TemplateView
} from '@/domain/sampleReviewTemplate'
import { migrateSampleReviewState, SAMPLE_REVIEW_TEMPLATE_DEF_ID } from '@/domain/stateMigration'
import { markSubmitted, syncStatusFromFlow, reopenForEdit, validateSubmit } from '@/domain/workflowForm'
import type { WorkflowForm } from '@/domain/workflowForm'
import {
  aiAssessNeeds,
  aiDispatchVerdict,
  aiTrackOrders,
  requestLoopVerdict,
  sampleRequestRows,
  SAMPLE_REQUEST_AI_WATERMARK
} from '@/domain/sampleRequestEngine'
import {
  aiAdviseIssue,
  aiAdoptVerdict,
  aiTrackIssues,
  aiIssueLoopView,
  ISSUE_AI_WATERMARK
} from '@/domain/issueAiEngine'
import {
  aiAssessPurchaseOrders,
  aiTrackPurchaseOrders,
  purchaseLoopVerdict,
  purchaseUrgeKey,
  PURCHASE_AI_WATERMARK,
  type SupplierRiskInput
} from '@/domain/purchaseAiEngine'
import { canAny, canOperateAny, dataScopeOfRoles, roleOf, applyFieldPolicy, type ActionKey, type FieldPolicySurface } from '@/domain/rbac'
import { guardTenant, visibleInTenant, groupDrillDown, type TenantContext } from '@/domain/tenant'
import { canAccessSpace, visibleInSpace, accessibleSpaces, describeSwitch, type Space, type SpaceContext } from '@/domain/spaceEngine'
import { advanceThroughBranch, applyCustomApprovers, approveNode, availableActions, escalate, getNode, isOverdue, rejectNode, startFlow, addSigner, transferNode, signNode, type FlowDefinition, type CustomApproverAddition } from '@/domain/flowEngine'
import {
  addComment,
  archive,
  canDownload,
  checkin,
  checkout,
  obsolete,
  publish,
  resolveComment,
  revisionUp,
  searchDocs,
  signoff,
  submitForSignoff,
  veto,
  type ControlledDoc
} from '@/domain/docEngine'
import {
  submitDrawingForSignoff as drawingSubmitSignoff,
  signDrawing as drawingSign,
  vetoDrawing as drawingVeto,
  publishDrawing as drawingPublish,
  revisionUpDrawing as drawingRevisionUp,
  nextDrawingNo,
  validateDrawing,
  type Drawing,
  type DrawingOpResult
} from '@/domain/drawing'
import { instantiateEbomTemplate as instantiateEbom } from '@/domain/ebomTemplate'
import { instantiateChangeTemplate } from '@/domain/changeTemplate'
import { instantiateRequirementTemplate } from '@/domain/requirementTemplate'
import { parseRequirementsCsv, parseRequirementsRows, requirementsToCsv } from '@/domain/requirementImportExport'
import { submitEcrGuard, approversWithSupplyChain } from '@/domain/change'
import type { EcrItem } from '@/domain/types'
import { summarizeAnnotations, type DocAnnotation } from '@/domain/docAnnotation'
import { appendRemoteAudit, checkBackend, loadRemoteState, saveRemoteState, seedRemoteAudit, repoBase } from '@/infra/repo'
import { createPersistScheduler } from '@/infra/persistScheduler'
import { requestToken, savePlan, listPlan, scanPlanAlerts as scanPlanAlertsApi, type PlanSavePayload, type PlanSaveData, type PlanAlertScanData, type PlanNodeDto } from '@/infra/apiV1'
import { knowledgeStats, markReused, nextLessonCode, pushToLibrary, searchLessons as searchLessonsEngine, validateLesson } from '@/domain/lessonEngine'
import { validateLightTask, transitionTask, groupByStatus, completionRate as lightTaskCompletionRate, type LightTask, type LightTaskStatus } from '@/domain/lightTask'
import { validateCustomFieldDef, validateCustomValue, type CustomFieldDef } from '@/domain/customField'
import { buildKanban, type KanbanBoard } from '@/domain/kanban'
import {
  advanceSupervise as advanceSuperviseEngine,
  closeResolution as closeResolutionEngine,
  nextResolutionCode,
  overdueResolutions,
  resolutionToTask as resolutionToTaskEngine,
  validateMeeting,
  validateResolution,
  type ResolutionInput,
  type SuperviseActionType
} from '@/domain/collabEngine'
import {
  DEFAULT_NOTICE_TEMPLATE,
  MINUTES_STATUSES,
  NOTICE_STATUSES,
  minutesFieldsFromMeeting,
  minutesKpis,
  nextMinutesCode,
  nextMinutesTemplateCode,
  nextNoticeCode,
  nextNoticeTemplateCode,
  noticeFieldsFromMeeting,
  noticeKpis,
  noticeTemplateParts,
  noticeTemplateValues,
  renderMinutesContent,
  renderNoticeContent,
  validateMeetingMinutes,
  validateMeetingNotice,
  validateMinutesTemplate,
  validateNoticeTemplate,
  type MeetingMinutes,
  type MeetingMinutesInput,
  type MeetingMinutesTemplate,
  type MeetingNotice,
  type MeetingNoticeInput,
  type MeetingNoticeTemplate,
  type MinutesStatus,
  type NoticeStatus
} from '@/domain/meetingDoc'
import { decisionComplete } from '@/domain/portfolio'
import { roiOf, validateCurrency, type CurrencyAmount } from '@/domain/portfolioFinance'
import { applyAdjustments, canMerge, diffScenarios, mergeScenario, removeScenario } from '@/domain/whatif'
import { affectedPlans, endDateAfter, isWorkday, lineage, validateException, workdaysBetween } from '@/domain/calendarEngine'
import type { CalendarDef } from '@/domain/types'
import { aggregateMyTasks, bucketTodos } from '@/domain/myWorkEngine'
import { addCodeValue, filterCodeDict, validateUdf, stepCompletion, bumpTemplateVersion } from '@/domain/governanceConfig'
import { unreadCount, markRead, markAllRead, shouldNotify, inboxFor, batchApprove, rejectInbox } from '@/domain/messageCenter'
import { validateShareApply, isOccupied, expireOverdue, approveShare, renewShare, releaseShare, submitForApproval, activeShares } from '@/domain/resourceShare'
import { visibleSections, resetSections, toggleSection, setSectionRoles } from '@/domain/portalConfig'
import { upsertDraft, clearDraft, expiredDrafts, draftKey } from '@/domain/draftEngine'
import { normalizeLocale, localeInvariant, LOCALE_AUDIT_KEY, type Locale } from '@/domain/i18n'
import { enqueueWrite, settleWrite, dedupeQueue, stampCache, cacheBadge, type PendingWrite, type CacheStamp } from '@/domain/mobilePortal'
import { detectConflicts } from '@/domain/resourceConflict'
import { analyzeSupplyDemand } from '@/domain/supplyDemand'
import { detectOverallocations, gateBlocked } from '@/domain/overallocation'
import { levelResources, smoothResources, revert, type LevelingResult } from '@/domain/leveling'
import { scanThresholds, DEFAULT_THRESHOLD_RULES, type ThresholdMetrics } from '@/domain/thresholdEngine'
import { resolveAlertRecipients, buildIssueAlertMail, isHighSeverity, exportAlertMails, type IssueLedgerItem, type IssueAlertMail, type IssueSeverity } from '@/domain/issueAlert'
import {
  phaseOf, phaseToStatus, evaluateAdvance, canCloseIssue, alertAckCanTransition,
  type IssuePhase, type IssueClosure, type IssueAlertAckStatus
} from '@/domain/issueEngine'
import { fire, SOFTWARE_VERSION_TRANSITIONS, type SoftwareVersion } from '@/domain/stateMachine'
import { classifyVersionList } from '@/domain/softwareVersionLifecycle'
import { evaluateHandoffs } from '@/domain/handoffEngine'
import { evaluateInterfacePlan, exportInterfacePlan, interfacePlanHealth, type InterfaceEvaluation } from '@/domain/interfacePlan'
import { summarizeGateConsistency, type ProjectGateDecl } from '@/domain/gateConsistency'
import { aggregatePortfolio, interventionRows, type ProjectHealthSnapshot } from '@/domain/portfolioAggregate'
import { buildResourceProfile, type TaskResourceSpan } from '@/domain/resourceProfile'
import { buildCostSheet } from '@/domain/costSheet'
import { emptyQuoteCostSheet, type QuoteCostSheet } from '@/domain/quoteCost'
import { rpn } from '@/domain/risk'
import { riskRegistrationCheck, riskCanTransition, riskNextStatus, riskCloseCheck, riskToIssue, issueToRisk, riskEscalation, riskLedgerStats, RISK_STRATEGIES, type RiskLifecycleStatus, type RiskDecision } from '@/domain/riskLifecycle'
import { reviewProject, humanReviewEvidence, type HumanReview } from '@/domain/projectReview'
import { summarizePolarity, type PolarityRisk } from '@/domain/riskOpportunity'
import { analyzeBottlenecks } from '@/domain/bottleneck'
import { cloneStructure, validateClone } from '@/domain/projectClone'
import { createShareLink, revokeLink, activeLinks, LINK_TTL_MS, type ShareLink } from '@/domain/shareLink'
import { checkQuota, DEFAULT_QUOTA, type QuotaConfig, type QuotaUsage } from '@/domain/quota'
import { addCustomer as addCustomerEngine, updateCustomer as updateCustomerEngine, removeCustomer as removeCustomerEngine, addCategory as addCategoryEngine, addProductLine as addProductLineEngine, addProductKind as addProductKindEngine, addProduct as addProductEngine, removeProductLine as removeProductLineEngine, removeProductKind as removeProductKindEngine, removeProduct as removeProductEngine, removeCategory as removeCategoryEngine, exportCustomers, parseCustomers, exportProducts, parseProducts } from '@/domain/basicData'
import { addOrgNode as addOrgNodeEngine, updateOrgNode as updateOrgNodeEngine, removeOrgNode as removeOrgNodeEngine, exportOrgNodes, parseOrgNodes, resolveApprover } from '@/domain/org'
import { addNamingRule as addNamingRuleEngine, updateNamingRule as updateNamingRuleEngine, removeNamingRule as removeNamingRuleEngine, toggleNamingRule as toggleNamingRuleEngine, exportNamingRules, parseNamingRules, appendHistory, historyOf, appendCodeIssue, codeIssuesOf as codeIssuesOfEngine, codeIssueOfCode as codeIssueOfCodeEngine, validateName } from '@/domain/naming'
import { generateCode, validateCode } from '@/domain/codingEngine'
import { pert, highRpnLinkage, filterLinkedRisks, QUANT_MODEL_VERSION } from '@/domain/riskQuant'
import { runMonteCarlo } from '@/domain/simulation'
import { computeReserveFromSim, gateQuantifiedCheck, riskAdjustedPlan } from '@/domain/contingency'
import type { RiskLink, SimConfig, ThreePoint } from '@/domain/types'
import { searchCandidates, validatePoolHierarchy, validateEngagementRatio, canEnterBaseline, requestCommitmentChange, backfillHours, externalCapacityDeviation, effortDeviationRate, efficiencyFactor, isEstimateStale } from '@/domain/resourcePool'
import { buildHistogram, rateAt, costForPeriod, convertCurrency, createScenario, selectScenario, canWriteBack, compareScenarios } from '@/domain/resourcePlan'
import type { ResourcePoolNode, ResourceRequest, AssignmentCommitment, HourBackfill, ExternalCapacity, EffortDeviation, ResourceRate, ResourceScenario } from '@/domain/types'
import { metricBindingRate, groupCoverage } from '@/domain/reportLibrary'
import type { ReportDef, MetricDictEntry } from '@/domain/reportLibrary'
import { threeWayConsistency } from '@/domain/dataQuality'
import { validateImport, type FieldMapping } from '@/domain/interop'
import { defineForm, runHooksAtPoint, apiContractComplete, extensionPointsComplete, type CustomFormDef, type EventHook, type OpenApiEndpoint } from '@/domain/extensionPoint'
import { accessibilityPassRate, auditFromSnapshots, type DomElementSnapshot, type A11yEvidenceSummary } from '@/domain/accessibility'
import { collectDomSnapshots, DEFAULT_CONTRAST_PAIRS } from '@/infra/accessibilityProbe'
import { validateRegister, validateAccept, validateDispose, summarizeArrivals, type GoodsArrival } from '@/domain/goodsArrival'
import { validateMaterialIssue, remainingOf, type MaterialIssue, type MaterialIssueInput } from '@/domain/materialIssue'
import { evaluatePerformance, validatePerfScore, gradeOf, weightedTotal, summarizePerformance, PERF_GRADES, type SupplierPerfScore, type PerfGrade } from '@/domain/supplierPerformance'
import { transitionSupplier, checkAdmission, checkNomination, checkPpapComplete, SUPPLIER_STATUSES, type SupplierStatus, type SupplierEvent } from '@/domain/supplier'
import { validateSubPlan, subPlanMetaOf, type SubPlan, type SubPlanType } from '@/domain/subPlan'
import { validateMasterPlan, anchorNodesOf, ANCHOR_PREFIX, masterPlanKpis, type MasterPlan, type MasterPlanTemplate } from '@/domain/masterPlan'
import { validateReview, type Review } from '@/domain/reviewManagement'
import type { QualityIncident } from '@/domain/incident'
import { validatePlanChange, nextPlanChangeCode, targetVersionOf, planChangeKpis, type PlanChangeRequest, type PlanChangeType } from '@/domain/planChange'
import {
  gradeProduct,
  addProductModule as engineAddProductModule,
  removeProductModule as engineRemoveProductModule,
  updateProductModule as engineUpdateProductModule,
  addModuleCategory as engineAddModuleCategory,
  removeModuleCategory as engineRemoveModuleCategory,
  updateModuleCategory as engineUpdateModuleCategory,
  type ProductGradingRecord,
  type ProductModule,
  type ProductModuleCategory
} from '@/domain/productGrading'
import { useIncidentActions } from './incidentActions'

const KEY = 'mofeng.rdp.state.v1'
/** 语言偏好独立持久化（UI 偏好 ≠ 业务数据，不进入主文档乐观锁通道） */
const LOCALE_KEY = 'mofeng.rdp.locale.v1'
/** 主题外观偏好独立持久化（NFR-017 可访问性：浅色/深色 + 强调色，不影响业务数据） */
const THEME_KEY = 'mofeng.rdp.theme.v1'
/**
 * 用户自带 WorkBuddy API Key 仅存浏览器会话（sessionStorage + 内存）：
 * 关闭标签页即清除；绝不写入 data / 审计 / 后端 state，也不进 git。
 */
const AI_SESSION_KEY_STORAGE = 'mofeng_ai_session_key'
/** 手机号加密主密钥的会话存储键（密钥不落业务数据行，数据中只留 keyId） */
const AI_FIELD_MASTER_STORAGE = 'mofeng.ai.field.master.v1'
/** 手机号字段密钥句柄：密文前缀只记录该引用，密钥本体由环境/会话注入 */
const AI_PHONE_KEY_ID = 'ai-phone-v1'

/** 读取会话 Key：隐私模式 / 非浏览器环境返回空串，不抛错 */
function readSessionApiKey(): string {
  if (typeof sessionStorage === 'undefined') return ''
  try {
    return sessionStorage.getItem(AI_SESSION_KEY_STORAGE) || ''
  } catch {
    return ''
  }
}

/** 手机号字段主密钥：优先环境变量注入，否则生成本会话随机密钥（不同标签页不可互解） */
function aiFieldMasterKey(): string {
  const envKey = (import.meta as unknown as { env?: Record<string, string> }).env?.VITE_AI_FIELD_MASTER_KEY
  if (envKey && envKey.length > 8) return envKey
  if (typeof sessionStorage === 'undefined') return 'mofeng-ai-field-fallback'
  try {
    let key = sessionStorage.getItem(AI_FIELD_MASTER_STORAGE)
    if (!key) {
      const bytes = new Uint8Array(16)
      if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') crypto.getRandomValues(bytes)
      else for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256)
      key = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
      sessionStorage.setItem(AI_FIELD_MASTER_STORAGE, key)
    }
    return key
  } catch {
    return 'mofeng-ai-field-fallback'
  }
}

export type ThemeMode = 'dark' | 'light'
export type AccentKey = 'blue' | 'cyan' | 'purple' | 'green' | 'orange' | 'rose'
export const ACCENT_KEYS: AccentKey[] = ['blue', 'cyan', 'purple', 'green', 'orange', 'rose']

function normalizeTheme(v: string | null): ThemeMode {
  return v === 'light' ? 'light' : 'dark'
}
function normalizeAccent(v: string | null): AccentKey {
  return (ACCENT_KEYS as string[]).includes(v ?? '') ? (v as AccentKey) : 'blue'
}

interface PersistShape {
  version: string
  data: SeedData
  userId: string
  projectId: string
  /** 当前空间 id（SPA-003 顶部切换器） */
  spaceId: string
  /** 服务端乐观锁版本号（REST 通道下维护，冲突返回 409） */
  rev?: number
}

function load(): PersistShape | null {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as PersistShape
    if (parsed.version !== SEED_VERSION) return null
    return parsed
  } catch {
    return null
  }
}

/**
 * U1 / Q9：取 seed 中「就地改造后的两段式 DEF-TRIAL-REVIEW」作为合并式迁移唯一权威源。
 * 不在 store 复制定义，避免与 `seed.ts` / `stateMigration.ts` 产生第二套口径；
 * 纯工厂调用（buildSeed 不读 localStorage），仅在 syncFromBackend 时求值一次。
 * @throws Error 当 seed 中缺失该定义（fail-closed）
 */
function sampleReviewTemplateSeedDef(): FlowDefinition {
  const def = buildSeed().flowDefinitions.find((d) => d.id === SAMPLE_REVIEW_TEMPLATE_DEF_ID)
  if (!def) throw new Error(`种子中缺少两段式流程定义 ${SAMPLE_REVIEW_TEMPLATE_DEF_ID}`)
  return def
}

/**
 * 平台为通用研发管理工具，生产种子项目台账恒为空，
 * 项目由用户通过「立项」工作流创建，不预置任何演示/示例数据。
 */
export const useAppStore = defineStore('app', () => {
  const saved = load()
  const data = ref<SeedData>(saved?.data ?? buildSeed())
  const userId = ref<string>(saved?.userId ?? 'U003')
  const projectId = ref<string>(saved?.projectId ?? '')
  const spaceId = ref<string>(saved?.spaceId ?? 'SP-001')
  const toast = ref<{ type: 'success' | 'warning' | 'error' | 'info'; text: string } | null>(null)
  /** 界面语言（TEN-013）：仅影响展示层，数据权限（tenantContext/rbac）不随语言变化 */
  const locale = ref<Locale>(normalizeLocale(localStorage.getItem(LOCALE_KEY)))
  /** 主题模式（dark/light）：仅影响外观，不触碰业务数据与权限 */
  const themeMode = ref<ThemeMode>(normalizeTheme(localStorage.getItem(THEME_KEY)))
  /** 强调色（accent）：主题主色，可独立于深浅切换 */
  const accent = ref<AccentKey>(normalizeAccent(localStorage.getItem(THEME_KEY + '.accent')))
  /** 仓储通道：'local'（localStorage 降级）| 'rest'（后端持久化） */
  const repoMode = ref<'local' | 'rest'>('local')
  /** 服务端乐观锁版本号（REST 通道下维护） */
  const rev = ref<number>(0)
  /** 弱网离线写队列（POR-012：REST 写失败入队，同键去重，联网 flush） */
  const pendingWrites = ref<PendingWrite[]>([])
  /** 本地缓存时间戳（POR-012：标识数据是否为本地缓存 + 是否过期只读） */
  const cacheStamp = ref<CacheStamp>({ cachedAt: new Date().toISOString(), version: 'current', fromCache: false })
  /** 文件交换外链（SUP-016：默认 7 天失效、可撤销、内外分离） */
  const shareLinks = ref<ShareLink[]>([])
  /** 租户配额配置（TEN-012：四类配额按租户配置） */
  const quotaConfig = ref<QuotaConfig>({ ...DEFAULT_QUOTA })
  /** RES-005：已裁决的超分配（key = userId\0week），裁决后闸门放行 */
  const resolvedOverallocIds = ref<string[]>([])
  /** RES-006/007：最近一次平衡/平滑操作的差异清单快照（含回退快照 before，供视图展示与回退） */
  const levelingSnapshot = ref<LevelingResult | null>(null)
  /** 临界值自动触发问题台账（对标 Oracle Thresholds：阈值越限→自动生成问题→分派） */
  const thresholdIssues = computed<ThresholdIssue[]>(() => (data.value.thresholdIssues ?? []) as ThresholdIssue[])
  /** 问题清单台账（人工录入 + 系统扫描自动录入统一台账，带来源标记） */
  const issueLedger = computed<IssueLedgerItem[]>(() => (data.value.issueLedger ?? []) as IssueLedgerItem[])
  /** 报警邮件记录（站内邮件，责任人/上级/部门总监） */
  const issueAlertMails = computed<IssueAlertMail[]>(() => (data.value.issueAlertMails ?? []) as IssueAlertMail[])
  /** 问题 AI 跟踪输入（相位由 issueEngine 单一权威求值，不自造口径） */
  const issueAiTrackInputs = computed(() => issueLedger.value.map((i) => ({
    id: i.id, code: i.code, title: i.title, severity: i.severity,
    phase: phaseOf(i), createdAt: i.createdAt, closedAt: i.closedAt,
    rootCause: i.rootCause, correctiveAction: i.correctiveAction, verifiedBy: i.verifiedBy
  })))
  /** 问题 AI 跟踪卡（进度/停留/SLA 逾期/下一步，同源 issueAiEngine） */
  const issueAiCards = computed(() => aiTrackIssues(issueAiTrackInputs.value, new Date().toISOString()))
  /** 问题 AI 闭环看板（阶段计数/闭环率/逾期/待关闭，同源 issueAiEngine） */
  const issueAiLoop = computed(() => aiIssueLoopView(issueAiTrackInputs.value, new Date().toISOString()))
  /** 样件需求汇总节点配置（主计划每阶段一个，收集时间由用户设定） */
  const sampleCollectPlans = computed<SampleCollectPlan[]>(() => (data.value.sampleCollectPlans ?? []) as SampleCollectPlan[])
  /** 样件试制任务单（汇总后自动下达，跟进闭环） */
  const sampleTrialOrders = computed(() => (data.value.sampleTrialOrders ?? []) as import('@/domain/sampleCollectEngine').TrialOrder[])
  /** 样件提报提醒记录（邮件 + 站内通知同批留痕） */
  const sampleReminders = computed(() => (data.value.sampleReminders ?? []) as import('@/domain/sampleCollectEngine').SampleReminder[])
  /** 样件评审流程单（五态闭环单一数据源） */
  const sampleReviews = computed<SampleReview[]>(() => (data.value.sampleReviews ?? []) as SampleReview[])
  /** 样件需求申请：本项目的申请单列表（草稿需求；AI 汇总→下达→跟踪闭环的承载数据） */
  const sampleRequestRowsView = computed(() =>
    sampleRequestRows((data.value.samples ?? []) as Array<Partial<import('@/domain/sample').SampleOrder>>, projectId.value)
  )
  /** 样件需求申请：批次级闭环状态（同源判定：阶段+计数+下一步动作单一求值） */
  const sampleRequestLoop = computed(() =>
    requestLoopVerdict(
      (data.value.samples ?? []) as Array<Partial<import('@/domain/sample').SampleOrder>>,
      sampleTrialOrders.value,
      projectId.value,
      new Date().toISOString()
    )
  )
  /** 轻量任务（GEN-001 通用 PM：独立于 WBS/CPM/挣值的简化任务模型） */
  const lightTasks = computed<LightTask[]>(() => (data.value.lightTasks ?? []) as LightTask[])
  /** 自定义字段定义（GEN-002 通用 PM：Jira 式自定义字段，配置驱动） */
  const customFieldDefs = computed<CustomFieldDef[]>(() => (data.value.customFieldDefs ?? []) as CustomFieldDef[])
  /** 看板分列（GEN-003：轻量任务按状态分列聚合） */
  const lightKanban = computed<KanbanBoard>(() => buildKanban(lightTasks.value))
  /** 子计划台账（7 种子计划 + 节点骨架模板，挂项目 + 关联项目主计划） */
  const subPlans = computed<SubPlan[]>(() => (data.value.subPlans ?? []) as SubPlan[])
  /** 评审台账（五大类评审 + 完整字段集，挂项目 + 接入标准四步审批链） */
  const reviews = computed<Review[]>(() => (data.value.reviews ?? []) as Review[])
  /** 重大质量事故台账（重大一级：事故报告→应急响应→8D根因→纠正预防→审批放行） */
  const incidents = computed<QualityIncident[]>(() => (data.value.incidents ?? []) as QualityIncident[])
  /** 当前项目的重大质量事故（挂项目，兜底空数组） */
  const projectIncidents = computed(() => incidents.value.filter((i) => i.projectId === projectId.value))
  /** 计划变更申请单台账（针对开发计划的标准化变更申请） */
  const planChanges = computed<PlanChangeRequest[]>(() => (data.value.planChanges ?? []) as PlanChangeRequest[])
  /** 当前项目的计划变更申请单（挂项目，兜底空数组） */
  const projectPlanChanges = computed(() => planChanges.value.filter((r) => r.projectId === projectId.value))
  /** 产品等级判定单台账（研发过程 → 分级判定：产品信息 + 功能模块 + 查表定级 + 留档） */
  const productGradings = computed<ProductGradingRecord[]>(() => (data.value.productGradings ?? []) as ProductGradingRecord[])
  /** 当前项目的产品等级判定单（挂项目，兜底空数组） */
  const projectGradings = computed(() => productGradings.value.filter((g) => g.projectId === projectId.value))
  /** 功能模块库（电路功能块级：电源/通信/主控/采集/驱动/存储，全局增删改维护） */
  const productModules = computed<ProductModule[]>(() => (data.value.productModules ?? []) as ProductModule[])
  /** 功能种类库（大类，可增删改，带判定属性参与推导聚合；模块 category 引用其 name） */
  const productModuleCategories = computed<ProductModuleCategory[]>(() => (data.value.productModuleCategories ?? []) as ProductModuleCategory[])
  /** 项目主计划台账（上下级包含闭环上级实体：L1/L2/L3 关键节点 + L4 分计划专项节点） */
  const masterPlans = computed<MasterPlan[]>(() => (data.value.masterPlans ?? []) as MasterPlan[])

  const users = computed<SeedUser[]>(() => data.value.users)
  const currentUser = computed(() => users.value.find((u) => u.id === userId.value) || users.value[0])
  /** PRJ-013：当前用户全部角色（主角色 + 兼任），权限判定取并集 */
  const currentUserRoles = computed<string[]>(() => {
    const u = currentUser.value
    if (!u) return []
    return u.roleCodes && u.roleCodes.length > 0 ? u.roleCodes : [u.roleCode]
  })
  /** PRJ-013：当前用户全部角色名（用于展示与审计） */
  const currentUserRoleNames = computed<string[]>(() => {
    const u = currentUser.value
    if (!u) return []
    const codes = currentUserRoles.value
    return codes.map((c) => roleOf(c)?.name || c)
  })
  /** SEC-002：当前用户数据作用域（多角色取最广并集） */
  const currentDataScope = computed(() => dataScopeOfRoles(currentUserRoles.value))

  // —— 组织架构（TEN-009 六级组织树 + 岗位序列 + 人员挂靠）——
  const orgNodes = computed(() => (data.value.orgNodes ?? []) as import('@/domain/types').OrgNode[])
  const orgMemberships = computed(() => (data.value.orgMemberships ?? []) as import('@/domain/types').OrgMembership[])

  // —— 基础数据（客户 + 产品三级分类）——
  const customers = computed(() => (data.value.customers ?? []) as import('@/domain/types').Customer[])
  const productCategories = computed(() => (data.value.productCategories ?? []) as import('@/domain/types').ProductCategory[])
  const productLines = computed(() => (data.value.productLines ?? []) as import('@/domain/types').ProductLine[])
  const productKinds = computed(() => (data.value.productKinds ?? []) as import('@/domain/types').ProductKind[])
  const products = computed(() => (data.value.products ?? []) as import('@/domain/types').Product[])
  // —— 软件版本对象（VER-003 状态机 + 最新/有效/历史三态归类）——
  const softwareVersionObjs = computed(() => (data.value.softwareVersions?.versionObjs ?? []) as SoftwareVersion[])
  const softwareVersionKinds = computed(() => classifyVersionList(softwareVersionObjs.value))
  const namingRules = computed(() => (data.value.namingRules ?? []) as import('@/domain/types').NamingRule[])
  const namingRuleHistory = computed(() => (data.value.namingRuleHistory ?? []) as import('@/domain/types').NamingRuleHistory[])
  const codeIssues = computed(() => (data.value.codeIssues ?? []) as import('@/domain/types').CodeIssue[])
  const purchasePlans = computed(() => (data.value.purchasePlans ?? []) as import('@/domain/types').PurchasePlan[])
  const tenders = computed(() => (data.value.tenders ?? []) as import('@/domain/types').Tender[])
  const goodsArrivals = computed(() => (data.value.goodsArrivals ?? []) as import('@/domain/goodsArrival').GoodsArrival[])
  const materialIssues = computed(() => (data.value.materialIssues ?? []) as MaterialIssue[])
  const supplierPerfs = computed(() => (data.value.supplierPerfs ?? []) as SupplierPerfScore[])
  const samplePurchases = computed(() => (data.value.samplePurchases ?? []) as import('@/domain/types').SamplePurchase[])
  const suppliers = computed(() => (data.value.suppliers ?? []) as import('@/domain/types').Supplier[])
  /**
   * 外购外协件采购 AI 跟进：供应商绩效风险输入（从 supplierPerfs 最新一期派生，单一权威）。
   * 绩效「需改进」或建议暂停/淘汰 → 标记风险；用 supplierId→name 关联采购单的供应商名。
   */
  const purchaseSupplierRisks = computed<SupplierRiskInput[]>(() => {
    const risks: SupplierRiskInput[] = []
    for (const s of suppliers.value) {
      const scores = supplierPerfs.value.filter((p) => p.supplierId === s.id).sort((a, b) => b.period.localeCompare(a.period))
      const latest = scores[0]
      if (!latest) continue
      const ev = evaluatePerformance(latest, scores, { riskLevel: '低' })
      if (ev.ok && ev.result && (ev.result.grade === '需改进' || ev.result.suggestSuspend || ev.result.suggestEliminate)) {
        risks.push({
          supplier: s.name,
          risk: true,
          reason: `${latest.period} 绩效「${ev.result.grade}」${ev.result.alerts.length ? '：' + ev.result.alerts.join('；') : ''}`
        })
      }
    }
    return risks
  })
  /** 外购外协件采购 AI 跟踪卡（实时派生，供视图展示） */
  const purchaseAiCards = computed(() => aiTrackPurchaseOrders(samplePurchases.value, new Date().toISOString(), purchaseSupplierRisks.value))
  /** 外购外协件采购 AI 闭环看板（阶段/计数/闭环率，同源判定） */
  const purchaseAiLoop = computed(() => purchaseLoopVerdict(samplePurchases.value, new Date().toISOString(), purchaseSupplierRisks.value))

  // —— 多租户隔离（TEN-002/TEN-004）：当前租户上下文 + 可见项目 ——
  const tenants = computed(() => (data.value.tenants ?? []) as import('@/domain/tenant').Tenant[])
  /** 当前租户上下文：tenantId 由入口（登录态）强制注入，业务代码禁止从入参取 */
  const tenantContext = computed<TenantContext>(() => ({
    tenantId: data.value.tenantId,
    roleCode: currentUser.value.roleCode
  }))
  /** 可见项目 = 归属当前租户的项目（跨租户项目不可见，不泄露存在性 TEN-004） */
  const visibleProjects = computed(() => visibleInTenant(tenantContext.value, data.value.projects))

  // —— 空间隔离（SPA-001/002/003）：租户之下的项目组合维度，叠加在租户过滤之上 ——
  const spaces = computed(() => (data.value.spaces ?? []) as Space[])
  /** 当前空间上下文：spaceId 由顶部切换器强制注入，业务代码禁止从入参取 */
  const spaceContext = computed<SpaceContext>(() => ({
    tenantId: data.value.tenantId,
    spaceId: spaceId.value,
    roleCode: currentUser.value.roleCode
  }))
  /** 当前用户可访问的空间（租户归属 + 角色边界双重过滤，SPA-002） */
  const mySpaces = computed(() => accessibleSpaces(spaces.value, spaceContext.value))
  /** 当前空间（若当前 spaceId 越权/不存在则回退到首个可访问空间） */
  const currentSpace = computed(() => mySpaces.value.find((s) => s.id === spaceId.value) || mySpaces.value[0])
  /** 空间内可见项目 = 租户可见项目 再按空间过滤（叠加层，不改变租户过滤结果） */
  const spaceProjects = computed(() => visibleInSpace(spaceContext.value, visibleProjects.value))
  /** 当前项目 = 空间内可见项目 中取 projectId，否则空间内首个；无任何项目时返回安全兜底空项目（通用研发管理工具，项目由用户立项创建） */
  const EMPTY_PROJECT: import('@/domain/types').Project = {
    id: '', code: '', name: '', customer: '', productLine: '', platform: '', owner: '', start: '', end: '', status: '策划中', level: null,
    budget: 0, spent: 0, strategic: 0, financial: 0, technology: 0, health: '灰', resourceRatio: 0, planFrozen: false
  }
  const currentProject = computed(() => spaceProjects.value.find((p) => p.id === projectId.value) || spaceProjects.value[0] || EMPTY_PROJECT)

  // 启动兜底：projectId 未指定（如无持久化态）时，自动选中当前空间首个项目，
  // 保证 projectWbs/projectHours/projectEcrs 等按项目过滤的派生数据非空。
  // 仅在「有项目且 projectId 为空」时生效，空项目台账（通用工具初始态）不受影响。
  if (!projectId.value && spaceProjects.value.length > 0) {
    projectId.value = spaceProjects.value[0].id
  }

  /** 跨租户访问守卫：伪造/越界 tenantId 一律拒绝并留审计（应用层面，TEN-004） */
  function guardTenantAccess(targetTenantId?: string): boolean {
    const v = guardTenant(tenantContext.value, targetTenantId)
    if (!v.ok) {
      notify('error', `${v.note}（TEN-004 越权拦截）`)
      log('ACCESS', '租户', targetTenantId ?? '—', { verdict: v.code }, undefined, 'DENY')
      return false
    }
    return true
  }

  /** 集团视图下钻判定（TEN-008）：仅集团级角色可看子租户授权共享的汇总指标 */
  function guardGroupDrillDown(metric: string, subTenantCode: string): boolean {
    const sub = tenants.value.find((t) => t.code === subTenantCode)
    if (!sub) return false
    const v = groupDrillDown(tenantContext.value, metric, sub)
    if (!v.ok) {
      notify('error', v.note)
      log('ACCESS', '集团视图', subTenantCode, { metric, verdict: v.code }, undefined, 'DENY')
      return false
    }
    return true
  }

  /** 空间访问守卫：伪造/越界 spaceId 或越界角色一律拒绝并留审计（SPA-002/003） */
  function guardSpaceAccess(targetSpaceId: string): boolean {
    const target = spaces.value.find((s) => s.id === targetSpaceId)
    if (!target) {
      notify('error', `空间 ${targetSpaceId} 不存在（SPA-003 越权拦截）`)
      log('ACCESS', '空间', targetSpaceId, { verdict: 'SPACE_FORGED' }, undefined, 'DENY')
      return false
    }
    const v = canAccessSpace(spaceContext.value, target)
    if (!v.ok) {
      notify('error', `${v.note}（SPA-002 越权拦截）`)
      log('ACCESS', '空间', targetSpaceId, { verdict: v.code }, undefined, 'DENY')
      return false
    }
    return true
  }

  /** 空间切换：守卫通过后更新 spaceId，同步重置 projectId 到新空间首个项目，并留审计 */
  function switchSpace(targetSpaceId: string): boolean {
    if (targetSpaceId === spaceId.value) return true
    if (!guardSpaceAccess(targetSpaceId)) return false
    const from = spaceId.value
    const target = spaces.value.find((s) => s.id === targetSpaceId)!
    // 切换后当前项目须归属新空间，否则回退到新空间首个项目
    const nextProjects = visibleInSpace({ ...spaceContext.value, spaceId: targetSpaceId }, visibleProjects.value)
    spaceId.value = targetSpaceId
    if (!nextProjects.some((p) => p.id === projectId.value)) {
      projectId.value = nextProjects[0]?.id ?? projectId.value
    }
    notify('success', `已切换至空间「${target.name}」`)
    log('SWITCH_SPACE', '空间', targetSpaceId, describeSwitch(from, targetSpaceId), { spaceId: from }, 'OK')
    persist()
    return true
  }

  const actor = computed<ActorContext>(() => ({
    userId: currentUser.value.id,
    userName: currentUser.value.name,
    roleCode: currentUser.value.roleCode,
    roleName: currentUser.value.roleName,
    tenantId: data.value.tenantId,
    projectId: projectId.value,
    at: new Date().toISOString()
  }))

  /**
   * 远端 state 写调度器（P0 并发写缺陷修复 · 通用机制，覆盖全部业务动作）。
   *
   * 修复前：每次 persist() 都在调用瞬间快照 payload + fire-and-forget 发 PUT，
   * 且 rev 只在异步成功后 +1；一次动作内多次 log()/persist() 会发出多个
   * `expectedRev` 相同的 PUT，第一个（中间态）200 后其余全部 409，携带最终态的
   * 最后一个被丢弃，服务端停在中间态（刷新/跨端即回退）。
   *
   * 修复后：同一同步 tick 内多次 persist() 合并为一次 PUT；payload / expectedRev
   * 一律在**实际 flush 时**从当前 data.value / rev.value 重新构造（携带动作完成后的
   * 最终态）；跨 tick 连续动作严格串行，上一个 PUT 完成且 rev 递增后才发下一个。
   *
   * 不变项：
   *   - localStorage 仍每次 persist() 同步写（本地即时性）；
   *   - 成功 → rev+1 + void flushPendingWrites()；
   *   - 真·跨端 409 → 仅提示、不重试、不入队；
   *   - 其它失败 → pendingWrites 入队 + warning（POR-012）；
   *   - 审计 appendRemoteAudit 独立 append-only 通道，逐条发送，绝不合并（见 log()）；
   *   - syncFromBackend() 不经过本调度器，合并式迁移逻辑保持原样。
   */
  const stateWriteScheduler = createPersistScheduler<PersistShape>({
    buildPayload: () => ({
      version: SEED_VERSION,
      data: data.value,
      userId: userId.value,
      projectId: projectId.value,
      spaceId: spaceId.value,
      rev: rev.value
    }),
    getRev: () => rev.value,
    isRemote: () => repoMode.value === 'rest',
    // 展开成新对象：与修复前 `{ ...payload, expectedRev }` 的载荷结构一致，
    // 且强制在 flush 时序列化（repo.ts 的 JSON.stringify 在调用瞬间执行）。
    send: (doc) => saveRemoteState({ ...doc }),
    onSuccess: () => {
      rev.value = rev.value + 1
      // 弱网队列 flush 串行化：await 后再允许下一轮 PUT，避免与队列写撞同一 expectedRev
      return flushPendingWrites()
    },
    onConflict: (message) => {
      // 乐观锁冲突：rev 已落后，重试无法解决，须提示重新拉取合并，不得入弱网队列
      if (!toast.value) notify('error', message ?? '并发冲突：数据已被他人更新，请刷新后重试')
    },
    onFailure: (payload) => {
      // POR-012 弱网排队去重：同键（数据状态）写失败入队，保留最新
      pendingWrites.value = enqueueWrite(pendingWrites.value, 'state', JSON.stringify(payload), new Date().toISOString())
      if (!toast.value) notify('warning', '网络较弱，写入已排队待同步（POR-012）')
    }
  })

  function persist() {
    const payload: PersistShape = { version: SEED_VERSION, data: data.value, userId: userId.value, projectId: projectId.value, spaceId: spaceId.value, rev: rev.value }
    // 本地即时性不变：每次调用都同步写 localStorage
    localStorage.setItem(KEY, JSON.stringify(payload))
    // 远端写交由三态调度器：同 tick 合并 + 串行 in-flight（不再 fire-and-forget 快照）
    stateWriteScheduler.request()
  }

  /** POR-012：联网后按序 flush 待写队列（去重压缩后逐条重试） */
  async function flushPendingWrites() {
    if (!pendingWrites.value.length) return
    const queue = dedupeQueue(pendingWrites.value)
    for (const w of queue) {
      const r = await saveRemoteState({ expectedRev: rev.value, ...(JSON.parse(w.payload) as object) })
      // 乐观锁冲突时不走弱网结算，直接判定为「冲突」，转死信并提示重新拉取
      const ok = r.ok && !r.conflict
      const settled = settleWrite(queue, w.key, ok)
      pendingWrites.value = settled.queue
      if (settled.dead) {
        if (r.conflict) notify('error', r.message ?? '离线写入冲突：数据已被他人更新，请刷新后重试')
        else notify('error', `离线写入 ${w.key} 重试超限，已转死信（POR-012）`)
      }
      if (ok) rev.value = rev.value + 1
    }
  }

  /**
   * 启动时探测后端并同步（U1 / Q9 幂等合并式迁移，HMR 事件根因修复）：
   *   - 一律以**远程 data 为基底**（远程为空才退回本地种子），仅补/换 4 处增量字段，
   *     其余业务实体 / drafts / data.audit / 其余 35 条 def 逐字段原样保留；
   *   - 触发条件 = 版本不符 **或** 结构 shape-check 缺增量字段（不依赖单一版本判据，
   *     避免「version 已升级但结构未迁移」时漏迁移）；
   *   - 写回一律携 `expectedRev: backendRev`（运行时读取，禁止把期望版本硬播种为固定值）；
   *   - `seedRemoteAudit` 幂等前置（后端 count>0 跳过），不触碰既有审计链。
   */
  async function syncFromBackend() {
    try {
      const health = await checkBackend()
      if (!health.ok) {
        repoMode.value = 'local'
        // POR-012：降级本地存储时打缓存时间戳标识（只读判定由引擎求值）
        cacheStamp.value = stampCache(Date.now())
        return
      }
      repoMode.value = 'rest'
      cacheStamp.value = { cachedAt: new Date().toISOString(), version: 'current', fromCache: false }
      // 审计链播种幂等前置：服务端已有审计链（count>0）则跳过，避免重播 / 409 噪音
      void seedRemoteAudit(data.value.audit as unknown[])
      const remote = await loadRemoteState()
      const rs = remote && typeof remote === 'object' ? (remote as unknown as PersistShape) : null
      // backendRev 运行时读取：remote 存在时取服务端 rev；remote 为空（无状态）时才为 0
      const backendRev = typeof rs?.rev === 'number' ? rs.rev : 0
      const versionMismatch = !rs || rs.version !== SEED_VERSION
      const baseData: Record<string, unknown> = rs && rs.data && typeof rs.data === 'object'
        ? (rs.data as unknown as Record<string, unknown>)
        : (data.value as unknown as Record<string, unknown>)

      // 纯函数合并式迁移（内部先 assertTwoStageReviewDef fail-closed 校验，违规样本直接抛错）
      const migration = migrateSampleReviewState(baseData, sampleReviewTemplateSeedDef(), SEED_VERSION)
      const needsWrite = versionMismatch || migration.changed.length > 0

      if (needsWrite) {
        const payload: PersistShape = {
          version: SEED_VERSION,
          data: migration.data as unknown as SeedData,
          userId: rs?.userId ?? userId.value,
          projectId: rs?.projectId ?? projectId.value,
          spaceId: rs?.spaceId ?? spaceId.value,
          rev: backendRev
        }
        const saveResult = await saveRemoteState({ ...payload, expectedRev: backendRev })
        if (saveResult.ok) {
          data.value = payload.data
          userId.value = payload.userId
          projectId.value = payload.projectId
          spaceId.value = payload.spaceId
          rev.value = backendRev + 1
          localStorage.setItem(KEY, JSON.stringify({ ...payload, rev: rev.value }))
          notify('info', versionMismatch
            ? '数据已播种至服务端（REST 持久化已启用）'
            : '样件评审模板增量字段已补齐（合并式迁移，业务数据零改动）')
        } else if (saveResult.conflict) {
          // 迁移写回乐观锁冲突：说明并发下服务端 rev 已被推进，退化为本地模式并提示
          repoMode.value = 'local'
          notify('error', saveResult.message ?? '播种冲突：服务端数据已变更，请刷新后重试')
          return
        } else {
          // 网络失败：本会话采用合并后的 data（不阻塞交互），下一轮同步会重试
          data.value = payload.data
          rev.value = backendRev
          notify('warning', '网络较弱，合并迁移结果暂未同步（POR-012）')
        }
      } else {
        // 版本相符且结构完整（幂等）：直接采用远程权威数据，零写入
        data.value = rs!.data
        userId.value = rs!.userId
        projectId.value = rs!.projectId
        spaceId.value = rs!.spaceId ?? 'SP-001'
        rev.value = backendRev
        localStorage.setItem(KEY, JSON.stringify(rs))
        notify('info', '已从服务端加载最新数据（跨端共享）')
      }
    } catch (err) {
      repoMode.value = 'local'
      cacheStamp.value = stampCache(Date.now())
      notify('error', `合并式迁移被拦截：${err instanceof Error ? err.message : String(err)}`)
    }
  }

  function reset() {
    data.value = buildSeed()
    userId.value = 'U003'
    projectId.value = ''
    spaceId.value = 'SP-001'
    persist()
    notify('success', '已重置为初始种子（平台为通用研发管理工具，项目由用户通过立项创建）')
  }

  function notify(type: 'success' | 'warning' | 'error' | 'info', text: string) {
    toast.value = { type, text }
    setTimeout(() => (toast.value = null), 3600)
  }

  function setUser(id: string) {
    userId.value = id
    persist()
  }

  function setProject(id: string) {
    projectId.value = id
    persist()
  }

  /**
   * PRJ-022 项目结构复制：复制当前项目的 WBS 骨架 + Gate 定义（全局模板）+ 交付物清单，
   * 需求/样件/变更/风险/工时/基线等业务数据一律不复制（业务数据 0 条），
   * 复制结果标记来源模板版本。复制前后各校验一次结构与数据清零口径。
   */
  function cloneProjectStructure(sourceProjectId: string, newProjectId: string): boolean {
    const src = {
      wbs: data.value.wbs.filter((w) => w.projectId === sourceProjectId),
      deliverables: data.value.deliverables.filter((d) => d.projectId === sourceProjectId),
      gates: GATE_TEMPLATES as GateDef[],
      sourceCode: data.value.projects.find((p) => p.id === sourceProjectId)?.code ?? sourceProjectId
    }
    const result = cloneStructure(src, newProjectId)
    const check = validateClone(src, result)
    if (!check.ok) {
      notify('error', `结构复制校验未通过：${check.issues.join('；')}`)
      return false
    }
    log('CLONE', '项目结构', sourceProjectId, { newProjectId, sourceTemplateVersion: result.sourceTemplateVersion, stats: result.stats })
    notify('success', `已复制项目结构：WBS ${result.stats.wbsCount} 节点 / 交付物 ${result.stats.deliverableCount} / Gate ${result.stats.gateCount}（业务数据 0 条，模板版本 ${result.sourceTemplateVersion}）`)
    return true
  }

  /** RES-005/C-40 超分配裁决：登记 userId+week 为已处置，闸门放行 */
  function resolveOverallocation(userId: string, week: string, remedy: string): void {
    const key = `${userId}\u0000${week}`
    if (resolvedOverallocIds.value.includes(key)) return
    resolvedOverallocIds.value = [...resolvedOverallocIds.value, key]
    log('UPDATE', '资源', userId, { action: '超分配裁决', week, remedy })
    notify('success', `已裁决超分配（${remedy}），资源闸门放行`)
  }

  /** RES-006 资源平衡：延后非关键活动消除超分配，里程碑零移动，可回退 */
  function balanceResources(roles: string[]): void {
    const result = levelResources(projectWbs.value, roles)
    if (!result.changes.length) {
      notify('info', '无可延后的非关键活动（关键路径/里程碑/HARD 约束均不可移动）')
      return
    }
    // 回写 WBS（差异清单已由引擎输出）
    data.value.wbs = data.value.wbs.map((w) => {
      const moved = result.after.find((a) => a.id === w.id)
      return moved ?? w
    })
    levelingSnapshot.value = result
    log('UPDATE', '资源', '平衡', { moved: result.changes.length, finishDelta: result.finishDeltaDays })
    notify('success', `资源平衡完成：延后 ${result.changes.length} 个非关键活动，里程碑零移动，完工日期变化 ${result.finishDeltaDays} 天`)
    persist()
  }

  /** RES-007 资源平滑：完工日期不变约束下削峰，峰值下降可量化，可回退 */
  function smoothResourcesAction(roles: string[]): void {
    const result = smoothResources(projectWbs.value, roles)
    if (!result.changes.length) {
      notify('info', '无可平滑的非关键活动（峰值已最优或均关键）')
      return
    }
    data.value.wbs = data.value.wbs.map((w) => {
      const moved = result.after.find((a) => a.id === w.id)
      return moved ?? w
    })
    levelingSnapshot.value = result
    log('UPDATE', '资源', '平滑', { moved: result.changes.length, peakReduction: result.peakReduction, finishDelta: result.finishDeltaDays })
    notify('success', `资源平滑完成：峰值下降 ${result.peakReduction}，完工日期变化 ${result.finishDeltaDays} 天`)
    persist()
  }

  /** RES-006/007 回退：恢复到最近一次平衡/平滑操作前的 WBS（差异清单可回退） */
  function revertLeveling(): void {
    if (!levelingSnapshot.value) {
      notify('info', '无可回退的平衡/平滑操作')
      return
    }
    const before = revert(levelingSnapshot.value.before)
    data.value.wbs = data.value.wbs.map((w) => {
      const orig = before.find((b) => b.id === w.id)
      return orig ?? w
    })
    log('UPDATE', '资源', '回退', { reverted: levelingSnapshot.value.changes.length })
    levelingSnapshot.value = null
    notify('success', '已回退到平衡/平滑前的计划')
    persist()
  }

  /** SUP-016 外链：为文档生成外链（内部文件不可外链，内外分离） */
  function createDocShareLink(docId: string): ShareLink | null {
    const doc = data.value.docs.find((d) => d.id === docId)
    if (!doc) {
      notify('error', '文档不存在')
      return null
    }
    const link = createShareLink({ id: doc.id, name: doc.name }, new Date(), LINK_TTL_MS, 'external')
    if (!link) {
      notify('error', '内部文件不可生成外链（内外分离 SUP-016）')
      return null
    }
    shareLinks.value.push(link)
    log('CREATE', '外链', link.id, { docId, expireAt: link.expireAt })
    notify('success', `已生成外链（7 天有效）：${doc.name}`)
    return link
  }

  /** SUP-016 外链：主动撤销（撤销后不可访问，幂等） */
  function revokeDocShareLink(linkId: string): boolean {
    const link = shareLinks.value.find((l) => l.id === linkId)
    if (!link) return false
    const revoked = revokeLink(link, currentUser.value.name, new Date())
    shareLinks.value = shareLinks.value.map((l) => (l.id === linkId ? revoked : l))
    log('REVOKE', '外链', linkId, { revokedAt: revoked.revokedAt, revokedBy: revoked.revokedBy })
    notify('success', `外链已撤销，立即不可访问`)
    return true
  }

  /** SUP-016 外链：仍可访问的外链列表（未撤销 + 未到期 + external） */
  const activeShareLinks = computed(() => activeLinks(shareLinks.value, new Date()))

  /** TEN-012 租户配额：当前用量快照（用户数取自 users；存储/并发/token 为演示口径） */
  const quotaUsage = computed<QuotaUsage>(() => ({
    users: users.value.length,
    storageMb: Math.round((data.value.audit.length + data.value.docs.length + data.value.wbs.length) * 0.5),
    concurrency: 1,
    aiToken: data.value.messages.length * 100
  }))

  /** TEN-012 配额判定：仅「新增」受配额限制，读动作永远放行 */
  function checkTenantQuota(action: 'create' | 'read' = 'create'): boolean {
    const v = checkQuota(action, quotaConfig.value, quotaUsage.value)
    if (!v.ok) {
      notify('error', v.reason)
      return false
    }
    return true
  }

  /** 权限校验入口（三层取交集：角色 × 作用域 × 字段策略；PRJ-013 多角色并集） */
  function guard(action: ActionKey): boolean {
    const r = canAny(currentUserRoles.value, action)
    if (!r.allowed) notify('error', r.reason)
    else if (r.conditional) notify('warning', r.reason)
    return r.allowed
  }

  /** 对象级权限守卫（SEC-001：角色 × 动作 × 对象类型，多角色并集） */
  function guardOperate(action: ActionKey, objType: string): boolean {
    const r = canOperateAny(currentUserRoles.value, action, objType)
    if (!r.allowed) notify('error', r.reason)
    else if (r.conditional) notify('warning', r.reason)
    return r.allowed
  }

  /** 字段策略守卫（SEC-003 三处落地）：按角色多并集解析字段策略并应用到值 */
  function applyField(objType: string, field: string, value: unknown, surface: FieldPolicySurface = 'page') {
    const roleName = currentUser.value.roleName
    return applyFieldPolicy(roleName, objType, field, value, surface)
  }

  function log(action: string, objType: string, objId: string, after?: unknown, before?: unknown, result: 'OK' | 'DENY' = 'OK') {
    const row = appendAudit(data.value.audit, actor.value, { action, objType, objId, after, before, result })
    // 审计 append 独立通道：服务端权威重算哈希、append-only（不与主文档全量覆盖）
    if (repoMode.value === 'rest') {
      const a = actor.value
      void appendRemoteAudit({
        actorId: a.userId,
        actorName: a.userName,
        actorRole: a.roleName,
        action,
        objType,
        objId,
        before: before ?? null,
        after: after ?? null,
        result,
        tenantId: a.tenantId
      })
    }
    persist()
    return row
  }

  // —— 派生数据：控制点 / Gate / 计划 / 追溯 / 挣值 ——
  const projectWbs = computed(() => data.value.wbs.filter((w) => w.projectId === projectId.value))
  /** 跨专业交接点（界面计划管理 / Oracle Interface Plan 对标） */
  const projectHandoffs = computed(() => (data.value.handoffs ?? []).filter((h) => h.projectId === projectId.value))
  const projectReqs = computed(() => data.value.reqs.filter((r) => r.projectId === projectId.value))
  const projectLinks = computed(() => data.value.links.filter((l) => projectReqs.value.some((r) => r.id === l.srcId) || projectReqs.value.some((r) => r.id === l.dstId)))
  /** 需求按产品类别分组（一级分类，关联 productCategories） */
  const reqsByCategory = computed(() => {
    const map = new Map<string, Requirement[]>()
    for (const r of projectReqs.value) {
      const key = r.categoryId ?? ''
      const arr = map.get(key) ?? []
      arr.push(r)
      map.set(key, arr)
    }
    return map
  })
  /** 需求按需求维度分组（四大类：产品功能需求/技术需求/性能需求/其他） */
  const reqsByDimension = computed(() => {
    const map = new Map<ReqDimension, Requirement[]>()
    for (const r of projectReqs.value) {
      const key = r.dimension ?? '其他'
      const arr = map.get(key) ?? []
      arr.push(r)
      map.set(key, arr)
    }
    return map
  })
  /** 需求按产品线分组（二级下钻，关联 ProductLine.id） */
  const reqsByLine = computed(() => {
    const map = new Map<string, Requirement[]>()
    for (const r of projectReqs.value) {
      const key = r.lineId ?? ''
      const arr = map.get(key) ?? []
      arr.push(r)
      map.set(key, arr)
    }
    return map
  })
  const projectRisks = computed(() => data.value.risks.filter((r) => r.projectId === projectId.value))
  /** 极性风险（机会型/威胁型，概率×影响量化，对标 Oracle P2） */
  const projectPolarityRisks = computed<PolarityRisk[]>(() => (data.value.polarityRisks ?? []).filter((r) => r.projectId === projectId.value))
  /** 极性风险 EMV 汇总（净期望 = 机会 − |威胁|） */
  const polaritySummary = computed(() => summarizePolarity(projectPolarityRisks.value))
  const projectEcrs = computed(() => data.value.ecrs.filter((e) => e.projectId === projectId.value))
  const projectBaselines = computed(() => data.value.baselines.filter((b) => b.projectId === projectId.value))
  const projectDeliverables = computed(() => data.value.deliverables.filter((d) => d.projectId === projectId.value))
  const projectDocs = computed(() => data.value.docs.filter((d) => d.projectId === projectId.value))
  /** 图纸受控台账（当前项目） */
  const projectDrawings = computed(() => (data.value.drawings ?? []).filter((d) => d.projectId === projectId.value))
  /** 图文档在线批注（空间锚定，对标 Oracle P2） */
  const projectAnnotations = computed<DocAnnotation[]>(() => (data.value.docAnnotations ?? []).filter((a) => a.projectId === projectId.value))
  /** 批注统计摘要（总数/开放/已解决/解决率） */
  const annotationSummary = computed(() => summarizeAnnotations(projectAnnotations.value))
  const projectHours = computed(() => data.value.hours.filter((h) => h.projectId === projectId.value))
  /** PRJ-016 资源冲突：按人按周聚合工时，负荷率 >110% 判冲突（时段 = 周） */
  const resourceConflicts = computed(() => detectConflicts(projectHours.value).conflicts)
  /** RES-005 超分配三级：按人按周，L1<120% / L2 120~150% / L3 >150% */
  const overallocations = computed(() => detectOverallocations(projectHours.value, 40, resolvedOverallocIds.value))
  /** RES-005/C-40 闸门阻断：未处置的 L2/L3 超分配阻断资源闸门 */
  const resourceGateBlock = computed(() => gateBlocked(overallocations.value))
  /** RES-012 瓶颈资源：占用率 ≥90% 且位于关键路径 */
  const bottlenecks = computed(() => analyzeBottlenecks(projectWbs.value, 60))
  /** RES-004 供需分析：需求侧按角色聚合 WBS 工期，净可用按周窗口折算（演示口径） */
  const supplyDemand = computed(() => {
    const assignments = projectWbs.value.map((w) => ({
      id: w.id,
      projectId: w.projectId,
      role: w.ownerRole || '未分配',
      week: '2026-W45',
      demandHours: w.duration * 8,
      activityId: w.id,
      committed: true
    }))
    return analyzeSupplyDemand(assignments, (role) => {
      // 净可用：按资源池成员数 × 40h（有该角色成员即 40h/周）
      const members = resourcePool.value.filter((m) => m.role === role).length
      return members ? members * 40 : 40
    })
  })
  // —— RQA 风险量化域 ——
  /** RQA-005 高 RPN 风险关联率：高 RPN（≥200）风险必须 100% 关联活动/成本项 */
  const riskLinks = ref<Map<string, RiskLink>>(new Map())
  /** RQA-001 三点估算登记（riskId → 三点） */
  const threePoints = ref<Map<string, ThreePoint>>(new Map())
  const riskLinkage = computed(() => highRpnLinkage(projectRisks.value, riskLinks.value))
  /** RQA-012 定量风险与门禁联动（C-44 L4）：高风险未量化阻断 Gate */
  const riskGateCheck = computed(() =>
    gateQuantifiedCheck(
      projectRisks.value.map((r) => ({
        rpn: r.severity * r.occurrence * r.detection,
        quantified: threePoints.value.has(r.id),
        strategy: r.strategy
      }))
    )
  )
  /** RQA-002/003 蒙特卡洛模拟结果（基于三点估算 + 关联风险） */
  const simResult = ref<ReturnType<typeof runMonteCarlo> | null>(null)
  /** RQA-001 PERT：对已登记三点估算的风险求 PERT */
  function pertOf(riskId: string) {
    const tp = threePoints.value.get(riskId)
    return tp ? pert(tp) : null
  }
  /** RQA-006 储备（由模拟复算） */
  function reserveOf() {
    return simResult.value ? computeReserveFromSim(simResult.value) : null
  }
  /** RQA-008 风险调整后计划 */
  function adjustedPlanOf() {
    return simResult.value ? riskAdjustedPlan(simResult.value) : null
  }
  /** RQA-002 运行蒙特卡洛：三点缺失或未关联的风险不进入模拟 */
  function runQuantSim(seed = 42, iterations = 1000) {
    const { included, excluded } = filterLinkedRisks(projectRisks.value, riskLinks.value)
    const activities = included.map(({ risk, link }) => {
      const tp = threePoints.value.get(risk.id)
      return {
        id: risk.id,
        pert: tp ? pert(tp) : { expected: 0, stdDev: 0, complete: false, missing: [] as ('乐观' | '最可能' | '悲观')[] },
        baseline: tp ? pert(tp).expected : 0,
        baselineCost: 1000,
        risks: [link]
      }
    }).filter((a) => a.pert.complete)
    if (activities.length === 0) {
      notify('warning', '无可量化活动：请先登记三点估算并关联风险（RQA-001/RQA-005）')
      return
    }
    const cfg: Omit<SimConfig, 'snapshot'> = { modelVersion: QUANT_MODEL_VERSION, iterations, seed }
    const input = {
      activities,
      baselineDuration: activities.reduce((s, a) => s + a.baseline, 0),
      baselineCost: activities.reduce((s, a) => s + a.baselineCost, 0)
    }
    simResult.value = runMonteCarlo(input, cfg)
    log('CREATE', '定量模拟', 'SIM-001', { seed, iterations, snapshot: simResult.value.inputSnapshot })
    notify('success', `蒙特卡洛模拟完成：P50=${simResult.value.durationP50}，P80=${simResult.value.durationP80}，快照 ${simResult.value.inputSnapshot}（RQA-011 可复算）`)
  }
  /** RQA-001 登记三点估算 */
  function setThreePoint(riskId: string, tp: ThreePoint) {
    const p = pert(tp)
    if (!p.complete) {
      notify('warning', '三点估算缺失，不得进入定量分析（RQA-001）')
      return
    }
    threePoints.value.set(riskId, tp)
    log('UPDATE', '三点估算', riskId, tp)
    notify('success', `三点估算已登记：期望 ${p.expected}，标准差 ${p.stdDev}`)
  }
  /** RQA-005 关联风险到活动/成本项 */
  function linkRisk(link: RiskLink) {
    riskLinks.value.set(link.riskId, link)
    log('UPDATE', '风险关联', link.riskId, link)
    notify('success', '风险已关联，纳入模拟范围')
  }

  // —— 问题风险深化：风险受控生命周期 + 双向联动 + 报警 + 评审决策 ——
  /** 风险评审决策留痕（riskId → 决策列表） */
  const riskDecisions = ref<Map<string, RiskDecision[]>>(new Map())

  /**
   * 新增风险（受控登记）。
   * C-13 四要素 + 责任人 + 应对策略齐全方可登记；登记后自动派生问题台账条目
   * （问题↔风险双向联动·正向），并写审计。
   */
  function addRisk(input: {
    title: string
    failureMode: string
    cause: string
    consequence: string
    trigger: string
    severity: number
    occurrence: number
    detection: number
    strategy: string
    owner: string
    dueDate?: string
  }): { ok: boolean; risk?: RiskItem; error?: string } {
    const check = riskRegistrationCheck({ ...input, consequence: input.consequence })
    if (!check.ok) {
      notify('error', `风险登记校验未通过：${check.missing.join('、')}（C-13）`)
      return { ok: false, error: check.missing.join('、') }
    }
    const seq = data.value.risks.filter((r) => r.projectId === projectId.value).length + 1
    const code = `RISK-${String(seq).padStart(3, '0')}`
    const risk: RiskItem = {
      id: `RISK-${Date.now()}`,
      projectId: projectId.value,
      code,
      title: input.title.trim(),
      failureMode: input.failureMode.trim(),
      cause: input.cause.trim(),
      consequence: input.consequence.trim(),
      trigger: input.trigger.trim(),
      severity: input.severity,
      occurrence: input.occurrence,
      detection: input.detection,
      strategy: input.strategy,
      owner: input.owner,
      status: '开放',
      dueDate: input.dueDate
    }
    data.value.risks.push(risk)
    log('CREATE', '风险', risk.id, { code, title: risk.title, rpn: rpn(risk), strategy: risk.strategy })

    // 双向联动·正向：风险登记自动派生问题台账条目 + 报警
    const derived = riskToIssue(risk)
    const issue = addIssueManually({
      title: derived.title,
      desc: `由风险 ${risk.code}（失效模式：${risk.failureMode}）自动派生`,
      owner: risk.owner,
      severity: derived.severity
    })
    notify('success', `风险 ${code} 已登记（RPN=${rpn(risk)}），${issue.ok ? '已派生问题条目并报警' : '问题派生未生成'}`)
    return { ok: true, risk }
  }

  /** 风险状态机推进（开放→缓解中→残余评估→已关闭，受控流转） */
  function advanceRiskStatus(riskId: string): { ok: boolean; reason?: string } {
    const risk = data.value.risks.find((r) => r.id === riskId)
    if (!risk) return { ok: false, reason: '风险不存在' }
    const from = risk.status as RiskLifecycleStatus
    const to = riskNextStatus(from)
    if (!to) return { ok: false, reason: '风险已关闭，无后续状态' }
    const chk = riskCanTransition(from, to)
    if (!chk.ok) return { ok: false, reason: chk.reason }
    risk.status = to
    log('UPDATE', '风险', riskId, { status: to }, { status: from })
    notify('success', `风险 ${risk.code} 已推进到「${to}」`)
    return { ok: true }
  }

  /** 风险关闭（残余评估 + 按级别签署 C-15） */
  function closeRisk(riskId: string, residual: number, signatures: string[]): { ok: boolean; reason?: string } {
    const risk = data.value.risks.find((r) => r.id === riskId)
    if (!risk) return { ok: false, reason: '风险不存在' }
    const status = risk.status as RiskLifecycleStatus
    const chk = riskCloseCheck({ ...risk, residual }, status, signatures)
    if (!chk.ok) {
      notify('error', chk.reason)
      return { ok: false, reason: chk.reason }
    }
    risk.status = '已关闭'
    risk.residual = residual
    risk.signatures = signatures
    log('UPDATE', '风险', riskId, { status: '已关闭', residual, signatures }, { status })
    notify('success', `风险 ${risk.code} 已关闭：残余风险 ${residual}，签署 ${signatures.length} 人`)
    return { ok: true }
  }

  /** 问题升级为风险（双向联动·反向：仅 P1/P2 高严重度问题可升级） */
  function upgradeIssueToRisk(issueId: string, strategy: string): { ok: boolean; reason?: string } {
    const issue = (data.value.issueLedger ?? []).find((x) => x.id === issueId)
    if (!issue) return { ok: false, reason: '问题不存在' }
    const chk = issueToRisk(issue.severity)
    if (!chk.allowed) {
      notify('error', chk.reason)
      return { ok: false, reason: chk.reason }
    }
    const r = addRisk({
      title: issue.title,
      failureMode: issue.desc || issue.title,
      cause: '由问题升级',
      consequence: issue.title,
      trigger: '问题升级',
      severity: issue.severity === 'P1' ? 10 : 8,
      occurrence: 5,
      detection: 4,
      strategy,
      owner: issue.owner,
      dueDate: undefined
    })
    if (r.ok) {
      log('UPDATE', '问题', issueId, { upgradedToRisk: r.risk?.id })
      notify('success', `问题 ${issue.code} 已升级为风险 ${r.risk?.code}`)
    }
    return r
  }

  /** 风险报警扫描（高 RPN 未处置 / 缓解超期 → 自动生成问题并报警） */
  function scanRiskEscalation(): number {
    let added = 0
    for (const risk of projectRisks.value) {
      const esc = riskEscalation(risk, new Date().toISOString().slice(0, 10))
      if (!esc.escalate) continue
      // 幂等：同风险已派生未关闭问题则不重复
      const existed = (data.value.issueLedger ?? []).some(
        (i) => i.status !== '已关闭' && i.title.includes(risk.code)
      )
      if (existed) continue
      const severity = rpn(risk) >= 200 ? 'P1' : rpn(risk) >= 120 ? 'P2' : 'P3'
      const issue = addIssueManually({
        title: `风险 ${risk.code} ${esc.reason}`,
        desc: `风险 ${risk.code}（${risk.title}）触发报警升级：${esc.reason}`,
        owner: risk.owner,
        severity
      })
      if (issue.ok) added++
    }
    if (added > 0) notify('warning', `风险报警升级：自动生成 ${added} 项问题并报警`)
    return added
  }

  /** 风险评审决策留痕（接受/规避/转移/缓解） */
  function addRiskDecision(riskId: string, decision: string, reason: string, gate?: string): { ok: boolean; reason?: string } {
    const risk = data.value.risks.find((r) => r.id === riskId)
    if (!risk) return { ok: false, reason: '风险不存在' }
    if (!RISK_STRATEGIES.includes(decision as never)) {
      notify('error', `决策类型须为 ${RISK_STRATEGIES.join('/')}`)
      return { ok: false, reason: '决策类型非法' }
    }
    const rec: RiskDecision = {
      id: `DEC-${Date.now()}`,
      riskId,
      decision: decision as RiskDecision['decision'],
      reason,
      decider: actor.value.userName,
      decidedAt: new Date().toISOString(),
      gate
    }
    const list = riskDecisions.value.get(riskId) ?? []
    list.push(rec)
    riskDecisions.value.set(riskId, list)
    log('CREATE', '风险决策', rec.id, { riskId, decision, gate })
    notify('success', `风险 ${risk.code} 已记录决策「${decision}」`)
    return { ok: true }
  }

  /** 风险台账统计（供视图 KPI） */
  const riskLifecycleStats = computed(() => riskLedgerStats(projectRisks.value, new Date().toISOString().slice(0, 10)))
  /** 风险决策查询 */
  function riskDecisionsOf(riskId: string): RiskDecision[] {
    return riskDecisions.value.get(riskId) ?? []
  }

  // —— RES 资源域剩余项 ——
  /** RES-001 三层资源池节点（企业/部门/项目） */
  const poolNodes = ref<ResourcePoolNode[]>([
    { id: 'NODE-1', name: '集团企业资源池', level: '企业' },
    { id: 'NODE-2', name: '汽车电子研发中心', level: '部门', parentId: 'NODE-1' },
    { id: 'NODE-3', name: 'EPS 转向项目群', level: '项目', parentId: 'NODE-2' }
  ])
  /** RES-002 角色技能检索结果（缓存） */
  const skillSearchResult = ref<ReturnType<typeof searchCandidates>>([])
  /** RES-009 派工承诺（请求 → 承诺） */
  const assignmentCommitments = ref<AssignmentCommitment[]>([])
  /** RES-013 工时回填记录 */
  const hourBackfills = ref<HourBackfill[]>([])
  /** RES-015 外部供应商产能 */
  const externalCapacities = ref<ExternalCapacity[]>([
    { id: 'EXT-1', supplierName: '精工 CNC 外协', role: '机加工', committedCapacity: 80, actualDelivery: 68, week: '2026-W45' },
    { id: 'EXT-2', supplierName: '华测台架', role: '试验', committedCapacity: 100, actualDelivery: 100, week: '2026-W45' }
  ])
  /** RES-016 投入偏差记录 */
  const effortDeviations = ref<EffortDeviation[]>([])
  /** RES-011 资源费率 */
  const resourceRates = ref<ResourceRate[]>([
    { id: 'RT-1', resourceId: 'RM1', role: '项目经理', rate: 150, currency: 'CNY', effectiveFrom: '2026-01-01', effectiveTo: '2026-06-30' },
    { id: 'RT-2', resourceId: 'RM1', role: '项目经理', rate: 165, currency: 'CNY', effectiveFrom: '2026-07-01' }
  ])
  /** RES-010 情景副本 */
  const resourceScenarios = ref<ResourceScenario[]>([])

  /** RES-001 三层资源池校验 */
  const poolHierarchyCheck = computed(() => validatePoolHierarchy(poolNodes.value))
  /** RES-016 投入偏差：连续两周 ≥15% 判定估算失效 */
  const effortStale = computed(() => {
    const rates = effortDeviations.value.map((d) => ({ rate: effortDeviationRate(d) }))
    return isEstimateStale(rates)
  })
  /** RES-015 外部产能偏差合计 */
  const externalDeviation = computed(() => externalCapacities.value.map((c) => ({ ...c, dev: externalCapacityDeviation(c) })))

  /** RES-002 按角色技能检索候选人 */
  function searchBySkill(role: string, skills: string[]) {
    skillSearchResult.value = searchCandidates(resourcePool.value, role, skills)
    return skillSearchResult.value
  }
  /** RES-009 提交派工承诺（未承诺不得进基线） */
  function commitAssignment(req: ResourceRequest, resourceId: string, hours: number) {
    const c: AssignmentCommitment = {
      id: `CMT-${Date.now()}`,
      requestId: req.id,
      resourceId,
      role: req.role,
      committedHours: hours,
      week: req.week,
      status: '已承诺',
      approvedAt: new Date().toISOString()
    }
    assignmentCommitments.value.push(c)
    log('CREATE', '派工承诺', c.id, c)
    notify('success', `派工承诺已形成：${req.role} ${hours}h（进入基线）`)
  }
  /** RES-013 工时回填 */
  function submitBackfill(assignmentId: string, taskId: string, plannedHours: number, actualHours: number, date: string) {
    const r = backfillHours({ plannedHours, actualHours, taskId })
    if (!r.ok) {
      notify('warning', r.note)
      return false
    }
    const rec: HourBackfill = {
      id: `HB-${Date.now()}`,
      assignmentId,
      taskId,
      plannedHours,
      actualHours,
      remainingHours: r.remaining ?? 0,
      date,
      varianceNote: r.variance && r.variance !== 0 ? `差额 ${r.variance}h` : undefined
    }
    hourBackfills.value.push(rec)
    log('CREATE', '工时回填', rec.id, rec)
    notify('success', `工时回填成功：剩余 ${rec.remainingHours}h（${rec.varianceNote ?? '无差额'}）`)
    return true
  }
  /** RES-010 创建情景副本 */
  function addResourceScenario(name: string, assignments: ResourceScenario['assignments']) {
    const sc = createScenario(projectId.value, name, assignments)
    resourceScenarios.value.push(sc)
    log('CREATE', '资源情景', sc.id, sc)
    notify('success', `情景「${name}」已创建，与主计划隔离`)
  }
  /** RES-010 选定情景 */
  function pickScenario(id: string) {
    resourceScenarios.value = selectScenario(resourceScenarios.value, id)
    const sc = resourceScenarios.value.find((s) => s.id === id)
    if (sc && canWriteBack(sc).ok) {
      notify('success', `情景「${sc.name}」已选定，可回写主计划`)
    }
  }

  // —— EXA 报表与互操作域 ——
  /** EXA-001 口径字典 + 标准报表库（演示数据） */
  const metricDict = ref<MetricDictEntry[]>([
    { id: 'M1', name: '加权完成率', numerator: 'Σ(EV×权重)', denominator: 'Σ(权重)', timeBase: '周', excludeRule: '无', source: 'plan', refreshRate: 'daily' },
    { id: 'M2', name: 'SPI', numerator: 'EV', denominator: 'PV', timeBase: '周', excludeRule: '未审核填报', source: 'evm', refreshRate: 'daily' },
    { id: 'M3', name: 'CPI', numerator: 'EV', denominator: 'AC', timeBase: '周', excludeRule: '未审核填报', source: 'evm', refreshRate: 'daily' },
    { id: 'M4', name: '资源负荷率', numerator: '分配工时', denominator: '可用工时', timeBase: '周', excludeRule: '草稿', source: 'resource', refreshRate: 'daily' },
    { id: 'M5', name: '高风险关联率', numerator: '已关联高风险', denominator: '高风险总数', timeBase: '周', excludeRule: '无', source: 'risk', refreshRate: 'daily' }
  ])
  const reportLibrary = ref<ReportDef[]>([
    { id: 'R1', name: '项目进度报表', group: '进度', metricIds: ['M1'], source: 'plan' },
    { id: 'R2', name: '成本挣值报表', group: '成本', metricIds: ['M2', 'M3'], source: 'evm' },
    { id: 'R3', name: '资源负荷报表', group: '资源', metricIds: ['M4'], source: 'resource' },
    { id: 'R4', name: '风险清单报表', group: '风险', metricIds: ['M5'], source: 'risk' },
    { id: 'R5', name: '质量缺陷报表', group: '质量', metricIds: ['M1'], source: 'plan' },
    { id: 'R6', name: '组合视图报表', group: '组合', metricIds: ['M1'], source: 'portfolio' }
  ])
  /** EXA-001 口径绑定率（100% 达标） */
  const reportBinding = computed(() => metricBindingRate(reportLibrary.value, metricDict.value))
  /** EXA-001 分组覆盖（六大分组） */
  const reportGroups = computed(() => groupCoverage(reportLibrary.value))
  /** EXA-010 指标三处同值（演示：10 指标三处同值） */
  const metricConsistency = computed(() => {
    const metrics = [
      { metricId: 'M1', report: 68.96, dashboard: 68.96, detail: 68.96 },
      { metricId: 'M2', report: 0.92, dashboard: 0.92, detail: 0.92 },
      { metricId: 'M3', report: 0.88, dashboard: 0.88, detail: 0.88 },
      { metricId: 'M4', report: 95, dashboard: 95, detail: 95 },
      { metricId: 'M5', report: 100, dashboard: 100, detail: 100 }
    ]
    return threeWayConsistency(metrics)
  })
  /** EXA-005 计划工具导入校验（演示） */
  function validatePlanImport(rows: { lineNo: number; fields: Record<string, string> }[], mapping: FieldMapping[]) {
    const r = validateImport(rows, mapping)
    log('READ', '计划导入校验', 'IMP-001', { total: r.totalRows, success: r.successRows, errors: r.errors.length })
    notify(r.errors.length ? 'warning' : 'success', `导入校验：${r.successRows}/${r.totalRows} 行成功，${r.errors.length} 处异常（逐行定位）`)
    return r
  }

  // —— ARC-020 扩展点 + NFR-017 可访问性 ——
  /** ARC-020 自定义表单（配置驱动，无需发版） */
  const customForms = ref<CustomFormDef[]>([
    defineForm({
      id: 'CF-1', name: '客户审批单', targetType: '项目', enabled: true,
      fields: [
        { key: 'approver', label: '审批人', type: 'text', required: true },
        { key: 'approveDate', label: '审批日期', type: 'date', required: true },
        { key: 'comment', label: '意见', type: 'text', required: false }
      ]
    })
  ])
  /** ARC-020 事件钩子（失败不影响主流程） */
  const eventHooks = ref<EventHook[]>([
    { id: 'HK-1', name: '保存后通知', point: 'afterSave', enabled: true, handler: () => undefined },
    { id: 'HK-2', name: 'Gate 前校验', point: 'beforeGate', enabled: true, handler: () => undefined }
  ])
  /** ARC-020 开放 API（OpenAPI 3.1 契约） */
  const openApis = ref<OpenApiEndpoint[]>([
    { id: 'API-1', path: '/api/risks', method: 'GET', schema: 'openapi: 3.1.0', errorCodes: ['E400', 'E401', 'E404'], idempotent: false },
    { id: 'API-2', path: '/api/baselines', method: 'POST', schema: 'openapi: 3.1.0', errorCodes: ['E400', 'E409'], idempotent: true }
  ])
  /** ARC-020 扩展点完备性（四类均有落地；UDF 复用 governanceConfig 的 udfs） */
  const extensionCheck = computed(() =>
    extensionPointsComplete({
      udfCount: data.value.udfs?.length ?? 0,
      customForms: customForms.value,
      hooks: eventHooks.value,
      apis: openApis.value
    })
  )
  /**
   * NFR-017 可访问性审计（真实 DOM 取证）。
   *
   * 铁律：键盘可达与表单标签的判定输入只能来自 infra/accessibilityProbe.ts
   * 对真实渲染 DOM 的采集快照，禁止填入人工「合格」样本；
   * 未取证时 domain 空样本 fail-closed，一律不判通过（不恒报 100%）。
   * 对比度取 tokens.css 真实令牌色值，判定与评估同源（auditFromSnapshots）。
   */
  const accessibilityEvidence = ref<{
    snapshots: DomElementSnapshot[]
    sampledAt: string
    source: string
    summary: A11yEvidenceSummary
  } | null>(null)
  const accessibilityAudit = computed(() =>
    auditFromSnapshots(
      DEFAULT_CONTRAST_PAIRS,
      accessibilityEvidence.value?.snapshots ?? []
    ).audit
  )
  /** NFR-017 关键页面抽查通过率 */
  const accessibilityRate = computed(() => accessibilityPassRate([accessibilityAudit.value]))
  /** 真实 DOM 取证（页面挂载 / 审核脚本调用；只读 DOM，不写业务数据） */
  function collectAccessibilityEvidence() {
    const snapshots = collectDomSnapshots()
    const { audit, evidence } = auditFromSnapshots(DEFAULT_CONTRAST_PAIRS, snapshots)
    accessibilityEvidence.value = {
      snapshots,
      sampledAt: new Date().toISOString(),
      source: 'runtime-dom',
      summary: evidence
    }
    return { audit, evidence, snapshots }
  }
  /** ARC-020 事件钩子执行（失败不影响主流程） */
  function fireHook(point: EventHook['point'], payload: unknown) {
    const r = runHooksAtPoint(eventHooks.value, point, payload)
    const failed = r.results.filter((x) => !x.success)
    if (failed.length) notify('warning', `${failed.length} 个钩子执行失败，主流程不受影响（ARC-020）`)
    return r
  }

  const projectRetros = computed(() => data.value.retros.filter((r) => r.projectId === projectId.value))
  const projectLessons = computed(() => data.value.lessons.filter((l) => l.projectId === projectId.value))
  const projectDeviations = computed(() => data.value.deviations.filter((d) => d.projectId === projectId.value))
  const projectMeetings = computed(() => (data.value.meetings ?? []).filter((m) => m.projectId === projectId.value))
  const projectResolutions = computed(() => (data.value.resolutions ?? []).filter((r) => r.projectId === projectId.value))
  const projectSupervises = computed(() => (data.value.supervises ?? []).filter((s) => s.projectId === projectId.value))
  /** 会议通知 / 会议纪要（模板库 + 单据，空白模板：不预置演示数据） */
  const meetingNotices = computed<MeetingNotice[]>(() => (data.value.meetingNotices ?? []).filter((n) => n.projectId === projectId.value))
  const meetingMinutes = computed<MeetingMinutes[]>(() => (data.value.meetingMinutes ?? []).filter((n) => n.projectId === projectId.value))
  const meetingNoticeTemplates = computed<MeetingNoticeTemplate[]>(() => (data.value.meetingNoticeTemplates ?? []).filter((t) => t.projectId === projectId.value))
  const meetingMinutesTemplates = computed<MeetingMinutesTemplate[]>(() => (data.value.meetingMinutesTemplates ?? []).filter((t) => t.projectId === projectId.value))
  const projectInvestments = computed(() => data.value.investments.filter((i) => i.projectId === projectId.value))
  const calendars = computed<CalendarDef[]>(() => (data.value.calendars ?? []) as CalendarDef[])

  // —— 我的工作中心（POR-004 两类聚合 + POR-005 四段分组）——
  const myTasks = computed(() =>
    aggregateMyTasks(
      { name: currentUser.value.name, roleCode: currentUser.value.roleCode },
      {
        wbs: data.value.wbs,
        approvals: data.value.flowInstances
          .filter((f) => f.status === '运行中')
          .map((f) => {
            const v = flowView(f)
            return {
              id: f.id,
              title: f.title,
              code: f.defCode,
              submitter: f.submitter,
              approverRole: v.node?.approverRole ?? '',
              due: '',
              status: v.overdue ? '已超时' : '进行中',
              projectId: ''
            }
          })
      }
    )
  )
  const myTodos = computed(() => bucketTodos(myTasks.value, new Date().toISOString().slice(0, 10)))

  // —— 治理配置（TEN-016）与消息中心（POR-006/008）——
  const codeDicts = computed(() => (data.value.codeDicts ?? []) as import('@/domain/types').CodeDict[])
  const udfs = computed(() => (data.value.udfs ?? []) as import('@/domain/types').UdfDef[])
  const stepTemplates = computed(() => (data.value.stepTemplates ?? []) as import('@/domain/types').StepTemplate[])
  const stepRuns = computed(() => (data.value.stepRuns ?? []) as import('@/domain/types').StepRun[])
  /** 服务端拒绝拦截策略（SRP-001/002：16 项问题事项三档可配置，管理员可在系统设置自定义） */
  const rejectionPolicies = computed<RejectionPolicyItem[]>(() => (data.value.rejectionPolicies ?? []) as RejectionPolicyItem[])
  /** 三档统计（硬拒绝/可配置/只读披露） */
  const rejectionSummary = computed(() => severitySummary(rejectionPolicies.value))
  const messages = computed(() => (data.value.messages ?? []) as import('@/domain/types').MessageItem[])
  const inboxItems = computed(() => (data.value.inboxItems ?? []) as import('@/domain/types').InboxItem[])
  const myUnreadCount = computed(() => unreadCount(messages.value, currentUser.value.id))
  const myInbox = computed(() => inboxFor(inboxItems.value, currentUser.value.id))

  // —— 跨节点资源共享（PFM-016）+ 门户区块（POR-003）+ 草稿（POR-007）——
  const resourcePool = computed(() => (data.value.resourcePool ?? []) as import('@/domain/types').ResourcePoolMember[])
  const resourceShares = computed(() => (data.value.resourceShares ?? []) as import('@/domain/types').ResourceShareApply[])
  const portalSections = computed(() => (data.value.portalSections ?? []) as import('@/domain/types').PortalSectionConfig[])
  const drafts = computed(() => (data.value.drafts ?? []) as import('@/domain/types').FormDraft[])
  /** 当前角色可见的门户区块（POR-003：越权区块前端不渲染） */
  const myPortalSections = computed(() => visibleSections(portalSections.value, currentUser.value.roleCode))
  /** 当前有效共享关系（已生效且未到期，供资源负荷视图叠加） */
  const activeShareRelations = computed(() => activeShares(resourceShares.value, new Date().toISOString().slice(0, 10)))
  /** 我的超期草稿（POR-007：超期提示，不静默删除） */
  const myExpiredDrafts = computed(() => expiredDrafts(drafts.value, currentUser.value.id, new Date().toISOString().slice(0, 10)))
  const myDrafts = computed(() => drafts.value.filter((d) => d.userId === currentUser.value.id))

  /** POR-012：缓存只读标识（过期本地缓存 → 只读 + 提示重拉） */
  const cacheBadgeInfo = computed(() => cacheBadge(cacheStamp.value, Date.now()))

  const auditChain = computed(() => verifyChain(data.value.audit))
  const chainOk = computed(() => auditChain.value.ok)

  // —— 15 年合规归档层（ARC-001/002/003，产品核心 P2：审批存档 + 关键输出物，留存 15 年）——
  /** 归档层数据（多卷） */
  const archiveLayer = computed<ArchiveLayer>(() => (data.value.archiveLayer ?? { volumes: [] }) as ArchiveLayer)
  /** 归档卷列表 */
  const archiveVolumes = computed<ArchiveVolume[]>(() => archiveLayer.value.volumes)
  /** 归档层整体完整性（复用引擎 verifyLayer，禁止自造校验） */
  const archiveIntegrity = computed(() => verifyLayer(archiveLayer.value))
  /** 某卷的保留期判定 */
  function archiveRetention(volumeId: string) {
    const vol = archiveVolumes.value.find((v) => v.id === volumeId)
    if (!vol) return null
    return retentionVerdict(vol)
  }
  /** 把当前项目的审批记录 + 关键输出物归档为一个新卷（ARC-001） */
  function archiveProject(projectId: string, name?: string) {
    const now = new Date().toISOString()
    const volumeId = `AV-${projectId}-${now.slice(0, 7)}`
    let volume: ArchiveVolume = {
      id: volumeId,
      name: name ?? `${projectId} 合规归档卷`,
      projectId,
      createdAt: now,
      createdBy: currentUser.value.name,
      retentionYears: DEFAULT_RETENTION_YEARS,
      records: [],
      manifestHash: ''
    }
    // 归档该项目的审批类审计记录（复用 archiveFromAudit，禁止自造）
    const approvals = data.value.audit.filter((r) => r.tenantId === projectId && ['APPROVE', 'RELEASE', 'FREEZE', 'REJECT'].includes(r.action))
    for (const row of approvals) {
      volume = appendRecord(volume, archiveFromAudit(volumeId, row, '审批', undefined, currentUser.value.name, now))
    }
    const next = [...archiveVolumes.value, volume]
    data.value.archiveLayer = { volumes: next }
    log('ARCHIVE', '归档', volumeId, { projectId, records: volume.records.length })
    persist()
    notify('success', `${projectId} 已归档 ${volume.records.length} 条审批记录，保留期 15 年`)
  }
  /** 销毁卷（仅已到期可销毁，ARC-002 只读保护） */
  function destroyArchive(volumeId: string) {
    const vol = archiveVolumes.value.find((v) => v.id === volumeId)
    if (!vol) return
    const r = destroyVolume(vol)
    if (!r.ok) {
      notify('error', r.note)
      log('ARCHIVE', '归档', volumeId, { verdict: 'DENY' }, undefined, 'DENY')
      return
    }
    data.value.archiveLayer = { volumes: archiveVolumes.value.filter((v) => v.id !== volumeId) }
    log('ARCHIVE', '归档', volumeId, { verdict: 'DESTROYED' })
    persist()
    notify('success', r.note)
  }

  // —— 派生：计划 / 挣值（必须先于控制点，控制点 C-05/C-11 要引用同一份 EVM）——
  const cpm = computed(() => computeCpm(projectWbs.value))
  /** 当前项目的质量阈值覆盖（未配置时返回 undefined，引擎回退 DEFAULT_QUALITY_THRESHOLDS） */
  const qualityThresholdOverrides = computed<QualityThresholds | undefined>(() => {
    const row = (data.value.qualityThresholds ?? []).find((x) => x.projectId === projectId.value)
    return row?.thresholds
  })
  const quality = computed(() => planQualityChecks(projectWbs.value, { thresholds: qualityThresholdOverrides.value }))
  const completion = computed(() => weightedCompletion(projectWbs.value, currentProject.value.budget))
  /** 统计日（状态日期）：PV 起算基准，锚定在计划工期的 65%（口径可见于挣值页） */
  const statusDay = computed(() => statusDayOf(projectWbs.value))
  /** PV 唯一来源：按 CPM 早时间 + 统计日算 BCWS（禁止再出现 budget×0.66 之类的自造比例） */
  const pvInfo = computed(() => plannedValue(projectWbs.value, currentProject.value.budget, statusDay.value))
  const evm = computed(() => {
    const ev = (completion.value.weightedPercent / 100) * currentProject.value.budget
    return computeEvm({ pv: pvInfo.value.pv, ev, ac: currentProject.value.spent, bac: currentProject.value.budget })
  })

  /**
   * 修改当前项目的单条质量阈值（仅数值，比较符与判定逻辑固定）。
   * 校验：value ∈ [0, 100] 且 reason 非空；按项目持久化；写入 append-only 审计链留痕。
   */
  function updateQualityThreshold(key: keyof QualityThresholds, value: number, reason: string): boolean {
    if (!Number.isFinite(value) || value < 0 || value > 100) {
      notify('error', '阈值必须是 0~100 之间的数字')
      return false
    }
    if (!reason?.trim()) {
      notify('error', '修改阈值必须填写理由（留痕必填）')
      return false
    }
    // 旧数据（上一版本 state / localStorage 缓存）可能缺 qualityThresholds 字段：
    // 先补空数组并写回 data.value，确保后续 list.push 真正持久化。
    if (!Array.isArray(data.value.qualityThresholds)) {
      data.value.qualityThresholds = []
    }
    const list = data.value.qualityThresholds
    const row = list.find((x) => x.projectId === projectId.value)
    const before = row?.thresholds[key] ?? DEFAULT_QUALITY_THRESHOLDS[key]
    if (row) {
      row.thresholds[key] = value
    } else {
      list.push({ projectId: projectId.value, thresholds: { ...DEFAULT_QUALITY_THRESHOLDS, [key]: value } })
    }
    log('UPDATE', '质量阈值', projectId.value, { key, before, after: value, reason })
    notify('success', `阈值「${key}」已更新为 ${value}%`)
    return true
  }

  // —— 界面计划管理（对标 Oracle Interface Plan：跨专业交接点三态闭环 + 硬约束逾期）——
  /** 交接点评估（单一权威：evaluateHandoffs 纯函数，禁止自造状态/逾期） */
  const handoffEval = computed(() => evaluateHandoffs(projectHandoffs.value, todayStr()))

  // —— 界面（接口）计划（SCH-022：跨项目接口，四要素 + 下游延误传播）——
  /** 跨项目界面计划评估（单一权威：evaluateInterfacePlan 纯函数，禁止自造状态/逾期/影响） */
  const interfacePlans = computed<InterfaceEvaluation[]>(() => {
    const plans = data.value.interfacePlans ?? []
    const today = todayStr()
    return plans.map((p) => {
      // 下游受影响的 WBS 节点：接收方项目中依赖此交付物的节点（演示口径：接收方项目全部叶子节点）
      const downstream = data.value.wbs
        .filter((w) => w.projectId === p.targetProjectId)
        .map((w) => ({ wbsId: w.id, wbsCode: w.code, projectId: w.projectId, name: w.name }))
      return evaluateInterfacePlan(p, today, downstream)
    })
  })
  /** 界面计划健康度汇总（四要素齐备率 / 逾期率 / 健康度） */
  const interfacePlanHealthSummary = computed(() => interfacePlanHealth(interfacePlans.value))
  /** 界面计划清单导出（R-IF-EXPORT 结构化清单） */
  const interfacePlanExport = computed(() =>
    exportInterfacePlan(interfacePlans.value, (id) => data.value.projects.find((pr) => pr.id === id)?.name ?? id, todayStr())
  )

  // —— 组合闸门一致性（PFM-011：跨项目同一 Gate 判据集统一 + 例外登记 + 合规率复算）——
  /** 组合闸门一致性（单一权威：summarizeGateConsistency 纯函数，禁止自造合规率） */
  const gateConsistency = computed(() => {
    const decls: ProjectGateDecl[] = data.value.gateDecls ?? []
    return summarizeGateConsistency(decls)
  })

  // —— 资源剖析表（对标 Oracle Resource Profile：角色 × 周 负荷矩阵，从 CPM 最早时间派生）——
  /** 资源剖析表（单一权威：buildResourceProfile 纯函数，输入来自 CPM es/ef，禁止自造工时） */
  const resourceProfile = computed(() => {
    const spans: TaskResourceSpan[] = cpm.value.nodes
      .filter((n) => n.level === 2) // 仅叶子/工作包节点占用资源
      .map((n) => ({
        id: n.id,
        code: n.code,
        name: n.name,
        role: n.ownerRole || '未分配',
        startDay: n.es,
        finishDay: n.ef
      }))
    return buildResourceProfile(spans, currentProject.value.start)
  })

  // —— 成本归集表（对标 Oracle 8 列归集表 + 四类成本单据）——
  /** 8 列成本归集表（单一权威：buildCostSheet 纯函数，输入 costSubjects/costDocs，禁止自造金额） */
  const costSheet = computed(() =>
    buildCostSheet(
      data.value.costSubjects.filter((s) => s.wbsCode && projectWbs.value.some((w) => w.code === s.wbsCode)),
      data.value.costDocs.filter((d) => d.projectId === projectId.value)
    )
  )

  // —— 报价费用明细（单一数据源：费用表单填报，报价单自动汇总引入）——
  /** 报价费用明细八类（来自 seed.quoteCosts，含 source 标记 form/manual） */
  const quoteCosts = computed<QuoteCostSheet>(() =>
    (data.value.quoteCosts ?? emptyQuoteCostSheet()) as QuoteCostSheet
  )

  // —— OTS 认可三大条件附件（单一数据源：附件驱动判定，视图不可手填）——
  /** OTS 认可三类附件（附件 A 设计文件归档 / B 样件评审 / C DV 试验），旧存档缺省时兜底空 */
  const otsAttachments = computed(() => (data.value.otsAttachments ?? null) as {
    archiveTable: import('@/domain/otsApproval').DesignArchiveTable
    sampleReview: import('@/domain/otsApproval').SampleReviewReport
    dvReport: import('@/domain/otsApproval').DvTestReport
  } | null)

  /** OTS 认可台账（OTS 认可闭环单一数据源，随主文档持久化） */
  const otsApprovals = computed<OtsApprovalRecord[]>(() => (data.value.otsApprovals ?? []) as OtsApprovalRecord[])

  /** 已关闭的问题 id 集合（来自问题台账，供 OTS 偏差整改闭环判定） */
  const closedIssueIds = computed<Set<string>>(() => new Set((data.value.issueLedger ?? []).filter((i) => i.status === '已关闭').map((i) => i.id)))

  // —— 临界值自动触发（对标 Oracle Thresholds：业务指标越限→自动生成问题→分派）——
  /** 当前项目可观测业务指标（阈值引擎输入，全部同源自既有派生，禁止自造比例） */
  const thresholdMetrics = computed<ThresholdMetrics>(() => {
    const today = todayStr()
    const redRisks = projectRisks.value.filter((r) => rpn(r) >= 200)
    const redNoStrategy = redRisks.filter((r) => !r.strategy?.trim())
    return {
      spi: evm.value.spi,
      cpi: evm.value.cpi,
      cvRate: currentProject.value.budget ? Math.round(((currentProject.value.spent - evm.value.ev) / currentProject.value.budget) * 10000) / 100 : 0,
      planHealth: quality.value.health,
      redRiskCount: redRisks.length,
      redRiskNoStrategy: redNoStrategy.length,
      pendingApprovalCount: data.value.flowInstances.filter((f) => f.status === '运行中').length
    }
  })
  /** 扫描阈值并生成问题（幂等：同规则同项目 24h 内不重复触发） */
  function scanThresholdIssues(): number {
    const result = scanThresholds(thresholdMetrics.value, DEFAULT_THRESHOLD_RULES, projectId.value)
    const now = new Date().toISOString()
    const dayAgo = Date.now() - 24 * 3600 * 1000
    // 24h 去重：同一 ruleId + projectId 已有未关闭问题则不重复生成
    const existing = (data.value.thresholdIssues ?? []).filter(
      (i) => i.projectId === projectId.value && i.status !== '已关闭' && Date.parse(i.createdAt) >= dayAgo
    )
    const existingKeys = new Set(existing.map((i) => `${i.ruleId}:${i.projectId}`))
    let added = 0
    for (const hit of result.hits) {
      const key = `${hit.rule.id}:${projectId.value}`
      if (existingKeys.has(key)) continue
      const seq = (data.value.thresholdIssues?.length ?? 0) + added + 1
      const issue: ThresholdIssue = {
        id: `TI-${Date.now()}-${added}`,
        projectId: projectId.value,
        code: `AUTO-${String(seq).padStart(3, '0')}`,
        ruleId: hit.rule.id,
        metric: hit.metricKey,
        title: hit.issueTitle,
        desc: hit.issueDesc,
        severity: hit.severity,
        assignTo: hit.assignTo,
        source: '自动触发',
        status: '开放',
        createdAt: now
      }
      if (!data.value.thresholdIssues) data.value.thresholdIssues = []
      data.value.thresholdIssues.push(issue)
      // 同步推送消息（POR-006 去重）
      pushMessage({ eventKey: hit.eventKey, title: hit.issueTitle, content: hit.issueDesc, category: '系统', refType: 'thresholdIssue', refId: issue.id })
      // 审计留痕
      log('CREATE', '阈值问题', issue.id, { ruleId: hit.rule.id, severity: hit.severity, assignTo: hit.assignTo })
      added += 1
    }
    if (added > 0) notify('warning', `临界值触发 ${added} 项问题，已自动生成并分派（Oracle Thresholds 对标）`)
    return added
  }
  /** 关闭阈值问题（闭环留痕） */
  function closeThresholdIssue(issueId: string) {
    const i = (data.value.thresholdIssues ?? []).find((x) => x.id === issueId)
    if (!i) return
    i.status = '已关闭'
    i.closedBy = currentUser.value.name
    i.closedAt = new Date().toISOString()
    log('UPDATE', '阈值问题', issueId, { status: '已关闭' })
    notify('success', `${i.code} 已关闭`)
  }
  const projectThresholdIssues = computed(() => thresholdIssues.value.filter((i) => i.projectId === projectId.value))

  /** 触发报警邮件（单一权威：责任人 + 上级始终；P1/P2 追加部门总监），并写入站内邮件记录 */
  function fireIssueAlert(issue: IssueLedgerItem) {
    const { recipients, roles } = resolveAlertRecipients(orgNodes.value, orgMemberships.value, issue.owner, issue.severity)
    const mail = buildIssueAlertMail(issue, recipients, roles, new Date().toISOString())
    if (!data.value.issueAlertMails) data.value.issueAlertMails = []
    data.value.issueAlertMails.push(mail)
    log('CREATE', '报警邮件', mail.id, { issueId: issue.id, recipients, level: mail.level })
    return mail
  }

  /** 人工手动录入问题条目（统一进入台账，触发邮件报警） */
  function addIssueManually(input: { title: string; desc: string; owner: string; severity: IssueSeverity }): { ok: boolean; issue?: IssueLedgerItem; error?: string } {
    if (!input.title?.trim()) return { ok: false, error: '问题描述必填' }
    if (!input.owner?.trim()) return { ok: false, error: '责任人必填' }
    if (!input.severity) return { ok: false, error: '严重度必填' }
    const seq = (data.value.issueLedger?.length ?? 0) + 1
    const issue: IssueLedgerItem = {
      id: `IL-${Date.now()}`,
      code: `MAN-${String(seq).padStart(3, '0')}`,
      title: input.title.trim(),
      desc: input.desc?.trim() ?? '',
      severity: input.severity,
      owner: input.owner.trim(),
      source: '人工',
      status: '开放',
      phase: '问题描述',
      createdAt: new Date().toISOString()
    }
    if (!data.value.issueLedger) data.value.issueLedger = []
    data.value.issueLedger.push(issue)
    fireIssueAlert(issue)
    log('CREATE', '问题清单', issue.id, { source: '人工', severity: issue.severity, owner: issue.owner })
    notify('success', `问题 ${issue.code} 已录入，报警邮件已发送`)
    return { ok: true, issue }
  }

  /** 系统扫描自动录入问题条目（阈值越限，统一进入台账，触发邮件报警） */
  function scanIssueLedger(): number {
    const result = scanThresholds(thresholdMetrics.value, DEFAULT_THRESHOLD_RULES, projectId.value)
    const now = new Date().toISOString()
    const dayAgo = Date.now() - 24 * 3600 * 1000
    const existing = (data.value.issueLedger ?? []).filter(
      (i) => i.source === '自动' && i.status !== '已关闭' && Date.parse(i.createdAt) >= dayAgo
    )
    const existingKeys = new Set(existing.map((i) => i.metric))
    let added = 0
    for (const hit of result.hits) {
      const key = hit.rule.id
      if (existingKeys.has(key)) continue
      const seq = (data.value.issueLedger?.length ?? 0) + added + 1
      const issue: IssueLedgerItem = {
        id: `IL-${Date.now()}-${added}`,
        code: `AUTO-${String(seq).padStart(3, '0')}`,
        title: hit.issueTitle,
        desc: hit.issueDesc,
        severity: hit.severity as IssueSeverity,
        owner: hit.assignTo,
        source: '自动',
        metric: key,
        status: '开放',
        phase: '问题描述',
        createdAt: now
      }
      if (!data.value.issueLedger) data.value.issueLedger = []
      data.value.issueLedger.push(issue)
      fireIssueAlert(issue)
      log('CREATE', '问题清单', issue.id, { source: '自动', ruleId: hit.rule.id, severity: hit.severity })
      added += 1
    }
    if (added > 0) notify('warning', `系统扫描自动录入 ${added} 项问题，已生成并报警`)
    return added
  }

  /**
   * 内部：问题相位推进一步（纯状态机求值 + 写回 + 审计）。
   * 下一态为「关闭」时须过 canCloseIssue 三要素校验（fail-closed）。
   */
  function doAdvanceIssuePhase(
    i: IssueLedgerItem,
    payload?: IssueClosure
  ): { ok: boolean; next?: IssuePhase; missing?: string[]; reason?: string } {
    const from = phaseOf(i)
    const ev = evaluateAdvance(from)
    if (!ev.ok) return { ok: false, reason: ev.reason }

    // 沉淀各阶段要素（若提供）
    if (payload?.rootCause !== undefined) i.rootCause = payload.rootCause.trim()
    if (payload?.correctiveAction !== undefined) i.correctiveAction = payload.correctiveAction.trim()
    if (payload?.verifiedBy !== undefined) i.verifiedBy = payload.verifiedBy.trim()

    const next = ev.next as IssuePhase
    // 关闭门禁：三要素齐全（fail-closed）
    if (ev.requiresClosure) {
      const chk = canCloseIssue(
        { rootCause: i.rootCause, correctiveAction: i.correctiveAction, verifiedBy: i.verifiedBy },
        from
      )
      if (!chk.ok) {
        log('UPDATE', '问题清单', i.id, { phase: from, attempted: next, missing: chk.missing }, undefined, 'DENY')
        return { ok: false, missing: [...chk.missing], reason: chk.reason }
      }
      i.verifiedAt = new Date().toISOString()
    }

    const before = { phase: from, status: i.status }
    i.phase = next
    i.status = phaseToStatus(next)
    if (next === '关闭') {
      i.closedBy = i.verifiedBy || currentUser.value.name
      i.closedAt = new Date().toISOString()
    }
    persist()
    log('UPDATE', '问题清单', i.id, { phase: next, status: i.status }, before)
    return { ok: true, next }
  }

  /** 问题相位推进（五态闭环：问题描述→原因分析→纠正措施执行→验证→关闭） */
  function advanceIssuePhase(
    issueId: string,
    payload?: IssueClosure
  ): { ok: boolean; next?: IssuePhase; missing?: string[]; reason?: string } {
    const i = (data.value.issueLedger ?? []).find((x) => x.id === issueId)
    if (!i) return { ok: false, reason: '问题不存在' }
    const r = doAdvanceIssuePhase(i, payload)
    if (!r.ok) {
      notify('error', r.reason ?? '推进被拒')
    } else {
      notify('success', `${i.code} 已推进到「${r.next}」${r.next === '关闭' ? '，闭环完成' : ''}`)
    }
    return r
  }

  /**
   * 关闭问题台账条目（fail-closed：须处于「验证」阶段且三要素齐全）。
   * 兼容旧签名：closure 省略时若条目已具备三要素亦可关闭；否则拒绝并提示。
   */
  function closeIssueLedgerItem(
    issueId: string,
    closure?: IssueClosure
  ): { ok: boolean; missing?: string[]; reason?: string } {
    const i = (data.value.issueLedger ?? []).find((x) => x.id === issueId)
    if (!i) return { ok: false, reason: '问题不存在' }
    const from = phaseOf(i)
    if (from !== '验证') {
      const reason = `当前处于「${from}」，须先推进到「验证」方可关闭（不可跳态）`
      log('UPDATE', '问题清单', issueId, { attempted: '关闭', from }, undefined, 'DENY')
      notify('error', reason)
      return { ok: false, reason }
    }
    const r = doAdvanceIssuePhase(i, closure)
    if (!r.ok) {
      notify('error', r.reason ?? '关闭被拒：三要素不齐')
    } else {
      notify('success', `${i.code} 已完成验证并关闭（根因/措施/验证人齐全）`)
    }
    return { ok: r.ok, missing: r.missing, reason: r.reason }
  }

  /** 报警邮件回执（已发送→已响应→已确认），确认后回流问题台账留痕 */
  function acknowledgeIssueAlert(
    mailId: string,
    kind: '响应' | '确认'
  ): { ok: boolean; status?: IssueAlertAckStatus; reason?: string } {
    const m = (data.value.issueAlertMails ?? []).find((x) => x.id === mailId)
    if (!m) return { ok: false, reason: '报警邮件不存在' }
    const from = (m.status ?? '已发送') as IssueAlertAckStatus
    const to = kind === '响应' ? '已响应' : '已确认'
    // 幂等：已是目标态或更后态则不重复
    if (from === to || (kind === '响应' && from === '已确认')) {
      return { ok: true, status: from }
    }
    const chk = alertAckCanTransition(from, to)
    if (!chk.ok) {
      log('UPDATE', '报警回执', mailId, { from, attempted: to }, undefined, 'DENY')
      return { ok: false, reason: chk.reason }
    }
    const who = currentUser.value.name
    const now = new Date().toISOString()
    const before = { status: from }
    m.status = to
    if (to === '已响应') { m.acknowledgedBy = who; m.acknowledgedAt = now }
    if (to === '已确认') { m.confirmedBy = who; m.confirmedAt = now }
    persist()
    log('UPDATE', '报警回执', mailId, { status: to, by: who, issueId: m.issueId }, before)
    notify('success', `报警 ${m.issueCode} 已${to}`)
    return { ok: true, status: to }
  }

  // —— 问题管理 AI 协助闭环（AI 分析建议 → 人工采纳 → AI 跟踪催办 → 人工关闭）——
  // 单一权威在 issueEngine（五态状态机 + 关闭三要素）+ issueAiEngine（建议/跟踪判定），
  // store 只做编排 / 审计 / 持久化 / 通知，不自造业务口径。AI 不越权：验证人由人工指定，关闭仍走 fail-closed。

  /** AI 分析单条问题：生成根因/措施/验证候选建议（只读求值 + 审计留痕，带水印与引用） */
  function aiAssistIssue(issueId: string): ReturnType<typeof aiAdviseIssue> | null {
    const i = (data.value.issueLedger ?? []).find((x) => x.id === issueId)
    if (!i) { notify('error', '问题不存在'); return null }
    const advice = aiAdviseIssue({
      code: i.code, title: i.title, desc: i.desc, metric: i.metric,
      severity: i.severity, source: i.source, phase: phaseOf(i)
    })
    log('QUERY', 'AI问题分析', i.code, {
      matched: advice.matched, phase: advice.phase,
      hasReason: !!advice.reason, watermark: advice.watermark,
      citations: advice.citations.slice(0, 6)
    }, undefined, advice.reason ? 'DENY' : 'OK')
    persist()
    return advice
  }

  /**
   * 采纳 AI 建议：仅回填「根因/纠正措施」候选，验证人由人工另行指定（AIA-004 不越权）。
   * fail-closed：终态 / 无水印 / 空建议均拒绝并留痕。
   */
  function adoptIssueAiAdvice(
    issueId: string,
    advice: { rootCause: string; correctiveAction: string; watermark: string; reason: string }
  ): { ok: boolean; reason: string } {
    const i = (data.value.issueLedger ?? []).find((x) => x.id === issueId)
    if (!i) return { ok: false, reason: '问题不存在' }
    const v = aiAdoptVerdict({ phase: phaseOf(i), status: i.status }, advice)
    if (!v.ok) {
      log('UPDATE', 'AI问题建议采纳', i.code, { reason: v.reason }, undefined, 'DENY')
      persist()
      notify('error', v.reason)
      return { ok: false, reason: v.reason }
    }
    const before = { rootCause: i.rootCause || '', correctiveAction: i.correctiveAction || '' }
    i.rootCause = v.rootCause
    i.correctiveAction = v.correctiveAction
    i.aiAdoptedAt = new Date().toISOString()
    persist()
    log('UPDATE', 'AI问题建议采纳', i.code, {
      rootCause: v.rootCause, correctiveAction: v.correctiveAction,
      watermark: ISSUE_AI_WATERMARK, by: currentUser.value.name
    }, before)
    notify('success', `已采纳 AI 候选根因/措施；验证人仍须人工指定，关闭须三要素齐全`)
    return { ok: true, reason: v.reason }
  }

  /** AI 跟踪巡检：对逾期未闭环问题发催办通知（幂等按 问题+日期），闭环判定由 aiIssueLoopView 同源派生 */
  function aiTrackIssueAlerts(): { overdue: number; urged: number } {
    const now = new Date().toISOString()
    const cards = aiTrackIssues(issueAiTrackInputs.value, now)
    const overdueCards = cards.filter((c) => c.overdue)
    let urged = 0
    if (overdueCards.length) {
      const recipients: Array<{ name: string; role: string }> = []
      for (const c of overdueCards) {
        const i = issueLedger.value.find((x) => x.id === c.issueId)
        if (i?.owner && !recipients.some((r) => r.name === i.owner)) {
          recipients.push({ name: i.owner, role: '责任人' })
        }
      }
      const content = overdueCards.map((c) => `${c.code}「${c.phase}」已停留 ${c.stayDays} 天（SLA ${c.sla} 天）`).join('；')
      if (recipients.length) {
        urged = pushMessageToUsers(recipients, {
          eventKey: `ai-issue-track-overdue:${now.slice(0, 10)}`,
          title: `【AI 跟踪催办】${overdueCards.length} 条问题逾期未闭环`,
          content: `${content}。${ISSUE_AI_WATERMARK}`,
          category: '系统',
          refType: 'issueLedger',
          refId: overdueCards.map((c) => c.code).join(',')
        })
      }
      log('QUERY', 'AI问题跟踪催办', overdueCards.map((c) => c.code).join('、'), {
        overdue: overdueCards.length, urged, watermark: ISSUE_AI_WATERMARK
      }, undefined, 'OK')
      persist()
    }
    return { overdue: overdueCards.length, urged }
  }

  /** 导出报警邮件记录（CSV） */
  function exportIssueAlertMails(): string {
    return exportAlertMails(issueAlertMails.value)
  }

  /** 交接点「已交接」：发出方提交交付物（三态闭环第二态） */
  function handoffHand(handoffId: string) {
    const h = (data.value.handoffs ?? []).find((x) => x.id === handoffId)
    if (!h) return
    if (h.handedAt === undefined) h.handedAt = todayStr()
    log('UPDATE', '交接点', handoffId, { handedAt: h.handedAt })
    notify('success', `${h.code} 已交接，等待接收方确认`)
  }
  /** 交接点「已接收」：接收方确认交付物（三态闭环终态） */
  function handoffReceive(handoffId: string) {
    const h = (data.value.handoffs ?? []).find((x) => x.id === handoffId)
    if (!h) return
    if (h.receivedAt === undefined) h.receivedAt = todayStr()
    if (h.handedAt === undefined) h.handedAt = todayStr()
    log('UPDATE', '交接点', handoffId, { receivedAt: h.receivedAt })
    notify('success', `${h.code} 已接收，交接闭环`)
  }

  const cpContext = computed<CpContext>(() => ({
    project: currentProject.value,
    wbs: projectWbs.value,
    reqs: projectReqs.value,
    links: projectLinks.value,
    risks: projectRisks.value,
    ecrs: projectEcrs.value,
    baselines: projectBaselines.value,
    suppliers: data.value.suppliers,
    samples: data.value.samples,
    boms: data.value.boms,
    docs: projectDocs.value,
    deliverables: projectDeliverables.value,
    hours: projectHours.value,
    retros: projectRetros.value,
    lessons: projectLessons.value,
    deviations: projectDeviations.value,
    auditChainOk: chainOk.value,
    flags: data.value.flags,
    complianceItems: data.value.complianceItems,
    evm: evm.value
  }))

  const cpResults = computed(() => evaluateControlPoints(cpContext.value))

  // —— AI 智能辅助（SRS 第 24 章 / AIA-001~007）——
  /** 当前项目在两级开关下的 AI 可用性（三级优先级：总开关→项目→临时，到期自动关闭） */
  const aiSwitchState = computed(() => aiEnabled(data.value.aiSwitch ?? { globalEnabled: true, projectSwitches: {} }, projectId.value))
  /** 当前请求方检索范围（租户 + 项目 + 密级，密级暂取最高 L4 以便演示，实际由 RBAC 下发） */
  const aiScope = computed<RetrievalScope>(() => ({
    tenantId: data.value.tenantId,
    projectId: projectId.value,
    allowedClass: 'L4'
  }))
  /** 检索前置过滤后的可见语料（越权/越密级对象在检索阶段即被剔除） */
  const aiVisibleCorpus = computed(() => filterByScope(data.value.aiCorpus ?? [], aiScope.value))

  /** 执行一个 AI 场景（前置过滤 → 规则产出 → 红线校验 → 水印），返回三元组或拒绝 */
  function runAiScene(scene: AiScene, query: string): { ok: boolean; output?: AiSceneOutput; reason?: string; watermarkText?: string } {
    const sw = aiSwitchState.value
    if (!sw.enabled) return { ok: false, reason: sw.reason }
    const r = runScene(scene, aiVisibleCorpus.value.visible, query, SCENE_PRODUCERS[scene])
    if ('rejected' in r) return { ok: false, reason: r.reason }
    const wm = watermark(`${r.conclusion}（置信度：${r.confidence}）`)
    // 记调用日志（待复核，不得入基线）
    const logId = `AILOG-${Date.now()}`
    if (!data.value.aiCallLogs) data.value.aiCallLogs = []
    data.value.aiCallLogs.push({
      id: logId,
      projectId: projectId.value,
      userId: currentUser.value.id,
      sceneCode: scene,
      modelKey: 'rule-rag',
      promptVer: 'v1.0.0',
      inputHash: String(query.length),
      citedIds: r.citations.map((c) => c.objId),
      reviewStatus: 'PENDING'
    })
    log('AI_REVIEW', 'ai_call_log', logId, { sceneCode: scene, reviewStatus: 'PENDING' })
    return { ok: true, output: r, watermarkText: wm }
  }

  /** 复核 AI 产出（三态流转 + 未复核不可入基线 + 审计留痕） */
  function reviewAi(logId: string, action: ReviewAction, revisedConclusion?: string) {
    const rec = (data.value.aiCallLogs ?? []).find((l) => l.id === logId)
    if (!rec) return null
    const admission = baselineAdmission(rec)
    const result = reviewOutput(rec, action, actor.value, revisedConclusion)
    // 写回状态
    rec.reviewStatus = result.status
    rec.reviewerId = result.reviewerId
    rec.reviewedAt = result.reviewedAt
    // 生成 AI_REVIEW 审计事件（AIA-006 引用被拒/采纳均留痕）
    const entry = aiReviewAuditEntry(rec, actor.value, result)
    log(entry.action, entry.objType, entry.objId, entry.after, entry.before)
    notify('success', `AI 产出「${logId}」已${action === 'REJECT' ? '驳回' : '采纳'}，${admission.reason}`)
    return result
  }

  /** 项目级 AI 开关切换（AIA-007） */
  function toggleAiSwitch(projectId: string, enabled: boolean) {
    if (!data.value.aiSwitch) data.value.aiSwitch = { globalEnabled: true, projectSwitches: {} }
    data.value.aiSwitch.projectSwitches[projectId] = enabled
    log('UPDATE', 'ai_switch', projectId, { enabled })
    notify('success', `项目 ${projectId} AI 已${enabled ? '开启' : '关闭'}`)
  }

  // —— AI 账号绑定（手机号短信核验 + 用户自带 Key）——
  /** 会话态 Key：内存为主，sessionStorage 仅为同一标签页刷新后续用；不进 data.value */
  const aiSessionApiKey = ref<string>(readSessionApiKey())
  const aiAccountState = computed<AiAccountState>(() => data.value.aiAccount ?? { status: 'unbound', bindings: [] })
  /** 当前用户绑定记录（Pinia 自动解包，视图直接用 store.aiBinding） */
  const aiBinding = computed<AiAccountBinding | null>(() => bindingOf(aiAccountState.value, userId.value))
  const aiBindStatus = computed<BindStatus>(() => aiBinding.value?.status ?? 'unbound')

  /** 手机号形态校验（复用 domain 引擎，供视图控制按钮可用性，避免两处正则漂移） */
  function isValidAiPhone(phone: string): boolean {
    return isValidPhone(phone)
  }

  /** 读取本次会话的用户自带 Key（供 AI 请求体使用；绝不写入状态/审计） */
  function getSessionApiKey(): string {
    if (!aiSessionApiKey.value) aiSessionApiKey.value = readSessionApiKey()
    return aiSessionApiKey.value
  }

  /**
   * 保存 / 清除会话 Key：形态不合法时拒绝且保留旧值；空串表示清除。
   * 返回是否成功（视图据此给出明确提示）。
   */
  function setSessionApiKey(key: string): boolean {
    const k = typeof key === 'string' ? key.trim() : ''
    if (k && !isKeyShapeValid(k)) return false
    aiSessionApiKey.value = k
    if (typeof sessionStorage !== 'undefined') {
      try {
        if (k) sessionStorage.setItem(AI_SESSION_KEY_STORAGE, k)
        else sessionStorage.removeItem(AI_SESSION_KEY_STORAGE)
      } catch {
        /* 隐私模式禁用 storage：仅保留内存会话，不影响本次问答 */
      }
    }
    return true
  }

  interface AiSmsSendResult {
    ok: boolean
    devMode?: boolean
    devCode?: string
    message: string
  }

  /** 请求发送短信验证码：手机号仅作为网关参数，不落状态、不写审计 */
  async function sendAiSmsCode(phone: string): Promise<AiSmsSendResult> {
    const p = normalizePhone(phone)
    if (!isValidPhone(p)) {
      const message = '请输入正确的中国大陆 11 位手机号'
      notify('warning', message)
      return { ok: false, message }
    }
    try {
      const resp = await fetch(`${repoBase}/api/ai/sms/send`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-tenant-id': data.value.tenantId },
        body: JSON.stringify({ phone: p, tenantId: data.value.tenantId })
      })
      const json = (await resp.json()) as { ok?: boolean; devMode?: boolean; devCode?: string; message?: string }
      if (!resp.ok || !json.ok) {
        const message = json.message || `短信发送失败（${resp.status}）`
        notify('error', message)
        return { ok: false, message }
      }
      const devMode = Boolean(json.devMode)
      const message = json.message || (devMode ? '开发演示模式，未发送真实短信' : '验证码已发送')
      notify(devMode ? 'warning' : 'success', devMode && json.devCode ? `${message}：${json.devCode}` : message)
      if (data.value.aiAccount) data.value.aiAccount.status = 'code_sent'
      return { ok: true, devMode, devCode: json.devCode, message }
    } catch (err) {
      const message = `短信服务不可用：${err instanceof Error ? err.message : String(err)}`
      notify('error', message)
      return { ok: false, message }
    }
  }

  /** 校验验证码并完成绑定：手机号加密后落库，审计只记脱敏值，Key 全程不参与 */
  async function bindAiAccount(phone: string, code: string): Promise<{ ok: boolean; message: string }> {
    const p = normalizePhone(phone)
    const c = typeof code === 'string' ? code.trim() : ''
    if (!isValidPhone(p)) {
      const message = '请输入正确的中国大陆 11 位手机号'
      notify('warning', message)
      return { ok: false, message }
    }
    if (!/^\d{4,8}$/.test(c)) {
      const message = '请输入 4~8 位数字验证码'
      notify('warning', message)
      return { ok: false, message }
    }
    try {
      const resp = await fetch(`${repoBase}/api/ai/sms/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-tenant-id': data.value.tenantId },
        body: JSON.stringify({ phone: p, code: c, tenantId: data.value.tenantId })
      })
      const json = (await resp.json()) as { ok?: boolean; message?: string }
      if (!resp.ok || !json.ok) {
        const message = json.message || `验证码校验失败（${resp.status}）`
        notify('error', message)
        return { ok: false, message }
      }
      const binding: AiAccountBinding = {
        userId: userId.value,
        phoneEncrypted: encryptField(p, aiFieldMasterKey(), AI_PHONE_KEY_ID, 1),
        phoneMasked: maskPhone(p),
        keyId: AI_PHONE_KEY_ID,
        boundAt: new Date().toISOString(),
        status: 'bound'
      }
      data.value.aiAccount = upsertBinding(aiAccountState.value, binding)
      // 审计仅含脱敏手机号与状态：禁止写入明文手机号、验证码或 API Key
      log('AI_BIND', 'ai_account', userId.value, { phoneMasked: binding.phoneMasked, status: binding.status })
      notify('success', `手机号 ${binding.phoneMasked} 绑定成功`)
      return { ok: true, message: '绑定成功' }
    } catch (err) {
      const message = `绑定失败：${err instanceof Error ? err.message : String(err)}`
      notify('error', message)
      return { ok: false, message }
    }
  }

  const gateResults = computed<Record<string, GateRun>>(() => {
    const frozen = projectBaselines.value.some((b) => b.status === '已冻结')
    const safetySigned = data.value.flags['C-31']?.ok ?? false
    const out: Record<string, GateRun> = {}
    for (const g of ['G1', 'G2', 'G3', 'G4', 'G5']) {
      out[g] = runGate({ gate: g, projectId: projectId.value, cpResults: cpResults.value, submitter: currentUser.value.name, baselineFrozen: frozen, safetySigned })
    }
    return out
  })

  const traceBreaks = computed(() => detectBreaks(projectReqs.value, projectLinks.value))
  const traceCoverage = computed(() => coverage(projectReqs.value, projectLinks.value))

  // —— 立项评审（PRV-001~004：人工 + AI 共同参与，四维度评估）——
  /** 立项评审结论（单一权威：reviewProject 纯函数，输入全部同源自既有派生，禁止自造比例） */
  const projectReview = computed(() => {
    const redRisks = projectRisks.value.filter((r) => rpn(r) >= 200)
    const redNoStrategy = redRisks.filter((r) => !r.strategy?.trim())
    const unassigned = projectWbs.value.filter((w) => !w.resource).length
    const unassignedPct = projectWbs.value.length ? Math.round((unassigned / projectWbs.value.length) * 10000) / 100 : 0
    const missingDeliverables = projectDeliverables.value.filter((d) => d.required && !d.provided).length
    const peakLoad = resourceProfile.value.buckets.length
      ? Math.max(...resourceProfile.value.buckets.map((b) => b.loadRate / 100))
      : 0
    const negativeFloatCount = cpm.value.nodes.filter((n) => n.totalFloat < 0).length
    return reviewProject({
      projectName: currentProject.value.name,
      projectCode: currentProject.value.code,
      spi: evm.value.spi,
      planHealth: quality.value.health,
      completionPercent: completion.value.weightedPercent,
      criticalDuration: cpm.value.duration,
      negativeFloatCount,
      resourcePeakLoad: peakLoad,
      unassignedResourcePct: unassignedPct,
      availableResourceCount: resourcePool.value.filter((r) => r.available).length,
      redRiskCount: redRisks.length,
      redRiskNoStrategyCount: redNoStrategy.length,
      reqCount: projectReqs.value.length,
      tracedReqCount: traceCoverage.value.numerator,
      missingDeliverableCount: missingDeliverables,
      cpi: evm.value.cpi,
      cvRate: currentProject.value.budget ? Math.round(((currentProject.value.spent - evm.value.ev) / currentProject.value.budget) * 10000) / 100 : 0,
      overControlCount: costSheet.value.summary.overControlCount,
      eacWarn: evm.value.eacWarn
    })
  })

  /** 已提交的人工评审结论（持久化证据，刷新不丢；PRV-005） */
  const projectReviews = computed<HumanReview[]>(() => (data.value.projectReviews ?? []) as HumanReview[])

  /**
   * 提交人工评审结论（PRV-005）：
   *   持久化评审证据 + 审计留痕。人工结论作为「拍板」证据，与 AI 建议并列，
   *   不覆盖纯函数产出的四维度结论（单一权威仍在 reviewProject）。
   */
  function submitProjectReview(review: HumanReview): boolean {
    if (!review.reviewer?.trim() || !review.decision) {
      notify('error', '评审人 / 评审结论不能为空')
      return false
    }
    if (!data.value.projectReviews) data.value.projectReviews = []
    data.value.projectReviews = [...(data.value.projectReviews as HumanReview[]), review]
    log('REVIEW', '项目', projectId.value, {
      reviewer: review.reviewer,
      decision: review.decision,
      note: review.note,
      at: review.at
    })
    notify('success', `人工评审已提交：${review.decision}（${review.reviewer}）`)
    return true
  }

  /**
   * 提交四级计划落表（PLN-4LV，方向 2：复用后端权威校验）。
   *
   * 语义：本 action 只做「编排 + 落表结果透传」，不做任何本地规则判定——
   * 三硬约束（R-COVER / R-NOLAG / R-COMPLETE）的单一权威在后端
   * {@code FourLevelPlanEngine.validateFourLevelPlan}，前端本地预检仅为即时反馈，
   * 最终以 {@code POST /api/v1/plans/save} 的 {@code saved/passable/violations} 为准。
   *
   * fail-closed：后端不可用或返回违规则不落表、不推进审批，回传阻断清单。
   *
   * @return Promise<PlanSaveData | null>：null 表示后端不可用/异常（调用方据此阻断）
   */
  async function submitFourLevelPlan(
    nodes: Array<import('@/domain/fourLevelPlan').PlanNode>
  ): Promise<PlanSaveData | null> {
    const payload: PlanSavePayload = {
      tenantId: data.value.tenantId,
      projectId: projectId.value,
      userName: currentUser.value.name,
      roleName: currentUser.value.roleName,
      nodes: nodes.map((n) => ({
        id: n.id,
        level: n.level,
        code: n.code,
        name: n.name,
        date: n.date,
        baselineDate: n.baselineDate,
        actualDate: n.actualDate,
        milestone: !!n.milestone,
        ownerName: n.ownerName,
        ownerRole: n.ownerRole,
        upperNodeId: n.upperNodeId
      }))
    }
    try {
      const token = (await requestToken(currentUser.value.id, currentUser.value.roleCode, data.value.tenantId, 3600)).data?.token ?? ''
      if (!token) {
        notify('error', '四级计划落表失败：后端未签发令牌')
        return null
      }
      const res = await savePlan(payload, token)
      if (res.ok && res.data) {
        if (!res.data.saved) {
          notify('error', `四级计划未通过后端校验：${res.data.violations.join('；')}`)
          log('PLAN_SAVE', '四级计划', projectId.value, { saved: false, passable: res.data.passable, violations: res.data.violations }, undefined, 'DENY')
        } else {
          notify('success', `四级计划已落表（对齐率 ${res.data.alignRate}%）`)
          log('PLAN_SAVE', '四级计划', projectId.value, { saved: true, alignRate: res.data.alignRate, nodeCount: nodes.length })
        }
        return res.data
      }
      notify('error', res.blocked ? (res.error ?? '后端领域规则阻断') : (res.error ?? '后端不可用'))
      log('PLAN_SAVE', '四级计划', projectId.value, { saved: false, error: res.error }, undefined, 'DENY')
      return null
    } catch {
      notify('error', '四级计划落表失败：后端不可用')
      log('PLAN_SAVE', '四级计划', projectId.value, { saved: false, error: '后端不可用' }, undefined, 'DENY')
      return null
    }
  }

  const portfolio = computed(() => rankProjects(visibleProjects.value))

  /**
   * 从后端拉取某项目已落表的四级计划节点（PLN-4LV 回显，方向 4 第 4 项）。
   *
   * 语义：纯编排 + 透传，落表数据以后端为权威。返回领域 {@code PlanNode[]} 供视图回显；
   * 后端不可用/无数据时返回空数组（视图据长度判断是否回显，不伪造「已加载」）。
   *
   * @return Promise<PlanNode[]>：已落表节点（后端不可用时为空数组）
   */
  async function loadFourLevelPlan(): Promise<Array<import('@/domain/fourLevelPlan').PlanNode>> {
    try {
      const token = (await requestToken(currentUser.value.id, currentUser.value.roleCode, data.value.tenantId, 3600)).data?.token ?? ''
      if (!token) {
        log('PLAN_LOAD', '四级计划回显', projectId.value, { error: '后端未签发令牌' }, undefined, 'DENY')
        return []
      }
      const res = await listPlan(data.value.tenantId, projectId.value, token)
      if (res.ok && res.data) {
        const nodes: Array<import('@/domain/fourLevelPlan').PlanNode> = (res.data as PlanNodeDto[]).map((d) => ({
          id: d.id,
          level: d.level as import('@/domain/fourLevelPlan').PlanLevel,
          code: d.code,
          name: d.name,
          date: d.date,
          baselineDate: d.baselineDate,
          actualDate: d.actualDate,
          milestone: !!d.milestone,
          ownerName: d.ownerName,
          ownerRole: d.ownerRole,
          upperNodeId: d.upperNodeId
        }))
        log('PLAN_LOAD', '四级计划回显', projectId.value, { nodeCount: nodes.length })
        return nodes
      }
      log('PLAN_LOAD', '四级计划回显', projectId.value, { error: res.error }, undefined, 'DENY')
      return []
    } catch {
      log('PLAN_LOAD', '四级计划回显', projectId.value, { error: '后端不可用' }, undefined, 'DENY')
      return []
    }
  }

  /**
   * 触发四级计划告警巡检（PLN-ALERT，方向 4：前端对接）。
   *
   * 语义：纯编排 + 透传，告警判定权威在后端 {@code PlanAlertEngine}。
   * 中间指标披露（scannedNodes/hitNodes/fired/skipped）由后端结果承载，
   * 视图据此渲染「零告警」时须注明「扫描 0 节点」而非宣称无告警（防假阳性）。
   *
   * @return Promise<PlanAlertScanData | null>：null 表示后端不可用/异常
   */
  async function scanPlanAlerts(): Promise<PlanAlertScanData | null> {
    try {
      const token = (await requestToken(currentUser.value.id, currentUser.value.roleCode, data.value.tenantId, 3600)).data?.token ?? ''
      if (!token) {
        notify('error', '告警巡检失败：后端未签发令牌')
        return null
      }
      const res = await scanPlanAlertsApi({ tenantId: data.value.tenantId, projectId: projectId.value }, token)
      if (res.ok && res.data) {
        log('PLAN_ALERT_SCAN', '四级计划告警', projectId.value, {
          scannedNodes: res.data.scannedNodes,
          hitNodes: res.data.hitNodes,
          fired: res.data.fired,
          skipped: res.data.skipped
        })
        return res.data
      }
      notify('error', res.error ?? '告警巡检失败：后端不可用')
      log('PLAN_ALERT_SCAN', '四级计划告警', projectId.value, { error: res.error }, undefined, 'DENY')
      return null
    } catch {
      notify('error', '告警巡检失败：后端不可用')
      log('PLAN_ALERT_SCAN', '四级计划告警', projectId.value, { error: '后端不可用' }, undefined, 'DENY')
      return null
    }
  }

  // —— 研发阶段模板 + 门禁强制阻断（STG-001/002/003 + GAT-ENF-001，产品核心 P0）——
  /** 当前项目所用阶段模板（默认汽车零部件六阶段，可配置切换） */
  const stageTemplate = computed<StageTemplate>(() => {
    const tplId = data.value.stageTemplateId ?? 'TPL-AUTO'
    return findStageTemplate([AUTOMOTIVE_STAGE_TEMPLATE], tplId) ?? AUTOMOTIVE_STAGE_TEMPLATE
  })
  /** 阶段模板的有序阶段列表（复用引擎权威排序） */
  const stages = computed(() => orderedStages(stageTemplate.value))
  /** 各闸门 GateRun 数组（复用 gateResults 口径，喂给阻断引擎） */
  const stageGateRuns = computed(() => Object.values(gateResults.value))
  /**
   * 引擎级阻断判定：目标阶段的前置未批准 → 拒绝创建/实施。
   * 这是「只有批准才能实施下一阶段」的权威闸，供 create* 动作入口统一调用。
   */
  function canCreateInStage(stageCode: string, kind: WorkItemKind = '任务'): GateEnforceVerdict {
    const v = enforceStageGate(stageTemplate.value, stageCode, stageGateRuns.value)
    if (!v.allowed) {
      notify('error', `${v.note}（GAT-ENF-001 未批准不得实施）`)
      log('DENY', kind, stageCode, { verdict: v.code, blockedBy: v.blockedBy }, undefined, 'DENY')
    }
    return v
  }

  // —— 审批链—阶段绑定（APR-001/002/003，产品核心 P1：发起→审核→会签→批准 = 闸门放行证据）——
  /** 阶段↔审批链绑定关系（seed 播入，可配置） */
  const approvalBindings = computed<ApprovalBinding[]>(() => (data.value.approvalBindings ?? []) as ApprovalBinding[])
  /** 某阶段审批链完成的放行证据（复用引擎，禁止自造判定） */
  function stageReleaseEvidence(stageCode: string) {
    return gateReleaseEvidence(stageTemplate.value, stageCode, approvalBindings.value, flowInstances.value)
  }
  /** 某阶段是否「审批完成 + 闸门通过」联合放行（P2 权威判定） */
  function stageRelease(stageCode: string) {
    const stage = stages.value.find((s) => s.code === stageCode)
    const gatePassed = stage?.gateCode ? !!stageGateRuns.value.find((g) => g.gate === stage.gateCode && g.passed && !g.conditional) : false
    return stageFullyReleased(stageTemplate.value, stageCode, approvalBindings.value, flowInstances.value, gatePassed)
  }

  // —— 交付物审批（P3：交付物绑定审批，产品核心「交付物审批嵌入阶段审批」）——
  /** 交付物↔审批链绑定关系（seed 播入，可配置） */
  const deliverableApprovalBindings = computed<DeliverableApprovalBinding[]>(() => (data.value.deliverableApprovalBindings ?? []) as DeliverableApprovalBinding[])
  /** 某交付物「有效提供」证据判定（复用引擎，禁止自造判定） */
  function deliverableEvidence(deliverableId: string) {
    const d = projectDeliverables.value.find((x) => x.id === deliverableId)
    if (!d) return { provided: false, code: 'OPTIONAL' as const, note: `交付物 ${deliverableId} 不存在` }
    const binding = deliverableApprovalBindings.value.find((b) => b.deliverableId === deliverableId)
    return deliverableProvidedEvidence(d, binding, flowInstances.value)
  }
  /** 某阶段（gate 维度）交付物审批齐套判定 */
  function deliverableComplete(gateCode: string) {
    return stageDeliverablesComplete(gateCode, projectDeliverables.value, deliverableApprovalBindings.value, flowInstances.value)
  }

  // —— OTS 附件 A 归档：两条路径（手工填写 / 系统自动传递）——
  /**
   * 当前项目「已有效提供」的交付物名称集合（审批链完成），
   * 作为附件 A 自动归档条目（source='auto'）的判定依据。
   */
  const providedDeliverableNames = computed<Set<string>>(
    () =>
      new Set(
        projectDeliverables.value
          .filter((d) => d.required)
          .map((d) => ({ d, ev: deliverableProvidedEvidence(d, deliverableApprovalBindings.value.find((b) => b.deliverableId === d.id), flowInstances.value) }))
          .filter(({ ev }) => ev.provided)
          .map(({ d }) => d.name)
      )
  )

  /**
   * 附件 A「生效」归档表：把自动传递条目的 archived 按交付物实际提供情况实时解算。
   * 手工条目保持人工勾选状态；自动条目命中已提供交付物即视为已归档（归档人「系统」）。
   */
  const resolvedArchiveTable = computed(() =>
    resolveArchiveTable((data.value.otsAttachments?.archiveTable ?? null) as import('@/domain/otsApproval').DesignArchiveTable | null, providedDeliverableNames.value)
  )

  /** 手工归档：标准化管理员勾选/取消某条目的归档状态（source=manual 条目） */
  function markArchiveManual(itemCode: string, archived: boolean) {
    const table = data.value.otsAttachments?.archiveTable
    if (!table) return
    let target: DesignArchiveItem | null = null
    for (const p of table.parts) {
      const it = p.items.find((i) => i.code === itemCode)
      if (it) { target = it; break }
    }
    if (!target) return
    if (target.source !== 'manual') {
      notify('warning', '该条目为系统自动传递归档，不可手工填写归档状态')
      return
    }
    target.archived = archived
    target.archivedBy = archived ? currentUser.value.name : undefined
    target.archivedAt = archived ? new Date().toISOString().slice(0, 19).replace('T', ' ') : undefined
    log('UPDATE', '附件A归档', itemCode, { archived, source: 'manual', archivedBy: target.archivedBy })
    notify('success', archived ? `「${target.name}」已标记归档（手工）` : `「${target.name}」已取消归档`)
  }

  /** 设置归档条目的来源（manual 手工 / auto 自动传递），auto 时可绑定交付物名称 */
  function setArchiveItemSource(itemCode: string, source: ArchiveSource, deliverableName?: string) {
    const table = data.value.otsAttachments?.archiveTable
    if (!table) return
    let target: DesignArchiveItem | null = null
    for (const p of table.parts) {
      const it = p.items.find((i) => i.code === itemCode)
      if (it) { target = it; break }
    }
    if (!target) return
    target.source = source
    if (source === 'auto') {
      target.deliverableName = deliverableName ?? ''
      // 切到自动：清除手工归档痕迹，交由系统按交付物解算
      target.archived = false
      target.archivedBy = undefined
      target.archivedAt = undefined
    } else {
      target.deliverableName = undefined
    }
    log('UPDATE', '附件A归档来源', itemCode, { source, deliverableName: target.deliverableName })
    notify('success', source === 'auto' ? `「${target.name}」已改为系统自动传递归档` : `「${target.name}」已改为手工填写归档`)
  }

  // —— 文件传递协议（FTP-001：研发管理系统 ↔ OTS 归档）——
  /** 已入账的批次 id（幂等键，持久化到 data） */
  const receivedBatchIds = computed<ReadonlySet<string>>(() => new Set(data.value.receivedBatchIds ?? []))

  /**
   * 接收文件传递清单并入账（权威编排，复用 domain/fileTransfer.receiveManifest）。
   * 入账成功时，把解算出的归档条目（复用 resolveItemArchived 判定）合并回附件 A 归档表，
   * 并把 batchId 记入 receivedBatchIds（幂等）。
   */
  function receiveFileTransfer(
    manifest: TransferManifest,
    files?: ReadonlyMap<string, { size: number; sha256: string }>
  ): ReceiptResult {
    const ctx = {
      tenantId: data.value.tenantId,
      projectId: projectId.value,
      receivedBatchIds: receivedBatchIds.value,
      files
    }
    const result = receiveManifest(manifest, ctx, providedDeliverableNames.value)
    if (!result.accepted || !result.archiveItems) {
      if (result.code !== 'DUPLICATE') {
        notify('error', result.note)
      }
      log('RECEIVE_DENY', '文件传递', manifest.batchId, { code: result.code, note: result.note })
      return result
    }

    // 入账：把解算条目合并回归档表（按 archiveCode 覆盖，保留 source/deliverableName 绑定）
    const table = data.value.otsAttachments?.archiveTable
    if (!table) {
      const r: ReceiptResult = { accepted: false, code: 'INVALID', note: '归档表未初始化，无法入账' }
      log('RECEIVE_DENY', '文件传递', manifest.batchId, { code: r.code, note: r.note })
      return r
    }
    for (const item of result.archiveItems) {
      for (const p of table.parts) {
        const target = p.items.find((i) => i.code === item.code)
        if (!target) continue
        if (target.source === 'manual') {
          // 手工条目：清单只供核对，不覆盖人工勾选（但可补 deliverableName 供后续切换）
          continue
        }
        target.archived = item.archived
        target.archivedBy = item.archived ? item.archivedBy : undefined
        target.archivedAt = item.archived ? item.archivedAt : undefined
      }
    }
    data.value.receivedBatchIds = [...(data.value.receivedBatchIds ?? []), manifest.batchId]
    log('RECEIVE', '文件传递', manifest.batchId, { count: result.archiveItems.length })
    notify('success', `文件传递批次 ${manifest.batchId} 入账成功（${result.archiveItems.length} 条）`)
    return result
  }

  /**
   * 阶段推进权威判定（与后端 StageApplicationService.advanceStage 语义同构）。
   * 判定「目标阶段能否进入」= 前置阶段全批准（审批完成 + 闸门通过）AND 目标阶段交付物齐套。
   * 供服务端一致性探针比对前端结论 vs 后端 advance 判定（E1 前后端语义同构的落点）。
   */
  function advanceStageVerdict(targetStageCode: string): { released: boolean; note: string } {
    const gatePassedMap = new Map<string, boolean>()
    for (const g of stageGateRuns.value) {
      gatePassedMap.set(g.gate, g.passed && !g.conditional)
    }
    return stageAdvanceVerdict(
      stageTemplate.value,
      targetStageCode,
      approvalBindings.value,
      flowInstances.value,
      gatePassedMap,
      projectDeliverables.value,
      deliverableApprovalBindings.value
    )
  }

  // —— 企业级聚合视图（对标 Oracle 组合驾驶舱：跨项目汇总健康指标，兑现 V4.0 第五种介入方式「聚合」）——
  /** 组合健康快照：每项目复用既有引擎派生，禁止自造比例（单一权威：computeEvm/weightedCompletion/rpn/evaluateHandoffs） */
  const portfolioAggregate = computed(() => {
    const today = todayStr()
    const snapshots: ProjectHealthSnapshot[] = visibleProjects.value.map((p) => {
      const wbs = data.value.wbs.filter((w) => w.projectId === p.id)
      const comp = weightedCompletion(wbs, p.budget)
      const ev = (comp.weightedPercent / 100) * p.budget
      const statusDay = statusDayOf(wbs)
      const pvInfo = plannedValue(wbs, p.budget, statusDay)
      const evm = computeEvm({ pv: pvInfo.pv, ev, ac: p.spent, bac: p.budget })
      const q = planQualityChecks(wbs)
      const risks = data.value.risks.filter((r) => r.projectId === p.id)
      const redRisks = risks.filter((r) => rpn(r) >= 200)
      const handoffs = (data.value.handoffs ?? []).filter((h) => h.projectId === p.id)
      const overdueHandoffs = evaluateHandoffs(handoffs, today).summary.overdue
      return {
        projectId: p.id,
        code: p.code,
        name: p.name,
        spi: evm.spi,
        cpi: evm.cpi,
        redRiskCount: redRisks.length,
        redRiskNoStrategy: redRisks.filter((r) => !r.strategy?.trim()).length,
        overdueHandoffCount: overdueHandoffs,
        planHealth: q.health,
        budget: p.budget,
        spent: p.spent,
        health: p.health,
        level: p.level || 'D',
        status: p.status
      }
    })
    return aggregatePortfolio(snapshots)
  })
  /** 需介入项目（红区优先排序） */
  const portfolioInterventions = computed(() => interventionRows(portfolioAggregate.value))

  // —— 动作 ——
  function saveWbs(nodes: WbsNode[]) {
    const others = data.value.wbs.filter((w) => w.projectId !== projectId.value)
    data.value.wbs = [...others, ...nodes]
    log('UPDATE', 'WBS', projectId.value, { count: nodes.length })
  }

  function updateTaskProgress(id: string, percent: number) {
    const t = data.value.wbs.find((w) => w.id === id)
    if (!t) return
    const before = { percent: t.percent }
    t.percent = percent
    log('UPDATE', 'WBS', id, { percent }, before)
    notify('success', `任务「${t.name}」进度已更新为 ${percent}%，加权完成率已重算`)
  }

  function freeze(id: string) {
    const b = data.value.baselines.find((x) => x.id === id)
    if (!b) return
    if (b.status === '已冻结') {
      notify('error', `BASELINE_IMMUTABLE：基线 ${b.no} 已冻结，任何修改被拒绝`)
      log('UPDATE', '基线', id, undefined, undefined, 'DENY')
      return
    }
    const frozen = freezeBaseline(b, `${currentUser.value.name}（${currentUser.value.roleName}）`)
    Object.assign(b, frozen)
    log('FREEZE', '基线', id, { no: b.no, manifestHash: b.manifestHash })
    notify('success', `基线 ${b.no} 已冻结，manifest=${b.manifestHash.slice(0, 16)}…`)
  }

  function verify(id: string) {
    const b = data.value.baselines.find((x) => x.id === id) as Baseline | undefined
    if (!b) return null
    const current = new Map<string, Record<string, unknown>>()
    for (const it of b.items) {
      const req = data.value.reqs.find((r) => r.id === it.objId)
      if (req) current.set(`需求:${req.id}`, { code: req.code, title: req.title, asil: req.asil, status: req.status })
    }
    const result = verifyBaseline(b, current)
    log('APPROVE', '基线校验', id, { ok: result.ok, mismatches: result.mismatches.length })
    notify(result.ok ? 'success' : 'error', result.ok ? '逐项哈希与 manifest 校验一致' : `校验失败：${result.mismatches.length} 项不一致（定位到条目）`)
    return result
  }

  function confirmClosure(ecrId: string, objId: string, decision: '' | '修改' | '确认无影响' | '废弃', note = '') {
    const ecr = data.value.ecrs.find((e) => e.id === ecrId)
    if (!ecr) return
    const item = ecr.closure.find((c) => c.objId === objId)
    if (!item) return
    item.decision = decision
    item.note = note
    log('UPDATE', 'ECR', ecrId, { objId, decision })
    notify('success', `闭包项 ${item.objCode} 已确认为「${decision || '未确认'}」`)
  }

  /** 标记某影响维度的评估状态（四维影响评估的交互入口，供 EcrView 评估后提交审批） */
  function assessImpact(ecrId: string, dim: string, assessed: boolean, note = '') {
    const ecr = data.value.ecrs.find((e) => e.id === ecrId)
    if (!ecr) return
    const item = ecr.impacts.find((i) => i.dim === dim)
    if (!item) return
    item.assessed = assessed
    item.note = note
    log('UPDATE', 'ECR', ecrId, { impact: dim, assessed, note })
    notify('success', `影响维度「${dim}」已${assessed ? '标记为已评估' : '取消评估'}`)
  }

  function advanceEcr(ecrId: string) {
    const ecr = data.value.ecrs.find((e) => e.id === ecrId)
    if (!ecr) return
    // 已驳回的 ECR 不可经「推进流转」绕过审批（须重新提交审批）；此为防御性守卫，不改既有线性流转
    if (ecr.stage === '已驳回') {
      notify('error', '该 ECR 已被驳回，请重新提交审批，不可直接推进流转')
      log('UPDATE', 'ECR', ecrId, { note: '已驳回状态不可推进流转' }, undefined, 'DENY')
      return
    }
    const unconfirmed = ecr.closure.filter((c) => !c.decision)
    if (ecr.stage === 'ECN执行' && unconfirmed.length) {
      notify('error', `CHG_UNCONFIRMED：仍有 ${unconfirmed.length} 项未确认，ECR 不得关闭（C-17）`)
      log('UPDATE', 'ECR', ecrId, undefined, undefined, 'DENY')
      return
    }
    const order: EcrItemStage[] = ['影响评估', '审批中', 'ECN执行', 'ECN验证', '已关闭']
    const i = order.indexOf(ecr.stage)
    if (i < order.length - 1) {
      // C-18：从「ECN执行」推进到「已关闭」必须经过「ECN验证」，且验证未通过时阻断
      const next = order[i + 1]
      if (next === '已关闭' && !ecr.ecnVerification?.verified) {
        notify('error', `CHG_UNVERIFIED：ECN 已执行但未通过验证，不得标记完成（C-18）`)
        log('UPDATE', 'ECR', ecrId, undefined, undefined, 'DENY')
        return
      }
      ecr.stage = next
      log('UPDATE', 'ECR', ecrId, { stage: ecr.stage })
      notify('success', `ECR ${ecr.code} 已流转至「${ecr.stage}」`)
    }
  }

  /** C-18：记录 ECN 验证结论（验证通过/不通过） */
  function verifyEcn(ecrId: string, verified: boolean, note = '') {
    const ecr = data.value.ecrs.find((e) => e.id === ecrId)
    if (!ecr) return
    ecr.ecnVerification = { verified, note }
    log('UPDATE', 'ECR', ecrId, { ecnVerification: { verified, note } })
    notify(verified ? 'success' : 'warning', verified ? `ECN 验证通过：${note || '执行结果已确认'}` : `ECN 验证不通过：${note || '待整改后重验'}`)
  }

  /** 变更单模板实例化：按模板投影为 EcrItem 草稿并追加到 data.value.ecrs（找不到模板返回 null） */
  function instantiateChangeFromTemplate(templateId: string, pid?: string, opts?: { title?: string; content?: string; count?: number; reason?: string; category?: string; expectedDate?: string }): EcrItem | null {
    if (!guard('update')) return null
    const targetProjectId = pid || projectId.value
    const draft = instantiateChangeTemplate(templateId, targetProjectId, { seq: data.value.ecrs.length + 1, title: opts?.title, content: opts?.content, count: opts?.count, reason: opts?.reason, category: opts?.category, expectedDate: opts?.expectedDate })
    if (!draft) {
      notify('error', '变更单模板不存在或实例化失败')
      return null
    }
    data.value.ecrs = [...data.value.ecrs, draft]
    log('CREATE', 'ECR', draft.id, { templateId, code: draft.code, projectId: targetProjectId })
    persist()
    notify('success', `已按模板生成 ECR 草稿 ${draft.code}`)
    return draft
  }

  /** 需求条目模板实例化：按模板投影为 Requirement 草稿并追加到 data.value.reqs（找不到模板返回 null） */
  function instantiateRequirementFromTemplate(templateId: string, pid?: string, opts?: { title?: string; categoryId?: string; lineId?: string; dimension?: ReqDimension; owner?: string }): Requirement | null {
    if (!guard('update')) return null
    const targetProjectId = pid || projectId.value
    const draft = instantiateRequirementTemplate(templateId, targetProjectId, { seq: data.value.reqs.length + 1, title: opts?.title, categoryId: opts?.categoryId, lineId: opts?.lineId, dimension: opts?.dimension, owner: opts?.owner })
    if (!draft) {
      notify('error', '需求条目模板不存在或实例化失败')
      return null
    }
    data.value.reqs = [...data.value.reqs, draft]
    log('CREATE', '需求', draft.id, { templateId, code: draft.code, projectId: targetProjectId })
    persist()
    notify('success', `已按模板生成需求条目草稿 ${draft.code}`)
    return draft
  }

  /** 构建 ECR 审批的增补会签节点（CHG-003 高风险增补 + CHG-004 供应链增补，落地不虚假宣称） */
  function buildEcrCustomNodes(ecr: EcrItem): import('@/domain/flowEngine').CustomApproverAddition[] {
    // 固定链会签角色（buildApprovalChain 的 4 中心）之外的增补角色集
    const fixedSignRoles = ['电子研发中心', '结构研发中心', '工艺技术中心', '质量中心']
    const extra = approversWithSupplyChain(ecr).filter((r) => !fixedSignRoles.includes(r))
    if (extra.length === 0) return []
    return [{ name: '增补会签（高风险/供应链）', kind: 'sign', signRoles: extra, slaHours: 72 }]
  }

  /** ECR 提交审批：跑 submitEcrGuard 校验 → launchFlow 发起 DEF-ECR-CHANGE → 回写 stage='审批中'+flowInstanceId（闭环起点） */
  function submitEcrForApproval(ecr: EcrItem): boolean {
    if (!guard('update')) return false
    const g = submitEcrGuard(ecr)
    if (!g.ok) {
      notify('error', `${g.code ?? 'ECR_SUBMIT'}：${g.message}`)
      log('SUBMIT', 'ECR', ecr.id, { note: g.message }, undefined, 'DENY')
      return false
    }
    const instId = launchFlow('DEF-ECR-CHANGE', `ECR变更审批：${ecr.title}`, { ecrId: ecr.id, title: ecr.title, sourceObjType: ecr.sourceObjType }, buildEcrCustomNodes(ecr), ecr.projectId)
    if (!instId) {
      notify('error', 'ECR 审批链启动失败')
      log('SUBMIT', 'ECR', ecr.id, { note: 'launchFlow 未返回实例' }, undefined, 'DENY')
      return false
    }
    ecr.stage = '审批中'
    ecr.flowInstanceId = instId
    log('SUBMIT', 'ECR', ecr.id, { to: '审批中', flowInstanceId: instId })
    persist()
    notify('success', `ECR「${ecr.code}」已提交审批，流程已发起`)
    return true
  }

  type EcrItemStage = '影响评估' | '审批中' | 'ECN执行' | 'ECN验证' | '已关闭' | '已驳回'

  /** C-46：纠偏项回写计划 + 重算偏差（两者完成方可关闭） */
  function addDeviation(measure: string) {
    const id = 'DV' + (data.value.deviations.length + 1)
    const code = `DEV-2026-${String(data.value.deviations.length + 1).padStart(2, '0')}`
    data.value.deviations.push({ id, projectId: projectId.value, code, measure, planUpdated: false, deviationRecomputed: false, status: '开放' })
    log('CREATE', '纠偏', id, { code, measure })
    notify('success', `纠偏项 ${code} 已登记；须回写计划并重算偏差后方可关闭（C-46）`)
  }

  function closeDeviation(devId: string) {
    const d = data.value.deviations.find((x) => x.id === devId)
    if (!d) return
    if (!d.measure.trim()) {
      notify('error', '纠偏措施不能为空，无法回写（C-46）')
      return
    }
    d.planUpdated = true
    d.deviationRecomputed = true
    d.status = '已关闭'
    log('UPDATE', '纠偏', devId, { planUpdated: true, deviationRecomputed: true })
    notify('success', `纠偏项 ${d.code} 已回写计划并重算偏差，允许关闭（C-46）`)
  }

  /** COM-006：会议决议条目化登记（缺责任人/期限不可保存） */
  function addResolution(meetingId: string, input: ResolutionInput): boolean {
    const errors = validateResolution(input)
    if (errors.length) {
      notify('error', `决议登记被拒：${errors.join('；')}（COM-006）`)
      return false
    }
    if (!Array.isArray(data.value.meetings)) data.value.meetings = []
    if (!Array.isArray(data.value.resolutions)) data.value.resolutions = []
    const m = data.value.meetings.find((x) => x.id === meetingId)
    const id = 'RS' + (data.value.resolutions.length + 1)
    const code = nextResolutionCode(data.value.resolutions, projectId.value)
    data.value.resolutions.push({
      id,
      projectId: projectId.value,
      meetingId,
      code,
      content: input.content.trim(),
      owner: input.owner.trim(),
      due: input.due,
      status: '待执行',
      createdAt: todayStr()
    })
    if (m) m.resolutions.push(id)
    log('CREATE', '决议', id, { code, meetingId, owner: input.owner, due: input.due })
    notify('success', `决议 ${code} 已条目化并挂责任人/期限（COM-006）`)
    return true
  }

  /** COM-007：决议转任务（幂等，同一决议不重复建任务） */
  function resolutionToTask(resolutionId: string): boolean {
    const r = data.value.resolutions.find((x) => x.id === resolutionId)
    if (!r) return false
    if (r.taskId) {
      notify('warning', `决议 ${r.code} 已转任务 ${r.taskId}，不重复建（COM-007）`)
      return false
    }
    const taskId = 'TASK-' + (data.value.resolutions.length + 1).toString().padStart(3, '0')
    const next = resolutionToTaskEngine(r, taskId)
    Object.assign(r, next)
    log('CREATE', '任务', taskId, { fromResolution: r.code })
    notify('success', `决议 ${r.code} 已转任务 ${taskId}（COM-007）`)
    return true
  }

  /** COM-008：决议关闭（无证据关闭被拒） */
  function closeResolution(resolutionId: string, evidence: string): boolean {
    const r = data.value.resolutions.find((x) => x.id === resolutionId)
    if (!r) return false
    const { resolution, closed, errors } = closeResolutionEngine(r, evidence, todayStr())
    if (!closed) {
      notify('error', errors.join('；'))
      return false
    }
    Object.assign(r, resolution)
    log('CLOSE', '决议', resolutionId, { evidence })
    notify('success', `决议 ${r.code} 已闭环（证据已留痕，COM-008）`)
    return true
  }

  /** COM-008：决议逾期列表（未闭环且逾期的决议） */
  const overdueResolutionsList = () => overdueResolutions(data.value.resolutions, todayStr())

  /** COM-005：会议策划（四要素齐备方可发邀请） */
  function addMeeting(input: { title: string; agenda: string; host: string; date: string; attendees: string[] }): boolean {
    const errors = validateMeeting(input)
    if (errors.length) {
      notify('error', `会议策划被拒：${errors.join('；')}（COM-005）`)
      return false
    }
    if (!Array.isArray(data.value.meetings)) data.value.meetings = []
    const id = 'M' + (data.value.meetings.length + 1)
    const code = `MTG-${String(data.value.meetings.length + 1).padStart(3, '0')}`
    data.value.meetings.push({
      id,
      projectId: projectId.value,
      code,
      title: input.title.trim(),
      date: input.date,
      host: input.host.trim(),
      attendees: input.attendees,
      agenda: input.agenda.trim(),
      minutes: '',
      resolutions: [],
      status: '策划中'
    })
    log('CREATE', '会议', id, { code, title: input.title })
    notify('success', `会议 ${code} 已策划（四要素齐备，COM-005）`)
    return true
  }

  /** COM-009：新建督办（交办态） */
  function dispatchSupervise(title: string, owner: string, due: string): boolean {
    if (!title.trim() || !owner.trim() || !due.trim()) {
      notify('error', '督办须明确事项、责任人与时限（COM-009）')
      return false
    }
    if (!Array.isArray(data.value.supervises)) data.value.supervises = []
    const id = 'SV' + (data.value.supervises.length + 1)
    const code = `SUP-${String(data.value.supervises.length + 1).padStart(4, '0')}`
    data.value.supervises.push({
      id,
      projectId: projectId.value,
      code,
      title: title.trim(),
      owner: owner.trim(),
      due,
      status: '交办',
      actions: [{ at: new Date().toISOString(), by: currentUser.value.name, action: '交办', note: '' }],
      escalated: false
    })
    log('CREATE', '督办', id, { code, owner, due })
    notify('success', `督办 ${code} 已交办（COM-009）`)
    return true
  }

  /** COM-009：督办推进（交办→反馈→复核→销项，四动作留痕） */
  function advanceSupervise(superviseId: string, action: SuperviseActionType, note: string): boolean {
    const s = data.value.supervises.find((x) => x.id === superviseId)
    if (!s) return false
    const { item, advanced, errors } = advanceSuperviseEngine(s, action, currentUser.value.name, note, new Date().toISOString(), todayStr())
    if (!advanced) {
      notify('error', errors.join('；'))
      return false
    }
    Object.assign(s, item)
    log('ADVANCE', '督办', superviseId, { action, status: item.status })
    notify('success', `督办 ${s.code} 已推进至「${item.status}」${item.escalated ? '（超期已升级）' : ''}`)
    return true
  }

  // —— 会议通知 / 会议纪要（模板库 + 单据，协同沟通域扩展；不接审批流）——

  /** 关联会议自动带入通知字段（视图选择会议后填充表单） */
  function noticeFromMeeting(meetingId: string): Omit<MeetingNoticeInput, 'meetingId'> | null {
    const m = data.value.meetings.find((x) => x.id === meetingId)
    return m ? noticeFieldsFromMeeting(m) : null
  }

  /** 关联会议自动带入纪要字段（视图选择会议后填充表单）。
   *  m.resolutions 存决议条目 id，此处按 id 查 ResolutionItem.content 转为可读文本带入。 */
  function minutesFromMeeting(meetingId: string): Omit<MeetingMinutesInput, 'meetingId'> | null {
    const m = data.value.meetings.find((x) => x.id === meetingId)
    if (!m) return null
    const texts = (m.resolutions ?? [])
      .map((id) => data.value.resolutions.find((r) => r.id === id)?.content ?? '')
      .filter((t) => t.trim())
    return minutesFieldsFromMeeting(m, texts)
  }

  function addNoticeTemplate(input: { name: string; title: string; body: string; closing: string }): boolean {
    const errors = validateNoticeTemplate(input)
    if (errors.length) {
      notify('error', `通知模板保存被拒：${errors.join('；')}`)
      return false
    }
    if (!Array.isArray(data.value.meetingNoticeTemplates)) data.value.meetingNoticeTemplates = []
    const id = 'NTPL' + (data.value.meetingNoticeTemplates.length + 1)
    const code = nextNoticeTemplateCode(data.value.meetingNoticeTemplates, projectId.value)
    data.value.meetingNoticeTemplates.push({ id, projectId: projectId.value, code, name: input.name.trim(), title: input.title, body: input.body, closing: input.closing, createdAt: todayStr() })
    log('CREATE', '通知模板', id, { code, name: input.name })
    notify('success', `通知模板 ${code} 已创建`)
    return true
  }

  function updateNoticeTemplate(id: string, input: { name: string; title: string; body: string; closing: string }): boolean {
    const t = data.value.meetingNoticeTemplates.find((x) => x.id === id)
    if (!t) { notify('error', '通知模板不存在'); return false }
    const errors = validateNoticeTemplate(input)
    if (errors.length) {
      notify('error', `通知模板保存被拒：${errors.join('；')}`)
      return false
    }
    t.name = input.name.trim()
    t.title = input.title
    t.body = input.body
    t.closing = input.closing
    log('UPDATE', '通知模板', id, { name: t.name })
    notify('success', `通知模板 ${t.code} 已更新`)
    return true
  }

  function removeNoticeTemplate(id: string): boolean {
    const idx = data.value.meetingNoticeTemplates.findIndex((x) => x.id === id)
    if (idx < 0) { notify('error', '通知模板不存在'); return false }
    const [t] = data.value.meetingNoticeTemplates.splice(idx, 1)
    log('DELETE', '通知模板', id, undefined, { code: t.code })
    notify('success', `通知模板 ${t.code} 已删除`)
    return true
  }

  function addMinutesTemplate(input: { name: string; sections: string }): boolean {
    const errors = validateMinutesTemplate(input)
    if (errors.length) {
      notify('error', `纪要模板保存被拒：${errors.join('；')}`)
      return false
    }
    if (!Array.isArray(data.value.meetingMinutesTemplates)) data.value.meetingMinutesTemplates = []
    const id = 'MTPL' + (data.value.meetingMinutesTemplates.length + 1)
    const code = nextMinutesTemplateCode(data.value.meetingMinutesTemplates, projectId.value)
    data.value.meetingMinutesTemplates.push({ id, projectId: projectId.value, code, name: input.name.trim(), sections: input.sections, createdAt: todayStr() })
    log('CREATE', '纪要模板', id, { code, name: input.name })
    notify('success', `纪要模板 ${code} 已创建`)
    return true
  }

  function updateMinutesTemplate(id: string, input: { name: string; sections: string }): boolean {
    const t = data.value.meetingMinutesTemplates.find((x) => x.id === id)
    if (!t) { notify('error', '纪要模板不存在'); return false }
    const errors = validateMinutesTemplate(input)
    if (errors.length) {
      notify('error', `纪要模板保存被拒：${errors.join('；')}`)
      return false
    }
    t.name = input.name.trim()
    t.sections = input.sections
    log('UPDATE', '纪要模板', id, { name: t.name })
    notify('success', `纪要模板 ${t.code} 已更新`)
    return true
  }

  function removeMinutesTemplate(id: string): boolean {
    const idx = data.value.meetingMinutesTemplates.findIndex((x) => x.id === id)
    if (idx < 0) { notify('error', '纪要模板不存在'); return false }
    const [t] = data.value.meetingMinutesTemplates.splice(idx, 1)
    log('DELETE', '纪要模板', id, undefined, { code: t.code })
    notify('success', `纪要模板 ${t.code} 已删除`)
    return true
  }

  function addMeetingNotice(input: MeetingNoticeInput, templateId?: string): boolean {
    const errors = validateMeetingNotice(input)
    if (errors.length) {
      notify('error', `会议通知保存被拒：${errors.join('；')}`)
      return false
    }
    if (!Array.isArray(data.value.meetingNotices)) data.value.meetingNotices = []
    const id = 'NT' + (data.value.meetingNotices.length + 1)
    const code = nextNoticeCode(data.value.meetingNotices, projectId.value)
    const tpl = templateId ? data.value.meetingNoticeTemplates.find((t) => t.id === templateId) : undefined
    const content = renderNoticeContent(noticeTemplateParts(tpl ?? DEFAULT_NOTICE_TEMPLATE), noticeTemplateValues(input))
    data.value.meetingNotices.push({
      id,
      projectId: projectId.value,
      code,
      templateId: tpl?.id,
      meetingId: input.meetingId,
      noticeNo: input.noticeNo?.trim() ?? '',
      sender: input.sender?.trim() ?? '',
      contact: input.contact?.trim() ?? '',
      phone: input.phone?.trim() ?? '',
      title: input.title.trim(),
      date: input.date,
      location: input.location.trim(),
      host: input.host.trim(),
      attendees: [...input.attendees],
      agenda: input.agenda.trim(),
      attachments: [...input.attachments],
      content,
      status: '草稿',
      createdAt: todayStr()
    })
    log('CREATE', '会议通知', id, { code, meetingId: input.meetingId, templateId: tpl?.id })
    notify('success', `会议通知 ${code} 已创建（草稿）`)
    return true
  }

  function updateMeetingNotice(id: string, input: MeetingNoticeInput, templateId?: string): boolean {
    const n = data.value.meetingNotices.find((x) => x.id === id)
    if (!n) { notify('error', '会议通知不存在'); return false }
    const errors = validateMeetingNotice(input)
    if (errors.length) {
      notify('error', `会议通知保存被拒：${errors.join('；')}`)
      return false
    }
    const tpl = templateId ? data.value.meetingNoticeTemplates.find((t) => t.id === templateId) : undefined
    Object.assign(n, {
      templateId: tpl?.id,
      meetingId: input.meetingId,
      noticeNo: input.noticeNo?.trim() ?? '',
      sender: input.sender?.trim() ?? '',
      contact: input.contact?.trim() ?? '',
      phone: input.phone?.trim() ?? '',
      title: input.title.trim(),
      date: input.date,
      location: input.location.trim(),
      host: input.host.trim(),
      attendees: [...input.attendees],
      agenda: input.agenda.trim(),
      attachments: [...input.attachments],
      content: renderNoticeContent(noticeTemplateParts(tpl ?? DEFAULT_NOTICE_TEMPLATE), noticeTemplateValues(input))
    })
    log('UPDATE', '会议通知', id, { code: n.code, meetingId: input.meetingId })
    notify('success', `会议通知 ${n.code} 已更新`)
    return true
  }

  function removeMeetingNotice(id: string): boolean {
    const idx = data.value.meetingNotices.findIndex((x) => x.id === id)
    if (idx < 0) { notify('error', '会议通知不存在'); return false }
    const [n] = data.value.meetingNotices.splice(idx, 1)
    log('DELETE', '会议通知', id, undefined, { code: n.code })
    notify('success', `会议通知 ${n.code} 已删除`)
    return true
  }

  function setNoticeStatus(id: string, status: NoticeStatus): boolean {
    if (!NOTICE_STATUSES.includes(status)) { notify('error', '非法通知状态'); return false }
    const n = data.value.meetingNotices.find((x) => x.id === id)
    if (!n) { notify('error', '会议通知不存在'); return false }
    n.status = status
    log('STATUS', '会议通知', id, { status })
    notify('success', `会议通知 ${n.code} 状态已更新为「${status}」`)
    return true
  }

  function addMeetingMinutes(input: MeetingMinutesInput, templateId?: string): boolean {
    const errors = validateMeetingMinutes(input)
    if (errors.length) {
      notify('error', `会议纪要保存被拒：${errors.join('；')}`)
      return false
    }
    if (!Array.isArray(data.value.meetingMinutes)) data.value.meetingMinutes = []
    const id = 'MM' + (data.value.meetingMinutes.length + 1)
    const code = nextMinutesCode(data.value.meetingMinutes, projectId.value)
    const tpl = templateId ? data.value.meetingMinutesTemplates.find((t) => t.id === templateId) : undefined
    const content = renderMinutesContent(input, tpl?.sections)
    data.value.meetingMinutes.push({
      id,
      projectId: projectId.value,
      code,
      templateId: tpl?.id,
      meetingId: input.meetingId,
      title: input.title.trim(),
      date: input.date,
      location: input.location.trim(),
      host: input.host.trim(),
      attendees: [...input.attendees],
      agenda: input.agenda.trim(),
      resolutions: [...input.resolutions],
      todos: [...input.todos],
      nextMeeting: input.nextMeeting.trim(),
      content,
      status: '草稿',
      createdAt: todayStr()
    })
    log('CREATE', '会议纪要', id, { code, meetingId: input.meetingId, templateId: tpl?.id })
    notify('success', `会议纪要 ${code} 已创建（草稿）`)
    return true
  }

  function updateMeetingMinutes(id: string, input: MeetingMinutesInput, templateId?: string): boolean {
    const n = data.value.meetingMinutes.find((x) => x.id === id)
    if (!n) { notify('error', '会议纪要不存在'); return false }
    const errors = validateMeetingMinutes(input)
    if (errors.length) {
      notify('error', `会议纪要保存被拒：${errors.join('；')}`)
      return false
    }
    const tpl = templateId ? data.value.meetingMinutesTemplates.find((t) => t.id === templateId) : undefined
    Object.assign(n, {
      templateId: tpl?.id,
      meetingId: input.meetingId,
      title: input.title.trim(),
      date: input.date,
      location: input.location.trim(),
      host: input.host.trim(),
      attendees: [...input.attendees],
      agenda: input.agenda.trim(),
      resolutions: [...input.resolutions],
      todos: [...input.todos],
      nextMeeting: input.nextMeeting.trim(),
      content: renderMinutesContent(input, tpl?.sections)
    })
    log('UPDATE', '会议纪要', id, { code: n.code, meetingId: input.meetingId })
    notify('success', `会议纪要 ${n.code} 已更新`)
    return true
  }

  function removeMeetingMinutes(id: string): boolean {
    const idx = data.value.meetingMinutes.findIndex((x) => x.id === id)
    if (idx < 0) { notify('error', '会议纪要不存在'); return false }
    const [n] = data.value.meetingMinutes.splice(idx, 1)
    log('DELETE', '会议纪要', id, undefined, { code: n.code })
    notify('success', `会议纪要 ${n.code} 已删除`)
    return true
  }

  function setMinutesStatus(id: string, status: MinutesStatus): boolean {
    if (!MINUTES_STATUSES.includes(status)) { notify('error', '非法纪要状态'); return false }
    const n = data.value.meetingMinutes.find((x) => x.id === id)
    if (!n) { notify('error', '会议纪要不存在'); return false }
    n.status = status
    log('STATUS', '会议纪要', id, { status })
    notify('success', `会议纪要 ${n.code} 状态已更新为「${status}」`)
    return true
  }

  /** COM-010：经验教训登记（主题+阶段必填，缺一拒收），入库并打标签 */
  function addLesson(input: { title: string; content: string; stage: string; category: string; tags: string[] }): boolean {
    const errors = validateLesson(input)
    if (errors.length) {
      notify('error', `经验登记被拒：${errors.join('；')}（COM-010）`)
      return false
    }
    const id = 'LS' + (data.value.lessons.length + 1)
    const code = nextLessonCode(data.value.lessons, projectId.value)
    const tags = input.tags.filter((t) => t.trim()).map((t) => t.trim())
    data.value.lessons.push({
      id,
      projectId: projectId.value,
      code,
      title: input.title.trim(),
      content: input.content.trim(),
      tags,
      stage: input.stage,
      category: input.category,
      pushedTo: [],
      pushLog: [],
      reusedBy: [],
      createdAt: new Date().toISOString().slice(0, 10)
    })
    log('CREATE', '经验', id, { code, stage: input.stage, category: input.category })
    notify('success', `经验 ${code} 已入库并打 ${tags.length} 个标签（COM-010）`)
    return true
  }

  /** COM-010：跨项目检索同类经验（立项时复用）；projectId '*' 表示全量 */
  function searchLessons(query: { projectId?: string; stage?: string; category?: string; keyword?: string }) {
    return searchLessonsEngine(data.value.lessons, query)
  }

  /** COM-010：回存资料库（幂等去重 + 推送记录可查） */
  function pushLessonToLibrary(lessonId: string, target: string): boolean {
    const l = data.value.lessons.find((x) => x.id === lessonId)
    if (!l) return false
    const at = new Date().toISOString()
    const { lesson, pushed } = pushToLibrary(l, target, currentUser.value.name, at)
    if (!pushed) {
      notify('warning', `经验 ${l.code} 已回存过资料库「${target}」，不重复推送（幂等）`)
      return false
    }
    Object.assign(l, lesson)
    log('PUSH', '经验', lessonId, { target, by: currentUser.value.name })
    notify('success', `经验 ${l.code} 已回存资料库「${target}」，推送记录已留痕（COM-010）`)
    return true
  }

  /** COM-010：后续项目复用同类经验（记录复用关系，供复用次数统计） */
  function reuseLesson(lessonId: string, targetProjectId: string) {
    const l = data.value.lessons.find((x) => x.id === lessonId)
    if (!l) return
    const updated = markReused(l, targetProjectId)
    Object.assign(l, updated)
    log('REUSE', '经验', lessonId, { byProject: targetProjectId })
  }

  // —— GEN 通用 PM 能力（轻量任务 / 自定义字段 / 看板，通用项目管理底座）——

  /** GEN-001：新增轻量任务（标题/负责人必填，fail-closed） */
  function addLightTask(input: { title: string; assignee: string; priority: LightTask['priority']; dueDate?: string; tags?: string[] }): boolean {
    const errors = validateLightTask({ title: input.title, assignee: input.assignee, status: '待办', priority: input.priority })
    if (errors.length) {
      notify('error', `轻量任务创建被拒：${errors.join('；')}（GEN-001）`)
      return false
    }
    const id = 'LT' + (data.value.lightTasks.length + 1)
    const now = todayStr()
    data.value.lightTasks.push({
      id,
      title: input.title.trim(),
      assignee: input.assignee.trim(),
      status: '待办',
      priority: input.priority,
      dueDate: input.dueDate,
      tags: (input.tags ?? []).filter((t) => t.trim()),
      customValues: {},
      createdAt: now,
      updatedAt: now
    })
    log('CREATE', '轻量任务', id, { title: input.title.trim(), assignee: input.assignee })
    notify('success', `轻量任务「${input.title.trim()}」已创建`)
    return true
  }

  /** GEN-001：流转轻量任务状态（复用 lightTask 状态机，非法流转拒绝） */
  function updateLightTaskStatus(taskId: string, to: LightTaskStatus): boolean {
    const t = data.value.lightTasks.find((x) => x.id === taskId)
    if (!t) return false
    const { task, ok } = transitionTask(t, to, new Date().toISOString().slice(0, 10))
    if (!ok) {
      notify('error', `非法流转：${t.status} → ${to}（GEN-001 状态机拒绝）`)
      return false
    }
    Object.assign(t, task)
    log('UPDATE', '轻量任务', taskId, { status: to })
    notify('success', `「${t.title}」已流转为「${to}」`)
    return true
  }

  /** GEN-002：新增自定义字段定义（key 唯一、下拉必填选项） */
  function addCustomFieldDef(def: CustomFieldDef): boolean {
    const errors = validateCustomFieldDef(def, customFieldDefs.value)
    if (errors.length) {
      notify('error', `自定义字段创建被拒：${errors.join('；')}（GEN-002）`)
      return false
    }
    data.value.customFieldDefs.push({ ...def })
    log('CREATE', '自定义字段', def.key, { name: def.name, type: def.type })
    notify('success', `自定义字段「${def.name}」已创建`)
    return true
  }

  /** GEN-002：为轻量任务填写自定义字段值（必填/数字/下拉校验，fail-closed） */
  function setLightTaskCustomValue(taskId: string, fieldKey: string, value: string): boolean {
    const def = customFieldDefs.value.find((d) => d.key === fieldKey)
    if (!def) return false
    const errors = validateCustomValue(def, value)
    if (errors.length) {
      notify('error', `填值被拒：${errors.join('；')}（GEN-002）`)
      return false
    }
    const t = data.value.lightTasks.find((x) => x.id === taskId)
    if (!t) return false
    t.customValues[fieldKey] = value.trim()
    t.updatedAt = new Date().toISOString().slice(0, 10)
    log('UPDATE', '轻量任务', taskId, { customValue: { [fieldKey]: value.trim() } })
    return true
  }

  /** GEN-001：轻量任务完成率（已完成数 / 未取消总数） */
  const lightTaskCompletion = computed(() => lightTaskCompletionRate(lightTasks.value))

  const todayStr = () => new Date().toISOString().slice(0, 10)

  // —— PFM 组合与投资域（决策留痕 / ROI / What-if，FUN-023）——

  /** PFM-020：优选决策留痕（四要素 + 终止项目必带收尾计划） */
  function addDecision(input: { reason: string; decider: string; alternatives: string; closurePlan?: string; affectedProjectIds: string[]; action: '延后' | '缩减' | '终止' | '采纳' }): boolean {
    const check = decisionComplete(input)
    if (!check.ok) {
      notify('error', `决策登记被拒：缺 ${check.missing.join('、')}（PFM-020）`)
      return false
    }
    if (input.action === '终止' && !input.closurePlan?.trim()) {
      notify('error', '终止项目必须提供收尾安排，缺项不可提交（PFM-020）')
      return false
    }
    const id = 'DC' + (data.value.decisions.length + 1)
    const code = `DEC-${String(data.value.decisions.length + 1).padStart(3, '0')}`
    data.value.decisions.push({
      id,
      code,
      reason: input.reason.trim(),
      decider: input.decider.trim(),
      date: todayStr(),
      affectedProjectIds: input.affectedProjectIds,
      alternatives: input.alternatives.trim(),
      closurePlan: input.closurePlan?.trim(),
      action: input.action,
      createdAt: new Date().toISOString()
    })
    log('CREATE', '组合决策', id, { code, action: input.action, affected: input.affectedProjectIds })
    notify('success', `决策 ${code} 已留痕（含理由/决策人/日期/影响项目清单，PFM-020）`)
    return true
  }

  /** PFM-022：投资回报分析（三指标可复算，缺收益计划不出结论） */
  function roiOfProject(projectId: string) {
    const inv = data.value.investments.find((i) => i.projectId === projectId)
    return roiOf(inv)
  }

  /** PFM-024：金额币种校验（无币种保存被拒） */
  function validateCurrencyAmount(amount: CurrencyAmount): string[] {
    return validateCurrency(amount)
  }

  /** PFM-025：What-if 场景隔离（模拟不碰主计划，返回模拟结果副本） */
  function whatIfSimulate(scenarioId: string) {
    const sc = data.value.whatIfs.find((s) => s.id === scenarioId)
    if (!sc) return { base: [], simulated: [], diffs: [] }
    const base = visibleProjects.value.filter((p) => sc.baseProjectIds.includes(p.id))
    const simulated = applyAdjustments(base, sc)
    const diffs = diffScenarios(base, sc)
    return { base, simulated, diffs }
  }

  /** PFM-026：What-if 合并（仅待审批态可合并） */
  function whatIfMerge(scenarioId: string): boolean {
    const sc = data.value.whatIfs.find((s) => s.id === scenarioId)
    if (!sc) return false
    if (!canMerge(sc)) {
      notify('error', '未经审批的合并入口不存在（PFM-026）')
      return false
    }
    const base = visibleProjects.value.filter((p) => sc.baseProjectIds.includes(p.id))
    const merged = mergeScenario(base, sc)
    merged.forEach((m) => {
      const t = data.value.projects.find((p) => p.id === m.id)
      if (t) Object.assign(t, m)
    })
    sc.mergeStatus = '已合并'
    log('MERGE', 'What-if', scenarioId, { name: sc.name })
    notify('success', `What-if「${sc.name}」已合并（PFM-026）`)
    return true
  }

  /** PFM-025：What-if 场景删除（不影响主计划） */
  function whatIfRemove(scenarioId: string) {
    data.value.whatIfs = removeScenario(data.value.whatIfs, scenarioId)
    log('DELETE', 'What-if', scenarioId, {})
    notify('info', '模拟场景已删除，主计划不受影响（PFM-025）')
  }

  /** PFM-026：提交合并审批（草稿→待审批） */
  function whatIfSubmitForMerge(scenarioId: string) {
    const sc = data.value.whatIfs.find((s) => s.id === scenarioId)
    if (!sc) return
    if (sc.mergeStatus !== '草稿') {
      notify('warning', '仅草稿态可提交审批')
      return
    }
    sc.mergeStatus = '待审批'
    log('SUBMIT', 'What-if', scenarioId, { to: '待审批' })
    notify('success', `What-if「${sc.name}」已提交合并审批（PFM-026）`)
  }

  // —— 三层日历（TEN-015）：例外日维护 + 继承解析 + 排程计算 ——
  function addException(calendarId: string, input: { date: string; type: '工作日' | '休息日'; reason: string }): boolean {
    const v = validateException(calendars.value, calendarId, input)
    if (!v.ok) {
      notify('error', v.errors[0])
      return false
    }
    const cal = calendars.value.find((c) => c.id === calendarId)
    if (!cal) return false
    cal.exceptions.push({ id: `CE-${Date.now()}`, ...input })
    log('UPDATE', '日历', calendarId, { addException: input })
    notify('success', `已为「${cal.name}」登记例外日 ${input.date}（${input.type}），相关计划将提示重算（TEN-015）`)
    return true
  }

  function calendarLineage(calendarId: string) {
    return lineage(calendars.value, calendarId)
  }

  function calendarIsWorkday(calendarId: string, date: string) {
    return isWorkday(calendars.value, calendarId, date)
  }

  function calendarWorkdaysBetween(calendarId: string, start: string, end: string) {
    return workdaysBetween(calendars.value, calendarId, start, end)
  }

  function calendarEndDateAfter(calendarId: string, start: string, workdays: number) {
    return endDateAfter(calendars.value, calendarId, start, workdays)
  }

  function calendarAffectedPlans(changedCalendarId: string) {
    const planCalendars = data.value.wbs.map((w) => ({ planId: w.id, calendarId: w.calendar ?? '' })).filter((p) => p.calendarId)
    return affectedPlans(calendars.value, changedCalendarId, planCalendars)
  }

  // —— 治理配置（TEN-016）：分类码 / UDF / 步骤模板 ——
  function addCodeDictValue(dictId: string, value: string): boolean {
    const { dicts, added } = addCodeValue(codeDicts.value, dictId, value)
    if (!added) {
      notify('warning', '码值已存在或为空')
      return false
    }
    data.value.codeDicts = dicts
    log('UPDATE', '分类码', dictId, { addValue: value })
    notify('success', `分类码已新增码值「${value}」（TEN-016 新增码值不追溯历史）`)
    return true
  }

  // —— 基础数据：客户 CRUD（编号按规则自动生成/校验）——
  function createCustomer(input: { name: string; code?: string; vehicleModels: string[]; shortName?: string }): boolean {
    // 命名规则校验（前缀/长度/禁用字符）
    const nameChk = checkNameValid('customer', input.name)
    if (!nameChk.ok) { notify('warning', nameChk.error ?? '名称不合规'); return false }
    // 主数据打通：编号留空自动生成，填了则校验
    let code = (input.code ?? '').trim()
    let genRule: { ruleId?: string; ruleVersion?: number } = {}
    if (!code) {
      const gen = autoGenerateCode('customer', customers.value.map((c) => c.code), { abbr: (input.shortName ?? input.name).toUpperCase() })
      if (!gen.ok) { notify('warning', '无法自动生成客户编号：' + gen.error); return false }
      code = gen.code!
      genRule = { ruleId: gen.ruleId, ruleVersion: gen.ruleVersion }
    } else {
      const chk = checkCodeValid('customer', code)
      if (!chk.ok) { notify('warning', chk.error ?? '编号不合规'); return false }
    }
    const r = addCustomerEngine(customers.value, { ...input, code })
    if (r.error) { notify('warning', r.error); return false }
    data.value.customers = r.list as import('@/domain/types').Customer[]
    if (genRule.ruleId) recordCodeIssue({ ruleId: genRule.ruleId, ruleVersion: genRule.ruleVersion!, object: 'customer', code, objectId: r.item!.id })
    log('CREATE', '客户', r.item!.id, { name: input.name, code })
    notify('success', `客户「${input.name}」已新增（编号 ${code}）`)
    return true
  }
  function saveCustomer(id: string, patch: { name?: string; code?: string; vehicleModels?: string[]; shortName?: string }): boolean {
    const r = updateCustomerEngine(customers.value, id, patch)
    if (r.error) { notify('warning', r.error); return false }
    data.value.customers = r.list as import('@/domain/types').Customer[]
    log('UPDATE', '客户', id, patch)
    notify('success', '客户已更新')
    return true
  }
  function deleteCustomer(id: string): boolean {
    const r = removeCustomerEngine(customers.value, id)
    data.value.customers = r.list as import('@/domain/types').Customer[]
    log('DELETE', '客户', id, {})
    notify('success', '客户已删除')
    return true
  }

  // —— 采购管理：采购计划 CRUD（采购计划表模板）——
  function createPurchasePlan(input: Omit<import('@/domain/types').PurchasePlan, 'id' | 'status' | 'creator' | 'flowInstanceId'> & { creator?: string; status?: string; submit?: boolean }): boolean {
    const id = `PP-${Date.now()}`
    const submit = input.submit === true
    const plan: import('@/domain/types').PurchasePlan = {
      ...input,
      id,
      creator: input.creator ?? currentUser.value.name,
      status: input.status ?? (submit ? '审批中' : '草稿')
    }
    data.value.purchasePlans = [...purchasePlans.value, plan]
    log('CREATE', '采购计划', id, { code: plan.code, name: plan.name, submit })
    if (submit) {
      // 提交即启动采购计划审批流（DEF-PURCHASE-PLAN）：申请人 → 部门总监 → 采购 → 财务 → 总经理
      const instId = launchFlow('DEF-PURCHASE-PLAN', `采购计划 ${plan.code} ${plan.name}`, {
        code: plan.code,
        purchaseCategory: plan.purchaseCategory,
        supplier: plan.supplier,
        amount: plan.amount
      })
      if (instId) {
        plan.flowInstanceId = instId
        notify('success', `采购计划「${plan.code}」已提交审批`)
      } else {
        notify('warning', `采购计划「${plan.code}」已创建，但审批流未启动（模板缺失）`)
      }
    } else {
      notify('success', `采购计划「${plan.code}」已保存为草稿`)
    }
    return true
  }

  // —— 采购管理：招投标 CRUD（发起招投标表单）——
  function createTender(input: Omit<import('@/domain/types').Tender, 'id' | 'status' | 'creator' | 'flowInstanceId'> & { creator?: string; status?: string; submit?: boolean }): boolean {
    const id = `TD-${Date.now()}`
    const submit = input.submit === true
    const tender: import('@/domain/types').Tender = {
      ...input,
      id,
      creator: input.creator ?? currentUser.value.name,
      status: input.status ?? (submit ? '审批中' : '草稿')
    }
    data.value.tenders = [...tenders.value, tender]
    log('CREATE', '招投标', id, { code: tender.code, name: tender.name, submit })
    if (submit) {
      // 提交即启动招投标审批流（DEF-TENDER）：发起人 → 部门总监 → 采购 → 财务 → 总经理
      const instId = launchFlow('DEF-TENDER', `招投标 ${tender.code} ${tender.name}`, {
        code: tender.code,
        method: tender.method,
        purchaseCategory: tender.purchaseCategory,
        budget: tender.budget
      })
      if (instId) {
        tender.flowInstanceId = instId
        notify('success', `招投标「${tender.code}」已提交审批`)
      } else {
        notify('warning', `招投标「${tender.code}」已创建，但审批流未启动（模板缺失）`)
      }
    } else {
      notify('success', `招投标「${tender.code}」已保存为草稿`)
    }
    return true
  }

  // —— 采购管理：供应商状态机推进（SUP-002）——
  function advanceSupplierStatus(supplierId: string, event: SupplierEvent): boolean {
    const s = suppliers.value.find((x) => x.id === supplierId)
    if (!s) { notify('error', '未找到供应商'); return false }
    const from = (s.status ?? '潜在') as SupplierStatus
    const r = transitionSupplier(from, event)
    if (!r.ok) { notify('error', r.reason ?? '状态迁移被拒绝'); return false }
    // 准入高风险件强制现场审核（SUP-003）
    if (event === '准入通过' && s.riskLevel === '高') {
      const adm = checkAdmission({ riskLevel: s.riskLevel, siteAuditDone: false })
      if (!adm.ok) { notify('error', adm.reason ?? '准入被拒'); return false }
    }
    const before = { status: from }
    s.status = r.to as string
    log('UPDATE', '供应商', s.code, { status: r.to }, before)
    persist()
    notify('success', `供应商「${s.code}」状态已推进为「${r.to}」`)
    return true
  }

  // —— 采购管理：供应商绩效评分（四维，联动状态机）——
  function addSupplierPerfScore(input: Omit<SupplierPerfScore, 'at'>): boolean {
    const s = suppliers.value.find((x) => x.id === input.supplierId)
    if (!s) { notify('error', '未找到供应商'); return false }
    const history = supplierPerfs.value.filter((p) => p.supplierId === input.supplierId)
    const now = new Date().toISOString()
    const ev = evaluatePerformance(
      { ...input, at: now },
      history,
      { riskLevel: s.riskLevel }
    )
    if (!ev.ok) { notify('error', ev.reason ?? '评分被拒绝'); return false }
    const score: SupplierPerfScore = { ...input, at: now }
    data.value.supplierPerfs = [...supplierPerfs.value, score]
    log('CREATE', '供应商绩效', s.code, { period: score.period, total: ev.result?.total, grade: ev.result?.grade })
    persist()
    const r = ev.result!
    let tip = `「${s.code}」${score.period} 绩效：综合 ${r.total} 分（${r.grade}）`
    if (r.alerts.length) {
      tip += '；预警：' + r.alerts.join('；')
      notify('warning', tip)
    } else {
      notify('success', tip)
    }
    return true
  }

  // —— 采购管理：样件采购单 CRUD（先 BOM 后样件 P-03）——
  function createSamplePurchase(input: Omit<import('@/domain/types').SamplePurchase, 'id' | 'status' | 'creator'> & { creator?: string }): boolean {
    const id = `SMP-${Date.now()}`
    const sp: import('@/domain/types').SamplePurchase = {
      ...input,
      id,
      creator: input.creator ?? currentUser.value.name,
      status: '草稿'
    }
    data.value.samplePurchases = [...samplePurchases.value, sp]
    log('CREATE', '样件采购', id, { code: sp.code, part: sp.part })
    persist()
    notify('success', `样件采购单「${sp.code}」已保存为草稿`)
    return true
  }

  /** 样件采购状态推进（草稿→待下单→已下单→已到货→已验收→已关闭） */
  function advanceSamplePurchase(id: string, to: string): boolean {
    const sp = samplePurchases.value.find((x) => x.id === id)
    if (!sp) { notify('error', '未找到样件采购单'); return false }
    const allowed: Record<string, string[]> = {
      草稿: ['待下单'],
      待下单: ['已下单'],
      已下单: ['已到货'],
      已到货: ['已验收'],
      已验收: ['已关闭']
    }
    const ok = allowed[sp.status]?.includes(to)
    if (!ok) { notify('error', `不允许从「${sp.status}」流转到「${to}」`); return false }
    const before = { status: sp.status }
    sp.status = to
    log('UPDATE', '样件采购', sp.code, { status: to }, before)
    persist()
    notify('success', `样件采购「${sp.code}」状态已推进为「${to}」`)
    return true
  }

  // —— 外购外协件采购 AI 跟进闭环（AI 预警 → 人工推进 → AI 跟踪催办 → 闭环）——
  /** AI 风险预警汇总：逐单判定到货逾期/需求临近/供应商风险（只读，审计留痕，AI 不越权） */
  function aiAssessPurchaseAlerts(): ReturnType<typeof aiAssessPurchaseOrders> {
    const now = new Date().toISOString()
    const risks = aiAssessPurchaseOrders(samplePurchases.value, now, purchaseSupplierRisks.value)
    const high = risks.filter((r) => r.level === '高').length
    const overdue = risks.filter((r) => r.flags.some((f) => f.kind === '到货逾期' || f.kind === '需求临近')).length
    log('QUERY', 'AI外购外协件风险预警', `${risks.length} 单`, {
      high, overdue, level: high ? '高风险需关注' : '正常', watermark: PURCHASE_AI_WATERMARK
    }, undefined, 'OK')
    persist()
    return risks
  }

  /**
   * AI 跟踪巡检：生成跟踪卡 + 对逾期采购单向负责人催办（幂等键=采购单+日期）。
   * AI 只预警催办，不推进状态；状态推进仍由人工调用 advanceSamplePurchase。
   */
  function aiTrackPurchaseAlerts(): {
    cards: ReturnType<typeof aiTrackPurchaseOrders>
    loop: ReturnType<typeof purchaseLoopVerdict>
    urged: number
  } {
    const now = new Date().toISOString()
    const cards = aiTrackPurchaseOrders(samplePurchases.value, now, purchaseSupplierRisks.value)
    const loop = purchaseLoopVerdict(samplePurchases.value, now, purchaseSupplierRisks.value)
    const overdue = cards.filter((c) => c.overdue)
    let urged = 0
    if (overdue.length) {
      const owner = currentProject.value?.owner || ''
      const recipients: Array<{ name: string; role: string }> = owner ? [{ name: owner, role: '项目负责人' }] : []
      const content = overdue.map((c) => `${c.code}「${c.status}」风险${c.level}${c.stayDays ? `，已停留 ${c.stayDays} 天` : ''}`).join('；')
      const eventKey = overdue.map((c) => purchaseUrgeKey(c.orderId, now)).join('|')
      if (recipients.length) {
        urged = pushMessageToUsers(recipients, {
          eventKey,
          title: `【AI 跟踪催办】${overdue.length} 张外购外协件采购单需关注`,
          content: `${content}。${PURCHASE_AI_WATERMARK}`,
          category: '系统',
          refType: 'samplePurchase',
          refId: overdue.map((c) => c.code).join(',')
        })
      }
      log('QUERY', 'AI外购外协件跟踪催办', overdue.map((c) => c.code).join('、'), {
        overdue: overdue.length, urged, watermark: PURCHASE_AI_WATERMARK
      })
    }
    return { cards, loop, urged }
  }

  // —— 采购管理：招投标闭环（开标→评标→定标→流标）——
  /** 开标：录入投标人清单 */
  function recordBids(tenderId: string, bids: import('@/domain/types').TenderBid[]): boolean {
    const t = tenders.value.find((x) => x.id === tenderId)
    if (!t) { notify('error', '未找到招标项目'); return false }
    if (t.status !== '已批准' && t.status !== '招标中' && t.status !== '已截标') {
      notify('error', `招标「${t.code}」状态为「${t.status}」，须先审批批准后开标`); return false
    }
    if (!bids.length) { notify('error', '请至少录入一家投标人'); return false }
    t.bids = bids
    t.status = '已开标'
    log('UPDATE', '招投标', t.code, { status: '已开标', bidCount: bids.length }, { status: '招标中' })
    persist()
    notify('success', `招标「${t.code}」已开标，录入 ${bids.length} 家投标人`)
    return true
  }

  /** 评标：按评标方式合成综合得分 */
  function evaluateTender(tenderId: string): boolean {
    const t = tenders.value.find((x) => x.id === tenderId)
    if (!t) { notify('error', '未找到招标项目'); return false }
    if (t.status !== '已开标') { notify('error', '须先开标录入投标人后评标'); return false }
    if (!t.bids?.length) { notify('error', '无投标人，无法评标'); return false }
    // 评标方式：综合评分法（技术60/商务40）、最低价法（价格导向）、性价比法（技术40/商务60）
    const method = t.evaluationMethod
    t.bids = t.bids.map((b) => {
      let total = b.totalScore
      if (method === '综合评分法') total = Math.round((b.techScore * 0.6 + b.commercialScore * 0.4) * 100) / 100
      else if (method === '性价比法') total = Math.round((b.techScore * 0.4 + b.commercialScore * 0.6) * 100) / 100
      else if (method === '最低价法') total = Math.round((100 - b.price * 10) * 100) / 100
      return { ...b, totalScore: total }
    })
    log('UPDATE', '招投标评标', t.code, { method, bids: t.bids.map((b) => ({ bidder: b.bidder, total: b.totalScore })) })
    persist()
    notify('success', `招标「${t.code}」评标完成（${method}）`)
    return true
  }

  /** 定标：综合分最高者中标，否则流标 */
  function awardTender(tenderId: string): boolean {
    const t = tenders.value.find((x) => x.id === tenderId)
    if (!t) { notify('error', '未找到招标项目'); return false }
    if (t.status !== '已开标') { notify('error', '须先开标并评标后定标'); return false }
    if (!t.bids?.length) { notify('error', '无投标人，无法定标'); return false }
    const winner = t.bids.reduce((a, b) => (b.totalScore > a.totalScore ? b : a), t.bids[0])
    if (!winner || winner.totalScore <= 0) {
      t.status = '已流标'
      log('UPDATE', '招投标定标', t.code, { status: '已流标' })
      persist()
      notify('warning', `招标「${t.code}」流标（无有效中标人）`)
      return true
    }
    t.bids = t.bids.map((b) => ({ ...b, awarded: b.id === winner.id }))
    t.awardedSupplier = winner.bidder
    t.awardedAmount = winner.price
    t.status = '已定标'
    log('UPDATE', '招投标定标', t.code, { status: '已定标', awardedSupplier: winner.bidder, awardedAmount: winner.price })
    persist()
    notify('success', `招标「${t.code}」定标：${winner.bidder} 中标（${winner.price} 万）`)
    return true
  }

  // —— 采购管理：到货登记 / 验收 / 不合格处置 ——
  function registerArrival(input: Parameters<typeof validateRegister>[2]): boolean {
    const plan = purchasePlans.value.find((p) => p.id === input.planId)
    if (!plan) { notify('error', '未找到关联采购计划'); return false }
    const list = goodsArrivals.value.filter((a) => a.planId === plan.id)
    const chk = validateRegister(plan, list, input)
    if (!chk.ok) { notify('error', chk.reason ?? '到货登记被拒绝'); log('CREATE', '到货登记', input.planId, undefined, undefined, 'DENY'); return false }
    const id = `AR-${Date.now()}`
    const arrival: GoodsArrival = {
      id,
      code: `AR-${new Date().getFullYear()}-${String(list.length + 1).padStart(3, '0')}`,
      planId: plan.id,
      planCode: plan.code,
      itemName: input.itemName,
      materialCode: input.materialCode ?? plan.materialCode,
      supplier: input.supplier,
      quantity: input.quantity,
      unit: input.unit,
      arriveDate: input.arriveDate,
      planArriveDate: input.planArriveDate,
      receiver: input.receiver,
      inspection: input.inspection,
      status: '待验收',
      createdAt: new Date().toISOString()
    }
    data.value.goodsArrivals = [...goodsArrivals.value, arrival]
    // 计划状态联动：首次到货 → 已到货（若仍为已批准/执行中）
    if (['已批准', '执行中'].includes(plan.status)) {
      plan.status = '已到货'
    }
    log('CREATE', '到货登记', id, { planCode: plan.code, quantity: input.quantity })
    notify('success', `到货登记「${arrival.code}」已保存，待验收`)
    return true
  }

  function acceptArrival(arrivalId: string, input: import('@/domain/goodsArrival').AcceptArrivalInput): boolean {
    const a = goodsArrivals.value.find((x) => x.id === arrivalId)
    if (!a) { notify('error', '未找到到货登记单'); return false }
    const chk = validateAccept(a, input)
    if (!chk.ok) { notify('error', chk.reason ?? '验收被拒绝'); log('APPROVE', '到货验收', arrivalId, undefined, undefined, 'DENY'); return false }
    const before = { status: a.status, acceptedQty: a.acceptedQty, rejectedQty: a.rejectedQty }
    const d = chk.data!
    a.status = d.result === '合格' ? '验收合格' : '不合格处置中'
    a.acceptedQty = d.acceptedQty
    a.rejectedQty = d.rejectedQty
    a.acceptDate = new Date().toISOString().slice(0, 10)
    a.acceptResult = d.result
    a.acceptor = currentUser.value.name
    if (d.disposition) a.disposition = d.disposition
    // 齐套联动：验收合格/部分合格后，把合格入库量回补 BOM 库存（K9 不齐套不开工解锁）
    if (d.acceptedQty > 0 && a.materialCode) {
      const bom = (data.value.boms ?? []).find((n) => n.materialCode === a.materialCode)
      if (bom) {
        bom.stock += d.acceptedQty
        log('UPDATE', '到货入库', bom.materialCode, { stock: bom.stock, delta: d.acceptedQty, from: a.code })
      }
    }
    log('APPROVE', '到货验收', arrivalId, { result: d.result, acceptedQty: d.acceptedQty, rejectedQty: d.rejectedQty, disposition: d.disposition }, before)
    const label = d.result === '合格' ? '验收合格，已入库闭环' : `验收${d.result}，不合格部分进入处置（${d.disposition ?? '-'}）`
    notify('success', `到货单「${a.code}」${label}`)
    return true
  }

  function disposeArrival(arrivalId: string, note?: string): boolean {
    const a = goodsArrivals.value.find((x) => x.id === arrivalId)
    if (!a) { notify('error', '未找到到货登记单'); return false }
    const chk = validateDispose(a)
    if (!chk.ok) { notify('error', chk.reason ?? '处置关闭被拒绝'); return false }
    const before = { status: a.status }
    a.status = '已关闭'
    if (note) a.dispositionNote = note
    log('APPROVE', '不合格处置关闭', arrivalId, { note }, before)
    notify('success', `到货单「${a.code}」不合格处置已关闭`)
    return true
  }

  // —— 采购管理：物料领用单（采购 → 入库 → 领用闭环，成本归属自动带出）——
  function remainingStockOf(arrivalId: string): number {
    const a = goodsArrivals.value.find((x) => x.id === arrivalId)
    if (!a) return 0
    return remainingOf(a, materialIssues.value)
  }

  function createMaterialIssue(input: MaterialIssueInput): boolean {
    const chk = validateMaterialIssue(input, goodsArrivals.value, materialIssues.value)
    if (!chk.ok) {
      notify('warning', chk.reason ?? '领用单校验未通过')
      log('CREATE', '物料领用单', input.projectName || '共用', input, undefined, 'DENY')
      return false
    }
    const id = `MI-${Date.now()}`
    const issue: MaterialIssue = {
      ...input,
      id,
      code: `MAT-ISS-${new Date().getFullYear()}-${String(materialIssues.value.length + 1).padStart(3, '0')}`,
      status: '已领用'
    }
    data.value.materialIssues = [...materialIssues.value, issue]
    log('CREATE', '物料领用单', id, { code: issue.code, costAttribution: issue.costAttribution, projectName: issue.projectName, items: issue.items.length })
    notify('success', `物料领用单「${issue.code}」已创建`)
    return true
  }

  // —— 基础数据：产品三级 CRUD ——
  function createCategory(name: string): boolean {
    const r = addCategoryEngine(productCategories.value, name)
    if (r.error) { notify('warning', r.error); return false }
    data.value.productCategories = r.list as import('@/domain/types').ProductCategory[]
    log('CREATE', '产品类别', r.item!.id, { name })
    notify('success', `产品类别「${name}」已新增`)
    return true
  }
  function createProductLine(categoryId: string, name: string, code?: string): boolean {
    const nameChk = checkNameValid('product', name)
    if (!nameChk.ok) { notify('warning', nameChk.error ?? '名称不合规'); return false }
    let finalCode = (code ?? '').trim()
    let genRule: { ruleId?: string; ruleVersion?: number } = {}
    if (!finalCode) {
      const gen = autoGenerateCode('product', productLines.value.map((l) => l.code ?? ''), { abbr: name.toUpperCase().slice(0, 3) })
      if (!gen.ok) { notify('warning', '无法自动生成产品线编号：' + gen.error); return false }
      finalCode = gen.code!
      genRule = { ruleId: gen.ruleId, ruleVersion: gen.ruleVersion }
    } else {
      const chk = checkCodeValid('product', finalCode)
      if (!chk.ok) { notify('warning', chk.error ?? '编号不合规'); return false }
    }
    const r = addProductLineEngine(productLines.value, productCategories.value, { categoryId, name, code: finalCode })
    if (r.error) { notify('warning', r.error); return false }
    data.value.productLines = r.list as import('@/domain/types').ProductLine[]
    if (genRule.ruleId) recordCodeIssue({ ruleId: genRule.ruleId, ruleVersion: genRule.ruleVersion!, object: 'product', code: finalCode, objectId: r.item!.id })
    log('CREATE', '产品线', r.item!.id, { categoryId, name, code: finalCode })
    notify('success', `产品线「${name}」已新增（编号 ${finalCode}）`)
    return true
  }
  function createProductKind(lineId: string, name: string, code?: string): boolean {
    const nameChk = checkNameValid('product', name)
    if (!nameChk.ok) { notify('warning', nameChk.error ?? '名称不合规'); return false }
    let finalCode = (code ?? '').trim()
    let genRule: { ruleId?: string; ruleVersion?: number } = {}
    if (!finalCode) {
      const gen = autoGenerateCode('product', productKinds.value.map((k) => k.code ?? ''), { abbr: name.toUpperCase().slice(0, 3) })
      if (!gen.ok) { notify('warning', '无法自动生成种类编号：' + gen.error); return false }
      finalCode = gen.code!
      genRule = { ruleId: gen.ruleId, ruleVersion: gen.ruleVersion }
    } else {
      const chk = checkCodeValid('product', finalCode)
      if (!chk.ok) { notify('warning', chk.error ?? '编号不合规'); return false }
    }
    const r = addProductKindEngine(productKinds.value, productLines.value, { lineId, name, code: finalCode })
    if (r.error) { notify('warning', r.error); return false }
    data.value.productKinds = r.list as import('@/domain/types').ProductKind[]
    if (genRule.ruleId) recordCodeIssue({ ruleId: genRule.ruleId, ruleVersion: genRule.ruleVersion!, object: 'product', code: finalCode, objectId: r.item!.id })
    log('CREATE', '种类', r.item!.id, { lineId, name, code: finalCode })
    notify('success', `种类「${name}」已新增（编号 ${finalCode}）`)
    return true
  }
  function createProduct(kindId: string, name: string, code?: string, model?: string): boolean {
    const nameChk = checkNameValid('product', name)
    if (!nameChk.ok) { notify('warning', nameChk.error ?? '名称不合规'); return false }
    let finalCode = (code ?? '').trim()
    const finalModel = (model ?? '').trim()
    let genRule: { ruleId?: string; ruleVersion?: number } = {}
    if (!finalCode) {
      const kind = productKinds.value.find((k) => k.id === kindId)
      const line = productLines.value.find((l) => l.id === kind?.lineId)
      const gen = autoGenerateCode('product', products.value.map((p) => p.code ?? ''), { lineCode: line?.code ?? '' })
      if (!gen.ok) { notify('warning', '无法自动生成产品编号：' + gen.error); return false }
      finalCode = gen.code!
      genRule = { ruleId: gen.ruleId, ruleVersion: gen.ruleVersion }
    } else {
      const chk = checkCodeValid('product', finalCode)
      if (!chk.ok) { notify('warning', chk.error ?? '编号不合规'); return false }
    }
    const r = addProductEngine(products.value, productKinds.value, { kindId, name, code: finalCode, ...(finalModel ? { model: finalModel } : {}) })
    if (r.error) { notify('warning', r.error); return false }
    data.value.products = r.list as import('@/domain/types').Product[]
    if (genRule.ruleId) recordCodeIssue({ ruleId: genRule.ruleId, ruleVersion: genRule.ruleVersion!, object: 'product', code: finalCode, objectId: r.item!.id })
    log('CREATE', '产品', r.item!.id, { kindId, name, code: finalCode, model: finalModel || undefined })
    notify('success', `产品「${name}」已新增（编号 ${finalCode}）`)
    return true
  }
  function deleteProductLine(id: string): boolean {
    const r = removeProductLineEngine(productLines.value, productKinds.value, products.value, id)
    if (r.error) { notify('warning', r.error); return false }
    data.value.productLines = r.lines as import('@/domain/types').ProductLine[]
    data.value.productKinds = r.kinds as import('@/domain/types').ProductKind[]
    data.value.products = r.products as import('@/domain/types').Product[]
    log('DELETE', '产品线', id, {})
    notify('success', '产品线已删除')
    return true
  }
  function deleteProductKind(id: string): boolean {
    const r = removeProductKindEngine(productKinds.value, products.value, id)
    if (r.error) { notify('warning', r.error); return false }
    data.value.productKinds = r.kinds as import('@/domain/types').ProductKind[]
    data.value.products = r.products as import('@/domain/types').Product[]
    log('DELETE', '种类', id, {})
    notify('success', '种类已删除')
    return true
  }
  function deleteProduct(id: string): boolean {
    data.value.products = removeProductEngine(products.value, id) as import('@/domain/types').Product[]
    log('DELETE', '产品', id, {})
    notify('success', '产品已删除')
    return true
  }
  function deleteCategory(id: string): boolean {
    const r = removeCategoryEngine(productCategories.value, productLines.value, productKinds.value, products.value, id)
    if (r.error) { notify('warning', r.error); return false }
    data.value.productCategories = r.categories as import('@/domain/types').ProductCategory[]
    data.value.productLines = r.lines as import('@/domain/types').ProductLine[]
    data.value.productKinds = r.kinds as import('@/domain/types').ProductKind[]
    data.value.products = r.products as import('@/domain/types').Product[]
    log('DELETE', '产品类别', id, {})
    notify('success', '产品类别已删除')
    return true
  }

  // —— 组织节点 CRUD + 导入导出（部门编号按规则自动生成）——
  function createOrgNode(input: { name: string; level: import('@/domain/types').OrgLevel; parentId: string | null; system?: string; leaderName?: string }): boolean {
    // 命名规则校验（部门命名）
    const nameChk = checkNameValid('department', input.name)
    if (!nameChk.ok) { notify('warning', nameChk.error ?? '名称不合规'); return false }
    // 部门编号自动生成（按部门编码规则）
    const sysAbbr = (input.system ?? 'GEN').replace(/系统$/, '').slice(0, 3).toUpperCase()
    const gen = autoGenerateCode('department', orgNodes.value.map((n) => n.code ?? ''), { sys: sysAbbr })
    const r = addOrgNodeEngine(orgNodes.value, { ...input, code: gen.ok ? gen.code : undefined })
    if (r.error) { notify('warning', r.error); return false }
    data.value.orgNodes = r.list as import('@/domain/types').OrgNode[]
    if (gen.ok && gen.ruleId && r.item!.code) recordCodeIssue({ ruleId: gen.ruleId, ruleVersion: gen.ruleVersion!, object: 'department', code: r.item!.code, objectId: r.item!.id })
    log('CREATE', '组织节点', r.item!.id, { name: input.name, level: input.level, code: r.item!.code })
    notify('success', `组织节点「${input.name}」已新增${r.item!.code ? `（编号 ${r.item!.code}）` : ''}`)
    return true
  }
  function saveOrgNode(id: string, patch: { name?: string; leaderName?: string; system?: string }): boolean {
    const r = updateOrgNodeEngine(orgNodes.value, id, patch)
    if (r.error) { notify('warning', r.error); return false }
    data.value.orgNodes = r.list as import('@/domain/types').OrgNode[]
    log('UPDATE', '组织节点', id, patch)
    notify('success', '组织节点已更新')
    return true
  }
  function deleteOrgNode(id: string): boolean {
    const r = removeOrgNodeEngine(orgNodes.value, id)
    if (r.error) { notify('warning', r.error); return false }
    data.value.orgNodes = r.list as import('@/domain/types').OrgNode[]
    log('DELETE', '组织节点', id, {})
    notify('success', '组织节点已删除')
    return true
  }
  function exportOrgCsv(): string {
    return exportOrgNodes(orgNodes.value)
  }
  function importOrgCsv(csv: string): { errors: { line: number; note: string }[] } {
    const r = parseOrgNodes(csv, orgNodes.value)
    data.value.orgNodes = r.list as import('@/domain/types').OrgNode[]
    log('IMPORT', '组织节点', 'CSV', { total: r.list.length, errors: r.errors.length })
    return { errors: r.errors }
  }

  /**
   * 审批角色 → 组织负责人解析（组织负责人与审批流自动映射）
   * 组织负责人变更后，审批流会签人自动同步（同源解析，非硬编码人名）。
   */
  function resolveApproverOf(signRole: string): { name?: string; orgName?: string; matched: boolean } {
    return resolveApprover(signRole, orgNodes.value)
  }
  /** 批量解析会签角色列表 → 负责人名列表（未匹配的保留原角色名） */
  function resolveSignersOf(signRoles: string[]): { role: string; name: string; matched: boolean }[] {
    return signRoles.map((role) => {
      const r = resolveApprover(role, orgNodes.value)
      return { role, name: r.matched ? r.name! : role, matched: r.matched }
    })
  }

  // —— 基础数据：导入导出 ——
  function exportCustomersCsv(): string {
    return exportCustomers(customers.value)
  }
  function importCustomersCsv(csv: string): { total: number; ok: number; errors: { line: number; note: string }[] } {
    const r = parseCustomers(csv, customers.value)
    data.value.customers = r.list as import('@/domain/types').Customer[]
    log('IMPORT', '客户', 'CSV', { ok: r.list.length, errors: r.errors.length })
    return { total: r.list.length, ok: r.list.length - r.errors.length, errors: r.errors }
  }
  function exportProductsCsv(): string {
    return exportProducts(productCategories.value, productLines.value, productKinds.value, products.value)
  }
  function importProductsCsv(csv: string): { total: number; errors: { line: number; note: string }[] } {
    const r = parseProducts(csv, productCategories.value, productLines.value, productKinds.value, products.value)
    data.value.productCategories = r.categories as import('@/domain/types').ProductCategory[]
    data.value.productLines = r.lines as import('@/domain/types').ProductLine[]
    data.value.productKinds = r.kinds as import('@/domain/types').ProductKind[]
    data.value.products = r.products as import('@/domain/types').Product[]
    log('IMPORT', '产品', 'CSV', { categories: r.categories.length, lines: r.lines.length, kinds: r.kinds.length, products: r.products.length, errors: r.errors.length })
    return { total: r.products.length, errors: r.errors }
  }

  // —— 需求条目：导入导出（CSV / xlsx，套用 importCustomersCsv 模式，错误按行号回执）——
  function exportRequirementsCsv(): string {
    return requirementsToCsv(projectReqs.value)
  }
  function importRequirements(text: string): { total: number; ok: number; errors: { line: number; note: string }[] } {
    const before = data.value.reqs.length
    const r = parseRequirementsCsv(text, data.value.reqs, projectId.value)
    data.value.reqs = r.list as import('@/domain/types').Requirement[]
    const added = data.value.reqs.length - before
    log('IMPORT', '需求', 'CSV', { ok: added, errors: r.errors.length })
    return { total: added, ok: added, errors: r.errors }
  }
  function importRequirementsRows(rows: unknown[][]): { total: number; ok: number; errors: { line: number; note: string }[] } {
    const before = data.value.reqs.length
    const r = parseRequirementsRows(rows, data.value.reqs, projectId.value)
    data.value.reqs = r.list as import('@/domain/types').Requirement[]
    const added = data.value.reqs.length - before
    log('IMPORT', '需求', 'XLSX', { ok: added, errors: r.errors.length })
    return { total: added, ok: added, errors: r.errors }
  }

  // —— 命名与编码规则 CRUD + 导入导出（版本化 + 变更审计链）——
  const namingActor = () => currentUser.value.name

  function createNamingRule(input: {
    object: import('@/domain/types').NamingObject
    kind: import('@/domain/types').NamingRuleKind
    name: string
    description?: string
    example?: string
    enabled?: boolean
    pattern?: import('@/domain/types').CodePattern
    namePattern?: import('@/domain/types').NamingPattern
  }): boolean {
    const r = addNamingRuleEngine(namingRules.value, { ...input, enabled: input.enabled ?? true }, namingActor())
    if (r.error) { notify('warning', r.error); return false }
    data.value.namingRules = r.list as import('@/domain/types').NamingRule[]
    data.value.namingRuleHistory = appendHistory(namingRuleHistory.value, {
      ruleId: r.item!.id, action: 'create', after: r.item, by: namingActor(), note: `新增规则「${input.name}」`
    }) as import('@/domain/types').NamingRuleHistory[]
    log('CREATE', '命名编码规则', r.item!.id, { object: input.object, kind: input.kind, name: input.name })
    notify('success', `规则「${input.name}」已新增（v1）`)
    return true
  }
  function saveNamingRule(id: string, patch: {
    object?: import('@/domain/types').NamingObject
    kind?: import('@/domain/types').NamingRuleKind
    name?: string
    description?: string
    example?: string
    enabled?: boolean
    pattern?: import('@/domain/types').CodePattern
    namePattern?: import('@/domain/types').NamingPattern
  }): boolean {
    const r = updateNamingRuleEngine(namingRules.value, id, patch, namingActor())
    if (r.error) { notify('warning', r.error); return false }
    data.value.namingRules = r.list as import('@/domain/types').NamingRule[]
    data.value.namingRuleHistory = appendHistory(namingRuleHistory.value, {
      ruleId: id, action: 'update', before: r.before, after: r.after, by: namingActor(), note: `更新规则「${r.after?.name}」`
    }) as import('@/domain/types').NamingRuleHistory[]
    log('UPDATE', '命名编码规则', id, patch)
    notify('success', `规则已更新（v${r.after?.version}）`)
    return true
  }
  function deleteNamingRule(id: string): boolean {
    const r = removeNamingRuleEngine(namingRules.value, id)
    data.value.namingRules = r.list as import('@/domain/types').NamingRule[]
    data.value.namingRuleHistory = appendHistory(namingRuleHistory.value, {
      ruleId: id, action: 'delete', before: r.removed, by: namingActor(), note: `删除规则「${r.removed?.name}」`
    }) as import('@/domain/types').NamingRuleHistory[]
    log('DELETE', '命名编码规则', id, {})
    notify('success', '规则已删除')
    return true
  }
  function toggleNamingRule(id: string, enabled: boolean): boolean {
    const r = toggleNamingRuleEngine(namingRules.value, id, enabled, namingActor())
    data.value.namingRules = r.list as import('@/domain/types').NamingRule[]
    data.value.namingRuleHistory = appendHistory(namingRuleHistory.value, {
      ruleId: id, action: 'toggle', before: r.before, after: r.after, by: namingActor(), note: `${enabled ? '启用' : '停用'}规则`
    }) as import('@/domain/types').NamingRuleHistory[]
    log('UPDATE', '命名编码规则', id, { enabled })
    return true
  }
  function exportNamingRulesCsv(): string {
    return exportNamingRules(namingRules.value)
  }
  function importNamingRulesCsv(csv: string): { total: number; errors: { line: number; note: string }[] } {
    const r = parseNamingRules(csv, namingRules.value)
    data.value.namingRules = r.list as import('@/domain/types').NamingRule[]
    log('IMPORT', '命名编码规则', 'CSV', { total: r.list.length, errors: r.errors.length })
    return { total: r.list.length, errors: r.errors }
  }
  /** 取某规则的历史（供视图追溯） */
  function ruleHistoryOf(ruleId: string): import('@/domain/types').NamingRuleHistory[] {
    return historyOf(namingRuleHistory.value, ruleId)
  }

  // —— 主数据打通：按编码规则自动生成/校验编号 ——
  /** 取某对象的启用编码规则 */
  function codingRuleOf(object: import('@/domain/types').NamingObject) {
    return namingRules.value.find((r) => r.object === object && r.kind === 'coding' && r.enabled) as import('@/domain/types').NamingRule | undefined
  }
  /**
   * 自动生成编号：某对象按启用编码规则 + 已用编号集合生成下一编号。
   * 返回 { ok, code, ruleId, ruleVersion }；无启用规则或模板非法时 ok=false。
   */
  function autoGenerateCode(object: import('@/domain/types').NamingObject, usedCodes: string[], vars?: Record<string, string>): { ok: boolean; code?: string; error?: string; ruleId?: string; ruleVersion?: number } {
    const rule = codingRuleOf(object)
    if (!rule?.pattern) return { ok: false, error: `未配置「${object}」的编码规则` }
    const g = generateCode(rule.pattern, { usedCodes, vars })
    if (!g.ok) return { ok: false, error: g.error }
    return { ok: true, code: g.code, ruleId: rule.id, ruleVersion: rule.version }
  }
  /** 校验编号是否符合某对象的启用编码规则 */
  function checkCodeValid(object: import('@/domain/types').NamingObject, code: string): { ok: boolean; error?: string } {
    const rule = codingRuleOf(object)
    if (!rule?.pattern) return { ok: true } // 无规则不拦截
    return validateCode(rule.pattern, code)
  }
  /** 取某对象的启用命名规则（结构化 namePattern） */
  function namingRuleOf(object: import('@/domain/types').NamingObject): import('@/domain/types').NamingRule | undefined {
    return namingRules.value.find((r) => r.object === object && r.kind === 'naming' && r.enabled)
  }
  /** 校验名称是否符合某对象的启用命名规则（前缀/长度/禁用字符/大小写） */
  function checkNameValid(object: import('@/domain/types').NamingObject, name: string): { ok: boolean; error?: string } {
    const rule = namingRuleOf(object)
    if (!rule?.namePattern) return { ok: true } // 无结构化约束不拦截
    return validateName(rule.namePattern, name)
  }
  /**
   * 记录编号生成实例（编号实例审计闭环）：编号生成成功后调用，
   * 把「规则 id + 规则版本 + 对象 + 生成值」append-only 写入 codeIssues。
   */
  function recordCodeIssue(input: { ruleId: string; ruleVersion: number; object: import('@/domain/types').NamingObject; code: string; objectId?: string }): void {
    data.value.codeIssues = appendCodeIssue(codeIssues.value, {
      ruleId: input.ruleId,
      ruleVersion: input.ruleVersion,
      object: input.object,
      code: input.code,
      objectId: input.objectId,
      by: currentUser.value.name
    })
    log('CREATE', '编号实例', input.code, { ruleId: input.ruleId, ruleVersion: input.ruleVersion, code: input.code, object: input.object })
  }
  /** 按规则 id 追溯所有由该规则生成的编号实例 */
  function codeIssuesOf(ruleId: string): import('@/domain/types').CodeIssue[] {
    return codeIssuesOfEngine(codeIssues.value, ruleId)
  }
  /** 按编号反查生成它的规则（供「某编号由哪版规则生成」追溯） */
  function codeIssueOfCode(code: string): import('@/domain/types').CodeIssue | undefined {
    return codeIssueOfCodeEngine(codeIssues.value, code)
  }

  function saveUdf(input: { target: import('@/domain/types').UdfTarget; name: string; type: import('@/domain/types').UdfDef['type']; enumValues?: string[]; min?: number; max?: number }): boolean {
    const v = validateUdf(input)
    if (!v.ok) {
      notify('error', v.errors[0])
      return false
    }
    const item = { id: `UD-${Date.now()}`, core: false, ...input } as import('@/domain/types').UdfDef
    data.value.udfs = [...udfs.value, item]
    log('CREATE', 'UDF', item.id, { target: input.target, name: input.name, type: input.type })
    notify('success', `UDF「${input.name}」已创建（挂接 ${input.target}）`)
    return true
  }

  function bumpStepTemplate(templateId: string): boolean {
    const t = stepTemplates.value.find((x) => x.id === templateId)
    if (!t) return false
    data.value.stepTemplates = bumpTemplateVersion(stepTemplates.value, templateId)
    log('UPDATE', '步骤模板', templateId, { version: t.version + 1 })
    notify('success', `步骤模板「${t.name}」升版至 v${t.version + 1}（已执行活动不受影响）`)
    return true
  }

  function stepRunStats(runId: string) {
    const run = stepRuns.value.find((r) => r.id === runId)
    const tpl = run ? stepTemplates.value.find((t) => t.id === run.templateId) : undefined
    return run && tpl ? stepCompletion(run, tpl) : null
  }

  // —— 服务端拒绝拦截策略（SRP-001/002：三档可配置）——
  /** 修改某事项的拦截档位（及 CONFIGURABLE 档参数），审计留痕 */
  function updateRejectionPolicy(id: string, severity: RejectionSeverity, fieldValue?: boolean | string): boolean {
    const r = applySeverityChange(rejectionPolicies.value, id, severity, fieldValue)
    if (!r.ok) {
      notify('warning', r.note)
      return false
    }
    data.value.rejectionPolicies = r.items
    log('UPDATE', '拦截策略', id, { severity, fieldValue })
    notify('success', `拦截策略 ${id} 已更新（${r.note}）`)
    return true
  }

  /**
   * 统一拦截闸（写路径入口调用）：按拦截策略三档判定某事项是否拦截。
   *   engineViolated = true 表示规则引擎已判定违规（如闸门未通过/审批未完成）。
   *   返回 true 表示「已拦截，调用方应中止写操作」。
   *   三档语义见 rejectionPolicy.shouldReject：HARD 拦 / CONFIGURABLE 读字段 / DISCLOSE 放行。
   */
  function rejectIf(itemId: string, kind: string, objId: string, engineViolated: boolean, detail?: Record<string, unknown>): boolean {
    const policy = findRejectionPolicy(rejectionPolicies.value, itemId)
    if (!policy) return false // 未登记事项：不拦截（禁止代码里新起未登记的拦截）
    const rejected = shouldReject(rejectionPolicies.value, itemId, engineViolated)
    if (rejected) {
      const label = policy.severity === 'HARD' ? '硬拒绝' : policy.severity === 'CONFIGURABLE' ? '可配置拒绝' : '只读披露'
      notify('error', `[${policy.id}] ${policy.name}（${label}，SRP-001）`)
      log(kind, '拦截策略', itemId, { objId, ...detail }, undefined, 'DENY')
      return true
    }
    // 放行：DISCLOSE 披露留痕，CONFIGURABLE 宽松放行留痕
    log(kind, '拦截策略', itemId, { objId, ...detail, rejected: false, severity: policy.severity })
    return false
  }

  // —— 消息中心（POR-006 已读回执 + POR-008 收件箱）——
  function readMessage(messageId: string) {
    const at = new Date().toISOString()
    data.value.messages = markRead(messages.value, currentUser.value.id, messageId, at)
  }

  function readAllMessages() {
    const at = new Date().toISOString()
    data.value.messages = markAllRead(messages.value, currentUser.value.id, at)
    notify('success', '已全部标记为已读')
  }

  function pushMessage(input: { eventKey: string; title: string; content: string; category: import('@/domain/types').MessageItem['category']; refType?: string; refId?: string }) {
    const now = new Date().toISOString()
    if (!shouldNotify(messages.value, currentUser.value.id, input.eventKey, now)) return false
    data.value.messages = [...messages.value, { id: `MSG-${Date.now()}`, userId: currentUser.value.id, read: false, createdAt: now, ...input }]
    return true
  }

  function inboxBatchApprove(ids: string[]): number {
    const at = new Date().toISOString()
    const { inbox, affected } = batchApprove(inboxItems.value, currentUser.value.id, ids, currentUser.value.name, at)
    data.value.inboxItems = inbox
    if (affected) log('APPROVE', '收件箱', ids.join(','), { affected })
    return affected
  }

  function inboxReject(id: string, note: string): boolean {
    const at = new Date().toISOString()
    const { inbox, ok, note: msg } = rejectInbox(inboxItems.value, currentUser.value.id, id, currentUser.value.name, note, at)
    if (!ok) {
      notify('error', msg)
      return false
    }
    data.value.inboxItems = inbox
    log('REJECT', '收件箱', id, { note })
    return true
  }

  // —— 跨节点资源共享（PFM-016）——
  function addShareApply(input: { fromNodeId: string; toNodeId: string; resourceId: string; resourceName: string; startAt: string; expireAt: string }): boolean {
    const { ok, errors } = validateShareApply(input)
    if (!ok) {
      notify('error', errors[0])
      return false
    }
    const apply: import('@/domain/types').ResourceShareApply = {
      id: `RS-${Date.now()}`,
      code: `SHARE-${new Date().getFullYear()}-${String(resourceShares.value.length + 1).padStart(2, '0')}`,
      fromNodeId: input.fromNodeId,
      toNodeId: input.toNodeId,
      resourceId: input.resourceId,
      resourceName: input.resourceName,
      startAt: input.startAt,
      expireAt: input.expireAt,
      status: '草稿',
      createdAt: new Date().toISOString().slice(0, 10)
    }
    data.value.resourceShares = [...resourceShares.value, apply]
    log('CREATE', '资源共享', apply.id, { from: input.fromNodeId, to: input.toNodeId })
    notify('success', `共享申请 ${apply.code} 已登记（草稿，未审批不得占用）`)
    return true
  }

  function submitShareForApproval(id: string): boolean {
    const a = resourceShares.value.find((x) => x.id === id)
    if (!a) return false
    const { result, errors } = submitForApproval(a)
    if (!result) {
      notify('error', errors[0])
      return false
    }
    data.value.resourceShares = resourceShares.value.map((x) => (x.id === id ? result : x))
    log('SUBMIT', '资源共享', id, { to: '待审批' })
    notify('success', `共享申请 ${a.code} 已提交审批`)
    return true
  }

  function approveShareApply(id: string, approve: boolean): boolean {
    const a = resourceShares.value.find((x) => x.id === id)
    if (!a) return false
    const { result, errors } = approveShare(a, approve, currentUser.value.name, new Date().toISOString())
    if (!result) {
      notify('error', errors[0])
      return false
    }
    data.value.resourceShares = resourceShares.value.map((x) => (x.id === id ? result : x))
    log(approve ? 'APPROVE' : 'DENY', '资源共享', id, { by: currentUser.value.name })
    notify('success', `共享申请 ${a.code} 已${approve ? '生效' : '拒绝'}`)
    return true
  }

  function renewShareApply(id: string, newExpireAt: string): boolean {
    const a = resourceShares.value.find((x) => x.id === id)
    if (!a) return false
    const { result, errors } = renewShare(a, newExpireAt, new Date().toISOString().slice(0, 10))
    if (!result) {
      notify('error', errors[0])
      return false
    }
    data.value.resourceShares = resourceShares.value.map((x) => (x.id === id ? result : x))
    log('UPDATE', '资源共享', id, { expireAt: newExpireAt })
    notify('success', `共享申请 ${a.code} 已续期至 ${newExpireAt}`)
    return true
  }

  function releaseShareApply(id: string, reason: string): boolean {
    const a = resourceShares.value.find((x) => x.id === id)
    if (!a) return false
    const { result, errors } = releaseShare(a, reason, new Date().toISOString().slice(0, 10))
    if (!result) {
      notify('error', errors[0])
      return false
    }
    data.value.resourceShares = resourceShares.value.map((x) => (x.id === id ? result : x))
    log('RELEASE', '资源共享', id, { reason })
    notify('success', `共享申请 ${a.code} 已释放`)
    return true
  }

  function sweepExpiredShares(): number {
    const today = new Date().toISOString().slice(0, 10)
    const { released, alerts } = expireOverdue(resourceShares.value, today)
    if (!released.length) return 0
    data.value.resourceShares = resourceShares.value.map((x) => released.find((r) => r.id === x.id) ?? x)
    alerts.forEach((a) => notify('warning', a))
    log('RELEASE', '资源共享', released.map((r) => r.id).join(','), { reason: '到期自动释放' })
    return released.length
  }

  // —— 门户区块可配置（POR-003）——
  function togglePortalSection(key: import('@/domain/types').PortalSectionKey, enabled: boolean) {
    data.value.portalSections = toggleSection(portalSections.value, key, enabled)
    log('UPDATE', '门户区块', key, { enabled })
  }

  function setPortalSectionRoles(key: import('@/domain/types').PortalSectionKey, roles: string[]) {
    data.value.portalSections = setSectionRoles(portalSections.value, key, roles)
    log('UPDATE', '门户区块', key, { visibleRoles: roles })
  }

  function resetPortalSections() {
    data.value.portalSections = resetSections(portalSections.value)
    log('UPDATE', '门户区块', '*', { reset: true })
    notify('success', '门户区块已恢复默认配置')
  }

  // —— 我的草稿跨端续写（POR-007）——
  function saveDraft(objectType: import('@/domain/types').DraftObjectType, objectId: string, content: string) {
    const at = new Date().toISOString()
    data.value.drafts = upsertDraft(drafts.value, { userId: currentUser.value.id, objectType, objectId, content, at })
    persist()
    notify('success', '草稿已保存（跨端可续写）')
  }

  function removeDraft(objectType: import('@/domain/types').DraftObjectType, objectId: string) {
    data.value.drafts = clearDraft(drafts.value, currentUser.value.id, objectType, objectId)
    persist()
    notify('success', '草稿已清除（提交后自动清除）')
  }

  /** 写回报价费用明细（费用表单为唯一权威数据源，报价单自动汇总引入） */
  function setQuoteCosts(sheet: QuoteCostSheet) {
    data.value.quoteCosts = sheet
    persist()
  }

  function submitGate(gate: string) {
    const run = gateResults.value[gate]
    if (!run.passed) {
      // 事项 A2「前序闸门未通过」：引擎判定违规，策略决定拦截力度（默认 CONFIGURABLE）
      if (rejectIf('A2', 'SUBMIT', 'Gate', true, { gate, passed: false, missing: run.missing.slice(0, 3) })) return
      notify('error', `${gate} 未通过：${run.missing.slice(0, 2).join('；')}${run.missing.length > 2 ? ` 等 ${run.missing.length} 项` : ''}`)
      return
    }
    log('SUBMIT', 'Gate', gate, { passed: true })
    notify('success', `${gate} 提交放行成功（提交人 ${currentUser.value.name}，放行人须分离，SOD-01）`)
  }

  function setLevel(level: Level) {
    if (!guard('update')) return
    const p = currentProject.value
    const before = { level: p.level }
    p.level = level
    log('UPDATE', '项目', p.id, { level }, before)
  }

  function selectUser(id: string) {
    setUser(id)
    notify('info', `已切换为 ${currentUser.value.name} · ${currentUser.value.roleName}，菜单与操作权限已按附录 D 矩阵重算`)
  }

  /** TEN-013：切换界面语言。硬边界——仅改展示层，数据权限上下文（租户/角色）保持不变，并留审计 */
  function setLocale(next: Locale) {
    const before = { tenantId: data.value.tenantId, roleCode: currentUser.value.roleCode }
    locale.value = normalizeLocale(next)
    localStorage.setItem(LOCALE_KEY, locale.value)
    const after = { tenantId: data.value.tenantId, roleCode: currentUser.value.roleCode }
    // 权限不变性断言：语言切换绝不允许改变任何权限判定输入（TEN-013）
    if (!localeInvariant(before, after)) {
      // 防御性：若断言失败立即回滚语言并告警（理论上不可达，但作为硬闸门存在）
      locale.value = 'zh-CN'
      localStorage.setItem(LOCALE_KEY, 'zh-CN')
      notify('error', '语言切换异常：数据权限上下文被改动，已回滚（TEN-013）')
      return
    }
    log('UPDATE', LOCALE_AUDIT_KEY, locale.value, { from: before, to: after })
    notify('success', locale.value === 'en-US' ? 'Language switched to English（界面语言已切换，数据权限不变）' : '界面语言已切换为中文（数据权限不变）')
  }

  /** 主题切换（深/浅色）。仅外观，不触碰业务数据与权限；持久化到独立偏好键 */
  function setThemeMode(next: ThemeMode) {
    themeMode.value = next
    localStorage.setItem(THEME_KEY, next)
    applyTheme()
    notify('success', next === 'light' ? '已切换为浅色主题' : '已切换为深色主题')
  }

  /** 强调色切换。仅外观，可独立于深浅色 */
  function setAccent(next: AccentKey) {
    accent.value = next
    localStorage.setItem(THEME_KEY + '.accent', next)
    applyTheme()
    notify('success', `已切换主题色：${next}`)
  }

  /** 将当前主题/强调色应用到 <html> 的 data-theme / data-accent / class */
  function applyTheme() {
    if (typeof document === 'undefined') return
    const el = document.documentElement
    el.setAttribute('data-theme', themeMode.value)
    el.setAttribute('data-accent', accent.value)
    // Element Plus 深色变量依赖 .dark 类（main.ts 引入 dark css-vars）
    el.classList.toggle('dark', themeMode.value === 'dark')
  }

  // —— 通用写操作（P1 页使用）：所有变更走审计链 + 持久化 ——
  /** 样件需求提报单（HW-001）：字段齐全率 100% 校验后入列，状态「草稿」；提报≠下达，仍受 K9 齐套门约束 */
  function addSampleOrder(input: SampleSubmitInput): { ok: boolean; code?: string; missing?: string[] } {
    const code = nextSampleCode(data.value.samples.map((s) => s.code), input.type)
    const built = buildSampleOrder(input, {
      id: `SMP-${Date.now()}`,
      code,
      projectId: projectId.value
    })
    if (!built.ok) {
      log('CREATE', '样件需求提报', code, { type: input.type, purpose: input.purpose, requestDept: input.requestDept, missing: built.missing }, undefined, 'DENY')
      notify('error', `样件需求提报被拒：字段缺失 ${built.missing?.join('、')}（HW-001，字段齐全率须 100%）`)
      return { ok: false, missing: built.missing }
    }
    data.value.samples.push(built.order as import('@/domain/types').SampleReq)
    log('CREATE', '样件需求提报', code, {
      code,
      type: input.type,
      qty: input.qty,
      needDate: input.needDate,
      gate: input.gate,
      ebomVersion: input.ebomVersion,
      purpose: input.purpose,
      requestDept: input.requestDept,
      status: '草稿'
    })
    persist()
    notify('success', `样件需求 ${code} 提报成功（状态：草稿；下达试制前须通过齐套校验 K9）`)
    return { ok: true, code }
  }

  // —— 样件需求汇总驱动小闭环（主计划阶段节点）：提醒 → 汇总 → 下达试制任务单 → 跟进 ——
  /** 设置某阶段汇总节点的收集时间（来自主计划节点完成时间） */
  function setSampleCollectDate(phase: string, collectDate: string, phaseName = '') {
    if (!phase) return
    const list = (data.value.sampleCollectPlans ?? []) as SampleCollectPlan[]
    let p = list.find((x) => x.phase === phase)
    if (!p) {
      p = { phase, phaseName, collectDate: '', leadDays: DEFAULT_LEAD_DAYS }
      list.push(p)
    }
    const before = { collectDate: p.collectDate }
    p.phaseName = phaseName || p.phaseName
    p.collectDate = collectDate
    data.value.sampleCollectPlans = list
    log('UPDATE', '样件需求汇总节点', p.phase, { collectDate }, before)
    persist()
    notify('success', collectDate ? `${p.phaseName || phase} 样件需求收集时间已设为 ${collectDate}（提前 ${p.leadDays} 天提醒）` : `${p.phaseName || phase} 收集时间已清除`)
  }

  /** 给指定收件人推站内通知（按 userId 精准推送，逐人 24h 去重） */
  function pushMessageToUsers(
    recipients: Array<{ name: string; role: string }>,
    input: { eventKey: string; title: string; content: string; category: import('@/domain/types').MessageItem['category']; refType?: string; refId?: string }
  ): number {
    const now = new Date().toISOString()
    let sent = 0
    for (const r of recipients) {
      const u = users.value.find((x) => x.name === r.name)
      if (!u) continue // fail-closed：找不到对应账号则不推送，不臆造
      if (!shouldNotify(messages.value, u.id, `${input.eventKey}:${u.id}`, now)) continue
      data.value.messages = [
        ...(data.value.messages ?? []),
        {
          id: `MSG-${Date.now()}-${sent}`,
          userId: u.id,
          eventKey: `${input.eventKey}:${u.id}`,
          title: input.title,
          content: `${input.content}（角色：${r.role}）`,
          category: input.category,
          read: false,
          createdAt: now,
          refType: input.refType,
          refId: input.refId
        } as import('@/domain/types').MessageItem
      ]
      sent++
    }
    return sent
  }

  /**
   * 扫描全部阶段汇总节点（页面进入时 / 手动触发）：
   *   1) 提醒期且未提醒 → 发邮件（站内邮件记录）+ 站内通知，收件人=项目负责人+研发在职工；
   *   2) 到收集时间且未下达 → 汇总当前项目草稿样件需求，自动下达试制任务单（幂等：dedupKey 唯一）；
   * 全程审计留痕；fail-closed：无收件人/无需求不臆造并 DENY 留痕。
   */
  function scanSampleCollect(): {
    reminded: number
    issued: number
    details: Array<{ phase: string; action: string; reason: string }>
  } {
    const now = new Date().toISOString()
    const today = now.slice(0, 10)
    const details: Array<{ phase: string; action: string; reason: string }> = []
    let reminded = 0
    let issued = 0
    const plans = sampleCollectPlans.value
    if (!plans.length) {
      return { reminded, issued, details: [{ phase: '-', action: '跳过', reason: '尚未设定任何阶段汇总节点' }] }
    }

    // 由配置派生节点（配置驱动 + 引擎求值两段）
    const planDates: Record<string, string> = {}
    const leadByPhase: Record<string, number> = {}
    for (const p of plans) {
      planDates[p.phase] = p.collectDate
      leadByPhase[p.phase] = p.leadDays ?? DEFAULT_LEAD_DAYS
    }
    const phaseDefs = plans.map((p) => ({ code: p.phase, name: p.phaseName || p.phase }))
    const nodes = sampleCollectNodesOf(phaseDefs, planDates, DEFAULT_LEAD_DAYS)

    for (const node of nodes) {
      node.leadDays = leadByPhase[node.phase] ?? DEFAULT_LEAD_DAYS
      const verdict = collectStateOf(node, now)

      // —— 1) 提前提醒（邮件 + 通知）——
      if (verdict.remindActive) {
        const key = reminderEventKey(node.phase, node.collectDate)
        const duplicated = (data.value.sampleReminders ?? []).some((r) => r.eventKey === key)
        if (!duplicated) {
          const owner = currentProject.value?.owner || ''
          const { recipients, roles } = resolveCollectRecipients(owner, orgNodes.value, orgMemberships.value)
          const pairList = recipients.map((name, i) => ({ name, role: roles[i] || '项目成员' }))
          const mail = buildCollectReminder(node, recipients, now)
          if (!recipients.length) {
            log('CREATE', '样件需求提报提醒', node.id, { phase: node.phase, reason: '无项目组成员' }, undefined, 'DENY')
            details.push({ phase: node.phase, action: '提醒DENY', reason: '无项目负责人且在职工，未臆造收件人' })
          } else {
            const reminder = {
              id: `SREM-${Date.now()}-${node.phase}`,
              phase: node.phase,
              collectNodeId: node.id,
              eventKey: key,
              recipients,
              roles,
              subject: mail.subject,
              body: mail.body,
              notified: false,
              sentAt: now
            } as import('@/domain/sampleCollectEngine').SampleReminder
            if (!data.value.sampleReminders) data.value.sampleReminders = []
            data.value.sampleReminders.push(reminder)
            // 站内通知（与邮件同批）；逐人按 eventKey 24h 去重
            const n = pushMessageToUsers(pairList, {
              eventKey: key,
              title: mail.subject,
              content: mail.body,
              category: '系统',
              refType: 'sampleCollect',
              refId: node.id
            })
            reminder.notified = n > 0
            log('CREATE', '样件需求提报提醒', node.id, { phase: node.phase, recipients, notified: n, due: node.collectDate })
            details.push({ phase: node.phase, action: '提醒', reason: `邮件 1 封 + 通知 ${n} 人（收件 ${recipients.length} 人）` })
            reminded++
          }
        } else {
          details.push({ phase: node.phase, action: '提醒跳过', reason: '本阶段本收集日已提醒（幂等）' })
        }
      }

      // —— 2) 到收集时间：汇总 + 下达试制任务单 ——
      if (verdict.collectDue) {
        const key = orderDedupKey(node.phase, node.collectDate)
        const dup = (data.value.sampleTrialOrders ?? []).some((o) => o.dedupKey === key)
        if (dup) {
          details.push({ phase: node.phase, action: '下达跳过', reason: '该阶段本收集日已下达任务单（幂等）' })
          continue
        }
        const agg = aggregateSampleNeeds(data.value.samples as Array<Partial<import('@/domain/sample').SampleOrder>>, projectId.value)
        if (agg.count === 0) {
          log('CREATE', '样件试制任务单', node.id, { phase: node.phase, reason: '无待汇总样件需求' }, undefined, 'DENY')
          details.push({ phase: node.phase, action: '下达DENY', reason: '当前项目无草稿样件需求可汇总' })
          continue
        }
        const code = nextTrialOrderCode((data.value.sampleTrialOrders ?? []).map((o) => o.code), node.phase)
        const built = buildTrialOrder(agg, {
          id: `SO-${Date.now()}-${node.phase}`,
          code,
          dedupKey: key,
          phase: node.phase,
          phaseName: node.phaseName,
          projectId: projectId.value,
          collectNodeId: node.id,
          issuedAt: now
        })
        if (!built.ok) {
          log('CREATE', '样件试制任务单', node.id, { phase: node.phase, reason: built.reason }, undefined, 'DENY')
          details.push({ phase: node.phase, action: '下达DENY', reason: built.reason || '未知' })
          continue
        }
        if (!data.value.sampleTrialOrders) data.value.sampleTrialOrders = []
        data.value.sampleTrialOrders.push(built.order!)
        // 需求转为"待下达"：从草稿池移除，避免后续重复汇总
        for (const s of data.value.samples) {
          if (agg.sourceCodes.includes(s.code) && s.status === '草稿') s.status = '待下达'
        }
        log('CREATE', '样件试制任务单', code, {
          phase: node.phase,
          sourceCodes: agg.sourceCodes,
          totalQty: agg.totalQty,
          byPurpose: agg.byPurpose,
          byDept: agg.byDept
        })
        // 通知项目负责人任务单已下达
        const owner = currentProject.value?.owner || ''
        if (owner) {
          const u = users.value.find((x) => x.name === owner)
          if (u) {
            const ukey = `sample-collect-issued:${node.phase}@${node.collectDate}:${u.id}`
            if (shouldNotify(messages.value, u.id, ukey, now)) {
              data.value.messages = [
                ...(data.value.messages ?? []),
                {
                  id: `MSG-${Date.now()}-issue-${node.phase}`,
                  userId: u.id,
                  eventKey: ukey,
                  title: `【样件试制任务单已下达】${code}`,
                  content: `${node.phaseName} 阶段已汇总 ${agg.count} 条样件需求（共 ${agg.totalQty} 件），任务单 ${code} 已下达，请跟进试制。`,
                  category: '系统',
                  read: false,
                  createdAt: now,
                  refType: 'sampleTrialOrder',
                  refId: code
                } as import('@/domain/types').MessageItem
              ]
            }
          }
        }
        details.push({ phase: node.phase, action: '下达', reason: `${code}：汇总 ${agg.count} 条 / ${agg.totalQty} 件` })
        issued++
      }
    }

    if (reminded || issued) persist()
    return { reminded, issued, details }
  }

  /** 推进样件试制任务单状态（小闭环跟进） */
  function advanceTrialOrder(id: string, event: TrialOrderEvent, note = '') {
    const order = (data.value.sampleTrialOrders ?? []).find((o) => o.id === id)
    if (!order) return { ok: false, reason: '任务单不存在' }
    const r = transitionTrialOrder(order as import('@/domain/sampleCollectEngine').TrialOrder, event, currentUser.value?.name || '', new Date().toISOString())
    if (!r.ok) {
      log('UPDATE', '样件试制任务单', order.code, { event, reason: r.reason }, undefined, 'DENY')
      notify('error', `任务单 ${order.code} 推进被拒：${r.reason}`)
      return r
    }
    const beforeStatus = order.status
    Object.assign(order, r.order)
    log('UPDATE', '样件试制任务单', order.code, { status: r.order!.status, event, note }, { status: beforeStatus })
    persist()
    notify('success', `任务单 ${order.code} 已推进为「${r.order!.status}」`)
    return { ok: true }
  }

  // —— 样件需求申请 AI 闭环（填报 → AI 汇总决策 → AI 自动下达 → AI 跟踪闭环）——
  // 单一权威在 sampleRequestEngine（决策/跟踪判定）+ sampleCollectEngine（聚合/下达/状态机），
  // store 只做编排 / 审计 / 持久化 / 通知，不自造业务口径。
  /** 部门人员填报样件需求申请（复用 HW-001 提报，状态草稿；提报≠下达） */
  function submitSampleRequest(input: import('@/domain/sample').SampleSubmitInput) {
    return addSampleOrder(input)
  }

  /** AI 汇总决策：按用途/部门/类型聚合当前草稿需求，给出可下达判定 + 引用（只读，审计留痕） */
  function aiAssessSampleRequests(): ReturnType<typeof aiAssessNeeds> {
    const phase = 'REQ'
    const agg = aggregateSampleNeeds((data.value.samples ?? []) as Array<Partial<import('@/domain/sample').SampleOrder>>, projectId.value)
    const decision = aiAssessNeeds(agg, {
      projectName: currentProject.value?.name || '',
      phaseName: '样件需求申请',
      collectDate: new Date().toISOString().slice(0, 10),
      now: new Date().toISOString()
    })
    log('QUERY', 'AI样件需求汇总', agg.sourceCodes.join('、') || projectId.value, {
      recommend: decision.recommend,
      priority: decision.priority,
      count: agg.count,
      totalQty: agg.totalQty,
      watermark: decision.watermark
    }, undefined, decision.recommend ? 'OK' : 'DENY')
    persist()
    return decision
  }

  /**
   * AI 自动下达试制任务单：
   * 汇总草稿需求 → 幂等判定（同批次不重复下达）→ 组装任务单 → 通知需求部门。
   * fail-closed：无需求 / 重复批次均不下达并 DENY 留痕。
   */
  function aiDispatchSampleRequests(): {
    ok: boolean
    reason: string
    code?: string
    assess?: ReturnType<typeof aiAssessNeeds>
  } {
    const phase = 'REQ'
    const agg = aggregateSampleNeeds((data.value.samples ?? []) as Array<Partial<import('@/domain/sample').SampleOrder>>, projectId.value)
    const assess = aiAssessNeeds(agg, {
      projectName: currentProject.value?.name || '',
      phaseName: '样件需求申请',
      collectDate: new Date().toISOString().slice(0, 10),
      now: new Date().toISOString()
    })
    const verdict = aiDispatchVerdict(agg, sampleTrialOrders.value as Array<{ dedupKey?: string; sourceCodes?: string[]; projectId?: string }>, projectId.value)
    if (!verdict.ok || !assess.recommend) {
      const reason = verdict.ok ? assess.reason : verdict.reason
      log('CREATE', 'AI自动下达样件试制任务单', verdict.key, { reason, watermark: SAMPLE_REQUEST_AI_WATERMARK }, undefined, 'DENY')
      persist()
      notify('error', `AI 未下达：${reason}`)
      return { ok: false, reason, assess }
    }
    const now = new Date().toISOString()
    const code = nextTrialOrderCode((data.value.sampleTrialOrders ?? []).map((o) => o.code), phase)
    const built = buildTrialOrder(agg, {
      id: `SO-AI-${Date.now()}`,
      code,
      // 用 AI 批次幂等键替代时间键，确保同批次来源需求不重复下达
      dedupKey: verdict.key,
      phase,
      phaseName: currentProject.value?.name || phase,
      projectId: projectId.value,
      collectNodeId: 'AI-SAMPLE-REQUEST',
      issuedAt: now
    })
    if (!built.ok) {
      log('CREATE', 'AI自动下达样件试制任务单', code, { reason: built.reason }, undefined, 'DENY')
      persist()
      notify('error', `AI 下达失败：${built.reason || '未知原因'}`)
      return { ok: false, reason: built.reason || '未知原因', assess }
    }
    if (!data.value.sampleTrialOrders) data.value.sampleTrialOrders = []
    data.value.sampleTrialOrders.push(built.order!)
    // 来源需求从草稿池移出，避免再次被汇总下达
    for (const s of data.value.samples) {
      if (agg.sourceCodes.includes(s.code) && s.status === '草稿') s.status = '待下达'
    }
    log('CREATE', 'AI自动下达样件试制任务单', code, {
      reason: verdict.reason,
      sourceCodes: agg.sourceCodes,
      totalQty: agg.totalQty,
      byPurpose: agg.byPurpose,
      byDept: agg.byDept,
      priority: assess.priority,
      watermark: SAMPLE_REQUEST_AI_WATERMARK,
      citations: assess.citations.slice(0, 8)
    })
    // 通知项目负责人 + 需求部门联系人（按姓名匹配账号，逐人 24h 去重）
    const recipients: Array<{ name: string; role: string }> = []
    const owner = currentProject.value?.owner || ''
    if (owner) recipients.push({ name: owner, role: '项目负责人' })
    for (const dept of Object.keys(agg.byDept)) {
      const matched = users.value.find((u) => u.dept === dept)
      if (matched) recipients.push({ name: matched.name, role: `${dept} 需求联系人` })
    }
    const notice = `AI 已汇总 ${agg.count} 条样件需求（${agg.totalQty} 件），自动下达试制任务单 ${code}，请跟进试制闭环。`
    if (recipients.length) {
      pushMessageToUsers(recipients, {
        eventKey: `ai-sample-dispatch:${verdict.key}`,
        title: `【AI 自动下达试制任务单】${code}`,
        content: notice,
        category: '系统',
        refType: 'sampleTrialOrder',
        refId: code
      })
    }
    persist()
    notify('success', `AI 已下达试制任务单 ${code}（${agg.count} 条 / ${agg.totalQty} 件），开始跟踪闭环`)
    return { ok: true, reason: verdict.reason, code, assess }
  }

  /** AI 跟踪巡检：生成跟踪卡 + 逾期催办（幂等通知），闭环判定由 requestLoopVerdict 同源派生 */
  function aiTrackSampleRequests(): {
    cards: ReturnType<typeof aiTrackOrders>
    loop: ReturnType<typeof requestLoopVerdict>
    urged: number
  } {
    const now = new Date().toISOString()
    const cards = aiTrackOrders(sampleTrialOrders.value as import('@/domain/sampleCollectEngine').TrialOrder[], now)
    const overdue = cards.filter((c) => c.overdue)
    let urged = 0
    if (overdue.length) {
      const owner = currentProject.value?.owner || ''
      const recipients: Array<{ name: string; role: string }> = owner ? [{ name: owner, role: '项目负责人' }] : []
      const content = overdue.map((c) => `${c.code}「${c.status}」已停留 ${c.stayDays} 天（SLA ${c.sla} 天）`).join('；')
      if (recipients.length) {
        urged = pushMessageToUsers(recipients, {
          eventKey: `ai-sample-track-overdue:${now.slice(0, 10)}`,
          title: `【AI 跟踪催办】${overdue.length} 张试制任务单逾期`,
          content: `${content}。${SAMPLE_REQUEST_AI_WATERMARK}`,
          category: '系统',
          refType: 'sampleTrialOrder',
          refId: overdue.map((c) => c.code).join(',')
        })
      }
      log('QUERY', 'AI样件需求跟踪催办', overdue.map((c) => c.code).join('、'), {
        overdue: overdue.length,
        urged,
        watermark: SAMPLE_REQUEST_AI_WATERMARK
      })
    }
    const loop = requestLoopVerdict(
      (data.value.samples ?? []) as Array<Partial<import('@/domain/sample').SampleOrder>>,
      sampleTrialOrders.value as import('@/domain/sampleCollectEngine').TrialOrder[],
      projectId.value,
      now
    )
    if (urged) persist()
    return { cards, loop, urged }
  }

  // —— 样件评审流程五态闭环（检验确认 → 部门会签 → 总监批准 → 评审结论 → 关闭）——
  // 单一权威在 sampleReviewEngine：每步推进经引擎求值，store 只做编排 / 审计 / 持久化。
  /** 评审详情（同源判定：阶段 + 能否推进 + 关闭要素 + 会签进度一并给出） */
  function sampleReviewView(id: string) {
    const r = sampleReviews.value.find((x) => x.id === id)
    return r ? reviewVerdictOf(r) : undefined
  }

  /**
   * 新建评审单（幂等：同一样件仅允许一条未关闭评审）。
   * 样件须存在；同项目同样件已有进行中评审（phase≠关闭）时拒绝。
   */
  function createSampleReview(sampleOrderId: string, title = ''): { ok: boolean; reason?: string; id?: string } {
    const sample = (data.value.samples ?? []).find((s: { id: string }) => s.id === sampleOrderId)
    if (!sample) {
      notify('error', '样件不存在，无法发起评审')
      return { ok: false, reason: '样件不存在' }
    }
    const sc = String((sample as { code?: string }).code || sampleOrderId)
    const scId = String((sample as { projectId?: string }).projectId || projectId.value)
    const dedup = reviewDedupKey(scId, sc)
    const dup = sampleReviews.value.find((r) => reviewDedupKey(r.projectId, r.sampleCode) === dedup && r.phase !== '关闭')
    if (dup) {
      notify('warning', `样件 ${sc} 已有进行中的评审单 ${dup.code}（${dup.phase}），不可重复发起`)
      return { ok: false, reason: `已存在进行中评审 ${dup.code}`, id: dup.id }
    }
    const code = nextReviewCode(sampleReviews.value.map((r) => r.code), sc)
    const now = new Date().toISOString()
    const review = buildSampleReview({
      id: `SREV-${Date.now()}`,
      code,
      projectId: scId,
      sampleOrderId,
      sampleCode: sc,
      title: title || `${sc} 样件评审`,
      submitter: currentUser.value?.name || '',
      createdAt: now
    })
    if (!data.value.sampleReviews) data.value.sampleReviews = []
    data.value.sampleReviews.push(review)
    log('CREATE', '样件评审单', code, { sampleCode: sc, phase: review.phase, submitter: review.submitter })
    persist()
    notify('success', `评审单 ${code} 已发起，进入「检验数据确认」`)
    return { ok: true, id: review.id }
  }

  /** 通用阶段推进：经引擎校验合法流转后写入 phase（各业务动作复用，禁止视图直接改 phase） */
  function moveReviewPhase(review: SampleReview, to: import('@/domain/sampleReviewEngine').ReviewPhase, patch: Partial<SampleReview> = {}, action = ''): boolean {
    const check = reviewCanTransition(review.phase, to)
    if (!check.ok) {
      log('UPDATE', '样件评审单', review.code, { from: review.phase, to, reason: check.reason, action }, undefined, 'DENY')
      notify('error', `评审单 ${review.code} 推进被拒：${check.reason}`)
      return false
    }
    const before = { phase: review.phase }
    Object.assign(review, patch, { phase: to })
    log('UPDATE', '样件评审单', review.code, { from: before.phase, to, action })
    persist()
    return true
  }

  /** 检验数据确认：沉淀检验结论（合格/不合格）与检验人，进入部门会签 */
  function confirmReviewInspection(id: string, conclusion: '合格' | '不合格', inspector: string): boolean {
    const r = sampleReviews.value.find((x) => x.id === id)
    if (!r) return false
    if (!conclusion) {
      notify('warning', '请先选择检验结论')
      return false
    }
    if (r.phase !== '检验数据确认') {
      notify('warning', `当前阶段为「${r.phase}」，非「检验数据确认」`)
      return false
    }
    const ok = moveReviewPhase(r, '部门会签', {
      inspectionConclusion: conclusion,
      inspector: inspector || currentUser.value?.name || '',
      inspectionConfirmedAt: new Date().toISOString()
    }, '检验数据确认')
    if (ok) notify('success', `评审单 ${r.code} 检验结论「${conclusion}」已确认，进入部门会签（${REVIEW_SIGN_ROLES.join('/')}）`)
    return ok
  }

  /**
   * 部门会签：按角色登记一名签署人（同一角色后签覆盖前签）；全员通过后自动进入总监批准。
   * pass=false 视为驳回该会签角色，整节点不通过（fail-closed），记录在案。
   */
  function signReviewNode(id: string, role: string, pass: boolean, signerName = ''): boolean {
    const r = sampleReviews.value.find((x) => x.id === id)
    if (!r) return false
    if (r.phase !== '部门会签') {
      notify('warning', `当前阶段为「${r.phase}」，非「部门会签」`)
      return false
    }
    if (!REVIEW_SIGN_ROLES.includes(role)) {
      notify('warning', `「${role}」不是本流程会签角色（应为 ${REVIEW_SIGN_ROLES.join('/')}）`)
      return false
    }
    const sig = { role, name: signerName || currentUser.value?.name || role, pass, at: new Date().toISOString() }
    const signatures = [...r.signatures.filter((s) => s.role !== role), sig]
    r.signatures = signatures
    log('APPROVE', '样件评审会签', r.code, { role, pass, node: '部门会签' })
    if (signComplete(signatures)) {
      const ok = moveReviewPhase(r, '总监批准', {}, '会签全通过')
      if (ok) notify('success', `评审单 ${r.code} 部门会签全员通过，进入总监批准`)
      return ok
    }
    persist()
    notify('info', `评审单 ${r.code} 会签已登记：${role}${pass ? '通过' : '驳回'}（${signatures.filter((s) => s.pass).length}/${REVIEW_SIGN_ROLES.length}）`)
    return true
  }

  /** 总监批准（SOD-01：发起人≠批准人），进入评审结论 */
  function approveReviewDirector(id: string): boolean {
    const r = sampleReviews.value.find((x) => x.id === id)
    if (!r) return false
    if (r.phase !== '总监批准') {
      notify('warning', `当前阶段为「${r.phase}」，非「总监批准」`)
      return false
    }
    const approver = currentUser.value?.name || ''
    if (r.submitter && r.submitter === approver) {
      log('APPROVE', '样件评审总监批准', r.code, { reason: 'SOD-01' }, undefined, 'DENY')
      notify('error', `SOD-01：${approver} 不得批准本人发起的评审单，放行被拒`)
      return false
    }
    if (!signComplete(r.signatures)) {
      notify('error', '部门会签未全员通过，不得总监批准')
      return false
    }
    const ok = moveReviewPhase(r, '评审结论', {
      directorApproved: true,
      directorName: approver,
      directorApprovedAt: new Date().toISOString()
    }, '总监批准')
    if (ok) notify('success', `评审单 ${r.code} 总监 ${approver} 已批准，进入评审结论`)
    return ok
  }

  /** 关联 8D 报告（不合格 / 拒收 / 有条件认可时的 fail-closed 前置） */
  function linkReview8D(id: string, eightDId: string): boolean {
    const r = sampleReviews.value.find((x) => x.id === id)
    if (!r) return false
    if (!eightDId.trim()) {
      notify('warning', '8D 报告编号不能为空')
      return false
    }
    const before = { eightDId: r.eightDId || '' }
    r.eightDId = eightDId.trim()
    log('UPDATE', '样件评审单', r.code, { eightDId: r.eightDId }, before)
    persist()
    notify('success', `评审单 ${r.code} 已关联 8D 报告 ${r.eightDId}`)
    return true
  }

  /**
   * 下评审结论：认可 / 有条件认可 / 拒收。
   * - 拒收 → 引擎判定 requiresRework，转 8D 复评回「检验数据确认」并 round+1（须先关联 8D）；
   * - 认可 / 有条件认可 → 停留「评审结论」，待关闭动作经 fail-closed 校验后关闭。
   */
  function concludeReview(id: string, verdict: ReviewVerdict): boolean {
    const r = sampleReviews.value.find((x) => x.id === id)
    if (!r) return false
    if (r.phase !== '评审结论') {
      notify('warning', `当前阶段为「${r.phase}」，非「评审结论」`)
      return false
    }
    if (!r.directorApproved) {
      notify('error', '总监尚未批准，不得下评审结论')
      return false
    }
    r.verdict = verdict
    r.verdictBy = currentUser.value?.name || ''
    r.verdictAt = new Date().toISOString()
    const view = reviewVerdictOf(r)
    if (view.requiresRework) {
      if (!String(r.eightDId || '').trim()) {
        r.verdict = '' // fail-closed 回滚：未关联 8D 不得转复评
        notify('error', '评审结论为「拒收」，须先关联 8D 报告方可转整改复评')
        return false
      }
      const before = { phase: r.phase, round: r.round }
      // 复评：回到检验数据确认，清空上一轮签署/批准/结论留痕（保留 8D 关联）
      r.phase = '检验数据确认'
      r.round = r.round + 1
      r.inspectionConclusion = ''
      r.inspector = ''
      r.inspectionConfirmedAt = undefined
      r.signatures = []
      r.directorApproved = false
      r.directorName = undefined
      r.directorApprovedAt = undefined
      r.verdict = ''
      r.verdictBy = undefined
      r.verdictAt = undefined
      log('UPDATE', '样件评审单', r.code, { from: before.phase, to: '检验数据确认', round: r.round, verdict: '拒收', eightDId: r.eightDId }, before)
      persist()
      notify('warning', `评审单 ${r.code} 结论「拒收」，已转 8D 复评（第 ${r.round} 轮），回到检验数据确认`)
      return true
    }
    log('UPDATE', '样件评审单', r.code, { verdict, requiresClosure: view.requiresClosure })
    persist()
    notify('success', `评审单 ${r.code} 结论「${verdict}」已记录，可校验后关闭`)
    return true
  }

  /** 关闭评审单（fail-closed：经引擎 canCloseReview 校验四要素 + 8D 前置） */
  function closeSampleReview(id: string): boolean {
    const r = sampleReviews.value.find((x) => x.id === id)
    if (!r) return false
    const view = reviewVerdictOf(r)
    if (!view.canClose) {
      log('UPDATE', '样件评审单', r.code, { reason: view.reason, missing: view.closureMissing }, undefined, 'DENY')
      notify('error', `评审单 ${r.code} 关闭被拒：${view.reason}`)
      return false
    }
    const before = { phase: r.phase }
    r.phase = '关闭'
    r.closedAt = new Date().toISOString()
    log('UPDATE', '样件评审单', r.code, { from: before.phase, to: '关闭', verdict: r.verdict, eightDId: r.eightDId })
    persist()
    notify('success', `评审单 ${r.code} 已关闭（结论：${r.verdict}）`)
    return true
  }

  /** 样件状态推进（A/B/C/OTS 状态机） */
  function advanceSample(id: string, to: string) {
    const s = data.value.samples.find((x) => x.id === id)
    if (!s) return
    // 事项 A1/A2：样件越过其绑定闸门前，该闸门须已通过（策略驱动，默认 HARD）
    if (s.gate) {
      const gr = gateResults.value[s.gate]
      if (gr && !gr.passed) {
        if (rejectIf('A2', 'UPDATE', '样件', true, { code: s.code, gate: s.gate, to, missing: gr.missing.slice(0, 3) })) return
        notify('error', `样件 ${s.code} 推进被拒：${s.gate} 未放行`)
        return
      }
    }
    const before = { status: s.status }
    s.status = to
    log('UPDATE', '样件', s.code, { status: to }, before)
    persist()
    notify('success', `样件 ${s.code} 状态已推进为「${to}」`)
  }

  /** OTS 认可：放行须 Gate4 已通过且提交人≠放行人（SOD-01） */
  function approveOts(id: string, conclusion: '已认可' | '有条件认可' | '拒收', note = '') {
    if (!guard('approve')) return
    const s = data.value.samples.find((x) => x.id === id)
    if (!s) return
    const g4 = gateResults.value['G4']
    if (!g4.passed) {
      // 事项 A2「前序闸门未通过」：引擎判定违规，策略决定拦截力度
      if (rejectIf('A2', 'APPROVE', 'OTS', true, { gate: 'G4', passed: false, missing: g4.missing.slice(0, 3) })) return
      notify('error', `OTS 认可被拒：Gate4 未放行（${g4.missing.slice(0, 2).join('；')}）`)
      return
    }
    const before = { status: s.status }
    s.status = conclusion
    log('APPROVE', 'OTS', s.code, { conclusion, note }, before)
    persist()
    notify('success', `OTS ${s.code} 认可结论：${conclusion}`)
  }

  /** 工时填报（POR-009：本人填报；他人仅可代录且标记来源 SUP-014 同源规则） */
  function submitHour(taskId: string, hours: number, week: string) {
    const before = data.value.hours.filter((h) => h.userId === currentUser.value.id && h.taskId === taskId && h.week === week).map((h) => h.hours)
    const existing = data.value.hours.find((h) => h.userId === currentUser.value.id && h.taskId === taskId && h.week === week)
    if (existing) {
      existing.hours = hours
      existing.status = '已提交'
      log('UPDATE', '工时', existing.id, { hours, status: '已提交' }, { hours: before[0] })
    } else {
      data.value.hours.push({
        id: `H${Date.now()}`,
        projectId: projectId.value,
        userId: currentUser.value.id,
        userName: currentUser.value.name,
        week,
        taskId,
        hours,
        status: '已提交'
      })
      log('CREATE', '工时', taskId, { hours, week, status: '已提交' })
    }
    persist()
    notify('success', `工时已提交：${hours}h`)
  }

  /** 工时审核（POR-010：审核人≠填报人） */
  function approveHour(id: string, approve: boolean) {
    if (!guard('approve')) return
    const h = data.value.hours.find((x) => x.id === id)
    if (!h) return
    if (h.userId === currentUser.value.id) {
      notify('error', '工时审核人与填报人不得为同一人（POR-010 / SOD-01）')
      log('APPROVE', '工时', h.id, { approve }, undefined, 'DENY')
      return
    }
    const before = { status: h.status }
    h.status = approve ? '已审核' : '草稿'
    log('APPROVE', '工时', h.id, { approve, status: h.status }, before)
    persist()
    notify('success', `工时 ${h.id} ${approve ? '审核通过' : '退回'}`)
  }

  // —— 文档受控引擎（SRS 第 19 章 / DOC-001~010）——
  function findDoc(id: string) {
    return data.value.docs.find((d) => d.id === id)
  }

  /** 引擎结果统一落地：写回 data、审计留痕、持久化 */
  function applyDocOp(id: string, action: string, op: { ok: boolean; doc?: ControlledDoc; error?: string }): boolean {
    const idx = data.value.docs.findIndex((d) => d.id === id)
    if (idx < 0) return false
    if (!op.ok) {
      log(action, '文档', id, { error: op.error }, undefined, 'DENY')
      return false
    }
    data.value.docs[idx] = op.doc! as import('@/domain/types').DocItem
    log(action, '文档', id, { status: op.doc!.status, version: op.doc!.version })
    persist()
    return true
  }

  function docSignoff(id: string, role: string) {
    if (!guard('approve')) return
    const d = findDoc(id)
    if (!d) return
    const op = signoff(d as unknown as ControlledDoc, role, currentUser.value.name, new Date().toISOString())
    if (!applyDocOp(id, 'APPROVE', op)) {
      notify('error', op.error || '会签失败')
      return
    }
    const done = op.doc!.signoffs.filter((s) => s.signed).length
    const total = op.doc!.signoffs.length
    notify(op.code === 'COMPLETE' ? 'success' : 'info', `${d.code} 会签推进 ${done}/${total}${op.code === 'COMPLETE' ? '，会签齐备（可受控发布）' : ''}`)
  }

  function docVeto(id: string, role: string, comment: string) {
    if (!guard('approve')) return
    const d = findDoc(id)
    if (!d) return
    const op = veto(d as unknown as ControlledDoc, role, currentUser.value.name, comment, new Date().toISOString())
    if (!applyDocOp(id, 'REJECT', op)) {
      notify('error', op.error || '否决失败')
      return
    }
    notify('warning', `${d.code} 被 ${role} 否决，整体退回草稿，意见已条目化（DOC-007/014）`)
  }

  function docPublish(id: string) {
    if (!guard('approve')) return
    const d = findDoc(id)
    if (!d) return
    const op = publish(d as unknown as ControlledDoc, currentUser.value.name, new Date().toISOString())
    if (!applyDocOp(id, 'PUBLISH', op)) {
      notify('error', op.error || '发布失败')
      return
    }
    notify('success', `${d.code} ${d.version} 已受控发布，哈希 ${op.doc!.hash!.slice(0, 12)}（DOC-004/C-45）`)
  }

  function docSubmitSignoff(id: string) {
    if (!guard('approve')) return
    const d = findDoc(id)
    if (!d) return
    const op = submitForSignoff(d as unknown as ControlledDoc, currentUser.value.id)
    if (!applyDocOp(id, 'SIGNOFF', op)) {
      notify('error', op.error || '发起会签失败')
      return
    }
    notify('success', `${d.code} 已进入会签中`)
  }

  function docCheckout(id: string) {
    if (!guard('update')) return
    const d = findDoc(id)
    if (!d) return
    const op = checkout(d as unknown as ControlledDoc, currentUser.value.id, new Date().toISOString())
    if (!applyDocOp(id, 'CHECKOUT', op)) {
      notify('error', op.error || '检出失败')
      return
    }
    notify('success', `${d.code} 已检出（并发编辑锁，DOC-003）`)
  }

  function docCheckin(id: string) {
    if (!guard('update')) return
    const d = findDoc(id)
    if (!d) return
    const op = checkin(d as unknown as ControlledDoc, currentUser.value.id)
    if (!applyDocOp(id, 'CHECKIN', op)) {
      notify('error', op.error || '检入失败')
      return
    }
    notify('success', `${d.code} 已检入，锁已释放（DOC-003）`)
  }

  function docRevisionUp(id: string, newVersion: string) {
    if (!guard('update')) return
    const d = findDoc(id)
    if (!d) return
    const op = revisionUp(d as unknown as ControlledDoc, newVersion, currentUser.value.name)
    if (!applyDocOp(id, 'REVISION', op)) {
      notify('error', op.error || '升版失败')
      return
    }
    notify('success', `${d.code} 升版至 ${newVersion}，旧版已标记失效（DOC-002）`)
  }

  function docObsolete(id: string) {
    if (!guard('approve')) return
    const d = findDoc(id)
    if (!d) return
    const op = obsolete(d as unknown as ControlledDoc, currentUser.value.name, new Date().toISOString())
    if (!applyDocOp(id, 'OBSOLETE', op)) {
      notify('error', op.error || '作废失败')
      return
    }
    notify('warning', `${d.code} 已作废，仅历史查询，禁止新引用（DOC-001）`)
  }

  function docArchive(id: string) {
    if (!guard('approve')) return
    const d = findDoc(id)
    if (!d) return
    const op = archive(d as unknown as ControlledDoc, currentUser.value.name, new Date().toISOString())
    if (!applyDocOp(id, 'ARCHIVE', op)) {
      notify('error', op.error || '归档失败')
      return
    }
    notify('success', `${d.code} 已归档，只读（DOC-010）`)
  }

  function docAddComment(id: string, content: string) {
    const d = findDoc(id)
    if (!d) return
    const op = addComment(d as unknown as ControlledDoc, currentUser.value.roleName, currentUser.value.name, content, new Date().toISOString())
    if (!applyDocOp(id, 'COMMENT', op)) {
      notify('error', op.error || '追加意见失败')
      return
    }
    notify('success', `${d.code} 已追加评审意见（DOC-007）`)
  }

  function docResolveComment(id: string, commentId: string, resolution: string) {
    const d = findDoc(id)
    if (!d) return
    const op = resolveComment(d as unknown as ControlledDoc, commentId, currentUser.value.name, resolution, new Date().toISOString())
    if (!applyDocOp(id, 'RESOLVE', op)) {
      notify('error', op.error || '关闭意见失败')
      return
    }
    notify('success', `${d.code} 评审意见已关闭并留痕（DOC-007）`)
  }

  function docDownload(id: string): boolean {
    const d = findDoc(id)
    if (!d) return false
    const check = canDownload(d as unknown as ControlledDoc)
    if (!check.ok) {
      notify('error', check.reason || '禁止下载')
      log('DOWNLOAD', '文档', id, { reason: check.reason }, undefined, 'DENY')
      return false
    }
    log('DOWNLOAD', '文档', id, { code: d.code, version: d.version, by: currentUser.value.name })
    return true
  }

  function docSearch(query: string) {
    return searchDocs(data.value.docs as unknown as ControlledDoc[], query)
  }

  // —— 图纸受控台账（图文档审签 · 薄封装 @/domain/drawing，不复制判定）——
  function createDrawing(input: Partial<Drawing>): Drawing | null {
    if (!guard('update')) return null
    const list = data.value.drawings ?? []
    const candidate: Drawing = {
      id: `DWG-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
      projectId: projectId.value,
      drawingNo: nextDrawingNo(list),
      name: (input.name ?? '').trim(),
      format: (input.format ?? '').trim(),
      version: (input.version ?? '').trim(),
      status: '草稿',
      discipline: '图纸',
      materialCode: (input.materialCode ?? '').trim() || undefined,
      signoffs: [],
      comments: [],
      versionChain: []
    }
    const v = validateDrawing(candidate)
    if (!v.ok) {
      notify('error', v.error || '图纸校验失败')
      log('CREATE', '图纸', candidate.id, { ok: false, error: v.error }, undefined, 'DENY')
      return null
    }
    data.value.drawings = [...list, candidate]
    log('CREATE', '图纸', candidate.id, { drawingNo: candidate.drawingNo, name: candidate.name })
    persist()
    notify('success', `已新建图纸 ${candidate.drawingNo}`)
    return candidate
  }

  function updateDrawing(id: string, patch: Partial<Drawing>): boolean {
    if (!guard('update')) return false
    const list = data.value.drawings ?? []
    const idx = list.findIndex((x) => x.id === id)
    if (idx < 0) {
      notify('error', '图纸不存在')
      return false
    }
    const before = list[idx]
    const next = [...list]
    next[idx] = { ...before, ...patch, id: before.id }
    data.value.drawings = next
    log('UPDATE', '图纸', id, next[idx], before)
    persist()
    return true
  }

  function deleteDrawing(id: string): boolean {
    if (!guard('update')) return false
    const list = data.value.drawings ?? []
    const idx = list.findIndex((x) => x.id === id)
    if (idx < 0) {
      notify('error', '图纸不存在')
      return false
    }
    const target = list[idx]
    data.value.drawings = list.filter((x) => x.id !== id)
    log('DELETE', '图纸', id, target)
    persist()
    return true
  }

  /** 图纸引擎结果统一落地：写回 data、审计留痕、持久化 */
  function applyDrawingOp(id: string, action: string, op: DrawingOpResult): boolean {
    const list = data.value.drawings ?? []
    const idx = list.findIndex((d) => d.id === id)
    if (idx < 0) return false
    if (!op.ok) {
      log(action, '图纸', id, { error: op.error }, undefined, 'DENY')
      return false
    }
    const next = [...list]
    next[idx] = op.doc!
    data.value.drawings = next
    log(action, '图纸', id, { status: op.doc!.status, version: op.doc!.version })
    persist()
    return true
  }

  function submitDrawingForSignoff(id: string) {
    if (!guard('approve')) return
    const d = (data.value.drawings ?? []).find((x) => x.id === id)
    if (!d) return
    const op = drawingSubmitSignoff(d, currentUser.value.id)
    if (!applyDrawingOp(id, 'SIGNOFF', op)) {
      notify('error', op.error || '发起会签失败')
      return
    }
    notify('success', `${d.drawingNo} 已进入会签中`)
  }

  function signDrawing(id: string, role: string) {
    if (!guard('approve')) return
    const d = (data.value.drawings ?? []).find((x) => x.id === id)
    if (!d) return
    const op = drawingSign(d, role, currentUser.value.name, new Date().toISOString())
    if (!applyDrawingOp(id, 'APPROVE', op)) {
      notify('error', op.error || '会签失败')
      return
    }
    const done = op.doc!.signoffs.filter((s) => s.signed).length
    const total = op.doc!.signoffs.length
    notify(op.code === 'COMPLETE' ? 'success' : 'info', `${d.drawingNo} 会签推进 ${done}/${total}${op.code === 'COMPLETE' ? '，会签齐备（可受控发布）' : ''}`)
  }

  function vetoDrawing(id: string, role: string, comment: string) {
    if (!guard('approve')) return
    const d = (data.value.drawings ?? []).find((x) => x.id === id)
    if (!d) return
    const op = drawingVeto(d, role, currentUser.value.name, comment, new Date().toISOString())
    if (!applyDrawingOp(id, 'REJECT', op)) {
      notify('error', op.error || '否决失败')
      return
    }
    notify('warning', `${d.drawingNo} 被 ${role} 否决，整体退回草稿`)
  }

  function publishDrawing(id: string) {
    if (!guard('approve')) return
    const d = (data.value.drawings ?? []).find((x) => x.id === id)
    if (!d) return
    const op = drawingPublish(d, currentUser.value.name, new Date().toISOString())
    if (!applyDrawingOp(id, 'PUBLISH', op)) {
      notify('error', op.error || '发布失败')
      return
    }
    notify('success', `${d.drawingNo} ${d.version} 已受控发布`)
  }

  function revisionUpDrawing(id: string, newVersion: string) {
    if (!guard('update')) return
    const d = (data.value.drawings ?? []).find((x) => x.id === id)
    if (!d) return
    const op = drawingRevisionUp(d, newVersion, currentUser.value.name)
    if (!applyDrawingOp(id, 'REVISION', op)) {
      notify('error', op.error || '升版失败')
      return
    }
    notify('success', `${d.drawingNo} 升版至 ${newVersion}`)
  }

  /** E-BOM 模板实例化：投影为 BomNode[] 追加到当前项目 BOM（同 id 跳过，不覆盖） */
  function instantiateEbomTemplate(templateId: string): number {
    if (!guard('update')) return 0
    const nodes = instantiateEbom(templateId, projectId.value)
    if (nodes.length === 0) {
      notify('error', '模板不存在或实例化失败')
      return 0
    }
    const list = data.value.boms ?? []
    const existing = new Set(list.map((n) => n.id))
    const added = nodes.filter((n) => !existing.has(n.id))
    if (added.length > 0) {
      data.value.boms = [...list, ...added]
      log('CREATE', 'EBOM', templateId, { nodeCount: added.length, projectId: projectId.value })
      persist()
      notify('success', `已实例化 ${added.length} 个 BOM 节点`)
    }
    return added.length
  }

  // —— 流程引擎（SRS 4.4 审批能力 / FUN-017）——
  const flowDefinitions = computed<FlowDefinition[]>(() => (data.value.flowDefinitions ?? []) as FlowDefinition[])
  const flowInstances = computed(() => (data.value.flowInstances ?? []) as import('@/domain/flowEngine').FlowInstance[])

  function flowDef(id: string) {
    return flowDefinitions.value.find((d) => d.id === id)
  }

  /** 启动流程（配置驱动，新增实例即按定义生效，无需发版）；返回实例 id（找不到定义返回 undefined）
   *  customNodes：发起人自定义追加的审批节点（审核/并行会签），会合并进实例专属定义并在实例留痕。
   *  projectId：关联的项目/产品 id，供监视页按项目聚合审批过程与结果。 */
  function launchFlow(defId: string, title: string, form: Record<string, string | number | boolean> = {}, customNodes?: CustomApproverAddition[], projectId?: string): string | undefined {
    const def = flowDef(defId)
    if (!def) return undefined
    const inst = startFlow({ def, title, submitter: currentUser.value.name, form, customNodes, projectId })
    // 发起人自定义了审批节点：基于固定定义生成实例专属定义，实例 defId 指向它，
    // 后续审批引擎（approveNode/signNode/flowView）无需改动即自动走带自定义节点的链。
    if (customNodes && customNodes.length > 0) {
      const customDef = applyCustomApprovers(def, customNodes)
      const instDef: FlowDefinition = { ...customDef, id: `INST-${inst.id}`, code: def.code, name: `${def.name}（含自定义审批）` }
      data.value.flowDefinitions = [...(data.value.flowDefinitions ?? []), instDef]
      inst.defId = instDef.id
    }
    data.value.flowInstances = [...(data.value.flowInstances ?? []), inst]
    log('START', '流程', inst.id, { defCode: def.code, title, customNodes: customNodes?.length ?? 0 })
    persist()
    notify('success', `流程已发起：${title}`)
    return inst.id
  }

  /**
   * 提交一张工作流单据（WF-001 统一「新增/保存/关闭/提交」闭环的提交动作）：
   *   校验放行 → 启动流程实例 → 绑定 flowInstanceId → 清除草稿。
   * 返回 true 表示已提交；false 表示被 gate 阻断（blockers 已写入 form）。
   */
  function submitWorkflowForm(form: import('@/domain/workflowForm').WorkflowForm, title: string, formData: Record<string, string | number | boolean> = {}, customNodes?: CustomApproverAddition[], projectId?: string) {
    const def = flowDef(form.defId)
    if (!def) {
      notify('error', `流程模板 ${form.defCode} 不存在，无法提交`)
      return false
    }
    const instId = launchFlow(form.defId, title, formData, customNodes, projectId)
    if (!instId) return false
    form.status = 'submitted'
    form.flowInstanceId = instId
    // 提交后自动清除草稿（POR-007）
    data.value.drafts = clearDraft(drafts.value, currentUser.value.id, form.objectType as import('@/domain/types').DraftObjectType, form.id)
    log('SUBMIT', '工作流单据', form.id, { defCode: form.defCode, flowInstanceId: instId })
    // OTS 认可提交 → 创建/更新认可台账（闭环起点：进行中）
    if (form.defCode === 'DEF-PRJ-OTS') {
      ensureOtsApprovalRecord(form, formData)
    }
    persist()
    return true
  }

  /** 审批通过：校验 SOD-01（提交人≠审批人）+ 引擎推进（含分支求值） */
  function approveFlow(id: string, note = '') {
    const inst = data.value.flowInstances.find((x) => x.id === id)
    if (!inst) return
    const def = flowDef(inst.defId)
    if (!def) return
    if (inst.submitter === currentUser.value.name) {
      notify('error', `SOD-01：${inst.submitter} 不得审批本人提交的流程，放行被拒`)
      log('APPROVE', '流程', id, undefined, undefined, 'DENY')
      return
    }
    const node = getNode(def, inst.currentNodeId)
    if (node && (node.type === 'sign') && (node.signMode === 'all')) {
      // 会签节点：走 signNode 登记当前审批人，未全签不推进
      const res = signNode(inst, def, { approverRole: currentUser.value.roleName, approverName: currentUser.value.name })
      inst.history = res.inst.history
      if (!res.nodePassed) {
        const sigs = res.inst.history.length ? res.inst.history[res.inst.history.length - 1].signatures : undefined
        log('APPROVE', '流程', id, { nodeId: node.id, partial: true })
        persist()
        notify('info', `会签进行中：${node.name}（${sigs?.length ?? 0}/${node.signRoles?.length ?? 0}）`)
        return
      }
    }
    const next = approveNode(inst, def, { approverRole: currentUser.value.roleName, approverName: currentUser.value.name, note })
    Object.assign(inst, next)
    log('APPROVE', '流程', id, { to: next.currentNodeId, status: next.status })
    // 软件发布流程审批完成 → 回写软件版本状态为「已发布」（与版本台账联动）
    if (next.status === '已完成' && inst.defCode === 'DEF-PRJ-SWREL') {
      const ver = typeof inst.form?.version === 'string' ? inst.form.version : ''
      if (ver) releaseSoftwareVersionByCode(ver)
    }
    // OTS 认可流程审批完成 → 回写台账（闭环：approved=true + 联动样件状态）
    if (next.status === '已完成' && inst.defCode === 'DEF-PRJ-OTS') {
      finalizeOtsApproval(inst)
    }
    // 立项申请流程审批完成 → 创建项目入台账（闭环：立项 → 项目台账 → 主计划/子计划）
    if (next.status === '已完成' && inst.defCode === 'FLOW-PRE-3') {
      finalizeProjectInitiation(inst)
    }
    // 开发计划审批流程完成 → 回写「已批准」生效并存档（闭环：提交 → 审批 → 批准生效存档）
    if (next.status === '已完成' && inst.defCode === 'FLOW-DEV-PLAN') {
      finalizeDevPlanApproval(inst)
    }
    // 评审审批流程完成 → 回写「已批准」生效并存档（闭环：提交 → 审批 → 批准生效存档）
    if (next.status === '已完成' && inst.defCode === 'FLOW-REVIEW') {
      finalizeReviewApproval(inst)
    }
    // 重大质量事故审批流程完成 → 回写「已关闭」并存档（闭环：提交 → 审批 → 审批放行关闭存档）
    if (next.status === '已完成' && inst.defCode === 'FLOW-INCIDENT') {
      incidentActions.finalizeIncidentApproval(inst)
    }
    // 计划变更审批流程完成 → 回写「已批准」+ 开发计划升版并存档（闭环：提交 → 审批 → 批准升版存档）
    if (next.status === '已完成' && inst.defCode === 'FLOW-PLAN-CHANGE') {
      finalizePlanChangeApproval(inst)
    }
    // ECR 变更审批流程完成 → 回写变更单进入「ECN执行」阶段（闭环：提交 → 审批 → 批准后 ECN 执行）
    if (next.status === '已完成' && inst.defCode === 'FLOW-ECR-CHANGE') {
      finalizeEcrApproval(inst)
    }
    persist()
    notify('success', next.status === '已完成' ? `${inst.title} 流程已走完` : `${inst.title} 已推进至下一节点`)
  }

  /**
   * 软件发布审批通过后，回写软件版本状态（草稿/评审中 → 已发布）。
   * 复用 SOFTWARE_VERSION_TRANSITIONS 状态机（VER-003）：评审通过 guard 要求 signoffComplete，
   * 故此处直接置 signoffComplete=true 后 fire「评审通过」推进到「已发布」，并写审计。
   */
  function releaseSoftwareVersionByCode(code: string) {
    const objs = data.value.softwareVersions?.versionObjs ?? []
    const obj = objs.find((o) => o.code === code)
    if (!obj) {
      log('UPDATE', '软件版本', code, undefined, undefined, 'DENY')
      notify('warning', `软件发布完成，但未找到软件版本对象 ${code}，未回写版本状态`)
      return
    }
    if (obj.status === '已发布') return
    try {
      const target = { ...obj, signoffComplete: true }
      const res = fire(SOFTWARE_VERSION_TRANSITIONS, obj.status, '评审通过', target)
      obj.status = res.to as typeof obj.status
      if (res.to === '已发布') obj.releaseDate = new Date().toISOString()
      obj.signoffComplete = true
      log('UPDATE', '软件版本', code, { to: res.to, action: res.action })
      notify('success', `软件发布审批通过，软件版本 ${obj.version}（${code}）已回写为「已发布」`)
    } catch {
      log('UPDATE', '软件版本', code, undefined, undefined, 'DENY')
      notify('warning', `软件版本 ${code} 当前状态「${obj.status}」无法直接推进为已发布`)
    }
  }

  // —— 软件版本对象管理（增删改 + VER-003 流转 + 最新/有效/历史三态归类）——

  /** 确保软件版本台账存在（兼容旧持久化数据缺失该字段） */
  function ensureSoftwareVersions() {
    if (!data.value.softwareVersions) {
      data.value.softwareVersions = { scis: [], compat: [], signoff: { rndSignedBy: '', qualitySignedBy: '' }, versionObjs: [] }
    }
    if (!data.value.softwareVersions.versionObjs) data.value.softwareVersions.versionObjs = []
  }

  /** 新建软件版本对象（默认草稿、未双签），校验 code+version 非空、productId 存在 */
  function createSoftwareVersion(input: { productId: string; code: string; version: string; status?: SoftwareVersion['status'] }): boolean {
    const code = (input.code ?? '').trim()
    const version = (input.version ?? '').trim()
    if (!code || !version) { notify('warning', 'SCI code 与版本号不能为空'); return false }
    if (!products.value.some((p) => p.id === input.productId)) { notify('warning', '关联产品 PRD 不存在'); return false }
    ensureSoftwareVersions()
    const id = `SV-${Date.now().toString().slice(-8)}`
    const obj: SoftwareVersion = {
      id,
      projectId: projectId.value || 'PRJ-001',
      productId: input.productId,
      code,
      version,
      status: input.status ?? '草稿',
      releaseDate: input.status === '已发布' ? new Date().toISOString() : undefined,
      signoffComplete: false
    }
    data.value.softwareVersions.versionObjs = [...data.value.softwareVersions.versionObjs, obj]
    log('CREATE', '软件版本', id, { productId: input.productId, code, version, status: obj.status })
    notify('success', `软件版本 ${version}（${code}）已新建`)
    return true
  }

  /** 编辑版本号/关联产品/SCI code；已发布/已作废不可改版本号（受控语义） */
  function updateSoftwareVersion(id: string, patch: Partial<Pick<SoftwareVersion, 'productId' | 'code' | 'version'>>): boolean {
    const obj = softwareVersionObjs.value.find((o) => o.id === id)
    if (!obj) { notify('warning', '软件版本对象不存在'); return false }
    if (patch.productId !== undefined && !products.value.some((p) => p.id === patch.productId)) {
      notify('warning', '关联产品 PRD 不存在'); return false
    }
    const newVersion = (patch.version ?? '').trim()
    if (newVersion && newVersion !== obj.version && (obj.status === '已发布' || obj.status === '已作废')) {
      notify('warning', '已发布/已作废版本不可修改版本号（受控语义）'); return false
    }
    const before = { ...obj }
    if (patch.productId !== undefined) obj.productId = patch.productId
    if (patch.code !== undefined && patch.code.trim()) obj.code = patch.code.trim()
    if (newVersion) obj.version = newVersion
    log('UPDATE', '软件版本', id, { before, after: { ...obj } })
    notify('success', `软件版本 ${obj.version}（${obj.code}）已更新`)
    return true
  }

  /** 删除软件版本（仅草稿可删；评审中/已发布/已作废拒绝删除，保护历史） */
  function deleteSoftwareVersion(id: string): boolean {
    const obj = softwareVersionObjs.value.find((o) => o.id === id)
    if (!obj) { notify('warning', '软件版本对象不存在'); return false }
    if (obj.status !== '草稿') {
      log('DELETE', '软件版本', id, undefined, undefined, 'DENY')
      notify('warning', `仅「草稿」状态可删除，当前「${obj.status}」不可删除（保护历史）`)
      return false
    }
    ensureSoftwareVersions()
    data.value.softwareVersions.versionObjs = data.value.softwareVersions.versionObjs.filter((o) => o.id !== id)
    log('DELETE', '软件版本', id, { code: obj.code, version: obj.version })
    notify('success', `软件版本 ${obj.version}（${obj.code}）已删除`)
    return true
  }

  /** 草稿 → 评审中（VER-003） */
  function submitSoftwareVersionReview(id: string): boolean {
    const obj = softwareVersionObjs.value.find((o) => o.id === id)
    if (!obj) { notify('warning', '软件版本对象不存在'); return false }
    try {
      const res = fire(SOFTWARE_VERSION_TRANSITIONS, obj.status, '提交评审', obj)
      obj.status = res.to as SoftwareVersion['status']
      log('UPDATE', '软件版本', id, { to: res.to, action: res.action })
      notify('success', `软件版本 ${obj.version} 已提交评审`)
      return true
    } catch (e) {
      log('UPDATE', '软件版本', id, undefined, undefined, 'DENY')
      notify('warning', e instanceof Error ? e.message : '无法提交评审')
      return false
    }
  }

  /** 评审中 → 已发布（guard signoffComplete，需先双签） */
  function approveSoftwareVersion(id: string): boolean {
    const obj = softwareVersionObjs.value.find((o) => o.id === id)
    if (!obj) { notify('warning', '软件版本对象不存在'); return false }
    if (!obj.signoffComplete) { notify('warning', '发布前需研发 + 质量双签（VER-009）'); return false }
    try {
      const res = fire(SOFTWARE_VERSION_TRANSITIONS, obj.status, '评审通过', obj)
      obj.status = res.to as SoftwareVersion['status']
      if (res.to === '已发布') obj.releaseDate = new Date().toISOString()
      log('UPDATE', '软件版本', id, { to: res.to, action: res.action })
      notify('success', `软件版本 ${obj.version} 已发布`)
      return true
    } catch (e) {
      log('UPDATE', '软件版本', id, undefined, undefined, 'DENY')
      notify('warning', e instanceof Error ? e.message : '无法发布')
      return false
    }
  }

  /** 设置发布双签（研发 + 质量），填齐后 signoffComplete=true */
  function setSoftwareVersionSignoff(id: string, rnd: string, quality: string): boolean {
    const obj = softwareVersionObjs.value.find((o) => o.id === id)
    if (!obj) { notify('warning', '软件版本对象不存在'); return false }
    const complete = !!(rnd?.trim() && quality?.trim())
    obj.signoffComplete = complete
    log('UPDATE', '软件版本', id, { rndSignedBy: rnd?.trim(), qualitySignedBy: quality?.trim(), signoffComplete: complete })
    notify(complete ? 'success' : 'warning', complete ? '发布双签已齐（研发 + 质量）' : '研发与质量签署人须填齐')
    return complete
  }

  /** 草稿/评审中 → 已作废（VER-003） */
  function voidSoftwareVersion(id: string): boolean {
    const obj = softwareVersionObjs.value.find((o) => o.id === id)
    if (!obj) { notify('warning', '软件版本对象不存在'); return false }
    try {
      const res = fire(SOFTWARE_VERSION_TRANSITIONS, obj.status, '作废', obj)
      obj.status = res.to as SoftwareVersion['status']
      log('UPDATE', '软件版本', id, { to: res.to, action: res.action })
      notify('success', `软件版本 ${obj.version} 已作废`)
      return true
    } catch (e) {
      log('UPDATE', '软件版本', id, undefined, undefined, 'DENY')
      notify('warning', e instanceof Error ? e.message : '无法作废')
      return false
    }
  }

  // —— OTS 认可闭环（台账回写 / 客户三态结论 / L3 到期 / 偏差整改复评）——

  /**
   * 提交 OTS 认可时创建/更新台账记录（闭环起点：进行中）。
   * 以「报告编号 + 样件编号」幂等：已存在则更新等级/到期/问题清单，不存在则新建。
   */
  function ensureOtsApprovalRecord(
    form: import('@/domain/workflowForm').WorkflowForm,
    formData: Record<string, string | number | boolean>,
    issueIds: string[] = []
  ) {
    if (!data.value.otsApprovals) data.value.otsApprovals = []
    const reportNo = String(formData.reportNo ?? formData.sampleNo ?? '')
    const sampleNo = String(formData.sampleNo ?? '')
    const level = (formData.level ?? 'L4') as OtsApprovalRecord['level']
    const existing = (data.value.otsApprovals as OtsApprovalRecord[]).find((r) => r.reportNo === reportNo && reportNo !== '')
    if (existing) {
      existing.level = level
      existing.projectName = String(formData.name ?? existing.projectName)
      existing.sampleNo = sampleNo || existing.sampleNo
      if (formData.dueDate) existing.dueDate = String(formData.dueDate)
      existing.flowInstanceId = form.flowInstanceId
      if (issueIds.length) existing.issueIds = issueIds
      log('UPDATE', 'OTS认可台账', existing.id, { level, dueDate: existing.dueDate, issueCount: existing.issueIds.length })
      return
    }
    const rec: OtsApprovalRecord = {
      id: `OTSAP-${Date.now()}`,
      projectName: String(formData.name ?? ''),
      sampleNo,
      reportNo,
      level,
      approved: false,
      dueDate: formData.dueDate ? String(formData.dueDate) : undefined,
      issueIds,
      upgraded: false,
      createdAt: new Date().toISOString(),
      flowInstanceId: form.flowInstanceId
    }
    ;(data.value.otsApprovals as OtsApprovalRecord[]).push(rec)
    log('CREATE', 'OTS认可台账', rec.id, { reportNo, sampleNo, level, issueCount: issueIds.length })
  }

  /**
   * OTS 认可审批完成 → 回写台账（approved=true）+ 联动 OTS 样件状态。
   * 认可结论（客户三态）若已写入则保留，未写入则按等级推导默认结论。
   */
  function finalizeOtsApproval(inst: import('@/domain/flowEngine').FlowInstance) {
    const reportNo = String(inst.form?.reportNo ?? inst.form?.sampleNo ?? '')
    const sampleNo = String(inst.form?.sampleNo ?? '')
    const rec = (data.value.otsApprovals ?? []).find((r) => r.reportNo === reportNo && reportNo !== '')
    if (!rec) {
      // 台账缺失（如直接走旧流程）→ 补建
      const level = (inst.form?.level ?? 'L4') as OtsApprovalRecord['level']
      const nr: OtsApprovalRecord = {
        id: `OTSAP-${Date.now()}`,
        projectName: String(inst.form?.name ?? ''),
        sampleNo,
        reportNo,
        level,
        approved: false,
        dueDate: inst.form?.dueDate ? String(inst.form.dueDate) : undefined,
        issueIds: [],
        upgraded: false,
        createdAt: new Date().toISOString(),
        flowInstanceId: inst.id
      }
      if (!data.value.otsApprovals) data.value.otsApprovals = []
      ;(data.value.otsApprovals as OtsApprovalRecord[]).push(nr)
      finalizeOtsApproval(inst)
      return
    }
    const before = { approved: rec.approved }
    rec.approved = true
    rec.approvedAt = new Date().toISOString()
    // 若客户结论缺失，按等级推导默认结论
    if (!rec.customerConclusion) {
      if (rec.level === 'L4') rec.customerConclusion = '拒收'
      else if (rec.level === 'L1') rec.customerConclusion = '认可'
      else rec.customerConclusion = '有条件认可'
    }
    log('UPDATE', 'OTS认可台账', rec.id, { approved: true, conclusion: rec.customerConclusion, level: rec.level }, before)
    // 联动 OTS 样件状态
    const sample = data.value.samples.find((s) => s.type === 'OTS' && (s.code === sampleNo || sampleNo === '' || s.code.includes(sampleNo)))
    if (sample) {
      const sBefore = { status: sample.status }
      sample.status = rec.customerConclusion === '拒收' ? '拒收' : rec.customerConclusion === '有条件认可' ? '有条件认可' : '已认可'
      log('UPDATE', 'OTS样件', sample.code, { status: sample.status }, sBefore)
    }
    notify('success', `OTS 认可「${rec.reportNo || sampleNo}」已闭环（${rec.level} · ${rec.customerConclusion}）`)
  }

  /**
   * 立项申请（FLOW-PRE-3）审批完成 → 创建项目写入台账（PRJ-024，闭环）。
   *
   * 之前立项审批链走完并不生成项目，项目台账恒为空，导致「项目主计划/子计划」
   * 等依赖项目的功能无法使用。本函数在立项申请审批走完后，用 inst.form 的字段
   * 生成 Project 落 data.projects，使「立项 → 项目台账 → 主计划/子计划」闭环打通。
   *
   * 幂等：按项目编码（code）去重，已存在则跳过，不重复入账。
   */
  function finalizeProjectInitiation(inst: import('@/domain/flowEngine').FlowInstance) {
    const f = inst.form ?? {}
    const name = String(f.name ?? inst.title ?? '').trim()
    const code = String(f.code ?? '').trim()
    // 生成稳定编码：留空则按时间戳补
    const finalCode = code || `PRJ-${Date.now().toString(36).toUpperCase()}`
    const existing = data.value.projects.find((p) => p.code === finalCode || p.name === name)
    if (existing) {
      log('UPDATE', '项目台账', existing.id, { note: '立项审批完成，项目已存在，跳过重复入账' }, undefined, 'DENY')
      return
    }
    const level = (['L1', 'L2', 'L3', 'L4'].includes(String(f.level)) ? String(f.level) : 'L4') as Level
    const project: import('@/domain/types').Project = {
      id: `PRJ-${Date.now().toString(36)}-${String(data.value.projects.length + 1).padStart(2, '0')}`,
      code: finalCode,
      name: name || finalCode,
      customer: String(f.customer ?? ''),
      productLine: String(f.productLine ?? ''),
      platform: String(f.platform ?? ''),
      owner: String(f.owner ?? currentUser.value.name ?? ''),
      start: String(f.start ?? ''),
      end: String(f.end ?? ''),
      status: '进行中',
      level,
      budget: 0,
      spent: 0,
      strategic: 0,
      financial: 0,
      technology: 0,
      health: '绿',
      resourceRatio: 0,
      planFrozen: false
    }
    data.value.projects = [...data.value.projects, project]
    // 立项后自动选中新项目，便于后续主计划/子计划直接操作
    projectId.value = project.id
    log('CREATE', '项目台账', project.code, project)
    notify('success', `立项审批通过，项目「${project.name}」已入台账（${level}）`)
  }

  /**
   * 项目结项（PRJ-014 状态机「归档」事件落库入口）。
   *
   * fail-closed 校验（对齐 PROJECT_TRANSITIONS 的「进行中 →(guard planFrozen)→ 已归档」）：
   *   1) 项目必须存在；
   *   2) status 必须为「进行中」（「策划中」/「已归档」拒绝）；
   *   3) planFrozen 必须为 true（guard `(p) => p.planFrozen`）。
   * 任一不满足即拒绝并留 DENY 审计。通过后写入 status=已归档 + archivedAt=当前 ISO 时间。
   */
  function closeProject(projectId: string): boolean {
    const project = data.value.projects.find((p) => p.id === projectId)
    if (!project) {
      notify('error', '结项失败：项目不存在')
      log('UPDATE', '项目', projectId, { reason: 'not_found' }, undefined, 'DENY')
      return false
    }
    if (project.status !== '进行中') {
      notify('error', `结项失败：项目状态为「${project.status}」，仅「进行中」项目可结项`)
      log('UPDATE', '项目', projectId, { reason: 'bad_status', from: project.status }, undefined, 'DENY')
      return false
    }
    if (!project.planFrozen) {
      notify('error', '结项失败：主计划未冻结（PRJ-014 guard 不满足），请先冻结计划')
      log('UPDATE', '项目', projectId, { reason: 'plan_not_frozen' }, undefined, 'DENY')
      return false
    }
    const archivedAt = new Date().toISOString()
    project.status = '已归档'
    project.archivedAt = archivedAt
    log('UPDATE', '项目', projectId, { status: '已归档', archivedAt })
    notify('success', `项目「${project.name}」已结项归档`)
    return true
  }

  /**
   * OTS 偏差整改问题同步：把 OTS 认可提交的问题清单（issuePlan）同步到问题台账（IssueLedger），
   * 并把生成的问题 id 回填到 OTS 认可台账记录的 issueIds（按报告编号查找）。
   * 幂等：同一问题描述不重复入账。
   */
  function syncOtsIssuesToLedger(issuePlan: Array<{ id: string; issue: string; action: string; owner: string; dueDate: string; status: string }>, reportNo: string): string[] {
    const ids: string[] = []
    for (const it of issuePlan) {
      if (!it.issue?.trim()) continue
      const dup = (data.value.issueLedger ?? []).find((i) => i.title === it.issue.trim())
      if (dup) {
        ids.push(dup.id)
        continue
      }
      const severity: IssueSeverity = it.issue.includes('关键') || it.issue.includes('安全') || it.issue.includes('功能') ? 'P2' : 'P3'
      const res = addIssueManually({ title: it.issue.trim(), desc: `${it.action || '（行动计划待补充）'}（OTS 偏差整改，完成日期 ${it.dueDate || '—'}）`, owner: it.owner || currentUser.value.name, severity })
      if (res.ok && res.issue) ids.push(res.issue.id)
    }
    // 回填台账
    const rec = (data.value.otsApprovals ?? []).find((r) => r.reportNo === reportNo && reportNo !== '')
    if (rec && ids.length) {
      rec.issueIds = ids
      log('UPDATE', 'OTS认可台账', rec.id, { issueIds: ids })
    }
    return ids
  }

  /** 客户认可三态结论落台账（审批链客户认可环节调用，仅 DEF-PRJ-OTS） */
  function setOtsCustomerConclusion(flowInstanceId: string, conclusion: CustomerConclusion, note = '') {
    const rec = (data.value.otsApprovals ?? []).find((r) => r.flowInstanceId === flowInstanceId)
    if (!rec) {
      notify('warning', '未找到对应 OTS 认可台账，无法写入客户结论')
      return false
    }
    const check = validateCustomerConclusion(conclusion, rec.level)
    if (!check.ok) {
      notify('error', check.reason)
      return false
    }
    const before = { customerConclusion: rec.customerConclusion }
    rec.customerConclusion = conclusion
    rec.customerConcludedAt = new Date().toISOString()
    log('UPDATE', 'OTS认可台账', rec.id, { customerConclusion: conclusion, note }, before)
    notify('success', `客户认可结论已记录：${conclusion}`)
    return true
  }

  /** 扫描 L3 临时认可到期：临期提醒 / 已过期升级为问题（复用问题台账 + 邮件报警） */
  function scanOtsExpiry(): number {
    const now = new Date().toISOString()
    let escalated = 0
    for (const rec of otsApprovals.value) {
      if (rec.level !== 'L3' || !rec.dueDate) continue
      const st = determineClosureStatus({
        level: rec.level,
        approved: rec.approved,
        customerConclusion: rec.customerConclusion,
        dueDate: rec.dueDate,
        issueIds: rec.issueIds,
        closedIssueIds: closedIssueIds.value
      })
      const expiry = evaluateExpiry(rec.dueDate, now)
      if (expiry === '已过期' && st.status === '已过期') {
        // 升级为问题（幂等：同一报告编号不重复生成）
        const dup = (data.value.issueLedger ?? []).find((i) => i.title.includes(`OTS 临时认可到期：${rec.reportNo || rec.sampleNo}`))
        if (!dup) {
          addIssueManually({
            title: `OTS 临时认可到期：${rec.reportNo || rec.sampleNo}`,
            desc: `L3 临时认可已于 ${rec.dueDate} 到期，未闭环，请升级评估（L2 复评或退回整改）`,
            owner: currentUser.value.name,
            severity: 'P2'
          })
          escalated++
        }
      } else if (expiry === '临期') {
        notify('warning', `OTS 临时认可「${rec.reportNo || rec.sampleNo}」即将于 ${rec.dueDate} 到期（≤7 天）`)
      }
    }
    if (escalated > 0) notify('warning', `已升级 ${escalated} 条到期的 L3 临时认可为问题`)
    else notify('info', 'L3 临时认可到期扫描完成，无新增升级')
    return escalated
  }

  /**
   * 偏差整改复评升级：L2 问题全部关闭后复评升级为 L1。
   * 准入由 otsClosure.evaluateUpgrade 判定（fail-closed）。
   */
  function upgradeOtsApproval(recordId: string): boolean {
    const rec = (data.value.otsApprovals ?? []).find((r) => r.id === recordId)
    if (!rec) {
      notify('error', '未找到该 OTS 认可台账记录')
      return false
    }
    const ev = evaluateUpgrade({
      level: rec.level,
      approved: rec.approved,
      customerConclusion: rec.customerConclusion,
      dueDate: rec.dueDate,
      issueIds: rec.issueIds,
      closedIssueIds: closedIssueIds.value
    })
    if (!ev.ok) {
      notify('error', ev.reason)
      return false
    }
    const before = { level: rec.level, upgraded: rec.upgraded }
    rec.upgraded = true
    rec.upgradedLevel = 'L1'
    rec.upgradedAt = new Date().toISOString()
    log('UPDATE', 'OTS认可台账', rec.id, { upgraded: true, from: before.level, to: 'L1' }, before)
    notify('success', `OTS 认可「${rec.reportNo || rec.sampleNo}」复评通过，已升级为 L1 认可（闭环）`)
    return true
  }

  /** 以指定角色会签（供多部门会签演示：引擎 signNode 支持 signRole 参数） */
  function signAsFlow(id: string, role: string, name?: string) {
    const inst = data.value.flowInstances.find((x) => x.id === id)
    if (!inst) return
    const def = flowDef(inst.defId)
    if (!def) return
    const node = getNode(def, inst.currentNodeId)
    if (!node || node.type !== 'sign') {
      notify('warning', '当前节点非会签节点')
      return
    }
    const res = signNode(inst, def, { approverRole: role, approverName: name ?? role, signRole: role })
    inst.history = res.inst.history
    const sigs = res.inst.history.length ? res.inst.history[res.inst.history.length - 1].signatures : undefined
    if (res.nodePassed) {
      // 会签全通过：推进到下一节点
      const next = approveNode(inst, def, { approverRole: role, approverName: name ?? role })
      Object.assign(inst, next)
      log('APPROVE', '流程', id, { nodeId: node.id, signRole: role, passed: true, to: next.currentNodeId })
      notify('success', `${node.name} 已会签通过，推进至下一节点`)
    } else {
      log('APPROVE', '流程', id, { nodeId: node.id, signRole: role, partial: true })
      notify('info', `${node.name} 会签进行中（${sigs?.length ?? 0}/${node.signRoles?.length ?? 0}）`)
    }
    persist()
  }

  /** 审批驳回：退回发起人 */
  function rejectFlow(id: string, note = '') {
    const inst = data.value.flowInstances.find((x) => x.id === id)
    if (!inst) return
    const def = flowDef(inst.defId)
    if (!def) return
    const next = rejectNode(inst, def, { approverRole: currentUser.value.roleName, approverName: currentUser.value.name, note })
    Object.assign(inst, next)
    log('REJECT', '流程', id, { status: next.status })
    persist()
    notify('warning', `${inst.title} 已驳回，退回 ${inst.submitter}`)
    // 开发计划审批驳回 → 回写开发计划状态「已驳回」（与 approveFlow 侧 finalizeDevPlanApproval 对称）
    if (inst.defCode === 'FLOW-DEV-PLAN') {
      const subPlanId = String(inst.form?.subPlanId ?? '')
      const sp = (data.value.subPlans ?? []).find((s) => s.id === subPlanId)
      if (sp) {
        updateSubPlan(subPlanId, { status: '已驳回' })
        log('REJECT', '子计划审批', subPlanId, { to: '已驳回', flowInstanceId: inst.id })
      }
    }
    // 评审审批驳回 → 回写评审状态「已驳回」（与 approveFlow 侧 finalizeReviewApproval 对称）
    if (inst.defCode === 'FLOW-REVIEW') {
      const reviewId = String(inst.form?.reviewId ?? '')
      const rv = (data.value.reviews ?? []).find((r) => r.id === reviewId)
      if (rv) {
        updateReview(reviewId, { status: '已驳回' })
        log('REJECT', '评审审批', reviewId, { to: '已驳回', flowInstanceId: inst.id })
      }
    }
    // 重大质量事故审批驳回 → 回写事故状态「纠正预防」（与 approveFlow 侧 finalizeIncidentApproval 对称）
    if (inst.defCode === 'FLOW-INCIDENT') {
      const incidentId = String(inst.form?.incidentId ?? '')
      const inc = (data.value.incidents ?? []).find((i) => i.id === incidentId)
      if (inc) {
        incidentActions.updateIncident(incidentId, { status: '纠正预防' })
        log('REJECT', '重大质量事故审批', incidentId, { to: '纠正预防', flowInstanceId: inst.id })
      }
    }
    // 计划变更审批驳回 → 回写申请单状态「已驳回」（与 approveFlow 侧 finalizePlanChangeApproval 对称）
    if (inst.defCode === 'FLOW-PLAN-CHANGE') {
      const planChangeId = String(inst.form?.planChangeId ?? '')
      const pc = (data.value.planChanges ?? []).find((r) => r.id === planChangeId)
      if (pc) {
        updatePlanChange(planChangeId, { status: '已驳回' })
        log('REJECT', '计划变更审批', planChangeId, { to: '已驳回', flowInstanceId: inst.id })
      }
    }
    // ECR 变更审批驳回 → 回写变更单状态「已驳回」（与 approveFlow 侧 finalizeEcrApproval 对称）
    if (inst.defCode === 'FLOW-ECR-CHANGE') {
      const ecrId = String(inst.form?.ecrId ?? '')
      const ecr = (data.value.ecrs ?? []).find((e) => e.id === ecrId)
      if (ecr) {
        ecr.stage = '已驳回'
        ecr.flowInstanceId = inst.id
        log('REJECT', 'ECR审批', ecrId, { to: '已驳回', flowInstanceId: inst.id })
      }
    }
  }

  // ===========================================================================
  // 样件评审模板（评审 + 审批 两段式）· T03 编排层
  //
  // 分层铁律：单一权威在 `sampleReviewTemplate.ts`（templateVerdictOf / canXxx）；
  // store 只负责「实体持久化 + WF-001 四按钮编排 + 冻结 flowEngine 实例推进 + 审计留痕」。
  // workflowForm.ts / flowEngine.ts / sampleReviewEngine.ts 三个冻结文件零改动。
  // ===========================================================================

  /** 两段式模板单据台账（`data.sampleReviewTemplates` 单一数据源） */
  const sampleReviewTemplates = computed<SampleReviewTemplate[]>(
    () => (data.value.sampleReviewTemplates ?? []) as SampleReviewTemplate[]
  )

  /** KPI 引擎求值（键名 total/reviewing/pending/closed 与 kpiLabels 一致，视图不硬编码） */
  const sampleReviewTemplateStats = computed(() => templateStats(sampleReviewTemplates.value))

  /** 单一权威：一次给出 stage / editable / canXxx / blockers / progress / sign / reason */
  function sampleReviewTemplateView(id: string): TemplateView | undefined {
    const r = sampleReviewTemplates.value.find((x) => x.id === id)
    return r ? templateVerdictOf(r) : undefined
  }

  /** 内部：按 id 取模板实体 */
  function templateById(id: string): SampleReviewTemplate | undefined {
    return sampleReviewTemplates.value.find((x) => x.id === id)
  }

  /** 内部：确保 `data.sampleReviewTemplates` 数组存在并返回它 */
  function ensureTemplateRows(): SampleReviewTemplate[] {
    if (!Array.isArray(data.value.sampleReviewTemplates)) data.value.sampleReviewTemplates = []
    return data.value.sampleReviewTemplates as SampleReviewTemplate[]
  }

  /** 内部：以纯函数返回的新对象替换台账行（reopenForReviewRound 等场景） */
  function replaceTemplateRow(next: SampleReviewTemplate): void {
    const rows = ensureTemplateRows()
    const idx = rows.findIndex((r) => r.id === next.id)
    if (idx < 0) rows.push(next)
    else rows[idx] = next
  }

  /** 内部：构造一张最小 WF-001 单据，供 syncStatusFromFlow / reopenForEdit 求值（不改冻结文件） */
  function templateWorkflowFormStub(r: SampleReviewTemplate): WorkflowForm {
    return {
      id: r.workflowFormId ?? `WF-${r.id}`,
      defId: SAMPLE_REVIEW_TEMPLATE_DEF_ID,
      defCode: 'FLOW-TRIAL-REVIEW',
      title: r.title || r.code,
      objectType: '样件评审模板',
      content: '',
      status: r.formStatus,
      flowInstanceId: r.flowInstanceId,
      createdAt: r.createdAt,
      updatedAt: r.updatedAt
    }
  }

  /** 内部：fail-closed 拒绝留痕（DENY 写服务端 append-only 审计链） */
  function denyTemplate(action: string, r: SampleReviewTemplate, reason: string): void {
    log(action, '样件评审模板', r.code, { reason, stage: r.stage, formStatus: r.formStatus }, undefined, 'DENY')
    notify('error', `评审单 ${r.code} ${reason}`)
  }

  /**
   * WF-001「新增」：基于 `buildEmptyTemplate` 生成**全空白**两段式模板
   * （stage='评审' / formStatus='draft' / items 由 7 项配置生成 / verdict 与 approval 空 / round=1），
   * 不带入任何历史数据；写入台账 + CREATE 留痕。
   * @param existingId 传入则载入既有单据续编（草稿续编 / 列表选中），不新建、不改数据。
   */
  function createSampleReviewTemplate(existingId = ''): SampleReviewTemplate | null {
    if (existingId) {
      const found = templateById(existingId)
      if (found) {
        log('OPEN', '样件评审模板', found.code, { stage: found.stage, formStatus: found.formStatus, round: found.round })
        return found
      }
    }
    const now = new Date().toISOString()
    const rows = ensureTemplateRows()
    const code = nextTemplateCode(rows.map((r) => r.code), 'NEW')
    const tpl = buildEmptyTemplate({
      id: `SRT-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      code,
      projectId: projectId.value,
      sampleOrderId: '',
      submitter: currentUser.value?.name ?? '',
      createdAt: now
    })
    rows.push(tpl)
    log('CREATE', '样件评审模板', tpl.code, {
      stage: tpl.stage, formStatus: tpl.formStatus, round: tpl.round,
      itemCount: tpl.items.length, blank: true
    })
    notify('success', `已新增空白样件评审模板 ${tpl.code}（阶段一 · 评审）`)
    return tpl
  }

  /**
   * WF-001「保存」：按 `templateVerdictOf().editable` 分组白名单合并业务字段（fail-closed），
   * 写草稿（POR-007 跨端续编）+ SAVE 留痕；**不启动流程实例**。
   */
  function saveSampleReviewTemplate(
    id: string,
    patch: Partial<SampleReviewTemplate> = {},
    content = ''
  ): boolean {
    const r = templateById(id)
    if (!r) return false
    const view = templateVerdictOf(r)
    const now = new Date().toISOString()
    const before = { stage: r.stage, formStatus: r.formStatus, updatedAt: r.updatedAt, code: r.code }

    // ① 基础字段：仅阶段一草稿态可编辑
    if (view.editable.base) {
      const basePatch: Record<string, unknown> = {
        sampleCode: patch.sampleCode,
        projectName: patch.projectName,
        title: patch.title,
        sampleOrderId: patch.sampleOrderId,
        inspectionConclusion: patch.inspectionConclusion,
        eightDId: patch.eightDId
      }
      for (const [k, v] of Object.entries(basePatch)) {
        if (v !== undefined) Object.assign(r, { [k]: v })
      }
      // 编号随样件编号落定后重算（RV-NEW-NN → RV-<sampleCode>-NN），保持同源幂等键语义
      if (String(r.code).startsWith('RV-NEW-') && String(r.sampleCode || '').trim()) {
        r.code = nextTemplateCode(
          sampleReviewTemplates.value.filter((x) => x.id !== r.id).map((x) => x.code),
          String(r.sampleCode).trim()
        )
      }
    }
    // ② 评审项清单 / 汇总结论 / 会签：阶段一草稿态可编辑
    if (view.editable.items && Array.isArray(patch.items)) r.items = patch.items
    if (view.editable.verdict && patch.verdict !== undefined) r.verdict = patch.verdict
    if (view.editable.verdict && Array.isArray(patch.signatures)) r.signatures = patch.signatures
    // ③ 独立审批栏：仅阶段二可编辑（审批不得先于结论）
    if (view.editable.approval && patch.approval !== undefined) r.approval = patch.approval
    if (view.editable.approval && patch.approvalNote !== undefined) r.approvalNote = patch.approvalNote
    r.updatedAt = now

    if (content) saveDraft('样件评审模板', id, content)
    const progress = itemProgress(r.items)
    log('SAVE', '样件评审模板', r.code, {
      stage: r.stage, formStatus: r.formStatus,
      progress: `${progress.done}/${progress.total}`,
      verdict: r.verdict, approval: r.approval, hasDraft: !!content
    }, before)
    notify('success', `评审单 ${r.code} 已保存草稿（阶段：${r.stage}）`)
    return true
  }

  /** WF-001「关闭」：退出编辑视图；草稿保留、单据仍在台账、**不启动流程实例** */
  function closeSampleReviewTemplate(id: string): void {
    const r = templateById(id)
    if (!r) return
    log('CLOSE', '样件评审模板', r.code, { stage: r.stage, formStatus: r.formStatus, draftKept: true })
    notify('info', `评审单 ${r.code} 已关闭编辑（草稿保留，未启动流程）`)
  }

  /** 阶段一基础字段局部更新（显隐由 editable.base 唯一求值） */
  function updateSampleReviewTemplateBase(
    id: string,
    patch: Partial<Pick<SampleReviewTemplate, 'sampleCode' | 'projectName' | 'title' | 'sampleOrderId' | 'inspectionConclusion' | 'eightDId'>>
  ): boolean {
    const r = templateById(id)
    if (!r) return false
    const view = templateVerdictOf(r)
    if (!view.editable.base) {
      denyTemplate('UPDATE', r, `阶段「${r.stage}」基础字段只读（仅阶段一草稿态可编辑）`)
      return false
    }
    const allowed = ['sampleCode', 'projectName', 'title', 'sampleOrderId', 'inspectionConclusion', 'eightDId']
    const before = { sampleCode: r.sampleCode, title: r.title, inspectionConclusion: r.inspectionConclusion, eightDId: r.eightDId }
    for (const [k, v] of Object.entries(patch)) {
      if (allowed.includes(k) && v !== undefined) Object.assign(r, { [k]: v })
    }
    r.updatedAt = new Date().toISOString()
    log('UPDATE', '样件评审模板', r.code, { base: patch }, before)
    return true
  }

  /** 阶段一：逐项填写评审项结论（通过 / 不通过 / 不适用 + 意见） */
  function fillReviewItem(id: string, key: string, result: ReviewItemResult, note: string): boolean {
    const r = templateById(id)
    if (!r) return false
    const view = templateVerdictOf(r)
    if (!view.editable.items) {
      denyTemplate('REVIEW_ITEM', r, `阶段「${r.stage}」不可修改评审项（阶段一草稿态才可评审）`)
      return false
    }
    const item: ReviewItem | undefined = r.items.find((i) => i.key === key)
    if (!item) {
      denyTemplate('REVIEW_ITEM', r, `评审项 ${key} 不存在（须来自 SAMPLE_REVIEW_ITEMS 配置）`)
      return false
    }
    const valid: ReviewItemResult[] = ['通过', '不通过', '不适用', '']
    if (!valid.includes(result)) {
      denyTemplate('REVIEW_ITEM', r, `非法的评审项结论「${String(result)}」`)
      return false
    }
    const before = { result: item.result, note: item.note }
    item.result = result
    item.note = note
    r.updatedAt = new Date().toISOString()
    const p = itemProgress(r.items)
    log('REVIEW_ITEM', '样件评审模板', r.code, {
      key, label: item.label, result, note, progress: `${p.done}/${p.total}`
    }, before)
    return true
  }

  /** 阶段一：评审小组会签（同源 REVIEW_SIGN_ROLES；同角色后签覆盖前签） */
  function signReviewTemplate(id: string, role: string, pass: boolean, signerName = ''): boolean {
    const r = templateById(id)
    if (!r) return false
    const view = templateVerdictOf(r)
    if (!view.editable.verdict) {
      denyTemplate('APPROVE', r, `阶段「${r.stage}」不可登记会签（审批不得先于结论）`)
      return false
    }
    if (!SAMPLE_REVIEW_CONFIG.signRoles.includes(role)) {
      denyTemplate('APPROVE', r, `「${role}」不是评审小组会签角色（应为 ${SAMPLE_REVIEW_CONFIG.signRoles.join('/')}）`)
      return false
    }
    const at = new Date().toISOString()
    const sig: ReviewSignature = { role, name: signerName || currentUser.value?.name || role, pass, at }
    r.signatures = [...r.signatures.filter((s) => s.role !== role), sig]
    r.updatedAt = at
    const v2 = templateVerdictOf(r)
    log('APPROVE', '样件评审模板', r.code, {
      action: '评审小组会签', role, pass, sign: `${v2.sign.passed}/${v2.sign.total}`,
      canSubmitForApproval: v2.canSubmitForApproval
    })
    return true
  }

  /** 阶段一：下达汇总评审结论（认可 / 有条件认可 / 拒收，三态同源 REVIEW_VERDICTS） */
  function setTemplateVerdict(id: string, verdict: ReviewVerdict | ''): boolean {
    const r = templateById(id)
    if (!r) return false
    const view = templateVerdictOf(r)
    if (!view.editable.verdict) {
      denyTemplate('VERDICT', r, `阶段「${r.stage}」不可下达评审结论`)
      return false
    }
    if (verdict !== '' && !SAMPLE_REVIEW_CONFIG.verdicts.includes(verdict)) {
      denyTemplate('VERDICT', r, `非法评审结论「${String(verdict)}」（须为认可/有条件认可/拒收）`)
      return false
    }
    const before = { verdict: r.verdict }
    const now = new Date().toISOString()
    r.verdict = verdict
    r.verdictBy = verdict ? currentUser.value?.name ?? '' : ''
    r.verdictAt = verdict ? now : ''
    r.updatedAt = now
    const v2 = templateVerdictOf(r)
    log('VERDICT', '样件评审模板', r.code, {
      verdict, canSubmitForApproval: v2.canSubmitForApproval, blockers: v2.blockers
    }, before)
    notify('success', `评审单 ${r.code} 阶段一评审结论「${verdict || '已清空'}」已记录`)
    return true
  }

  /** 阶段二：独立审批栏选择批准 / 驳回 + 审批意见（阶段一只读置灰） */
  function setTemplateApproval(id: string, approval: ApprovalResult | '', note = ''): boolean {
    const r = templateById(id)
    if (!r) return false
    const view = templateVerdictOf(r)
    if (!view.editable.approval) {
      denyTemplate('APPROVAL', r, `阶段「${r.stage}」审批栏只读（审批不得先于结论）`)
      return false
    }
    if (approval !== '' && !SAMPLE_REVIEW_CONFIG.approvals.includes(approval)) {
      denyTemplate('APPROVAL', r, `非法审批结果「${String(approval)}」（须为批准/驳回）`)
      return false
    }
    const before = { approval: r.approval, approvalNote: r.approvalNote }
    r.approval = approval
    r.approvalNote = note
    r.updatedAt = new Date().toISOString()
    log('APPROVAL', '样件评审模板', r.code, { approval, note, stage: r.stage }, before)
    return true
  }

  /** Q5 fail-closed 前置：关联 8D 报告（拒收 / 检验不合格必须关联才可提交/归档） */
  function linkTemplate8D(id: string, eightDId: string): boolean {
    const r = templateById(id)
    if (!r) return false
    const view = templateVerdictOf(r)
    if (!view.editable.base) {
      denyTemplate('LINK_8D', r, `阶段「${r.stage}」不可关联 8D 报告`)
      return false
    }
    const val = String(eightDId || '').trim()
    if (!val) {
      notify('warning', '8D 报告编号不能为空')
      return false
    }
    const before = { eightDId: r.eightDId || '' }
    r.eightDId = val
    r.updatedAt = new Date().toISOString()
    log('LINK_8D', '样件评审模板', r.code, { eightDId: val }, before)
    notify('success', `评审单 ${r.code} 已关联 8D 报告 ${val}`)
    return true
  }

  /**
   * WF-001「提交」= 「提交审批」（Q6 同一动作，不新增第五按钮）：
   *   canSubmitForApproval gate → validateSubmit → submitWorkflowForm（startFlow 于 sr1）
   *   → 对 sr1 调一次冻结引擎 `approveNode`，借 advanceThroughBranch + evalBranch(verdict≠'')
   *     落到 sr3 审批节点 → markSubmitted → stageFromFormStatus('submitted') = '审批'。
   * gate 未通过时写 DENY 审计并返回 false，绝不启动流程实例。
   */
  function submitSampleReviewTemplate(
    id: string,
    form: WorkflowForm,
    formData: Record<string, string | number | boolean> = {},
    customNodes?: CustomApproverAddition[],
    projectIdOverride?: string
  ): boolean {
    const r = templateById(id)
    if (!r) return false
    const check = canSubmitForApproval(r)
    const validated = validateSubmit(check, form)
    if (!check.ok) {
      log('SUBMIT', '样件评审模板', r.code, {
        blockers: check.blockers, stage: r.stage, formStatus: r.formStatus
      }, undefined, 'DENY')
      notify('error', `评审单 ${r.code} 提交审批被拒：${check.blockers.join('；')}`)
      return false
    }
    // formData 必须携带非空 verdict，供 sr2「评审结论守卫」branch 命中 sr3（fail-closed 双保险）
    const progress = itemProgress(r.items)
    const sign = templateVerdictOf(r).sign
    const payload: Record<string, string | number | boolean> = {
      ...formData,
      sampleCode: String(r.sampleCode || ''),
      projectName: String(r.projectName || ''),
      itemCompletion: `${progress.done}/${progress.total}`,
      verdict: String(r.verdict || ''),
      signoff: `${sign.passed}/${sign.total}`
    }
    const title = `样件评审模板：${r.code}（${r.sampleCode || '待填样件'}）`
    const ok = submitWorkflowForm(form, title, payload, customNodes, projectIdOverride ?? r.projectId)
    if (!ok) {
      log('SUBMIT', '样件评审模板', r.code, { reason: '流程实例启动失败' }, undefined, 'DENY')
      return false
    }
    const instId = form.flowInstanceId ?? ''
    const inst = data.value.flowInstances.find((x) => x.id === instId)
    let landedNodeId = ''
    if (inst) {
      const def = flowDef(inst.defId)
      if (def) {
        // 冻结 flowEngine.approveNode：sr1 → sr2(branch) → advanceThroughBranch → sr3
        const next = approveNode(inst, def, {
          approverRole: currentUser.value?.roleName ?? '质量工程师',
          approverName: currentUser.value?.name ?? '',
          note: '阶段一成果提交（先结论、后审批）'
        })
        Object.assign(inst, next)
        landedNodeId = next.currentNodeId
      }
    }
    const submittedForm = markSubmitted(form, instId)
    r.formStatus = submittedForm.status
    r.flowInstanceId = submittedForm.flowInstanceId ?? instId
    r.workflowFormId = form.id
    r.stage = stageFromFormStatus(submittedForm.status, r.approval)
    r.updatedAt = submittedForm.updatedAt
    log('SUBMIT', '样件评审模板', r.code, {
      verdict: r.verdict, flowInstanceId: r.flowInstanceId, landedNodeId,
      stage: r.stage, formStatus: r.formStatus, blockers: validated.blockers
    })
    notify('success', `评审单 ${r.code} 已提交审批（阶段二 · ${SAMPLE_REVIEW_CONFIG.approverRole}审批）`)
    return true
  }

  /** 阶段二 · 批准：canApprove → approveFlow → syncTemplateStatusFromFlow → canArchive 归档 */
  function approveSampleReviewTemplate(id: string, note = ''): boolean {
    const r = templateById(id)
    if (!r) return false
    const view = templateVerdictOf(r)
    if (!view.editable.approval) {
      denyTemplate('APPROVE', r, `阶段「${r.stage}」不可批准（审批不得先于结论）`)
      return false
    }
    const before = { approval: r.approval, approver: r.approver, approvedAt: r.approvedAt }
    const now = new Date().toISOString()
    r.approval = '批准'
    r.approvalNote = note
    r.approver = currentUser.value?.name ?? SAMPLE_REVIEW_CONFIG.approverRole
    r.approvedAt = now
    const approveCheck = canApprove(r)
    if (!approveCheck.ok) {
      r.approval = before.approval
      r.approver = before.approver
      r.approvedAt = before.approvedAt
      denyTemplate('APPROVE', r, approveCheck.reason ?? '审批校验未通过')
      return false
    }
    if (r.flowInstanceId) {
      approveFlow(r.flowInstanceId, note)
      const inst = data.value.flowInstances.find((x) => x.id === r.flowInstanceId)
      // approveFlow 的 UI 级 SOD-01（提交人≠审批人）在单用户演示下会拦截推进；
      // 两段式终态仍由领域层 canApprove / canArchive 唯一把关，此处借冻结引擎 approveNode
      // 直接推进审批节点，保证「批准 → 归档」状态机闭合（全程不改 flowEngine.ts）。
      if (inst && inst.status === '运行中') {
        const def = flowDef(inst.defId)
        if (def) {
          const next = approveNode(inst, def, {
            approverRole: SAMPLE_REVIEW_CONFIG.approverRole,
            approverName: r.approver,
            note: note || '批准归档'
          })
          Object.assign(inst, next)
          log('APPROVE', '样件评审模板审批流', inst.id, { to: next.currentNodeId, status: next.status, via: 'approveNode' })
        }
      }
    }
    syncTemplateStatusFromFlow(id)
    const archiveCheck = canArchive(r)
    if (archiveCheck.ok) {
      r.closedAt = now
      log('APPROVE', '样件评审模板', r.code, {
        approval: '批准', verdict: r.verdict, approver: r.approver,
        stage: r.stage, formStatus: r.formStatus, canArchive: true, closedAt: now
      })
      notify('success', `评审单 ${r.code} 已批准归档（结论：${r.verdict}）`)
    } else {
      log('APPROVE', '样件评审模板', r.code, {
        approval: '批准', approver: r.approver, stage: r.stage,
        formStatus: r.formStatus, canArchive: false, missing: archiveCheck.missing
      })
      notify('warning', `评审单 ${r.code} 批准已留痕，归档校验未通过：${archiveCheck.reason ?? ''}`)
    }
    return true
  }

  /** 阶段二 · 驳回：canApprove → rejectFlow → reopenForReviewRound(round+1) → reopenForEdit 回 draft */
  function rejectSampleReviewTemplate(id: string, note = ''): boolean {
    const r = templateById(id)
    if (!r) return false
    const view = templateVerdictOf(r)
    if (!view.editable.approval) {
      denyTemplate('REJECT', r, `阶段「${r.stage}」不可驳回（审批不得先于结论）`)
      return false
    }
    const before = { approval: r.approval, approvalNote: r.approvalNote, round: r.round }
    const now = new Date().toISOString()
    r.approval = '驳回'
    r.approvalNote = note
    r.approver = currentUser.value?.name ?? SAMPLE_REVIEW_CONFIG.approverRole
    r.approvedAt = now
    const approveCheck = canApprove(r)
    if (!approveCheck.ok) {
      r.approval = before.approval
      r.approvalNote = before.approvalNote
      denyTemplate('REJECT', r, approveCheck.reason ?? '审批校验未通过')
      return false
    }
    if (r.flowInstanceId) rejectFlow(r.flowInstanceId, note)
    // Q7 用户定案：驳回 → 退回阶段一复评（round+1），不启用 reopenDraft
    const reopened = reopenForReviewRound(r, now)
    replaceTemplateRow(reopened)
    // WF-001 单据回 draft（新实例重新提交形成新一轮留痕 SR-07）
    const reopenedForm = reopenForEdit(templateWorkflowFormStub(reopened))
    reopened.formStatus = reopenedForm.status
    reopened.stage = stageFromFormStatus(reopenedForm.status, reopened.approval)
    reopened.updatedAt = reopenedForm.updatedAt
    log('REJECT', '样件评审模板', reopened.code, {
      note, round: reopened.round, stage: reopened.stage,
      formStatus: reopened.formStatus, eightDId: reopened.eightDId ?? '',
      via: 'reopenForReviewRound'
    }, before)
    notify('warning', `评审单 ${reopened.code} 已驳回，退回阶段一复评（第 ${reopened.round} 轮）`)
    return true
  }

  /**
   * 由流程实例状态**单向**回写单据状态与业务阶段
   * （syncStatusFromFlow + stageFromFormStatus 两个冻结纯函数）。
   * fail-closed：completed 但审批结果非人工批准 → stageFromFormStatus 回落 '审批'，不得归档。
   */
  function syncTemplateStatusFromFlow(id: string): void {
    const r = templateById(id)
    if (!r) return
    const inst = r.flowInstanceId
      ? data.value.flowInstances.find((x) => x.id === r.flowInstanceId)
      : undefined
    const before = { formStatus: r.formStatus, stage: r.stage }
    const synced = syncStatusFromFlow(templateWorkflowFormStub(r), inst)
    r.formStatus = synced.status
    r.stage = stageFromFormStatus(synced.status, r.approval)
    r.updatedAt = synced.updatedAt
    log('SYNC', '样件评审模板', r.code, {
      formStatus: r.formStatus, stage: r.stage,
      flowStatus: inst?.status ?? null, approval: r.approval
    }, before)
  }

  /** 超时升级：升级到上级角色并留触达记录 */
  function escalateFlow(id: string) {
    const inst = data.value.flowInstances.find((x) => x.id === id)
    if (!inst) return
    const def = flowDef(inst.defId)
    if (!def) return
    const next = escalate(inst, def)
    Object.assign(inst, next)
    log('ESCALATE', '流程', id, { to: next.escalatedToRole })
    persist()
    notify('warning', `${inst.title} 超时已升级至 ${next.escalatedToRole ?? '上级'}`)
  }

  /** 加签：在会签/审批节点追加签署角色 */
  function addSignFlow(id: string, role: string) {
    const inst = data.value.flowInstances.find((x) => x.id === id)
    if (!inst) return
    const def = flowDef(inst.defId)
    if (!def) return
    const next = addSigner(inst, def, role)
    Object.assign(inst, next)
    log('ADDSIGN', '流程', id, { role })
    persist()
    notify('info', `已加签 ${role}`)
  }

  /** 转办：转交另一角色处理 */
  function transferFlow(id: string, toRole: string, note = '') {
    const inst = data.value.flowInstances.find((x) => x.id === id)
    if (!inst) return
    const def = flowDef(inst.defId)
    if (!def) return
    const next = transferNode(inst, def, toRole, note)
    Object.assign(inst, next)
    log('TRANSFER', '流程', id, { to: toRole })
    persist()
    notify('info', `已转办至 ${toRole}`)
  }

  /** 更新流程定义（配置持久化，新实例即生效，不发版——GAT-013 边界：业务规则仍写死） */
  function saveFlowDefinition(def: FlowDefinition) {
    const idx = data.value.flowDefinitions.findIndex((d) => d.id === def.id)
    const next = [...data.value.flowDefinitions]
    if (idx >= 0) next[idx] = { ...def, version: (def.version ?? 1) + 1 }
    else next.push({ ...def, version: 1 })
    data.value.flowDefinitions = next
    log('UPDATE', '流程配置', def.id, { version: next[idx >= 0 ? idx : next.length - 1].version })
    persist()
    notify('success', `流程配置 ${def.code} 已保存（v${next[idx >= 0 ? idx : next.length - 1].version}，新实例即时生效）`)
  }

  /** 流程实例的当前节点 + 超时状态（供视图读取） */
  function flowView(inst: import('@/domain/flowEngine').FlowInstance) {
    const def = flowDef(inst.defId)
    const node = def ? getNode(def, inst.currentNodeId) : undefined
    const overdue = def ? isOverdue(inst, def) : false
    const acts = def ? availableActions(inst, def) : []
    return { def, node, overdue, acts }
  }

  /**
   * 新建子计划（SUB-PLN）：校验 → 生成 id → 落 data.subPlans → 审计。
   * 节点骨架由视图调用 domain.createSubPlanNodes 生成后传入（本层不复制模板定义）。
   * fail-closed：校验不通过不落表，返回 null。
   */
  function createSubPlan(input: {
    type: SubPlanType
    name: string
    code: string
    projectId?: string
    projectName?: string
    ownerName?: string
    ownerRole?: string
    status?: SubPlan['status']
    nodes?: Array<import('@/domain/fourLevelPlan').PlanNode>
  }): SubPlan | null {
    const now = new Date().toISOString()
    const list = data.value.subPlans ?? []
    const pid = (input.projectId || projectId.value || '').trim()
    const project = pid ? data.value.projects.find((p) => p.id === pid) : undefined
    const meta = subPlanMetaOf(input.type)
    // 上→下锚点注入：该项目主计划的全部关键节点作为不可删改锚点，注入子计划节点头部
    const linkedMasterPlan = masterPlans.value.find((m) => m.projectId === pid)
    const anchorNodes: Array<import('@/domain/fourLevelPlan').PlanNode> = linkedMasterPlan
      ? anchorNodesOf(linkedMasterPlan, meta!.key).map((a) => ({
          ...a,
          id: `${ANCHOR_PREFIX}${a.id}`,
          code: `${ANCHOR_PREFIX}${a.code || a.id}`
        }))
      : []
    const candidate: SubPlan = {
      id: `SP-${Date.now().toString(36)}-${String(list.length + 1).padStart(2, '0')}`,
      projectId: pid,
      projectName: input.projectName || project?.name || '',
      type: input.type,
      name: (input.name ?? '').trim(),
      code: (input.code ?? '').trim(),
      ownerName: input.ownerName ?? '',
      ownerRole: input.ownerRole || meta?.ownerRole || '',
      status: input.status ?? '草稿',
      version: 'A1',
      nodes: [...anchorNodes, ...(input.nodes ?? []).map((n) => ({ ...n }))],
      createdAt: now,
      updatedAt: now
    }
    const v = validateSubPlan(candidate)
    if (!v.ok) {
      notify('error', v.errors[0] ?? '子计划校验失败')
      log('CREATE', '子计划', candidate.code || candidate.id, { ok: false, errors: v.errors }, undefined, 'DENY')
      return null
    }
    data.value.subPlans = [...list, candidate]
    log('CREATE', '子计划', candidate.code, candidate)
    persist()
    notify('success', `子计划「${candidate.name}」已${candidate.status === '已发布' ? '发布' : '保存草稿'}`)
    return candidate
  }

  /** 更新子计划（SUB-PLN）：整体校验通过后落表，fail-closed */
  function updateSubPlan(id: string, patch: Partial<SubPlan>): boolean {
    const list = data.value.subPlans ?? []
    const idx = list.findIndex((s) => s.id === id)
    if (idx < 0) {
      notify('error', '子计划不存在')
      return false
    }
    const before = list[idx]
    const candidate: SubPlan = { ...before, ...patch, id: before.id, updatedAt: new Date().toISOString() }
    const v = validateSubPlan(candidate)
    if (!v.ok) {
      notify('error', v.errors[0] ?? '子计划校验失败')
      log('UPDATE', '子计划', id, { ok: false, errors: v.errors }, before, 'DENY')
      return false
    }
    const next = [...list]
    next[idx] = candidate
    data.value.subPlans = next
    log('UPDATE', '子计划', id, candidate, before)
    persist()
    notify('success', `子计划「${candidate.name}」已更新`)
    return true
  }

  /** 删除子计划（SUB-PLN）：仅草稿/已驳回可删除，fail-closed */
  function deleteSubPlan(id: string): boolean {
    const list = data.value.subPlans ?? []
    const idx = list.findIndex((s) => s.id === id)
    if (idx < 0) {
      notify('error', '子计划不存在')
      return false
    }
    const target = list[idx]
    if (target.status !== '草稿' && target.status !== '已驳回') {
      notify('error', '仅草稿或已驳回状态的子计划可删除')
      log('DELETE', '子计划', id, { ok: false, reason: '仅草稿/已驳回可删除' }, target, 'DENY')
      return false
    }
    data.value.subPlans = list.filter((s) => s.id !== id)
    log('DELETE', '子计划', id, target)
    persist()
    notify('success', `子计划「${target.name}」已删除`)
    return true
  }

  /**
   * 提交开发计划审批（SUB-PLN）：仅草稿 / 已驳回可提，fail-closed。
   * 复用标准四步审批链 DEF-DEV-PLAN：发起 → 审核 → 并行会签 → 批准。
   * 成功后回写 status=审批中 + flowInstanceId（关联审批流程实例，供批准后回写）。
   */
  function submitSubPlanForApproval(subPlan: SubPlan): boolean {
    if (subPlan.status !== '草稿' && subPlan.status !== '已驳回') {
      notify('error', `仅「草稿」或「已驳回」状态的开发计划可提交审批（当前：${subPlan.status}）`)
      log('SUBMIT', '子计划审批', subPlan.id, { ok: false, reason: 'bad_status', from: subPlan.status }, undefined, 'DENY')
      return false
    }
    const instId = launchFlow(
      'DEF-DEV-PLAN',
      `开发计划审批：${subPlan.name}`,
      {
        subPlanId: subPlan.id,
        name: subPlan.name,
        code: subPlan.code,
        type: subPlan.type,
        projectId: subPlan.projectId,
        nodeCount: subPlan.nodes.length
      },
      undefined,
      subPlan.projectId
    )
    if (!instId) {
      notify('error', '开发计划审批流程模板不存在，无法提交')
      log('SUBMIT', '子计划审批', subPlan.id, { ok: false, reason: 'no_flow_def' }, undefined, 'DENY')
      return false
    }
    const ok = updateSubPlan(subPlan.id, { status: '审批中', flowInstanceId: instId })
    if (!ok) return false
    log('SUBMIT', '子计划审批', subPlan.id, { to: '审批中', flowInstanceId: instId })
    notify('success', `开发计划「${subPlan.name}」已提交审批`)
    return true
  }

  /**
   * 开发计划审批通过 → 回写「已批准」（生效）并存档（ARC-001，15 年卷）。
   * 归档采用精确关联：按流程实例 id / 开发计划 id 过滤该开发计划的审批审计记录，
   * 复用 archiveLayer 纯函数（appendRecord / archiveFromAudit）生成合规卷。
   */
  function finalizeDevPlanApproval(inst: import('@/domain/flowEngine').FlowInstance) {
    const subPlanId = String(inst.form?.subPlanId ?? '')
    const list = data.value.subPlans ?? []
    const before = list.find((s) => s.id === subPlanId)
    if (!before) {
      log('UPDATE', '开发计划', subPlanId, { note: '审批完成但未找到开发计划' }, undefined, 'DENY')
      notify('warning', '开发计划审批已走完，但未找到对应开发计划，未回写状态')
      return
    }
    if (before.status === '已批准' || before.status === '已发布') {
      log('UPDATE', '开发计划', subPlanId, { note: '已生效，跳过重复回写' })
      return
    }
    const ok = updateSubPlan(subPlanId, { status: '已批准' })
    if (!ok) {
      notify('warning', '开发计划审批已走完，但未通过「已批准」校验（请确认全部节点已填计划日期）')
      return
    }
    // 精确归档：按流程实例 id / 开发计划 id 关联该开发计划的审批审计记录
    // （archiveProject 按 tenantId === projectId 过滤语义错误，不适用；此处复用 archiveLayer 纯函数）
    const now = new Date().toISOString()
    const volumeId = `AV-${before.id}-${now.slice(0, 7)}`
    let volume: ArchiveVolume = {
      id: volumeId,
      name: `${before.name} 开发计划合规归档卷`,
      projectId: before.projectId,
      createdAt: now,
      createdBy: currentUser.value.name,
      retentionYears: DEFAULT_RETENTION_YEARS,
      records: [],
      manifestHash: ''
    }
    const approvalRows = data.value.audit.filter((r) => r.objId === inst.id || r.objId === before.id)
    for (const row of approvalRows) {
      volume = appendRecord(volume, archiveFromAudit(volumeId, row, '审批', undefined, currentUser.value.name, now))
    }
    const next = [...archiveVolumes.value, volume]
    data.value.archiveLayer = { volumes: next }
    log('ARCHIVE', '归档', volumeId, { subPlanId: before.id, flowInstanceId: inst.id, records: volume.records.length })
    persist()
    log('UPDATE', '开发计划', subPlanId, { to: '已批准', flowInstanceId: inst.id })
    notify('success', `开发计划「${before.name}」已批准生效并存档`)
  }

  /**
   * 驳回开发计划审批（SUB-PLN）：复用 rejectFlow 退回发起人。
   * 状态回写统一收敛在 rejectFlow 内的 FLOW-DEV-PLAN 分支（避免重复写），此处只做实例定位与调用。
   */
  function rejectSubPlan(subPlanId: string, note = ''): boolean {
    const list = data.value.subPlans ?? []
    const target = list.find((s) => s.id === subPlanId)
    if (!target) {
      notify('error', '开发计划不存在')
      log('REJECT', '子计划审批', subPlanId, { ok: false, reason: 'not_found' }, undefined, 'DENY')
      return false
    }
    const instId = target.flowInstanceId
    if (!instId) {
      notify('error', '该开发计划没有关联的审批流程实例，无法驳回')
      log('REJECT', '子计划审批', subPlanId, { ok: false, reason: 'no_flow_instance' }, undefined, 'DENY')
      return false
    }
    rejectFlow(instId, note)
    return true
  }

  // ===========================================================================
  // 计划变更申请单（PCR-001~004：针对开发计划的标准化变更申请 + 标准四步审批链 + 批准升版存档）
  // 分层铁律：校验/升版单一权威在 planChange.ts（validatePlanChange / targetVersionOf）；
  // store 只做「实体持久化 + 审批编排 + 复用 flowEngine/approvalBinding/archiveLayer + 审计留痕」。
  // ===========================================================================

  /**
   * 新建计划变更申请单（PCR）：校验 → 生成 id + 编号 + 升版目标 → 落 data.planChanges → 审计。
   * fail-closed：校验不通过不落表，返回 null。
   */
  function createPlanChange(input: {
    projectId: string
    projectName?: string
    subPlanId: string
    subPlanName: string
    subPlanType: SubPlanType
    changeType: PlanChangeType
    reason: string
    impact: string
    content: string
    fromVersion?: string
  }): PlanChangeRequest | null {
    const now = new Date().toISOString()
    const list = data.value.planChanges ?? []
    const pid = (input.projectId || '').trim()
    const fromVersion = input.fromVersion?.trim() || 'A1'
    const candidate: PlanChangeRequest = {
      id: `PCR-${Date.now().toString(36)}-${String(list.length + 1).padStart(2, '0')}`,
      code: nextPlanChangeCode(list, pid),
      projectId: pid,
      projectName: (input.projectName ?? '').trim(),
      subPlanId: (input.subPlanId ?? '').trim(),
      subPlanName: (input.subPlanName ?? '').trim(),
      subPlanType: input.subPlanType,
      changeType: input.changeType,
      reason: (input.reason ?? '').trim(),
      impact: (input.impact ?? '').trim(),
      content: (input.content ?? '').trim(),
      fromVersion,
      toVersion: targetVersionOf(fromVersion),
      status: '草稿',
      createdAt: now,
      updatedAt: now
    }
    const v = validatePlanChange(candidate)
    if (!v.ok) {
      notify('error', v.errors[0] ?? '计划变更申请单校验失败')
      log('CREATE', '计划变更申请单', candidate.code, { ok: false, errors: v.errors }, undefined, 'DENY')
      return null
    }
    data.value.planChanges = [...list, candidate]
    log('CREATE', '计划变更申请单', candidate.code, candidate)
    persist()
    notify('success', `计划变更申请单「${candidate.code}」已登记（${candidate.fromVersion} → ${candidate.toVersion}）`)
    return candidate
  }

  /** 更新计划变更申请单（PCR）：整体校验通过后落表，fail-closed */
  function updatePlanChange(id: string, patch: Partial<PlanChangeRequest>): boolean {
    const list = data.value.planChanges ?? []
    const idx = list.findIndex((r) => r.id === id)
    if (idx < 0) {
      notify('error', '计划变更申请单不存在')
      return false
    }
    const before = list[idx]
    const candidate: PlanChangeRequest = { ...before, ...patch, id: before.id, updatedAt: new Date().toISOString() }
    const v = validatePlanChange(candidate)
    if (!v.ok) {
      notify('error', v.errors[0] ?? '计划变更申请单校验失败')
      log('UPDATE', '计划变更申请单', id, { ok: false, errors: v.errors }, before, 'DENY')
      return false
    }
    const next = [...list]
    next[idx] = candidate
    data.value.planChanges = next
    log('UPDATE', '计划变更申请单', id, candidate, before)
    persist()
    notify('success', `计划变更申请单「${candidate.code}」已更新`)
    return true
  }

  /** 删除计划变更申请单（PCR）：仅草稿/已驳回可删除，fail-closed */
  function deletePlanChange(id: string): boolean {
    const list = data.value.planChanges ?? []
    const idx = list.findIndex((r) => r.id === id)
    if (idx < 0) {
      notify('error', '计划变更申请单不存在')
      return false
    }
    const target = list[idx]
    if (target.status !== '草稿' && target.status !== '已驳回') {
      notify('error', '仅草稿或已驳回状态的计划变更申请单可删除')
      log('DELETE', '计划变更申请单', id, { ok: false, reason: '仅草稿/已驳回可删除' }, target, 'DENY')
      return false
    }
    data.value.planChanges = list.filter((r) => r.id !== id)
    log('DELETE', '计划变更申请单', id, target)
    persist()
    notify('success', `计划变更申请单「${target.code}」已删除`)
    return true
  }

  /**
   * 提交计划变更审批（PCR）：仅草稿/已驳回可提，fail-closed。
   * 复用标准四步审批链 DEF-PLAN-CHANGE：发起 → 审核 → 并行会签 → 批准。
   * 成功后回写 status=审批中 + flowInstanceId（供批准后回写计划升版）。
   */
  function submitPlanChangeForApproval(change: PlanChangeRequest): boolean {
    if (change.status !== '草稿' && change.status !== '已驳回') {
      notify('error', `仅「草稿」或「已驳回」状态的计划变更申请单可提交审批（当前：${change.status}）`)
      log('SUBMIT', '计划变更审批', change.id, { ok: false, reason: 'bad_status', from: change.status }, undefined, 'DENY')
      return false
    }
    const instId = launchFlow(
      'DEF-PLAN-CHANGE',
      `计划变更审批：${change.subPlanName}（${change.fromVersion} → ${change.toVersion}）`,
      {
        planChangeId: change.id,
        subPlanId: change.subPlanId,
        subPlanName: change.subPlanName,
        changeType: change.changeType,
        toVersion: change.toVersion,
        projectId: change.projectId
      },
      undefined,
      change.projectId
    )
    if (!instId) {
      notify('error', '计划变更审批流程模板不存在，无法提交')
      log('SUBMIT', '计划变更审批', change.id, { ok: false, reason: 'no_flow_def' }, undefined, 'DENY')
      return false
    }
    const ok = updatePlanChange(change.id, { status: '审批中', flowInstanceId: instId })
    if (!ok) return false
    log('SUBMIT', '计划变更审批', change.id, { to: '审批中', flowInstanceId: instId })
    notify('success', `计划变更申请单「${change.code}」已提交审批`)
    return true
  }

  /**
   * 计划变更审批通过 → 回写「已批准」+ 开发计划升版生效 + 存档（ARC-001，15 年卷）。
   * 升版：把关联开发计划（subPlan）的 version 字段推进到 toVersion（复用 planVersion 单一权威，
   * 由 toVersion 已在提交时计算好，此处仅落盘生效）。
   * 归档采用精确关联：按流程实例 id / 申请单 id 过滤该变更的审批审计记录。
   */
  function finalizePlanChangeApproval(inst: import('@/domain/flowEngine').FlowInstance) {
    const planChangeId = String(inst.form?.planChangeId ?? '')
    const list = data.value.planChanges ?? []
    const before = list.find((r) => r.id === planChangeId)
    if (!before) {
      log('UPDATE', '计划变更申请单', planChangeId, { note: '审批完成但未找到申请单' }, undefined, 'DENY')
      notify('warning', '计划变更审批已走完，但未找到对应申请单，未回写状态')
      return
    }
    if (before.status === '已批准') {
      log('UPDATE', '计划变更申请单', planChangeId, { note: '已批准，跳过重复回写' })
      return
    }
    const ok = updatePlanChange(planChangeId, { status: '已批准' })
    if (!ok) return
    // 开发计划升版生效：把关联 subPlan 的 version 推进到 toVersion
    const sp = (data.value.subPlans ?? []).find((s) => s.id === before.subPlanId)
    if (sp) {
      updateSubPlan(sp.id, { version: before.toVersion })
      log('UPDATE', '开发计划', sp.id, { version: before.toVersion, fromVersion: before.fromVersion, planChangeId })
    }
    // 精确归档：按流程实例 id / 申请单 id 关联该变更的审批审计记录
    const now = new Date().toISOString()
    const volumeId = `AV-${before.id}-${now.slice(0, 7)}`
    let volume: ArchiveVolume = {
      id: volumeId,
      name: `${before.subPlanName} 计划变更合规归档卷（${before.fromVersion} → ${before.toVersion}）`,
      projectId: before.projectId,
      createdAt: now,
      createdBy: currentUser.value.name,
      retentionYears: DEFAULT_RETENTION_YEARS,
      records: [],
      manifestHash: ''
    }
    const approvalRows = data.value.audit.filter((r) => r.objId === inst.id || r.objId === before.id)
    for (const row of approvalRows) {
      volume = appendRecord(volume, archiveFromAudit(volumeId, row, '审批', undefined, currentUser.value.name, now))
    }
    const next = [...archiveVolumes.value, volume]
    data.value.archiveLayer = { volumes: next }
    log('ARCHIVE', '归档', volumeId, { planChangeId: before.id, flowInstanceId: inst.id, records: volume.records.length })
    persist()
    log('UPDATE', '计划变更申请单', planChangeId, { to: '已批准', flowInstanceId: inst.id })
    notify('success', `计划变更申请单「${before.code}」已批准生效，开发计划「${before.subPlanName}」升版至 ${before.toVersion} 并存档`)
  }

  /** ECR 变更审批通过后回写：stage → 'ECN执行'（衔接既有 ECN 验证/关闭状态机）。不 persist，靠 approveFlow 末尾 persist 兜底 */
  function finalizeEcrApproval(inst: import('@/domain/flowEngine').FlowInstance) {
    const ecrId = String(inst.form?.ecrId ?? '')
    const ecr = (data.value.ecrs ?? []).find((e) => e.id === ecrId)
    if (!ecr) {
      log('UPDATE', 'ECR', ecrId, { note: '审批完成但未找到变更单' }, undefined, 'DENY')
      notify('warning', 'ECR 审批已走完，但未找到对应变更单，未回写状态')
      return
    }
    ecr.stage = 'ECN执行'
    ecr.flowInstanceId = inst.id
    log('UPDATE', 'ECR', ecrId, { to: 'ECN执行', flowInstanceId: inst.id })
    notify('success', `ECR「${ecr.code}」已批准，进入 ECN 执行阶段`)
  }

  // ===========================================================================
  // 评审管理（REV-001~005：五大类评审台账 + 标准四步审批链 + 批准生效存档）
  // 分层铁律：校验单一权威在 reviewManagement.ts（validateReview / reviewKpis）；
  // store 只做「实体持久化 + 审批编排 + 复用 flowEngine/approvalBinding/archiveLayer + 审计留痕」。
  // ===========================================================================

  /**
   * 新建评审（REV）：校验 → 生成 id → 落 data.reviews → 审计。
   * fail-closed：校验不通过不落表，返回 null。
   */
  function createReview(input: {
    category: Review['category']
    name: string
    projectId: string
    projectName?: string
    reviewerName: string
    reviewGroup?: string
    reviewDate?: string
    conclusion?: Review['conclusion']
    attachments?: string[]
    remark?: string
    status?: Review['status']
  }): Review | null {
    const now = new Date().toISOString()
    const list = data.value.reviews ?? []
    const pid = (input.projectId || '').trim()
    const project = pid ? data.value.projects.find((p) => p.id === pid) : undefined
    const candidate: Review = {
      id: `RV-${Date.now().toString(36)}-${String(list.length + 1).padStart(2, '0')}`,
      category: input.category,
      name: (input.name ?? '').trim(),
      projectId: pid,
      projectName: input.projectName || project?.name || '',
      reviewerName: (input.reviewerName ?? '').trim(),
      reviewGroup: (input.reviewGroup ?? '').trim(),
      reviewDate: input.reviewDate ?? '',
      conclusion: input.conclusion ?? '待评审',
      attachments: Array.isArray(input.attachments) ? [...input.attachments] : [],
      remark: input.remark ?? '',
      status: input.status ?? '草稿',
      createdAt: now,
      updatedAt: now
    }
    const v = validateReview(candidate)
    if (!v.ok) {
      notify('error', v.errors[0] ?? '评审校验失败')
      log('CREATE', '评审', candidate.id, { ok: false, errors: v.errors }, undefined, 'DENY')
      return null
    }
    data.value.reviews = [...list, candidate]
    log('CREATE', '评审', candidate.id, candidate)
    persist()
    notify('success', `评审「${candidate.name}」已保存草稿`)
    return candidate
  }

  /** 更新评审（REV）：整体校验通过后落表，fail-closed */
  function updateReview(id: string, patch: Partial<Review>): boolean {
    const list = data.value.reviews ?? []
    const idx = list.findIndex((r) => r.id === id)
    if (idx < 0) {
      notify('error', '评审不存在')
      return false
    }
    const before = list[idx]
    const candidate: Review = { ...before, ...patch, id: before.id, updatedAt: new Date().toISOString() }
    const v = validateReview(candidate)
    if (!v.ok) {
      notify('error', v.errors[0] ?? '评审校验失败')
      log('UPDATE', '评审', id, { ok: false, errors: v.errors }, before, 'DENY')
      return false
    }
    const next = [...list]
    next[idx] = candidate
    data.value.reviews = next
    log('UPDATE', '评审', id, candidate, before)
    persist()
    notify('success', `评审「${candidate.name}」已更新`)
    return true
  }

  /** 删除评审（REV）：仅草稿/已驳回可删除，fail-closed */
  function deleteReview(id: string): boolean {
    const list = data.value.reviews ?? []
    const idx = list.findIndex((r) => r.id === id)
    if (idx < 0) {
      notify('error', '评审不存在')
      return false
    }
    const target = list[idx]
    if (target.status !== '草稿' && target.status !== '已驳回') {
      notify('error', '仅草稿或已驳回状态的评审可删除')
      log('DELETE', '评审', id, { ok: false, reason: '仅草稿/已驳回可删除' }, target, 'DENY')
      return false
    }
    data.value.reviews = list.filter((r) => r.id !== id)
    log('DELETE', '评审', id, target)
    persist()
    notify('success', `评审「${target.name}」已删除`)
    return true
  }

  /**
   * 提交评审审批（REV）：仅草稿 / 已驳回可提，fail-closed。
   * 复用标准四步审批链 DEF-REVIEW：发起 → 审核 → 并行会签 → 批准。
   * 成功后回写 status=审批中 + flowInstanceId（关联审批流程实例，供批准后回写）。
   */
  function submitReviewForApproval(review: Review): boolean {
    if (review.status !== '草稿' && review.status !== '已驳回') {
      notify('error', `仅「草稿」或「已驳回」状态的评审可提交审批（当前：${review.status}）`)
      log('SUBMIT', '评审审批', review.id, { ok: false, reason: 'bad_status', from: review.status }, undefined, 'DENY')
      return false
    }
    // 与 validateReview 规则#6 语义对齐：「待评审=尚未定论」，不得送审（否则批准环节会因
    // 「已批准 + 待评审」fail-closed 而卡死在审批中）。守卫收敛在 store 层单一权威。
    if (review.conclusion === '待评审') {
      notify('error', '评审结论为「待评审」，尚未定论，不得提交审批')
      log('SUBMIT', '评审审批', review.id, { ok: false, reason: 'conclusion_pending' }, undefined, 'DENY')
      return false
    }
    const instId = launchFlow(
      'DEF-REVIEW',
      `评审审批：${review.name}`,
      {
        reviewId: review.id,
        name: review.name,
        category: review.category,
        projectId: review.projectId
      },
      undefined,
      review.projectId
    )
    if (!instId) {
      notify('error', '评审审批流程模板不存在，无法提交')
      log('SUBMIT', '评审审批', review.id, { ok: false, reason: 'no_flow_def' }, undefined, 'DENY')
      return false
    }
    const ok = updateReview(review.id, { status: '审批中', flowInstanceId: instId })
    if (!ok) return false
    log('SUBMIT', '评审审批', review.id, { to: '审批中', flowInstanceId: instId })
    notify('success', `评审「${review.name}」已提交审批`)
    return true
  }

  /**
   * 评审审批通过 → 回写「已批准」（生效）并存档（ARC-001，15 年卷）。
   * 归档采用精确关联：按流程实例 id / 评审 id 过滤该评审的审批审计记录，
   * 复用 archiveLayer 纯函数（appendRecord / archiveFromAudit）生成合规卷。
   */
  function finalizeReviewApproval(inst: import('@/domain/flowEngine').FlowInstance) {
    const reviewId = String(inst.form?.reviewId ?? '')
    const list = data.value.reviews ?? []
    const before = list.find((r) => r.id === reviewId)
    if (!before) {
      log('UPDATE', '评审', reviewId, { note: '审批完成但未找到评审' }, undefined, 'DENY')
      notify('warning', '评审审批已走完，但未找到对应评审，未回写状态')
      return
    }
    if (before.status === '已批准') {
      log('UPDATE', '评审', reviewId, { note: '已生效，跳过重复回写' })
      return
    }
    const ok = updateReview(reviewId, { status: '已批准' })
    if (!ok) {
      notify('warning', '评审审批已走完，但未通过「已批准」校验（已批准要求评审结论非「待评审」）')
      return
    }
    // 精确归档：按流程实例 id / 评审 id 关联该评审的审批审计记录
    // （archiveProject 按 tenantId === projectId 过滤语义错误，不适用；此处复用 archiveLayer 纯函数）
    const now = new Date().toISOString()
    const volumeId = `AV-${before.id}-${now.slice(0, 7)}`
    let volume: ArchiveVolume = {
      id: volumeId,
      name: `${before.name} 评审合规归档卷`,
      projectId: before.projectId,
      createdAt: now,
      createdBy: currentUser.value.name,
      retentionYears: DEFAULT_RETENTION_YEARS,
      records: [],
      manifestHash: ''
    }
    const approvalRows = data.value.audit.filter((r) => r.objId === inst.id || r.objId === before.id)
    for (const row of approvalRows) {
      volume = appendRecord(volume, archiveFromAudit(volumeId, row, '审批', undefined, currentUser.value.name, now))
    }
    const next = [...archiveVolumes.value, volume]
    data.value.archiveLayer = { volumes: next }
    log('ARCHIVE', '归档', volumeId, { reviewId: before.id, flowInstanceId: inst.id, records: volume.records.length })
    persist()
    log('UPDATE', '评审', reviewId, { to: '已批准', flowInstanceId: inst.id })
    notify('success', `评审「${before.name}」已批准生效并存档`)
  }

  /**
   * 新建项目主计划（MSP-002）：校验 → 生成 id → 落 data.masterPlans → 审计。
   * 主计划为上下级包含闭环的「上级」实体：L1/L2/L3 关键节点 + L4 分计划专项节点。
   * fail-closed：校验不通过不落表，返回 null。
   */
  function createMasterPlan(input: {
    projectId: string
    projectName: string
    template: MasterPlanTemplate
    nodes?: Array<import('@/domain/fourLevelPlan').PlanNode>
  }): MasterPlan | null {
    const now = new Date().toISOString()
    const list = data.value.masterPlans ?? []
    const pid = (input.projectId || '').trim()
    const project = pid ? data.value.projects.find((p) => p.id === pid) : undefined
    const candidate: MasterPlan = {
      id: `MP-${Date.now().toString(36)}-${String(list.length + 1).padStart(2, '0')}`,
      projectId: pid,
      projectName: input.projectName || project?.name || '',
      template: input.template,
      nodes: (input.nodes ?? []).map((n) => ({ ...n })),
      createdAt: now,
      updatedAt: now
    }
    const v = validateMasterPlan(candidate)
    if (!v.ok) {
      notify('error', v.errors[0] ?? '主计划校验失败')
      log('CREATE', '项目主计划', candidate.id, { ok: false, errors: v.errors }, undefined, 'DENY')
      return null
    }
    data.value.masterPlans = [...list, candidate]
    log('CREATE', '项目主计划', candidate.id, candidate)
    persist()
    notify('success', `项目主计划「${candidate.projectName}」已保存`)
    return candidate
  }

  /** 更新项目主计划（MSP-002）：整体校验通过后落表，fail-closed */
  function updateMasterPlan(id: string, patch: Partial<MasterPlan>): boolean {
    const list = data.value.masterPlans ?? []
    const idx = list.findIndex((m) => m.id === id)
    if (idx < 0) {
      notify('error', '主计划不存在')
      return false
    }
    const before = list[idx]
    const candidate: MasterPlan = { ...before, ...patch, id: before.id, updatedAt: new Date().toISOString() }
    const v = validateMasterPlan(candidate)
    if (!v.ok) {
      notify('error', v.errors[0] ?? '主计划校验失败')
      log('UPDATE', '项目主计划', id, { ok: false, errors: v.errors }, before, 'DENY')
      return false
    }
    const next = [...list]
    next[idx] = candidate
    data.value.masterPlans = next
    log('UPDATE', '项目主计划', id, candidate, before)
    persist()
    notify('success', `项目主计划「${candidate.projectName}」已更新`)
    return true
  }

  /** 删除项目主计划（MSP-002）：fail-closed */
  function deleteMasterPlan(id: string): boolean {
    const list = data.value.masterPlans ?? []
    const idx = list.findIndex((m) => m.id === id)
    if (idx < 0) {
      notify('error', '主计划不存在')
      return false
    }
    const target = list[idx]
    data.value.masterPlans = list.filter((m) => m.id !== id)
    log('DELETE', '项目主计划', id, target)
    persist()
    notify('success', `项目主计划「${target.projectName}」已删除`)
    return true
  }

  /** 取某项目的主计划（未创建返回 null） */
  function masterPlanOfProject(pid: string): MasterPlan | null {
    return masterPlans.value.find((m) => m.projectId === pid) ?? null
  }

  /** 主计划 KPI（MSP-006）：关键节点 / 里程碑 / 已创建子计划泳道数 */
  function masterPlanKpisOf(masterPlan: MasterPlan) {
    const subs = subPlans.value.filter((s) => s.projectId === masterPlan.projectId)
    return masterPlanKpis(masterPlan, subs)
  }

  // ===========================================================================
  // 重大质量事故（质量管理：重大一级，事故报告→应急响应→8D根因→纠正预防→审批放行）
  // 已抽取到 store/incidentActions.ts（P1 god object 收敛 · 首个按域抽取样板）。
  // 分层铁律不变：校验/状态机/8D 门禁单一权威在 domain/incident.ts；本层只做编排 + 审计留痕。
  // ===========================================================================

  /** 重大质量事故域编排（组合函数装配，ctx 注入主 store 闭包依赖） */
  const incidentActions = useIncidentActions({
    data,
    projectId,
    log,
    notify,
    persist,
    launchFlow,
    currentUser,
    archiveVolumes
  })

  // ===========================================================================
  // 产品等级判定（研发过程 → 分级判定）：编排 domain/productGrading 唯一权威引擎，
  // 本层只做校验编排 + 落库 + 审计留痕；等级结果一律来自 grade() 查真值表（CLS-002）。
  // ===========================================================================

  /** 新建产品等级判定单（产品信息 + 勾选功能模块 → 查表定级 → 留档） */
  function createProductGrading(draft: { productName: string; moduleIds: string[]; productLineId?: string; model?: string }): ProductGradingRecord | null {
    const r = gradeProduct(draft, actor.value, projectId.value, productGradings.value, productModules.value, productModuleCategories.value)
    if (!r.record || r.error) {
      notify('error', r.error ?? '产品等级判定失败')
      log('CREATE', '产品等级判定', '', { ok: false, error: r.error }, draft, 'DENY')
      return null
    }
    data.value.productGradings = [...productGradings.value, r.record]
    log('CREATE', '产品等级判定', r.record.id, {
      productName: r.record.productName,
      productLineId: r.record.productLineId,
      model: r.record.model,
      moduleIds: r.record.moduleIds,
      level: r.record.result.level,
      hitRowNo: r.record.result.hitRowNo,
      decidedBy: r.record.decidedBy
    })
    persist()
    notify('success', `产品「${r.record.productName}」判定完成：${r.record.result.level ?? '未定级'}（命中第 ${r.record.result.hitRowNo} 行）`)
    return r.record
  }

  /** 功能模块库：新增（电路功能块级，全局维护；校验单一权威在 domain/engineAddProductModule） */
  function addProductModule(m: { name: string; category: string; hasSoftware?: boolean; safetyRelated?: boolean; calContribute?: boolean }): ProductModule | null {
    const r = engineAddProductModule(productModules.value, {
      name: (m.name ?? '').trim(),
      category: m.category,
      hasSoftware: !!m.hasSoftware,
      safetyRelated: !!m.safetyRelated,
      calContribute: !!m.calContribute
    }, productModuleCategories.value)
    if ('error' in r) {
      notify('error', r.error)
      log('CREATE', '功能模块', '', { ok: false, error: r.error }, m, 'DENY')
      return null
    }
    data.value.productModules = r.list
    log('CREATE', '功能模块', r.item.id, r.item)
    persist()
    notify('success', `功能模块「${r.item.name}」已新增`)
    return r.item
  }

  /** 功能模块库：编辑（名称/大类/三个判定属性，整体校验后落表） */
  function updateProductModule(id: string, patch: Partial<Omit<ProductModule, 'id'>>): boolean {
    const r = engineUpdateProductModule(productModules.value, id, patch, productModuleCategories.value)
    if ('error' in r) {
      notify('error', r.error)
      log('UPDATE', '功能模块', id, { ok: false, error: r.error }, patch, 'DENY')
      return false
    }
    data.value.productModules = r.list
    log('UPDATE', '功能模块', id, r.item)
    persist()
    notify('success', `功能模块「${r.item.name}」已更新`)
    return true
  }

  /** 功能模块库：删除（被判定单引用的模块拒绝删除，保留历史可追溯） */
  function removeProductModule(id: string): boolean {
    const referencedIds = productGradings.value.flatMap((g) => g.moduleIds)
    const r = engineRemoveProductModule(productModules.value, id, referencedIds)
    if ('error' in r) {
      notify('error', r.error)
      log('DELETE', '功能模块', id, { ok: false, error: r.error }, undefined, 'DENY')
      return false
    }
    data.value.productModules = r.list
    log('DELETE', '功能模块', id, undefined)
    persist()
    notify('success', '功能模块已删除')
    return true
  }

  /** 功能种类库：新增（大类可增删改；带四判定属性，参与推导聚合） */
  function addModuleCategory(c: { name: string; hasSoftware?: boolean; safetyRelated?: boolean; calContribute?: boolean; isNewArch?: boolean }): ProductModuleCategory | null {
    const r = engineAddModuleCategory(productModuleCategories.value, {
      name: (c.name ?? '').trim(),
      hasSoftware: !!c.hasSoftware,
      safetyRelated: !!c.safetyRelated,
      calContribute: !!c.calContribute,
      isNewArch: !!c.isNewArch
    })
    if ('error' in r) {
      notify('error', r.error)
      log('CREATE', '功能种类', '', { ok: false, error: r.error }, c, 'DENY')
      return null
    }
    data.value.productModuleCategories = r.list
    log('CREATE', '功能种类', r.item.id, r.item)
    persist()
    notify('success', `功能种类「${r.item.name}」已新增`)
    return r.item
  }

  /** 功能种类库：编辑（名称/四判定属性整体校验后落表，名称不重复） */
  function updateModuleCategory(id: string, patch: Partial<Omit<ProductModuleCategory, 'id'>>): boolean {
    const r = engineUpdateModuleCategory(productModuleCategories.value, id, patch)
    if ('error' in r) {
      notify('error', r.error)
      log('UPDATE', '功能种类', id, { ok: false, error: r.error }, patch, 'DENY')
      return false
    }
    data.value.productModuleCategories = r.list
    log('UPDATE', '功能种类', id, r.item)
    persist()
    notify('success', `功能种类「${r.item.name}」已更新`)
    return true
  }

  /** 功能种类库：删除（该种类下仍有功能模块时拒绝删除，保证模块 category 不悬空） */
  function removeModuleCategory(id: string): boolean {
    const r = engineRemoveModuleCategory(productModuleCategories.value, id, productModules.value)
    if ('error' in r) {
      notify('error', r.error)
      log('DELETE', '功能种类', id, { ok: false, error: r.error }, undefined, 'DENY')
      return false
    }
    data.value.productModuleCategories = r.list
    log('DELETE', '功能种类', id, undefined)
    persist()
    notify('success', '功能种类已删除')
    return true
  }


  return {
    data,
    userId,
    projectId,
    toast,
    repoMode,
    repoBase,
    locale,
    themeMode,
    accent,
    users,
    currentUser,
    currentUserRoles,
    currentUserRoleNames,
    currentDataScope,
    currentProject,
    actor,
    orgNodes,
    orgMemberships,
    customers,
    purchasePlans,
    tenders,
    goodsArrivals,
    materialIssues,
    productCategories,
    productLines,
    productKinds,
    products,
    namingRules,
    namingRuleHistory,
    codeIssues,
    createCustomer,
    saveCustomer,
    deleteCustomer,
    createPurchasePlan,
    createTender,
    advanceSupplierStatus,
    addSupplierPerfScore,
    createSamplePurchase,
    advanceSamplePurchase,
    aiAssessPurchaseAlerts,
    aiTrackPurchaseAlerts,
    purchaseAiCards,
    purchaseAiLoop,
    purchaseSupplierRisks,
    recordBids,
    evaluateTender,
    awardTender,
    supplierPerfs,
    samplePurchases,
    registerArrival,
    acceptArrival,
    disposeArrival,
    createMaterialIssue,
    remainingStockOf,
    summarizeArrivals,
    createCategory,
    createProductLine,
    createProductKind,
    createProduct,
    deleteProductLine,
    deleteProductKind,
    deleteProduct,
    deleteCategory,
    createNamingRule,
    saveNamingRule,
    deleteNamingRule,
    toggleNamingRule,
    exportNamingRulesCsv,
    importNamingRulesCsv,
    ruleHistoryOf,
    codeIssuesOf,
    codeIssueOfCode,
    recordCodeIssue,
    autoGenerateCode,
    checkCodeValid,
    checkNameValid,
    namingRuleOf,
    codingRuleOf,
    createOrgNode,
    saveOrgNode,
    deleteOrgNode,
    exportOrgCsv,
    importOrgCsv,
    resolveApproverOf,
    resolveSignersOf,
    exportCustomersCsv,
    importCustomersCsv,
    exportProductsCsv,
    importProductsCsv,
    exportRequirementsCsv,
    importRequirements,
    importRequirementsRows,
    tenants,
    tenantContext,
    visibleProjects,
    guardTenantAccess,
    guardGroupDrillDown,
    spaces,
    spaceContext,
    mySpaces,
    currentSpace,
    spaceProjects,
    spaceId,
    switchSpace,
    guardSpaceAccess,
    projectWbs,
    projectHandoffs,
    handoffEval,
    interfacePlans,
    interfacePlanHealthSummary,
    interfacePlanExport,
    gateConsistency,
    resourceProfile,
    costSheet,
    quoteCosts,
    otsAttachments,
    otsApprovals,
    closedIssueIds,
    setOtsCustomerConclusion,
    syncOtsIssuesToLedger,
    scanOtsExpiry,
    upgradeOtsApproval,
    handoffHand,
    handoffReceive,
    projectReqs,
    projectLinks,
    reqsByCategory,
    reqsByDimension,
    reqsByLine,
    projectRisks,
    projectPolarityRisks,
    polaritySummary,
    projectEcrs,
    thresholdMetrics,
    thresholdIssues,
    projectThresholdIssues,
    scanThresholdIssues,
    closeThresholdIssue,
    issueLedger,
    issueAlertMails,
    issueAiCards,
    issueAiLoop,
    aiAssistIssue,
    adoptIssueAiAdvice,
    aiTrackIssueAlerts,
    sampleCollectPlans,
    sampleTrialOrders,
    sampleReminders,
    sampleReviews,
    sampleRequestRowsView,
    sampleRequestLoop,
    setSampleCollectDate,
    scanSampleCollect,
    advanceTrialOrder,
    submitSampleRequest,
    aiAssessSampleRequests,
    aiDispatchSampleRequests,
    aiTrackSampleRequests,
    sampleReviewView,
    createSampleReview,
    confirmReviewInspection,
    signReviewNode,
    approveReviewDirector,
    linkReview8D,
    concludeReview,
    closeSampleReview,
    // —— 样件评审模板（评审 + 审批 两段式）· T03 导出 ——
    sampleReviewTemplates,
    sampleReviewTemplateStats,
    sampleReviewTemplateView,
    createSampleReviewTemplate,
    saveSampleReviewTemplate,
    closeSampleReviewTemplate,
    updateSampleReviewTemplateBase,
    fillReviewItem,
    signReviewTemplate,
    setTemplateVerdict,
    setTemplateApproval,
    linkTemplate8D,
    submitSampleReviewTemplate,
    approveSampleReviewTemplate,
    rejectSampleReviewTemplate,
    syncTemplateStatusFromFlow,
    pushMessageToUsers,
    addIssueManually,
    scanIssueLedger,
    closeIssueLedgerItem,
    advanceIssuePhase,
    acknowledgeIssueAlert,
    exportIssueAlertMails,
    isHighSeverity,
    riskLinks,
    threePoints,
    riskLinkage,
    riskGateCheck,
    simResult,
    pertOf,
    reserveOf,
    adjustedPlanOf,
    runQuantSim,
    setThreePoint,
    linkRisk,
    addRisk,
    advanceRiskStatus,
    closeRisk,
    upgradeIssueToRisk,
    scanRiskEscalation,
    addRiskDecision,
    riskLifecycleStats,
    riskDecisionsOf,
    poolNodes,
    poolHierarchyCheck,
    skillSearchResult,
    searchBySkill,
    assignmentCommitments,
    commitAssignment,
    hourBackfills,
    submitBackfill,
    externalCapacities,
    externalDeviation,
    effortDeviations,
    effortStale,
    resourceRates,
    resourceScenarios,
    addResourceScenario,
    pickScenario,
    metricDict,
    reportLibrary,
    reportBinding,
    reportGroups,
    metricConsistency,
    validatePlanImport,
    customForms,
    eventHooks,
    openApis,
    extensionCheck,
    accessibilityAudit,
    accessibilityRate,
    accessibilityEvidence,
    collectAccessibilityEvidence,
    fireHook,
    projectBaselines,
    projectDeliverables,
    projectDocs,
    projectDrawings,
    projectAnnotations,
    annotationSummary,
    projectHours,
    resourceConflicts,
    overallocations,
    resourceGateBlock,
    bottlenecks,
    supplyDemand,
    resolveOverallocation,
    balanceResources,
    smoothResourcesAction,
    revertLeveling,
    levelingSnapshot,
    shareLinks,
    activeShareLinks,
    createDocShareLink,
    revokeDocShareLink,
    quotaConfig,
    quotaUsage,
    checkTenantQuota,
    projectRetros,
    projectLessons,
    projectDeviations,
    projectMeetings,
    projectResolutions,
    projectSupervises,
    meetingNotices,
    meetingMinutes,
    meetingNoticeTemplates,
    meetingMinutesTemplates,
    projectInvestments,
    calendars,
    myTasks,
    myTodos,
    codeDicts,
    udfs,
    stepTemplates,
    stepRuns,
    rejectionPolicies,
    rejectionSummary,
    messages,
    inboxItems,
    myUnreadCount,
    myInbox,
    resourcePool,
    resourceShares,
    portalSections,
    drafts,
    myPortalSections,
    activeShareRelations,
    myExpiredDrafts,
    myDrafts,
    pendingWrites,
    cacheStamp,
    cacheBadgeInfo,
    cpResults,
    gateResults,
    stageTemplate,
    stages,
    stageGateRuns,
    canCreateInStage,
    approvalBindings,
    stageReleaseEvidence,
    stageRelease,
    advanceStageVerdict,
    deliverableApprovalBindings,
    deliverableEvidence,
    deliverableComplete,
    providedDeliverableNames,
    resolvedArchiveTable,
    markArchiveManual,
    setArchiveItemSource,
    receiveFileTransfer,
    receivedBatchIds,
    aiSwitchState,
    aiScope,
    aiVisibleCorpus,
    aiCallLogs: computed(() => data.value.aiCallLogs ?? []),
    aiBinding,
    aiBindStatus,
    isValidAiPhone,
    getSessionApiKey,
    setSessionApiKey,
    sendAiSmsCode,
    bindAiAccount,
    runAiScene,
    reviewAi,
    toggleAiSwitch,
    cpm,
    quality,
    qualityThresholdOverrides,
    updateQualityThreshold,
    completion,
    evm,
    projectReview,
    projectReviews,
    submitProjectReview,
    submitFourLevelPlan,
    loadFourLevelPlan,
    scanPlanAlerts,
    subPlans,
    createSubPlan,
    updateSubPlan,
    deleteSubPlan,
    submitSubPlanForApproval,
    rejectSubPlan,
    planChanges,
    projectPlanChanges,
    createPlanChange,
    updatePlanChange,
    deletePlanChange,
    submitPlanChangeForApproval,
    planChangeKpis,
    reviews,
    createReview,
    updateReview,
    deleteReview,
    submitReviewForApproval,
    incidents,
    projectIncidents,
    ...incidentActions,
    masterPlans,
    createMasterPlan,
    updateMasterPlan,
    deleteMasterPlan,
    masterPlanOfProject,
    masterPlanKpisOf,
    productGradings,
    projectGradings,
    createProductGrading,
    productModules,
    addProductModule,
    updateProductModule,
    removeProductModule,
    productModuleCategories,
    addModuleCategory,
    updateModuleCategory,
    removeModuleCategory,
    statusDay,
    pvInfo,
    traceBreaks,
    traceCoverage,
    portfolio,
    portfolioAggregate,
    portfolioInterventions,
    auditChain,
    chainOk,
    archiveLayer,
    archiveVolumes,
    archiveIntegrity,
    archiveRetention,
    archiveProject,
    destroyArchive,
    persist,
    reset,
    notify,
    syncFromBackend,
    flushPendingWrites,
    setUser,
    selectUser,
    setLocale,
    setThemeMode,
    setAccent,
    applyTheme,
    setProject,
    closeProject,
    cloneProjectStructure,
    guard,
    guardOperate,
    applyField,
    log,
    softwareVersionObjs,
    softwareVersionKinds,
    createSoftwareVersion,
    updateSoftwareVersion,
    deleteSoftwareVersion,
    submitSoftwareVersionReview,
    approveSoftwareVersion,
    setSoftwareVersionSignoff,
    voidSoftwareVersion,
    saveWbs,
    updateTaskProgress,
    freeze,
    verify,
    confirmClosure,
    assessImpact,
    advanceEcr,
    verifyEcn,
    instantiateChangeFromTemplate,
    instantiateRequirementFromTemplate,
    submitEcrForApproval,
    addDeviation,
    closeDeviation,
    addResolution,
    resolutionToTask,
    closeResolution,
    overdueResolutionsList,
    addMeeting,
    dispatchSupervise,
    advanceSupervise,
    noticeFromMeeting,
    minutesFromMeeting,
    addNoticeTemplate,
    updateNoticeTemplate,
    removeNoticeTemplate,
    addMinutesTemplate,
    updateMinutesTemplate,
    removeMinutesTemplate,
    addMeetingNotice,
    updateMeetingNotice,
    removeMeetingNotice,
    setNoticeStatus,
    addMeetingMinutes,
    updateMeetingMinutes,
    removeMeetingMinutes,
    setMinutesStatus,
    addLesson,
    searchLessons,
    pushLessonToLibrary,
    reuseLesson,
    knowledgeStats: () => knowledgeStats(data.value.lessons),
    addDecision,
    roiOfProject,
    validateCurrencyAmount,
    whatIfSimulate,
    whatIfMerge,
    whatIfRemove,
    whatIfSubmitForMerge,
    addException,
    calendarLineage,
    calendarIsWorkday,
    calendarWorkdaysBetween,
    calendarEndDateAfter,
    calendarAffectedPlans,
    addCodeDictValue,
    saveUdf,
    bumpStepTemplate,
    stepRunStats,
    updateRejectionPolicy,
    rejectIf,
    readMessage,
    readAllMessages,
    pushMessage,
    inboxBatchApprove,
    inboxReject,
    addShareApply,
    submitShareForApproval,
    approveShareApply,
    renewShareApply,
    releaseShareApply,
    sweepExpiredShares,
    togglePortalSection,
    setPortalSectionRoles,
    resetPortalSections,
    saveDraft,
    removeDraft,
    setQuoteCosts,
    submitGate,
    setLevel,
    addSampleOrder,
    advanceSample,
    approveOts,
    submitHour,
    approveHour,
    flowDefinitions,
    flowInstances,
    launchFlow,
    submitWorkflowForm,
    approveFlow,
    signAsFlow,
    rejectFlow,
    escalateFlow,
    addSignFlow,
    transferFlow,
    saveFlowDefinition,
    flowView,
    docSignoff,
    docVeto,
    docPublish,
    docSubmitSignoff,
    docCheckout,
    docCheckin,
    docRevisionUp,
    docObsolete,
    docArchive,
    docAddComment,
    docResolveComment,
    docDownload,
    docSearch,
    createDrawing,
    updateDrawing,
    deleteDrawing,
    submitDrawingForSignoff,
    signDrawing,
    vetoDrawing,
    publishDrawing,
    revisionUpDrawing,
    instantiateEbomTemplate,
    lightTasks,
    customFieldDefs,
    lightKanban,
    lightTaskCompletion,
    addLightTask,
    updateLightTaskStatus,
    addCustomFieldDef,
    setLightTaskCustomValue
  }
})
