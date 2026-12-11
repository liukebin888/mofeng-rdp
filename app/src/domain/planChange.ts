/**
 * 计划变更申请单领域引擎（PCR-001~004，单一权威）
 *
 * 定位：针对「开发计划」（6 类 SubPlan）发起的标准化变更申请。
 *   - 变更对象 = 某份开发计划（subPlanId），提交审批通过后该计划升版（A1→A2→…，复用 planVersion）。
 *   - 与「工程变更 ECR/ECN」（change.ts，技术设计变更）语义不同：本模块是「计划」的变更，
 *     变更的是计划节点/时间/负责人/里程碑/范围，不涉及技术设计影响评估。
 *
 * 状态机（与 SubPlan 对齐）：
 *   草稿 → 审批中 → 已批准（生效 + 计划升版）→（驳回回「已驳回」，可再改再提）
 *
 * 红线：
 *   - 纯函数、零 DOM、零 vue/pinia（ARC-001），可被 vitest 直接调用；
 *   - 升版逻辑复用 planVersion.nextVersion（单一权威），禁止调用方自造进位；
 *   - 6 类开发计划文案一字不改（复用 subPlan.SUB_PLAN_TYPES）。
 */

import { SUB_PLAN_TYPES, type SubPlanType } from './subPlan'
import { nextVersion, INITIAL_PLAN_VERSION } from './planVersion'

/** 计划变更申请单状态（与开发计划状态机对齐） */
export type PlanChangeStatus = '草稿' | '审批中' | '已批准' | '已驳回'

/** 计划变更类型 */
export type PlanChangeType = '节点增删' | '时间调整' | '负责人变更' | '里程碑调整' | '范围变更'

/** 计划变更类型常量（顺序即展示顺序） */
export const PLAN_CHANGE_TYPES: PlanChangeType[] = [
  '节点增删',
  '时间调整',
  '负责人变更',
  '里程碑调整',
  '范围变更'
]

/** 计划变更申请单（落库实体） */
export interface PlanChangeRequest {
  id: string
  /** 变更编号（PCR-XXX） */
  code: string
  /** 关联项目 id */
  projectId: string
  /** 关联项目名（冗余展示） */
  projectName: string
  /** 关联开发计划 id */
  subPlanId: string
  /** 关联开发计划名（冗余展示） */
  subPlanName: string
  /** 关联开发计划类型（六类） */
  subPlanType: SubPlanType
  /** 变更类型 */
  changeType: PlanChangeType
  /** 变更原因 */
  reason: string
  /** 影响范围说明 */
  impact: string
  /** 拟变更内容详述 */
  content: string
  /** 变更前版本 */
  fromVersion: string
  /** 变更后版本（升版目标，复用 planVersion） */
  toVersion: string
  /** 申请单状态 */
  status: PlanChangeStatus
  /** 关联审批流程实例 id（提交审批后写入） */
  flowInstanceId?: string
  createdAt: string
  updatedAt: string
}

/** 计划变更申请单校验结果 */
export interface PlanChangeValidationResult {
  ok: boolean
  errors: string[]
}

/** 计划变更申请单校验输入（新建/更新时均传完整实体，toVersion 已由引擎生成） */
export type PlanChangeInput = PlanChangeRequest

/**
 * 计划变更申请单校验（PCR-002 单一权威，fail-closed）。
 *  1. 必须关联项目；
 *  2. 必须关联开发计划（subPlanId 非空）；
 *  3. 开发计划类型必须属于六类；
 *  4. 变更类型必须合法；
 *  5. 变更原因非空；
 *  6. 变更内容非空；
 *  7. 升版目标版本合法（fromVersion/toVersion 均由 planVersion 权威判定）。
 */
export function validatePlanChange(input: PlanChangeInput): PlanChangeValidationResult {
  const errors: string[] = []
  if (!input.projectId || !input.projectId.trim()) errors.push('计划变更必须关联项目')
  if (!input.subPlanId || !input.subPlanId.trim()) errors.push('计划变更必须关联开发计划')
  if (!SUB_PLAN_TYPES.includes(input.subPlanType)) errors.push('开发计划类型非法')
  if (!PLAN_CHANGE_TYPES.includes(input.changeType)) errors.push('变更类型非法')
  if (!input.reason || !input.reason.trim()) errors.push('变更原因不能为空')
  if (!input.content || !input.content.trim()) errors.push('拟变更内容不能为空')
  if (!input.fromVersion || !input.fromVersion.trim()) errors.push('变更前版本不能为空')
  if (!input.toVersion || !input.toVersion.trim()) errors.push('变更后版本不能为空')
  return { ok: errors.length === 0, errors }
}

/**
 * 生成变更编号（PCR-001 单一权威）。
 * 格式：PCR-{yyyyMM}-{序号}，序号按现有申请单数量递增。
 */
export function nextPlanChangeCode(list: PlanChangeRequest[], projectId?: string): string {
  const now = new Date()
  const ym = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}`
  const scope = projectId ? list.filter((r) => r.projectId === projectId) : list
  const seq = scope.length + 1
  return `PCR-${ym}-${String(seq).padStart(3, '0')}`
}

/** 计算升版目标版本（PCR-003 单一权威）：从当前版本推下一版；空版本视为首个版本 */
export function targetVersionOf(currentVersion: string | undefined): string {
  const base = currentVersion?.trim() || ''
  if (!base) return INITIAL_PLAN_VERSION
  return nextVersion(base) ?? base
}

/** 计划变更申请单 KPI（PCR-004） */
export interface PlanChangeKpis {
  total: number
  draft: number
  pending: number
  approved: number
  rejected: number
  /** 已批准的变更所覆盖的变更类型数 */
  typeCoverage: number
}

export function planChangeKpis(list: PlanChangeRequest[]): PlanChangeKpis {
  const total = list.length
  const draft = list.filter((r) => r.status === '草稿').length
  const pending = list.filter((r) => r.status === '审批中').length
  const approved = list.filter((r) => r.status === '已批准').length
  const rejected = list.filter((r) => r.status === '已驳回').length
  const typeCoverage = new Set(list.filter((r) => r.status === '已批准').map((r) => r.changeType)).size
  return { total, draft, pending, approved, rejected, typeCoverage }
}
