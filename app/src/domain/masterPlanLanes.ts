/**
 * 主计划九泳道分配引擎（单一权威）
 *
 * 定位：把 APQP 模板裁剪出的节点，分配到「项目主计划」空白板的 9 个泳道上。
 *   九泳道（从上到下固定顺序）：
 *     1. 项目主计划 —— L1 里程碑 + L2 闸门 + 项目管理类控制活动
 *     2. 市场开发计划 —— 市场/商务线
 *     3. 结构开发计划 —— 结构线
 *     4. 硬件开发计划 —— 硬件线
 *     5. 软件开发计划 —— 软件线
 *     6. 测试和验证计划 —— 测试线 + 试验线 + 质量线
 *     7. 过程开发计划 —— 过程/体系线 + 试制线 + 制造线
 *     8. 模具开发计划 —— 模具线
 *     9. 外购外协件开发计划 —— 供应链
 *
 * 红线：
 *   - 纯函数、零 DOM、零 vue/pinia（ARC-001）
 *   - 泳道定义与节点分配逻辑单一权威，禁止视图层自造映射
 */

import type { ApqpNode, ApqpSpecialty } from './apqpFlow'
import { APQP_PHASES } from './apqpFlow'
import type { ApqpDeliverable } from './apqpDeliverable'

/** 泳道 key（前端逻辑顺序不可错） */
export type LaneKey = 'mp' | 'mkt' | 'st' | 'hw' | 'sw' | 'tv' | 'pr' | 'md' | 'op'

/** 泳道定义 */
export interface Lane {
  key: LaneKey
  name: string
  hue: string
}

/** 九泳道（从上到下固定顺序） */
export const LANES: Lane[] = [
  { key: 'mp', name: '项目主计划', hue: '#dc2626' },
  { key: 'mkt', name: '市场开发计划', hue: '#0ea5e9' },
  { key: 'st', name: '结构开发计划', hue: '#f59e0b' },
  { key: 'hw', name: '硬件开发计划', hue: '#06b6d4' },
  { key: 'sw', name: '软件开发计划', hue: '#8b5cf6' },
  { key: 'tv', name: '测试和验证计划', hue: '#10b981' },
  { key: 'pr', name: '过程开发计划', hue: '#f43f5e' },
  { key: 'md', name: '模具开发计划', hue: '#db2777' },
  { key: 'op', name: '外购外协件开发计划', hue: '#6366f1' }
]

/** 专项线 → 泳道 key 映射（十专项归并到 9 泳道） */
export const SPECIALTY_TO_LANE: Record<ApqpSpecialty, LaneKey> = {
  结构线: 'st',
  硬件线: 'hw',
  软件线: 'sw',
  测试线: 'tv',
  试验线: 'tv',
  '过程/体系线': 'pr',
  模具线: 'md',
  试制线: 'pr',
  制造线: 'pr',
  供应链: 'op'
}

/**
 * 责任部门/角色 → 泳道映射（MPS-LANE-001 单一权威，2026-12-07 重构）。
 *
 * 语义（用户裁决）：项目主计划泳道「仅保留项目经理负责的工作」，
 * 其余工作按「责任部门/角色」分流到各自专项泳道；多部门共同负责的节点一分为 N。
 *
 * 匹配规则：对节点的每个责任部门/角色做「包含」匹配（keywords 任一命中即归该泳道）。
 * 顺序即优先级：先匹配更特异的词（模具/采购/硬件/软件），再匹配过程/结构/测试/质量。
 * 项目管理类（项目经理/项目部/项目综合科）→ mp（主计划泳道，即「保留」）。
 */
const ROLE_TO_LANE_RULES: Array<{ key: LaneKey; keywords: string[] }> = [
  { key: 'md', keywords: ['模具'] },
  { key: 'op', keywords: ['采购', '供应商', '供应链', '外协', '外购'] },
  { key: 'hw', keywords: ['硬件'] },
  { key: 'sw', keywords: ['软件'] },
  { key: 'pr', keywords: ['工艺', '过程', '制造', '产线', '试制', '包装', '注塑', '冲压', '镭雕', '移印', 'SMT', '机械', '电气', '电控', 'CNC', '线切割', '装配', 'IE'] },
  { key: 'st', keywords: ['结构', '系统工程师'] },
  { key: 'tv', keywords: ['试验', '实验', '测试', '质量', '计量', '认可', '验收'] },
  { key: 'mkt', keywords: ['客户经理', '市场', '销售'] },
  { key: 'mp', keywords: ['项目经理', '项目部', '项目综合科'] }
]

/** 单个责任部门/角色文本 → 泳道 key（未命中返回 null） */
export function roleToLane(role: string): LaneKey | null {
  if (!role) return null
  for (const rule of ROLE_TO_LANE_RULES) {
    if (rule.keywords.some((kw) => role.includes(kw))) return rule.key
  }
  return null
}

/**
 * 从节点的输出物清单提取全部「责任角色」（去重、保序）。
 *
 * 口径（MPS-LANE-003）：优先用 owner（负责人/角色，精确区分「硬件工程师 vs 软件工程师」）；
 * 仅当所有输出物都无 owner 时才回退用 dept（部门）。刻意不用 dept 参与多泳道拆分，
 * 因「电子」等部门的 owner 横跨硬件+软件，按 dept 拆分会把软件节点错误拖进硬件泳道。
 */
function rolesOfNode(node: ApqpNode): string[] {
  const owners: string[] = []
  const depts: string[] = []
  const pushOwner = (v?: string) => {
    if (v && !owners.includes(v)) owners.push(v)
  }
  const pushDept = (v?: string) => {
    if (v && !depts.includes(v)) depts.push(v)
  }
  const dls = node.deliverables as ApqpDeliverable[] | undefined
  if (Array.isArray(dls) && dls.length) {
    for (const d of dls) {
      pushOwner(d.owner)
      pushDept(d.dept)
    }
  }
  // 骨架节点（无输出物）用 defaultOwnerRole 兜底
  if (node.defaultOwnerRole) pushOwner(node.defaultOwnerRole)
  // owner 全部缺失才用 dept 兜底（极少数活动可能未填 owner）
  return owners.length ? owners : depts
}

/** 节点归入哪个泳道（单一权威）：L4 专项按 specialty；其余按责任部门/角色分流 */
export function laneOfNode(node: ApqpNode): LaneKey {
  if (node.level === 'L4' && node.specialty) {
    return SPECIALTY_TO_LANE[node.specialty] ?? 'mp'
  }
  // L3 控制活动：按责任部门/角色分流（MPS-LANE-001）
  const lane = laneKeyOfRoles(rolesOfNode(node))
  if (lane) return lane
  return 'mp'
}

/** 责任部门/角色列表 → 首个命中的泳道 key（未命中返回 null） */
function laneKeyOfRoles(roles: string[]): LaneKey | null {
  for (const r of roles) {
    const lane = roleToLane(r)
    if (lane) return lane
  }
  return null
}

/**
 * 节点应分配的泳道 key 列表（单一权威，MPS-LANE-002）。
 *
 * 规则：
 *  1. L4 专项节点 → 单泳道（SPECIALTY_TO_LANE）。
 *  2. L3 活动节点 → 按「全部责任部门/角色」分流：
 *     - 多部门共同负责 → 一分为 N，每个责任部门对应的泳道各放一份（去重、按 LANES 顺序）。
 *     - 单一部门 → 单泳道。
 *     - 仅项目管理类 → 留在 mp 主计划泳道。
 *     - 完全无部门信息 → 回退 laneOfNode（最终 mp）。
 */
export function laneKeysOf(node: ApqpNode): LaneKey[] {
  if (node.level === 'L4' && node.specialty) {
    return [SPECIALTY_TO_LANE[node.specialty] ?? 'mp']
  }
  const keys: LaneKey[] = []
  for (const r of rolesOfNode(node)) {
    const lane = roleToLane(r)
    if (lane && !keys.includes(lane)) keys.push(lane)
  }
  // 按 LANES 固定顺序稳定排序，保证多部门节点在各泳道的先后一致
  const order = new Map(LANES.map((l, i) => [l.key, i]))
  keys.sort((a, b) => (order.get(a) ?? 0) - (order.get(b) ?? 0))
  if (keys.length) return keys
  return [laneOfNode(node)]
}

/**
 * L3 控制活动 → 专项泳道关键词（MPS-LANE-001 兼容保留）。
 * 说明：2026-12-07 起泳道分配改由「责任部门/角色」驱动（ROLE_TO_LANE_RULES），
 * 本函数作为 name 关键词兜底保留，供兼容/测试使用。
 */
const LANE_KEYWORD_RULES: Array<{ key: LaneKey; keywords: string[] }> = [
  { key: 'md', keywords: ['模具'] },
  { key: 'op', keywords: ['外协', '外购'] },
  { key: 'hw', keywords: ['硬件'] },
  { key: 'sw', keywords: ['软件'] },
  { key: 'pr', keywords: ['过程设计', '过程文件', '过程验证', '初始工艺', '自动化产线', '工装设备', '试生产', '产线'] },
  { key: 'st', keywords: ['3D数据', '零件认可', '结构'] },
  { key: 'tv', keywords: ['DV实验', 'PV实验', 'PV报告', '验证计划', '试验'] }
]

/** 按名称关键词识别 L3 活动所属专项泳道（未命中返回 null，留在主计划泳道） */
export function laneKeywordOf(name: string): LaneKey | null {
  for (const rule of LANE_KEYWORD_RULES) {
    if (rule.keywords.some((kw) => name.includes(kw))) return rule.key
  }
  return null
}

/**
 * 把 APQP 节点分配到各泳道（单一权威）。
 * 返回按 LANES 顺序的 6 个桶，每个桶含该泳道的节点列表（节点按全局时序升序）。
 */
export function distributeToLanes(
  nodes: ApqpNode[],
  lanes: Lane[] = LANES
): Array<{ key: LaneKey; name: string; hue: string; nodes: ApqpNode[] }> {
  const buckets = new Map<LaneKey, ApqpNode[]>()
  for (const lane of lanes) buckets.set(lane.key, [])
  for (const n of nodes) {
    // 拆分节点（前期技术交流/需求与范围定义）一分为 N，同时进入多个专项泳道
    for (const key of laneKeysOf(n)) {
      buckets.get(key)?.push(n)
    }
  }
  return lanes.map((lane) => ({
    key: lane.key,
    name: lane.name,
    hue: lane.hue,
    nodes: sortByGlobalOrder(buckets.get(lane.key) ?? [])
  }))
}

/** 全局时序键（阶段 order + 节点 order），用于跨泳道统一对齐 */
export function globalOrderOf(n: ApqpNode): number {
  const p = APQP_PHASES.find((x) => x.code === n.phase)
  return (p?.order ?? 0) * 1000 + (n.order ?? 0)
}

/** 按全局时序升序排序（单一权威），保证各泳道节点相对位置一致 */
export function sortByGlobalOrder(nodes: ApqpNode[]): ApqpNode[] {
  return [...nodes].sort((a, b) => globalOrderOf(a) - globalOrderOf(b))
}

/**
 * 节点在统一时间轴上的「占位位置」（0~1，百分比）。
 *
 * 空白模板下节点日期尚未填写，为保证「九个计划共用同一时间基准、时序统一」，
 * 用节点的全局时序（阶段 + 次序）均匀映射到时间轴上：
 *   - 全局最早的节点 → 0，最晚 → 1
 *   - 同阶段/同次序的节点（不同泳道）落在同一 x 位置，实现跨泳道对齐。
 *
 * 单一权威：视图不得自造占位位置算法。
 */
export function placeholderPos(nodes: ApqpNode[], node: ApqpNode): number {
  const sorted = sortByGlobalOrder(nodes)
  if (!sorted.length) return 0
  const total = sorted.length - 1 || 1
  const idx = sorted.findIndex((n) => n.id === node.id)
  if (idx < 0) return 0
  return idx / total
}
