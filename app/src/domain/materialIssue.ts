/**
 * 物料领用单领域引擎（单一权威）
 *
 * 定位：采购物料从「已验收合格入库」领用，形成「采购 → 入库 → 领用」闭环。
 *   领用单为内部台账（不走审批流），成本归属自动从来源采购计划带出，
 *   归属维度二选一：项目专用（必选项目） / 共用（不选项目）。
 *
 * 纪律：纯函数、零 DOM、零 vue/pinia（ARC-001）；剩余可领用量口径只此一处。
 */

import type { GoodsArrival } from './goodsArrival'

/** 成本归属维度（与采购计划 PurchasePlan.costAttribution 对齐，文案一字不差） */
export const COST_ATTRIBUTIONS = ['项目专用', '共用'] as const

/** 成本归属类型 */
export type CostAttribution = (typeof COST_ATTRIBUTIONS)[number]

/** 领用明细行：每行关联一条到货验收单（库存来源） */
export interface MaterialIssueItem {
  /** 来源到货验收单 id */
  goodsArrivalId: string
  /** 物料编码（从来源带出，可空） */
  materialCode?: string
  /** 物料/零件名称（从来源带出） */
  itemName: string
  /** 规格型号（从来源采购计划带出，可空） */
  spec?: string
  /** 单位 */
  unit: string
  /** 领用数量 */
  quantity: number
  /** 成本科目代码（可选） */
  costCode?: string
}

/** 物料领用单 */
export interface MaterialIssue {
  id: string
  /** 领用单号（MAT-ISS-xxx） */
  code: string
  /** 领用日期 */
  issueDate: string
  /** 领用人 */
  requester: string
  /** 用途 */
  purpose: string
  /** 成本归属（自动从来源采购计划带出） */
  costAttribution: CostAttribution
  /** 关联项目（项目专用时必填，共用为空） */
  projectName: string
  /** 领用明细 */
  items: MaterialIssueItem[]
  /** 状态（内部台账固定为「已领用」） */
  status: string
}

/** 创建领用单的输入（id/code/status 由调用方补齐） */
export interface MaterialIssueInput {
  issueDate: string
  requester: string
  purpose: string
  costAttribution: CostAttribution
  projectName: string
  items: MaterialIssueItem[]
}

/** 校验/操作结果 */
export interface MaterialIssueResult {
  ok: boolean
  reason?: string
}

/** 单条到货验收单的合格入库量（验收合格取 quantity；部分合格取 acceptedQty） */
export function acceptedQtyOf(arrival: Pick<GoodsArrival, 'quantity' | 'acceptResult' | 'acceptedQty'>): number {
  if (arrival.acceptResult === '合格') return arrival.quantity
  return arrival.acceptedQty ?? 0
}

/**
 * 某到货验收单的剩余可领用量 = 合格入库量 − 已领用累计（所有领用单中引用该单的明细数量之和）。
 */
export function remainingOf(arrival: Pick<GoodsArrival, 'id' | 'quantity' | 'acceptResult' | 'acceptedQty'>, issues: MaterialIssue[]): number {
  const issued = issues.reduce((sum, mi) => {
    return sum + mi.items.filter((it) => it.goodsArrivalId === arrival.id).reduce((s, it) => s + it.quantity, 0)
  }, 0)
  return Math.max(0, acceptedQtyOf(arrival) - issued)
}

/** 某到货验收单当前是否可领用（已验收合格且有剩余可领用量） */
export function isIssueable(arrival: Pick<GoodsArrival, 'id' | 'quantity' | 'acceptResult' | 'acceptedQty'>, issues: MaterialIssue[]): boolean {
  return acceptedQtyOf(arrival) > 0 && remainingOf(arrival, issues) > 0
}

/** 从到货验收单列表中筛出「已验收合格且剩余可领用量 > 0」的可领用来源 */
export function issueableArrivals(arrivals: GoodsArrival[], issues: MaterialIssue[]): GoodsArrival[] {
  return arrivals.filter((a) => isIssueable(a, issues))
}

/**
 * 校验领用单（fail-closed）：
 *   - 至少一条明细；
 *   - 成本归属须为「项目专用 / 共用」二选一；
 *   - 项目专用 → 必填项目；共用 → 禁填项目；
 *   - 每条明细须关联存在的到货验收单、数量 > 0，且不超该单剩余可领用量。
 */
export function validateMaterialIssue(
  input: MaterialIssueInput,
  arrivals: GoodsArrival[],
  issues: MaterialIssue[]
): MaterialIssueResult {
  if (!COST_ATTRIBUTIONS.includes(input.costAttribution)) {
    return { ok: false, reason: '成本归属须为「项目专用」或「共用」' }
  }
  if (input.costAttribution === '项目专用') {
    if (!input.projectName || !input.projectName.trim()) {
      return { ok: false, reason: '项目专用物料须关联项目' }
    }
  } else {
    if (input.projectName && input.projectName.trim()) {
      return { ok: false, reason: '共用物料不得关联项目' }
    }
  }
  if (!input.items || input.items.length === 0) {
    return { ok: false, reason: '领用单至少须包含一条领用明细' }
  }
  // 本单内累计领用量：goodsArrivalId -> 已累计数量（同单多行合计防超领）
  const inIssueAccumulated = new Map<string, number>()
  for (const it of input.items) {
    if (!it.goodsArrivalId) {
      return { ok: false, reason: '领用明细缺少来源到货验收单' }
    }
    if (!(it.quantity > 0)) {
      return { ok: false, reason: `物料「${it.itemName || it.goodsArrivalId}」领用数量须 ≥ 1` }
    }
    const arrival = arrivals.find((a) => a.id === it.goodsArrivalId)
    if (!arrival) {
      return { ok: false, reason: `来源到货验收单「${it.goodsArrivalId}」不存在` }
    }
    if (acceptedQtyOf(arrival) <= 0) {
      return { ok: false, reason: `到货验收单「${arrival.code}」尚无合格入库量，不可领用` }
    }
    const alreadyAccumulated = inIssueAccumulated.get(it.goodsArrivalId) ?? 0
    const remaining = remainingOf(arrival, issues) - alreadyAccumulated
    if (it.quantity > remaining) {
      return { ok: false, reason: `物料「${it.itemName || arrival.code}」领用数量 ${it.quantity} 超出剩余可领用量 ${remaining}` }
    }
    inIssueAccumulated.set(it.goodsArrivalId, alreadyAccumulated + it.quantity)
  }
  return { ok: true }
}
