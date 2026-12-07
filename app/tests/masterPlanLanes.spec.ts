/**
 * 主计划八泳道分配引擎独立 QA 用例（MPS-LANE）
 * 覆盖：L4 按 specialty 分配 / L3 按「责任部门/角色」分流（MPS-LANE-001）/
 *       多部门共同负责一分为 N（MPS-LANE-002）/ 项目管理类留主计划泳道 /
 *       roleToLane 关键词识别（兼容保留的 laneKeywordOf 名称兜底）
 */
import { describe, expect, it } from 'vitest'
import { laneOfNode, laneKeywordOf, distributeToLanes, laneKeysOf, roleToLane, LANES } from '@/domain/masterPlanLanes'
import type { ApqpNode } from '@/domain/apqpFlow'

/** 构造一个 ApqpNode（缺省为 L3 活动，无 specialty，无输出物） */
function mkNode(overrides: Partial<ApqpNode>): ApqpNode {
  return {
    id: 'N-1',
    phase: 'P2',
    kind: 'activity',
    name: '测试节点',
    code: 'CT-X-01',
    level: 'L3',
    order: 1,
    ...overrides
  }
}

/** 构造一个带输出物（owner/dept）的 L3 活动节点 */
function mkDeliverableNode(overrides: Partial<ApqpNode>, owners: Array<{ owner: string; dept: string }>): ApqpNode {
  return mkNode({
    deliverables: owners.map((o) => ({ name: 'x', ...o, attr: '文档', currentLoc: '', futureLoc: '', deadline: '', remark: '' })),
    ...overrides
  })
}

describe('roleToLane（责任部门/角色 → 泳道，MPS-LANE-001）', () => {
  it('模具 → md', () => expect(roleToLane('模具分项目')).toBe('md'))
  it('采购/外协/供应商 → op', () => {
    expect(roleToLane('采购工程师')).toBe('op')
    expect(roleToLane('外协质量工程师')).toBe('op')
    expect(roleToLane('采购供应商管理员')).toBe('op')
  })
  it('硬件 → hw', () => expect(roleToLane('硬件工程师')).toBe('hw'))
  it('软件 → sw', () => expect(roleToLane('软件工程师')).toBe('sw'))
  it('工艺/制造/产线 → pr', () => {
    expect(roleToLane('工艺工程师')).toBe('pr')
    expect(roleToLane('总成工艺工程师')).toBe('pr')
    expect(roleToLane('制造工程师')).toBe('pr')
    expect(roleToLane('注塑工艺工程师')).toBe('pr')
  })
  it('结构/系统 → st', () => {
    expect(roleToLane('结构工程师')).toBe('st')
    expect(roleToLane('系统工程师')).toBe('st')
  })
  it('试验/质量/测试 → tv', () => {
    expect(roleToLane('实验工程师')).toBe('tv')
    expect(roleToLane('质量工程师')).toBe('tv')
    expect(roleToLane('测试工程师')).toBe('tv')
  })
  it('项目管理类 → mp', () => {
    expect(roleToLane('项目经理')).toBe('mp')
    expect(roleToLane('项目综合科')).toBe('mp')
  })
  it('市场/商务 → mkt', () => {
    expect(roleToLane('客户经理')).toBe('mkt')
    expect(roleToLane('销售计划')).toBe('mkt')
  })
  it('未命中 → null', () => expect(roleToLane('')).toBe(null))
})

describe('laneOfNode（泳道分配）', () => {
  it('L4 + specialty → 对应专项泳道', () => {
    expect(laneOfNode(mkNode({ level: 'L4', specialty: '结构线', name: '结构设计' }))).toBe('st')
    expect(laneOfNode(mkNode({ level: 'L4', specialty: '硬件线', name: '硬件设计' }))).toBe('hw')
    expect(laneOfNode(mkNode({ level: 'L4', specialty: '软件线', name: '软件设计' }))).toBe('sw')
  })
  it('L1 里程碑（项目经理）→ mp', () => {
    expect(laneOfNode(mkNode({ level: 'L1', kind: 'milestone', name: '项目启动', defaultOwnerRole: '项目经理' }))).toBe('mp')
  })
  it('L3 活动带「硬件工程师」→ hw', () => {
    expect(laneOfNode(mkNode({ level: 'L3', name: '硬件设计开发', defaultOwnerRole: '硬件工程师' }))).toBe('hw')
  })
  it('L3 活动带「结构工程师」→ st', () => {
    expect(laneOfNode(mkNode({ level: 'L3', name: '设计方案评审', defaultOwnerRole: '结构工程师' }))).toBe('st')
  })
  it('L3 活动「项目经理」→ mp（保留主计划泳道）', () => {
    expect(laneOfNode(mkNode({ level: 'L3', name: '质量阀评审', defaultOwnerRole: '项目经理' }))).toBe('mp')
  })
  it('L3 活动「客户经理」→ mkt（市场泳道）', () => {
    expect(laneOfNode(mkNode({ level: 'L3', name: '项目立项', defaultOwnerRole: '客户经理' }))).toBe('mkt')
  })
  it('L3 无责任角色 → mp（回退）', () => {
    expect(laneOfNode(mkNode({ level: 'L3', name: '未知节点' }))).toBe('mp')
  })
})

describe('laneKeysOf（跨泳道拆分，MPS-LANE-002）', () => {
  it('单责任角色 → 单泳道', () => {
    expect(laneKeysOf(mkNode({ name: '硬件设计开发', defaultOwnerRole: '硬件工程师' }))).toEqual(['hw'])
  })
  it('多部门共同负责 → 一分为 N（按 LANES 顺序去重）', () => {
    const n = mkDeliverableNode({ name: '外协外购件开发' }, [
      { owner: '结构工程师', dept: '结构' },
      { owner: '硬件工程师', dept: '电子' },
      { owner: '采购工程师', dept: '采购部' }
    ])
    // 结构→st、硬件→hw、采购→op，按 LANES 顺序 = st,hw,op
    expect(laneKeysOf(n)).toEqual(['st', 'hw', 'op'])
  })
  it('owner 含项目经理 → mp 也在拆分结果中', () => {
    const n = mkDeliverableNode({ name: 'DV实验启动' }, [
      { owner: '结构工程师', dept: '结构' },
      { owner: '项目经理', dept: '项目部' }
    ])
    // 结构→st、项目经理→mp，按 LANES 顺序 = mp,st
    expect(laneKeysOf(n)).toEqual(['mp', 'st'])
  })
  it('owner 为空时用 dept 兜底', () => {
    const n = mkDeliverableNode({ name: '某活动' }, [{ owner: '', dept: '质量部' }])
    expect(laneKeysOf(n)).toEqual(['tv'])
  })
  it('L4 专项节点 → 单泳道（不按 owner 拆分）', () => {
    expect(laneKeysOf(mkNode({ level: 'L4', specialty: '软件线', name: '软件设计', defaultOwnerRole: '软件工程师' }))).toEqual(['sw'])
  })
})

describe('distributeToLanes（分配结果）', () => {
  it('责任角色驱动：结构/硬件/软件/工艺/模具/采购各归其泳道，项目经理留 mp', () => {
    const nodes: ApqpNode[] = [
      mkNode({ id: 'A', level: 'L1', kind: 'milestone', name: '项目启动', defaultOwnerRole: '项目经理' }),
      mkNode({ id: 'B', level: 'L3', name: '硬件设计开发', defaultOwnerRole: '硬件工程师' }),
      mkNode({ id: 'C', level: 'L3', name: '模具T0', defaultOwnerRole: '模具分项目' }),
      mkNode({ id: 'D', level: 'L3', name: '外协外购件开发', defaultOwnerRole: '采购工程师' }),
      mkNode({ id: 'E', level: 'L3', name: '质量阀评审', defaultOwnerRole: '项目经理' }),
      mkNode({ id: 'F', level: 'L3', name: 'DV实验启动', defaultOwnerRole: '实验工程师' }),
      mkNode({ id: 'G', level: 'L3', name: '结构设计', defaultOwnerRole: '结构工程师' }),
      mkNode({ id: 'H', level: 'L3', name: '软件开发', defaultOwnerRole: '软件工程师' })
    ]
    const buckets = distributeToLanes(nodes, LANES)
    const byKey = (k: string) => buckets.find((b) => b.key === k)!.nodes.map((n) => n.id)
    expect(byKey('mp')).toEqual(['A', 'E'])
    expect(byKey('hw')).toEqual(['B'])
    expect(byKey('md')).toEqual(['C'])
    expect(byKey('op')).toEqual(['D'])
    expect(byKey('tv')).toEqual(['F'])
    expect(byKey('st')).toEqual(['G'])
    expect(byKey('sw')).toEqual(['H'])
    expect(byKey('pr')).toEqual([])
  })

  it('多部门节点进入多个泳道（同 id 出现在多桶）', () => {
    const nodes: ApqpNode[] = [
      mkDeliverableNode({ id: 'X' }, [
        { owner: '结构工程师', dept: '结构' },
        { owner: '硬件工程师', dept: '电子' }
      ])
    ]
    const buckets = distributeToLanes(nodes, LANES)
    const byKey = (k: string) => buckets.find((b) => b.key === k)!.nodes.map((n) => n.id)
    expect(byKey('st')).toEqual(['X'])
    expect(byKey('hw')).toEqual(['X'])
    expect(byKey('mp')).toEqual([])
  })

  it('返回 9 个泳道（mp + mkt + 7 专项）', () => {
    const buckets = distributeToLanes([], LANES)
    expect(buckets.length).toBe(9)
    expect(buckets.map((b) => b.key)).toEqual(['mp', 'mkt', 'st', 'hw', 'sw', 'tv', 'pr', 'md', 'op'])
  })
})

describe('laneKeywordOf（名称关键词兜底，兼容保留）', () => {
  it('模具 → md', () => expect(laneKeywordOf('模具T0')).toBe('md'))
  it('硬件 → hw', () => expect(laneKeywordOf('硬件设计开发')).toBe('hw'))
  it('软件 → sw', () => expect(laneKeywordOf('软件开发')).toBe('sw'))
  it('中性 → null', () => expect(laneKeywordOf('质量阀评审')).toBe(null))
})
