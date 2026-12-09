/**
 * 开发计划领域引擎独立 QA 用例（SUB-PLN）
 * 覆盖：6 类模板齐全 / 节点骨架非空 / validateSubPlan fail-closed / createSubPlanNodes 深拷贝 / subPlanKpis
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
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
    name: '组合开关结构开发计划',
    code: 'SUB-STR-001',
    projectId: 'PRJ-001',
    status: '草稿',
    nodes: createSubPlanNodes('结构开发计划'),
    ...overrides
  }
}

/** 构造一条完整开发计划（供 KPI 汇总） */
function makeSubPlan(type: SubPlanType, status: SubPlanStatus): SubPlan {
  const meta = subPlanMetaOf(type)!
  return {
    id: `SP-${meta.key}`,
    projectId: 'PRJ-001',
    projectName: '演示项目',
    type,
    name: type,
    code: `SUB-${meta.key.toUpperCase()}-001`,
    ownerName: '',
    ownerRole: meta.ownerRole,
    status,
    nodes: createSubPlanNodes(type),
    createdAt: '2026-01-01T00:00:00+08:00',
    updatedAt: '2026-01-01T00:00:00+08:00'
  }
}

describe('开发计划：6 类与元信息', () => {
  it('6 类开发计划文案一字不差', () => {
    expect(SUB_PLAN_TYPES).toEqual([
      '结构开发计划',
      '电子开发计划',
      '过程开发计划',
      '模具开发计划',
      '测试验证计划',
      '外购外协件开发计划'
    ])
  })

  it('key 顺序为 st/el/pr/md/tv/op', () => {
    expect(SUB_PLAN_KEYS).toEqual(['st', 'el', 'pr', 'md', 'tv', 'op'])
  })

  it('模板前缀正确（电子取 PLT-ELC-，模具/外购外协件独立）', () => {
    expect(subPlanMetaOf('结构开发计划')?.templatePrefix).toBe('PLT-STR-')
    expect(subPlanMetaOf('电子开发计划')?.templatePrefix).toBe('PLT-ELC-')
    expect(subPlanMetaOf('过程开发计划')?.templatePrefix).toBe('PLT-PRC-')
    expect(subPlanMetaOf('模具开发计划')?.templatePrefix).toBe('PLT-MLD-')
    expect(subPlanMetaOf('测试验证计划')?.templatePrefix).toBe('PLT-TST-')
    expect(subPlanMetaOf('外购外协件开发计划')?.templatePrefix).toBe('PLT-PUR-')
  })
})

describe('开发计划：6 套节点骨架模板', () => {
  it('模板齐全：每种类型都有模板', () => {
    expect(SUB_PLAN_TEMPLATES).toHaveLength(6)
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

describe('开发计划：createSubPlanNodes 深拷贝', () => {
  it('返回新对象且 date/ownerName 留空', () => {
    const nodes = createSubPlanNodes('电子开发计划')
    expect(nodes.length).toBeGreaterThan(0)
    for (const n of nodes) {
      expect(n.date).toBe('')
      expect(n.ownerName).toBe('')
    }
  })

  it('修改拷贝不污染模板骨架', () => {
    const tpl = subPlanTemplateOf('电子开发计划')!
    const copy = createSubPlanNodes('电子开发计划')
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

describe('开发计划：validateSubPlan fail-closed', () => {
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
    const nodes = createSubPlanNodes('电子开发计划').map((n) => ({ ...n, date: '2026-12-31' }))
    expect(validateSubPlan(makeInput({ type: '电子开发计划', status: '已发布', nodes })).ok).toBe(true)
  })

  it('已批准但存在节点日期未填 → 失败', () => {
    expect(validateSubPlan(makeInput({ status: '已批准' })).ok).toBe(false)
  })

  it('已批准且全部节点日期已填 → 通过', () => {
    const nodes = createSubPlanNodes('电子开发计划').map((n) => ({ ...n, date: '2026-12-31' }))
    expect(validateSubPlan(makeInput({ type: '电子开发计划', status: '已批准', nodes })).ok).toBe(true)
  })

  it('审批中 / 已驳回允许日期留空 → 通过', () => {
    expect(validateSubPlan(makeInput({ status: '审批中' })).ok).toBe(true)
    expect(validateSubPlan(makeInput({ status: '已驳回' })).ok).toBe(true)
  })
})

describe('开发计划：subPlanKpis 汇总（五态）', () => {
  it('五态计数正确：published=已发布+已批准，pending=审批中，draft=草稿+已驳回', () => {
    const k = subPlanKpis([
      makeSubPlan('结构开发计划', '草稿'),
      makeSubPlan('电子开发计划', '已发布'),
      makeSubPlan('过程开发计划', '审批中'),
      makeSubPlan('模具开发计划', '已批准'),
      makeSubPlan('测试验证计划', '已驳回'),
      makeSubPlan('外购外协件开发计划', '已批准')
    ])
    expect(k.total).toBe(6)
    expect(k.published).toBe(3)
    expect(k.pending).toBe(1)
    expect(k.draft).toBe(2)
    expect(k.byType['结构开发计划']).toBe(1)
    expect(k.byType['电子开发计划']).toBe(1)
    expect(k.byType['过程开发计划']).toBe(1)
    expect(k.byType['模具开发计划']).toBe(1)
    expect(k.byType['测试验证计划']).toBe(1)
    expect(k.byType['外购外协件开发计划']).toBe(1)
  })

  it('空数组 → 全部为 0（含 pending）', () => {
    const k = subPlanKpis([])
    expect(k.total).toBe(0)
    expect(k.published).toBe(0)
    expect(k.pending).toBe(0)
    expect(k.draft).toBe(0)
    expect(k.byType['外购外协件开发计划']).toBe(0)
  })
})

describe('开发计划：审批流程 store 编排（提交/驳回/批准存档）', () => {
  let store: ReturnType<typeof import('@/store/app')['useAppStore']>

  beforeEach(async () => {
    const mem = new Map<string, string>()
    vi.stubGlobal('localStorage', {
      getItem: vi.fn((k: string) => mem.get(k) ?? null),
      setItem: vi.fn((k: string, v: string) => { mem.set(k, v) }),
      removeItem: vi.fn((k: string) => { mem.delete(k) }),
      clear: vi.fn(() => { mem.clear() })
    })
    const sessionMem = new Map<string, string>()
    vi.stubGlobal('sessionStorage', {
      getItem: vi.fn((k: string) => sessionMem.get(k) ?? null),
      setItem: vi.fn((k: string, v: string) => { sessionMem.set(k, v) }),
      removeItem: vi.fn((k: string) => { sessionMem.delete(k) })
    })
    const { createPinia, setActivePinia } = await import('pinia')
    const { useAppStore } = await import('@/store/app')
    setActivePinia(createPinia())
    store = useAppStore()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  /** 落一条草稿子计划；目标状态非草稿时直接改库内状态（绕过校验，仅测提交守卫） */
  function seedPlan(status: SubPlanStatus): SubPlan {
    const created = store.createSubPlan({
      type: '结构开发计划',
      name: '测试结构开发计划',
      code: 'SUB-STR-TEST-001',
      projectId: 'PRJ-001',
      status: '草稿',
      nodes: createSubPlanNodes('结构开发计划')
    })
    expect(created).not.toBeNull()
    if (status !== '草稿') {
      const idx = store.data.subPlans.findIndex((s) => s.id === created!.id)
      store.data.subPlans[idx] = { ...store.data.subPlans[idx], status }
    }
    return store.subPlans.find((s) => s.id === created!.id)!
  }

  it('草稿可提交审批 → 状态审批中 + flowInstanceId 写入', () => {
    const plan = seedPlan('草稿')
    expect(store.submitSubPlanForApproval(plan)).toBe(true)
    const saved = store.subPlans.find((s) => s.id === plan.id)!
    expect(saved.status).toBe('审批中')
    expect(saved.flowInstanceId).toBeTruthy()
  })

  it('已驳回可提交审批 → 状态审批中', () => {
    const plan = seedPlan('已驳回')
    expect(store.submitSubPlanForApproval(plan)).toBe(true)
    const saved = store.subPlans.find((s) => s.id === plan.id)!
    expect(saved.status).toBe('审批中')
    expect(saved.flowInstanceId).toBeTruthy()
  })

  it('审批中 / 已批准 / 已发布 提交审批 → DENY 拒绝且状态不变', () => {
    for (const status of ['审批中', '已批准', '已发布'] as SubPlanStatus[]) {
      const plan = seedPlan(status)
      expect(store.submitSubPlanForApproval(plan)).toBe(false)
      expect(store.subPlans.find((s) => s.id === plan.id)!.status).toBe(status)
    }
  })

  it('驳回回写已驳回：rejectFlow 分支自动回写且可再次提交', () => {
    const plan = seedPlan('草稿')
    expect(store.submitSubPlanForApproval(plan)).toBe(true)
    const instId = store.subPlans.find((s) => s.id === plan.id)!.flowInstanceId!
    store.rejectFlow(instId, '方案不通过')
    const after = store.subPlans.find((s) => s.id === plan.id)!
    expect(after.status).toBe('已驳回')
    // 已驳回可再次提交（重新进入审批中）
    expect(store.submitSubPlanForApproval(after)).toBe(true)
    expect(store.subPlans.find((s) => s.id === plan.id)!.status).toBe('审批中')
  })

  it('批准走完后归档卷 records>0 且状态已批准', () => {
    const nodes = createSubPlanNodes('结构开发计划').map((n) => ({ ...n, date: '2026-12-31' }))
    const created = store.createSubPlan({
      type: '结构开发计划',
      name: '测试结构开发计划',
      code: 'SUB-STR-TEST-002',
      projectId: 'PRJ-001',
      status: '草稿',
      nodes
    })
    expect(created).not.toBeNull()
    expect(store.submitSubPlanForApproval(created!)).toBe(true)
    const sp = store.subPlans.find((s) => s.id === created!.id)!
    const instId = sp.flowInstanceId!
    // 直接把流程实例推进到最后一个批准节点，模拟审批链走完（发起→审核→会签→批准）
    const inst = store.data.flowInstances.find((x) => x.id === instId)!
    inst.currentNodeId = 'ap'
    inst.passedNodeIds = ['st', 'rv', 'sg']
    // 切换到与提交人不同的用户，满足 SOD-01（提交人 ≠ 审批人）
    const other = store.data.users.find((u) => u.name !== inst.submitter)!
    store.setUser(other.id)
    store.approveFlow(instId)
    expect(store.subPlans.find((s) => s.id === created!.id)!.status).toBe('已批准')
    const vol = store.archiveVolumes.find((v) => v.id.startsWith(`AV-${created!.id}-`))
    expect(vol).toBeTruthy()
    expect(vol!.records.length).toBeGreaterThan(0)
  })
})
