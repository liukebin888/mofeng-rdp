/**
 * 重大质量事故领域引擎（质量管理：重大一级，仅重大事故应急上报闭环）
 *
 * 定位：在「质量管理」菜单组新增「重大质量事故」台账，
 *   生命周期六态：事故报告(登记) → 应急响应 → 调查与根因 → 纠正预防 → 审批中 → 已关闭。
 *   根因分析复用项目已有 8D 八步（defect.ts 的 EIGHT_D_STEPS / canClose8D），
 *   关键环节（提交审批 / 审批放行）接入标准四步审批链（approvalBinding.ts）。
 *
 * 需求裁决（用户三轮拍板，直接采信）：
 *   - 仅重大一级：事故不分级，聚焦重大质量事故的应急上报；
 *   - 含审批流闭环：提交审批 / 审批放行接审批流；
 *   - 复用 8D 方法：根因分析复用 8D 八步（D1~D8），与问题闭环/样件评审的 8D 关联。
 *
 * 红线：
 *   - 纯函数、零 DOM、零 vue/pinia（ARC-001），可直接被 vitest 调用；
 *   - 复用 defect.ts 的 EIGHT_D_STEPS / canClose8D，禁止复制八步定义；
 *   - 状态机顺序推进 + 审批门禁 fail-closed，禁止调用方自造判定。
 */
import { EIGHT_D_STEPS, canClose8D, type EightDStep, type Issue8D } from './defect'

/** 事故生命周期六态（顺序即展示顺序） */
export const INCIDENT_STATUSES = [
  '事故报告',
  '应急响应',
  '调查与根因',
  '纠正预防',
  '审批中',
  '已关闭'
] as const

export type IncidentStatus = (typeof INCIDENT_STATUSES)[number]

/** 审批前的工作四态（可手动顺序推进；进入「审批中」必须走提交审批） */
export const PRE_APPROVAL_INCIDENT_STATUSES: IncidentStatus[] = [
  '事故报告',
  '应急响应',
  '调查与根因',
  '纠正预防'
]

/** 重大质量事故台账实体（仅重大一级，不分级） */
export interface QualityIncident {
  id: string
  /** 关联项目 id */
  projectId: string
  /** 事故编号（同一项目内递增，如 QI-001） */
  code: string
  /** 事故标题 */
  title: string
  /** 事故描述 */
  description: string
  /** 发生时间（YYYY-MM-DD） */
  occurredAt: string
  /** 发生地点 */
  location: string
  /** 产品线（可选） */
  productLine?: string
  /** 平台（可选） */
  platform?: string
  /** 报告人 */
  reporter: string
  /** 重大性说明（可选） */
  severityNote?: string
  /** 应急响应措施（应急响应环节填写） */
  emergencyAction?: string
  /** 生命周期状态 */
  status: IncidentStatus
  /** 关联审批流程实例 id（提交审批后写入，批准/驳回后据此回写） */
  flowInstanceId?: string
  /** 已完成的 8D 步骤（复用 EIGHT_D_STEPS 的 D1~D8） */
  completed8DSteps: EightDStep[]
  /** 根因（D4 根因须验证） */
  rootCause?: string
  /** 根因是否已验证 */
  rootCauseVerified?: boolean
  /** 纠正措施（D5/D6） */
  correctiveAction?: string
  /** 预防措施（D7） */
  preventiveAction?: string
  /** 验证人（D8 关闭前验证） */
  verifiedBy?: string
  /** 关闭时间（审批放行后写入） */
  closedAt?: string
  createdAt: string
}

/**
 * 状态机：事故生命周期顺序推进 + 审批门禁。
 *
 * 规则（fail-closed）：
 *   - 顺序推进：事故报告 → 应急响应 → 调查与根因 → 纠正预防 → 审批中 → 已关闭，只能前进一格；
 *   - 审批中 → 已关闭 须审批通过（approved=true）；
 *   - 审批中 → 纠正预防 允许（审批驳回退回）；
 *   - 其余任意跨态 / 回退 / 自转一律拒绝。
 */
export function canTransition(
  from: IncidentStatus,
  to: IncidentStatus,
  opts: { approved?: boolean } = {}
): { ok: boolean; reason?: string } {
  const fromIdx = INCIDENT_STATUSES.indexOf(from)
  const toIdx = INCIDENT_STATUSES.indexOf(to)
  if (fromIdx < 0 || toIdx < 0) return { ok: false, reason: '非法事故状态' }
  if (from === to) return { ok: false, reason: '状态未变化' }
  if (from === '审批中' && to === '已关闭') {
    return opts.approved
      ? { ok: true }
      : { ok: false, reason: '审批中 → 已关闭 须审批通过' }
  }
  if (from === '审批中' && to === '纠正预防') return { ok: true }
  if (toIdx === fromIdx + 1) return { ok: true }
  return { ok: false, reason: `不允许从「${from}」流转到「${to}」` }
}

/** 事故整体校验（fail-closed：标题/描述/发生时间/报告人必填） */
export function validateIncident(
  input: Partial<QualityIncident>
): { ok: boolean; errors: string[] } {
  const errors: string[] = []
  if (!input.title || !String(input.title).trim()) errors.push('事故标题不能为空')
  if (!input.description || !String(input.description).trim()) errors.push('事故描述不能为空')
  if (!input.occurredAt || !String(input.occurredAt).trim()) errors.push('发生时间不能为空')
  if (!input.reporter || !String(input.reporter).trim()) errors.push('报告人不能为空')
  if (input.status !== undefined && !(INCIDENT_STATUSES as readonly string[]).includes(input.status)) {
    errors.push('事故状态非法')
  }
  return { ok: errors.length === 0, errors }
}

/**
 * 事故是否满足「提交审批」门禁（8D 八步齐备 + D4 根因验证 + 纠正/预防措施齐备）。
 * 复用 canClose8D（缺步不可关闭 + D4 根因须验证），不复制八步定义。
 */
export function incidentApprovalReady(incident: QualityIncident): { ok: boolean; blockers: string[] } {
  const blockers: string[] = []
  const d8 = canClose8D({
    completedSteps: incident.completed8DSteps ?? [],
    rootCause: incident.rootCause,
    rootCauseVerified: incident.rootCauseVerified
  } as Issue8D)
  if (!d8.ok) blockers.push(d8.reason ?? '8D 缺步不可提交')
  if (!incident.correctiveAction || !String(incident.correctiveAction).trim()) {
    blockers.push('缺少纠正措施')
  }
  if (!incident.preventiveAction || !String(incident.preventiveAction).trim()) {
    blockers.push('缺少预防措施')
  }
  return { ok: blockers.length === 0, blockers }
}

/**
 * 事故能否关闭：8D 八步齐备（复用 canClose8D）+ 根因验证 + 纠正/预防措施齐备 + 审批通过。
 */
export function canCloseIncident(
  incident: QualityIncident,
  approved: boolean
): { ok: boolean; blockers: string[] } {
  const ready = incidentApprovalReady(incident)
  const blockers = [...ready.blockers]
  if (!approved) blockers.push('尚未审批通过')
  return { ok: blockers.length === 0, blockers }
}

/** 事故 KPI 汇总（总数 / 按状态计数） */
export interface IncidentKpis {
  total: number
  byStatus: Record<IncidentStatus, number>
}

/** 事故 KPI 汇总（总数 / 六态计数，单一权威） */
export function incidentKpis(incidents: QualityIncident[]): IncidentKpis {
  const byStatus = {} as Record<IncidentStatus, number>
  for (const s of INCIDENT_STATUSES) byStatus[s] = 0
  for (const i of incidents) {
    if (byStatus[i.status] !== undefined) byStatus[i.status]++
  }
  return { total: incidents.length, byStatus }
}

/** 事故编号：同一项目内递增，如 QI-001 / QI-002 */
export function nextIncidentCode(incidents: QualityIncident[], projectId: string): string {
  const max = incidents
    .filter((i) => i.projectId === projectId && /^QI-\d+$/.test(i.code))
    .reduce((acc, i) => {
      const n = Number(i.code.slice(3))
      return Number.isFinite(n) && n > acc ? n : acc
    }, 0)
  return `QI-${String(max + 1).padStart(3, '0')}`
}

/** 8D 八步常量透出（视图勾选复用 defect.ts 同一份定义，禁止另造） */
export const INCIDENT_8D_STEPS = EIGHT_D_STEPS
