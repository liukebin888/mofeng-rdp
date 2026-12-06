/**
 * 子计划领域引擎独立 QA 用例（SUB-PLN）
 * 覆盖：7 类型模板齐全 / 节点骨架非空 / validateSubPlan fail-closed / createSubPlanNodes 深拷贝 / subPlanKpis
 */
import { describe, expect, it } from 'vitest'
import {
  SUB_PLAN_KEYS,
  SUB_PLAN_TEMPLATES,
  SUB_PLAN_TYPES,
  subPlanKpis,
  subPlanMetaOf,
  subPlanTemplateOf,
  createSubPlanNodes,
  validateSubPlan,
  type SubPlan,
  type SubPlanInput,
  type SubPlanStatus,
  type SubPlanType
} from '@/domain/subPlan'

/** 构造一个合法的校验输入（草稿：允许日期留空） */
function makeInput(overrides: Partial<SubPlanInput> = {}): SubPlanInput {
  return {
    type: '结构开发计划',
    name: '组合开关结构开发子计划',
    code: 'SUB-STR-001',
    projectId: 'PRJ-001',
    status: '草稿',
    nodes: createSubPlanNodes('结构开发计划'),
    ...overrides
  }
}

/** 构造一条完整子计划（供 KPI 汇总） */
function makeSubPlan(type: SubPlanType, status: SubPlanStatus): SubPlan {
  const meta = subPlanMetaOf(type)!
  return {
    id: `SP-${meta.key}`,
    projectId: 'PRJ-001',
    projectName: '演示项目',
    type,
    name: `${type}子计划`,
    code: `SUB-${meta.key.toUpperCase()}-001`,
    ownerName: '',
    ownerRole: meta.ownerRole,
    status,
    nodes: createSubPlanNodes(type),
    createdAt: '2026-01-01T00:00:00+08:00',
    updatedAt: '2026-01-01T00:00:00+08:00'
  }
}

describe('子计划：7 类型与元信息', () => {
  it('7 种子计划类型文案一字不差', () => {
    expect(SUB_PLAN_TYPES).toEqual([
      '结构开发计划',
      '硬件开发计划',
      '软件开发计划',
      '测试验证计划',
      '过程开发计划',
      '模具开发计划',
      '外购外协件开发计划'
    ])
  })

  it('key 顺序为 st/hw/sw/tv/pr/md/op', () => {
    expect(SUB_PLAN_KEYS).toEqual(['st', 'hw', 'sw', 'tv', 'pr', 'md', 'op'])
  })

  it('模板前缀复用 L4 专项（模具/外购外协件独立）', () => {
    expect(subPlanMetaOf('结构开发计划')?.templatePrefix).toBe('PLT-STR-')
    expect(subPlanMetaOf('硬件开发计划')?.templatePrefix).toBe('PLT-HDW-')
    expect(subPlanMetaOf('软件开发计划')?.templatePrefix).toBe('PLT-SW-')
    expect(subPlanMetaOf('测试验证计划')?.templatePrefix).toBe('PLT-TST-')
    expect(subPlanMetaOf('过程开发计划')?.templatePrefix).toBe('PLT-PRC-')
    expect(subPlanMetaOf('模具开发计划')?.templatePrefix).toBe('PLT-MLD-')
    expect(subPlanMetaOf('外购外协件开发计划')?.templatePrefix).toBe('PLT-PUR-')
  })
})

describe('子计划：7 套节点骨架模板', () => {
  it('模板齐全：每种类型都有模板', () => {
    expect(SUB_PLAN_TEMPLATES).toHaveLength(7)
    for (const t of SUB_PLAN_TYPES) {
      expect(subPlanTemplateOf(t)).not.toBeNull()
    }
  })

  it('每套骨架 8~12 个节点、level=L4、date 留空、code 前缀正确', () => {
    for (const tpl of SUB_PLAN_TEMPLATES) {
      const meta = subPlanMetaOf(tpl.type)!
      expect(tpl.nodes.length).toBeGreaterThanOrEqual(8)
      expect(tpl.nodes.length).toBeLessThanOrEqual(12)
      for (const n of tpl.nodes) {
        expect(n.level).toBe('L4')
        expect(n.date).toBe('')
        expect(n.code.startsWith(meta.templatePrefix)).toBe(true)
        expect(n.ownerRole).toBe(meta.ownerRole)
      }
    }
  })

  it('模板节点 id 稳定且不重复', () => {
    for (const tpl of SUB_PLAN_TEMPLATES) {
      const ids = tpl.nodes.map((n) => n.id)
      expect(new Set(ids).size).toBe(ids.length)
    }
  })
})

describe('子计划：createSubPlanNodes 深拷贝', () => {
  it('返回新对象且 date/ownerName 留空', () => {
    const nodes = createSubPlanNodes('软件开发计划')
    expect(nodes.length).toBeGreaterThan(0)
    for (const n of nodes) {
      expect(n.date).toBe('')
      expect(n.ownerName).toBe('')
    }
  })

  it('修改拷贝不污染模板骨架', () => {
    const tpl = subPlanTemplateOf('软件开发计划')!
    const copy = createSubPlanNodes('软件开发计划')
    expect(copy[0]).not.toBe(tpl.nodes[0])
    copy[0].date = '2099-01-01'
    copy[0].ownerName = '张三'
    copy[0].name = '被篡改节点'
    expect(tpl.nodes[0].date).toBe('')
    expect(tpl.nodes[0].name).not.toBe('被篡改节点')
    expect(tpl.nodes[0].ownerName).toBeUndefined()
  })

  it('未知类型返回空数组（fail-closed）', () => {
    expect(createSubPlanNodes('不存在' as SubPlanType)).toEqual([])
  })
})

describe('子计划：validateSubPlan fail-closed', () => {
  it('草稿可留空日期 → 通过', () => {
    expect(validateSubPlan(makeInput()).ok).toBe(true)
  })

  it('非法类型 → 失败', () => {
    expect(validateSubPlan(makeInput({ type: '不存在的计划' as SubPlanType })).ok).toBe(false)
  })

  it('名称为空 → 失败', () => {
    expect(validateSubPlan(makeInput({ name: '' })).ok).toBe(false)
    expect(validateSubPlan(makeInput({ name: '   ' })).ok).toBe(false)
  })

  it('编号为空 → 失败', () => {
    expect(validateSubPlan(makeInput({ code: '' })).ok).toBe(false)
  })

  it('未关联项目 → 失败', () => {
    expect(validateSubPlan(makeInput({ projectId: '' })).ok).toBe(false)
  })

  it('无节点 → 失败', () => {
    expect(validateSubPlan(makeInput({ nodes: [] })).ok).toBe(false)
  })

  it('已发布但存在节点日期未填 → 失败', () => {
    expect(validateSubPlan(makeInput({ status: '已发布' })).ok).toBe(false)
  })

  it('已发布且全部节点日期已填 → 通过', () => {
    const nodes = createSubPlanNodes('软件开发计划').map((n) => ({ ...n, date: '2026-12-31' }))
    expect(validateSubPlan(makeInput({ type: '软件开发计划', status: '已发布', nodes })).ok).toBe(true)
  })
})

describe('子计划：subPlanKpis 汇总', () => {
  it('总数/已发布/草稿/各类型计数正确', () => {
    const k = subPlanKpis([
      makeSubPlan('结构开发计划', '草稿'),
      makeSubPlan('软件开发计划', '已发布'),
      makeSubPlan('软件开发计划', '草稿')
    ])
    expect(k.total).toBe(3)
    expect(k.published).toBe(1)
    expect(k.draft).toBe(2)
    expect(k.byType['结构开发计划']).toBe(1)
    expect(k.byType['软件开发计划']).toBe(2)
    expect(k.byType['模具开发计划']).toBe(0)
  })

  it('空数组 → 全部为 0', () => {
    const k = subPlanKpis([])
    expect(k.total).toBe(0)
    expect(k.published).toBe(0)
    expect(k.draft).toBe(0)
    expect(k.byType['外购外协件开发计划']).toBe(0)
  })
})
