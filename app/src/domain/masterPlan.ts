/**
 * 项目主计划领域引擎（MSP-001~006，单一权威）
 *
 * 定位：魔程化解管理系统的核心——「项目主计划（上级）⇄ 子计划（下级）」上下级包含闭环。
 *   上级包含下级，下级必须承接上级，双向投影：
 *     - 下→上（泳道投影）：主计划各泳道显示对应子计划的真实关键节点；
 *     - 上→下（锚点注入）：各子计划必须包含主计划该泳道的全部关键节点（L1 里程碑 + L2 闸门 + L3 控制活动），
 *       作为不可删改的约束锚点，子计划节点时间不得晚于锚点。
 *
 * 数据模型（与 subPlan.ts 同构，统一用 fourLevelPlan.PlanNode）：
 *   - MasterPlan 落库为实体：{ id, projectId, projectName, template, nodes, createdAt, updatedAt }；
 *   - nodes 统一为 PlanNode[]：L1/L2/L3 为主计划自身关键节点（里程碑/闸门/控制活动），
 *     L4 为各分计划专项节点（按 code 前缀/名称关键词归集到 7 个分计划泳道）。
 *
 * 红线：
 *   - 纯函数、零 DOM、零 vue/pinia（ARC-001）；
 *   - 上下级包含关系判定逻辑单一权威，禁止调用方自造；
 *   - 7 个子计划泳道 key 与 subPlan.ts.SUB_PLAN_KEYS 一致（st/hw/sw/tv/pr/md/op）。
 */

import type { PlanNode } from './fourLevelPlan'
import {
  SUB_PLAN_KEYS,
  SUB_PLAN_TYPE_META,
  type SubPlan,
  type SubPlanKey
} from './subPlan'
import { resolveSubPlanKey } from './projectMasterPlan'

/** 主计划模板类型（A/B/C/D，APQP 裁剪） */
export type MasterPlanTemplate = 'A' | 'B' | 'C' | 'D'

/** 主计划实体（落库，上级） */
export interface MasterPlan {
  /** 主计划 id */
  id: string
  /** 关联项目 id（主计划项目专用） */
  projectId: string
  /** 关联项目名（冗余展示） */
  projectName: string
  /** 裁剪模板类型 */
  template: MasterPlanTemplate
  /** 主计划节点：L1/L2/L3 关键节点 + L4 分计划专项节点 */
  nodes: PlanNode[]
  createdAt: string
  updatedAt: string
}

/** 主计划校验输入 */
export type MasterPlanInput = Pick<MasterPlan, 'projectId' | 'projectName' | 'template' | 'nodes'>

/** 校验结果 */
export interface MasterPlanValidationResult {
  ok: boolean
  errors: string[]
}

/**
 * 主计划整体校验（MSP-002 单一权威，fail-closed）。
 *  1. 必须关联项目；
 *  2. 模板必须是 A/B/C/D 之一；
 *  3. 至少 1 个节点；
 *  4. 至少 1 个 L1 里程碑（主计划必须有客户里程碑作为时间基准）；
 *  5. 节点 id 必须唯一。
 */
export function validateMasterPlan(input: MasterPlanInput): MasterPlanValidationResult {
  const errors: string[] = []
  if (!input.projectId || !input.projectId.trim()) errors.push('主计划必须关联项目')
  if (!['A', 'B', 'C', 'D'].includes(input.template)) errors.push('主计划模板类型非法')
  if (!Array.isArray(input.nodes) || input.nodes.length === 0) {
    errors.push('主计划至少需要一个节点')
  } else {
    const l1 = input.nodes.filter((n) => n.level === 'L1')
    if (l1.length === 0) errors.push('主计划至少需要一个 L1 里程碑节点')
    const ids = new Set<string>()
    for (const n of input.nodes) {
      if (ids.has(n.id)) errors.push(`主计划节点 id 重复：${n.id}`)
      ids.add(n.id)
    }
  }
  return { ok: errors.length === 0, errors }
}

/** 主计划关键节点：L1 里程碑 + L2 闸门 + L3 控制活动（level !== 'L4'） */
export function masterKeyNodes(nodes: PlanNode[]): PlanNode[] {
  return nodes.filter((n) => n.level === 'L1' || n.level === 'L2' || n.level === 'L3')
}

/** 主计划 L1 里程碑节点（客户里程碑，时间基准） */
export function masterMilestones(nodes: PlanNode[]): PlanNode[] {
  return nodes.filter((n) => n.level === 'L1')
}

/**
 * 主计划某泳道（分计划）的 L4 专项节点（MSP-003 单一权威）。
 * 复用 projectMasterPlan.resolveSubPlanKey 的归属判定（code 前缀 > 名称关键词 > line），
 * 保证「主计划泳道」与「子计划」对同一个 L4 节点的归属认知一致。
 */
export function masterLaneNodes(nodes: PlanNode[], key: SubPlanKey): PlanNode[] {
  return nodes.filter((n) => n.level === 'L4' && resolveSubPlanKey(n) === key)
}

/**
 * 上→下：子计划必须包含的主计划锚点节点（MSP-004 单一权威）。
 *
 * 主计划各泳道的「全部关键节点」注入到对应子计划作为约束锚点：
 *   - 锚点 = 主计划关键节点（L1 里程碑 + L2 闸门 + L3 控制活动，level !== 'L4'）——
 *     这些节点是全局时间基准，每个分计划都必须承接；
 *   - 锚点在子计划中「不可删改」：由视图/存储层保证，引擎提供锚点识别依据（code 前缀 MPA-）。
 *
 * 返回：该子计划必须承接的主计划关键节点（按 level 顺序 L1→L2→L3，同层按 date 升序）。
 */
export function anchorNodesOf(masterPlan: MasterPlan, key: SubPlanKey): PlanNode[] {
  void key // 锚点为主计划全局关键节点，各分计划一致；key 保留用于未来按泳道差异化扩展
  const keys = masterKeyNodes(masterPlan.nodes)
  const order: Record<string, number> = { L1: 0, L2: 1, L3: 2 }
  return [...keys].sort((a, b) => {
    const lo = (order[a.level] ?? 9) - (order[b.level] ?? 9)
    if (lo !== 0) return lo
    return (a.date || '').localeCompare(b.date || '')
  })
}

/** 锚点节点 code 前缀（子计划中识别「这是主计划注入的锚点，不可删改」） */
export const ANCHOR_PREFIX = 'MPA-'

/** 判定一个子计划节点是否为主计划注入的锚点（MSP-004 单一权威） */
export function isAnchorNode(node: PlanNode): boolean {
  return (node.code || '').startsWith(ANCHOR_PREFIX)
}

/**
 * 下→上：主计划各泳道投影（MSP-005 单一权威）。
 *
 * 把「已创建子计划」的真实节点投影到主计划对应泳道：
 *   - 泳道顺序 = SUB_PLAN_KEYS（st/hw/sw/tv/pr/md/op）；
 *   - 每个泳道取该项目下、对应类型子计划的节点（排除主计划注入的锚点，锚点已由主计划关键节点承载）；
 *   - 未创建对应子计划 → 泳道 nodes 为空（视图据此显示空 + 引导）。
 *
 * @param subPlans 该项目下已创建的子计划列表（由调用方按 projectId 过滤后传入）
 */
export function masterPlanLaneProjection(
  subPlans: SubPlan[]
): Array<{ key: SubPlanKey; name: string; hue: string; nodes: PlanNode[] }> {
  return SUB_PLAN_TYPE_META.map((meta) => {
    const matched = subPlans.filter((s) => s.type === meta.type)
    const nodes = matched.flatMap((s) =>
      s.nodes.filter((n) => !isAnchorNode(n))
    )
    return { key: meta.key, name: meta.type, hue: meta.hue, nodes }
  })
}

/**
 * 下→上：某类型子计划是否已创建（用于主计划泳道「空态引导」）。
 */
export function hasSubPlanOfType(subPlans: SubPlan[], key: SubPlanKey): boolean {
  const meta = SUB_PLAN_TYPE_META.find((m) => m.key === key)
  if (!meta) return false
  return subPlans.some((s) => s.type === meta.type)
}

/** 主计划 KPI 汇总 */
export interface MasterPlanKpis {
  /** 关键节点数（L1+L2+L3） */
  keyNodes: number
  /** L1 里程碑数 */
  milestones: number
  /** L1 里程碑已完成数（有 actualDate） */
  milestonesDone: number
  /** 已创建子计划泳道数（0~7） */
  subPlansSynced: number
  /** 子计划泳道总数（恒 7） */
  subPlansTotal: number
}

/** 主计划 KPI 汇总（MSP-006 单一权威） */
export function masterPlanKpis(masterPlan: MasterPlan, subPlans: SubPlan[]): MasterPlanKpis {
  const keys = masterKeyNodes(masterPlan.nodes)
  const l1 = masterMilestones(masterPlan.nodes)
  const done = l1.filter((n) => !!n.actualDate).length
  const synced = SUB_PLAN_KEYS.filter((k) => hasSubPlanOfType(subPlans, k)).length
  return {
    keyNodes: keys.length,
    milestones: l1.length,
    milestonesDone: done,
    subPlansSynced: synced,
    subPlansTotal: SUB_PLAN_KEYS.length
  }
}

/**
 * 锚点时间校验：子计划节点时间不得晚于其承接的主计划锚点时间（MSP-004 单一权威）。
 * 返回违规列表（子计划节点 name + 锚点 name + 原因），空数组 = 通过。
 */
export interface AnchorTimingViolation {
  nodeName: string
  anchorName: string
  reason: string
}

export function validateAnchorTiming(
  subPlanNodes: PlanNode[],
  anchors: PlanNode[]
): AnchorTimingViolation[] {
  const violations: AnchorTimingViolation[] = []
  const anchorDateMap = new Map<string, string>()
  for (const a of anchors) {
    if (a.date) anchorDateMap.set(a.name, a.date)
  }
  for (const n of subPlanNodes) {
    if (!n.date) continue
    for (const [aName, aDate] of anchorDateMap) {
      // 子计划节点日期早于/等于锚点才合规；晚于锚点即违规
      if (n.date > aDate) {
        violations.push({
          nodeName: n.name,
          anchorName: aName,
          reason: `「${n.name}」计划日期 ${n.date} 晚于主计划锚点「${aName}」${aDate}`
        })
        break // 一个节点只报一条，避免重复
      }
    }
  }
  return violations
}
