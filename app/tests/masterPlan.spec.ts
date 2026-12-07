/**
 * 项目主计划领域引擎独立 QA 用例（MSP）
 * 覆盖：validateMasterPlan fail-closed / masterKeyNodes / masterMilestones /
 *       anchorNodesOf（上→下锚点注入）/ isAnchorNode / ANCHOR_PREFIX /
 *       masterPlanLaneProjection（下→上泳道投影）/ hasSubPlanOfType /
 *       masterPlanKpis / validateAnchorTiming
 */
import { describe, expect, it } from 'vitest'
import {
  ANCHOR_PREFIX,
  anchorNodesOf,
  hasSubPlanOfType,
  isAnchorNode,
  masterKeyNodes,
  masterMilestones,
  masterPlanKpis,
  masterPlanLaneProjection,
  validateAnchorTiming,
  validateMasterPlan,
  type MasterPlan,
  type MasterPlanInput
} from '@/domain/masterPlan'
import { createSubPlanNodes, type SubPlan } from '@/domain/subPlan'
import type { PlanNode } from '@/domain/fourLevelPlan'

/** 构造一个含 L1/L2/L3/L4 节点的主计划 */
function mkNodes(): PlanNode[] {
  return [
    { id: 'L1-1', level: 'L1', code: 'MST-001', name: '项目启动', date: '2026-01-01', milestone: true },
    { id: 'L1-2', level: 'L1', code: 'MST-002', name: 'OTS 认可', date: '2026-06-01', milestone: true },
    { id: 'L2-1', level: 'L2', code: 'MST-003', name: '设计冻结闸门', date: '2026-03-01', milestone: false },
    { id: 'L3-1', level: 'L3', code: 'MST-004', name: '需求评审', date: '2026-02-01', milestone: false },
    { id: 'L4-st-1', level: 'L4', code: 'PLT-STR-01', name: '结构方案设计', date: '', milestone: false },
    { id: 'L4-hw-1', level: 'L4', code: 'PLT-HDW-01', name: '硬件架构设计', date: '', milestone: false }
  ]
}

function makeMasterPlan(overrides: Partial<MasterPlan> = {}): MasterPlan {
  return {
    id: 'MP-001',
    projectId: 'PRJ-001',
    projectName: '组合开关项目',
    template: 'D',
    nodes: mkNodes(),
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
    ...overrides
  }
}

function makeInput(overrides: Partial<MasterPlanInput> = {}): MasterPlanInput {
  return {
    projectId: 'PRJ-001',
    projectName: '组合开关项目',
    template: 'D',
    nodes: mkNodes(),
    ...overrides
  }
}

/** 构造一个子计划（可选附加节点） */
function makeSubPlan(type: SubPlan['type'], extraNodes: PlanNode[] = []): SubPlan {
  return {
    id: `SP-${type}`,
    projectId: 'PRJ-001',
    projectName: '组合开关项目',
    type,
    name: type,
    code: `SUB-${type}`,
    ownerName: '',
    ownerRole: '',
    status: '草稿',
    nodes: [...createSubPlanNodes(type), ...extraNodes],
    createdAt: '',
    updatedAt: ''
  }
}

describe('validateMasterPlan（MSP-002，fail-closed）', () => {
  it('合法主计划通过', () => {
    const r = validateMasterPlan(makeInput())
    expect(r.ok).toBe(true)
    expect(r.errors).toEqual([])
  })

  it('缺项目 → 拒绝', () => {
    const r = validateMasterPlan(makeInput({ projectId: '' }))
    expect(r.ok).toBe(false)
    expect(r.errors.some((e) => e.includes('项目'))).toBe(true)
  })

  it('非法模板 → 拒绝', () => {
    const r = validateMasterPlan(makeInput({ template: 'X' as never }))
    expect(r.ok).toBe(false)
    expect(r.errors.some((e) => e.includes('模板'))).toBe(true)
  })

  it('无节点 → 拒绝', () => {
    const r = validateMasterPlan(makeInput({ nodes: [] }))
    expect(r.ok).toBe(false)
  })

  it('无 L1 里程碑 → 拒绝', () => {
    const nodes = mkNodes().filter((n) => n.level !== 'L1')
    const r = validateMasterPlan(makeInput({ nodes }))
    expect(r.ok).toBe(false)
    expect(r.errors.some((e) => e.includes('L1'))).toBe(true)
  })

  it('节点 id 重复 → 拒绝', () => {
    const nodes = [mkNodes()[0], { ...mkNodes()[0] }]
    const r = validateMasterPlan(makeInput({ nodes }))
    expect(r.ok).toBe(false)
    expect(r.errors.some((e) => e.includes('重复'))).toBe(true)
  })
})

describe('masterKeyNodes / masterMilestones（关键节点提取）', () => {
  it('关键节点 = L1+L2+L3（不含 L4）', () => {
    const keys = masterKeyNodes(mkNodes())
    expect(keys.length).toBe(4)
    expect(keys.every((n) => n.level !== 'L4')).toBe(true)
  })

  it('里程碑 = 仅 L1', () => {
    const l1 = masterMilestones(mkNodes())
    expect(l1.length).toBe(2)
    expect(l1.every((n) => n.level === 'L1')).toBe(true)
  })
})

describe('anchorNodesOf（上→下锚点注入，MSP-004）', () => {
  it('锚点 = 主计划全部关键节点，按 L1→L2→L3 排序', () => {
    const anchors = anchorNodesOf(makeMasterPlan(), 'st')
    expect(anchors.length).toBe(4)
    expect(anchors[0].level).toBe('L1')
    expect(anchors[anchors.length - 1].level).toBe('L3')
    // 同层按 date 升序
    const l1 = anchors.filter((a) => a.level === 'L1')
    expect(l1[0].date <= l1[1].date).toBe(true)
  })

  it('各分计划锚点一致（锚点为全局关键节点）', () => {
    const a = anchorNodesOf(makeMasterPlan(), 'st')
    const b = anchorNodesOf(makeMasterPlan(), 'hw')
    expect(a.map((n) => n.id)).toEqual(b.map((n) => n.id))
  })

  it('isAnchorNode 识别 MPA- 前缀', () => {
    expect(isAnchorNode({ id: 'x', level: 'L1', code: `${ANCHOR_PREFIX}MST-001`, name: 'a', date: '' })).toBe(true)
    expect(isAnchorNode({ id: 'y', level: 'L4', code: 'PLT-STR-01', name: 'b', date: '' })).toBe(false)
  })
})

describe('masterPlanLaneProjection（下→上泳道投影，MSP-005）', () => {
  it('返回 7 个泳道（顺序 st/hw/sw/tv/pr/md/op）', () => {
    const lanes = masterPlanLaneProjection([])
    expect(lanes.length).toBe(7)
    expect(lanes.map((l) => l.key)).toEqual(['st', 'hw', 'sw', 'tv', 'pr', 'md', 'op'])
  })

  it('未创建子计划 → 泳道节点为空', () => {
    const lanes = masterPlanLaneProjection([])
    expect(lanes.every((l) => l.nodes.length === 0)).toBe(true)
  })

  it('已创建结构子计划 → 结构泳道有节点（排除锚点）', () => {
    const anchor: PlanNode = { id: 'a1', level: 'L1', code: `${ANCHOR_PREFIX}MST-001`, name: '项目启动', date: '2026-01-01' }
    const sp = makeSubPlan('结构开发计划', [anchor])
    const lanes = masterPlanLaneProjection([sp])
    const stLane = lanes.find((l) => l.key === 'st')!
    expect(stLane.nodes.length).toBeGreaterThan(0)
    // 锚点被排除（锚点由主计划关键节点承载）
    expect(stLane.nodes.every((n) => !isAnchorNode(n))).toBe(true)
  })

  it('hasSubPlanOfType 正确判定', () => {
    expect(hasSubPlanOfType([makeSubPlan('结构开发计划')], 'st')).toBe(true)
    expect(hasSubPlanOfType([makeSubPlan('结构开发计划')], 'hw')).toBe(false)
  })
})

describe('masterPlanKpis（MSP-006）', () => {
  it('正确统计关键节点/里程碑/子计划承接数', () => {
    const mp = makeMasterPlan()
    const subs = [makeSubPlan('结构开发计划'), makeSubPlan('硬件开发计划')]
    const k = masterPlanKpis(mp, subs)
    expect(k.keyNodes).toBe(4)
    expect(k.milestones).toBe(2)
    expect(k.subPlansSynced).toBe(2)
    expect(k.subPlansTotal).toBe(7)
  })
})

describe('validateAnchorTiming（锚点时间校验）', () => {
  it('子计划节点晚于锚点 → 违规', () => {
    const anchors: PlanNode[] = [
      { id: 'a1', level: 'L1', code: 'MST-001', name: 'OTS 认可', date: '2026-06-01', milestone: true }
    ]
    const subNodes: PlanNode[] = [
      { id: 'n1', level: 'L4', code: 'PLT-STR-01', name: '结构发布', date: '2026-07-01', milestone: false }
    ]
    const v = validateAnchorTiming(subNodes, anchors)
    expect(v.length).toBe(1)
    expect(v[0].nodeName).toBe('结构发布')
  })

  it('子计划节点不晚于锚点 → 通过', () => {
    const anchors: PlanNode[] = [
      { id: 'a1', level: 'L1', code: 'MST-001', name: 'OTS 认可', date: '2026-06-01', milestone: true }
    ]
    const subNodes: PlanNode[] = [
      { id: 'n1', level: 'L4', code: 'PLT-STR-01', name: '结构方案', date: '2026-05-01', milestone: false }
    ]
    expect(validateAnchorTiming(subNodes, anchors).length).toBe(0)
  })
})
