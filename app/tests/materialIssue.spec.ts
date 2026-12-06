import { describe, it, expect } from 'vitest'
import {
  COST_ATTRIBUTIONS,
  acceptedQtyOf,
  remainingOf,
  isIssueable,
  issueableArrivals,
  validateMaterialIssue,
  type MaterialIssue,
  type MaterialIssueInput
} from '@/domain/materialIssue'
import type { GoodsArrival } from '@/domain/goodsArrival'

function mkArrival(partial: Partial<GoodsArrival> = {}): GoodsArrival {
  return {
    id: 'AR-1',
    code: 'AR-2026-001',
    planId: 'PP-1',
    planCode: 'PLT-PUR-2026-001',
    itemName: '智驾域控制器 SoC',
    materialCode: 'MAT-SOC-001',
    supplier: '华阳精工电子',
    quantity: 100,
    unit: '件',
    arriveDate: '2026-11-14',
    planArriveDate: '2026-11-15',
    receiver: '冯磊',
    status: '验收合格',
    acceptedQty: 100,
    rejectedQty: 0,
    acceptDate: '2026-11-16',
    acceptResult: '合格',
    acceptor: '何晓东',
    createdAt: '2026-11-14T09:00:00+08:00',
    ...partial
  }
}

function mkIssue(partial: Partial<MaterialIssue> = {}): MaterialIssue {
  return {
    id: 'MI-1',
    code: 'MAT-ISS-2026-001',
    issueDate: '2026-11-18',
    requester: '周立群',
    purpose: '样件装配',
    costAttribution: '项目专用',
    projectName: '智驾域控平台项目',
    status: '已领用',
    items: [{ goodsArrivalId: 'AR-1', itemName: '智驾域控制器 SoC', unit: '件', quantity: 10 }],
    ...partial
  }
}

function mkInput(partial: Partial<MaterialIssueInput> = {}): MaterialIssueInput {
  return {
    issueDate: '2026-11-19',
    requester: '周立群',
    purpose: '样件装配',
    costAttribution: '项目专用',
    projectName: '智驾域控平台项目',
    items: [{ goodsArrivalId: 'AR-1', itemName: '智驾域控制器 SoC', unit: '件', quantity: 10 }],
    ...partial
  }
}

describe('物料领用单领域引擎', () => {
  it('成本归属维度二选一', () => {
    expect(COST_ATTRIBUTIONS).toEqual(['项目专用', '共用'])
  })

  it('合格入库量：合格取数量、部分合格取合格量', () => {
    expect(acceptedQtyOf(mkArrival({ acceptResult: '合格', quantity: 100 }))).toBe(100)
    expect(acceptedQtyOf(mkArrival({ acceptResult: '部分合格', quantity: 100, acceptedQty: 40 }))).toBe(40)
    expect(acceptedQtyOf(mkArrival({ acceptResult: '不合格', quantity: 100, acceptedQty: 0 }))).toBe(0)
  })

  it('剩余可领用量 = 合格入库量 − 已领用累计', () => {
    const arrival = mkArrival({ acceptedQty: 100 })
    const issues = [
      mkIssue({ items: [{ goodsArrivalId: 'AR-1', itemName: 'x', unit: '件', quantity: 30 }] }),
      mkIssue({ id: 'MI-2', items: [{ goodsArrivalId: 'AR-1', itemName: 'x', unit: '件', quantity: 20 }] })
    ]
    expect(remainingOf(arrival, issues)).toBe(50)
    expect(remainingOf(arrival, [])).toBe(100)
  })

  it('可领用判定：有合格量且有剩余', () => {
    const arrival = mkArrival({ acceptedQty: 100 })
    expect(isIssueable(arrival, [])).toBe(true)
    expect(isIssueable(arrival, [mkIssue({ items: [{ goodsArrivalId: 'AR-1', itemName: 'x', unit: '件', quantity: 100 }] })])).toBe(false)
    expect(isIssueable(mkArrival({ acceptedQty: 0, acceptResult: '不合格' }), [])).toBe(false)
  })

  it('可领用来源筛选', () => {
    const a1 = mkArrival({ id: 'AR-1', acceptedQty: 100 })
    const a2 = mkArrival({ id: 'AR-2', acceptedQty: 0, acceptResult: '不合格', code: 'AR-2026-002' })
    expect(issueableArrivals([a1, a2], [])).toEqual([a1])
  })

  it('校验：项目专用必填项目、共用禁填项目', () => {
    expect(validateMaterialIssue(mkInput({ costAttribution: '项目专用', projectName: '' }), [mkArrival()], []).ok).toBe(false)
    expect(validateMaterialIssue(mkInput({ costAttribution: '共用', projectName: '某个项目' }), [mkArrival()], []).ok).toBe(false)
    expect(validateMaterialIssue(mkInput({ costAttribution: '共用', projectName: '' }), [mkArrival()], []).ok).toBe(true)
    expect(validateMaterialIssue(mkInput({ costAttribution: '项目专用', projectName: '智驾域控平台项目' }), [mkArrival()], []).ok).toBe(true)
  })

  it('校验：至少一条明细、数量为正', () => {
    expect(validateMaterialIssue(mkInput({ items: [] }), [mkArrival()], []).ok).toBe(false)
    expect(validateMaterialIssue(mkInput({ items: [{ goodsArrivalId: 'AR-1', itemName: 'x', unit: '件', quantity: 0 }] }), [mkArrival()], []).ok).toBe(false)
  })

  it('校验：来源到货单须存在且已验收合格', () => {
    expect(validateMaterialIssue(mkInput({ items: [{ goodsArrivalId: 'AR-404', itemName: 'x', unit: '件', quantity: 1 }] }), [mkArrival()], []).ok).toBe(false)
    expect(validateMaterialIssue(mkInput(), [mkArrival({ acceptedQty: 0, acceptResult: '不合格' })], []).ok).toBe(false)
  })

  it('校验：领用数量不超剩余可领用量', () => {
    const arrival = mkArrival({ acceptedQty: 100 })
    const existed = mkIssue({ items: [{ goodsArrivalId: 'AR-1', itemName: 'x', unit: '件', quantity: 90 }] })
    expect(validateMaterialIssue(mkInput({ items: [{ goodsArrivalId: 'AR-1', itemName: 'x', unit: '件', quantity: 11 }] }), [arrival], [existed]).ok).toBe(false)
    expect(validateMaterialIssue(mkInput({ items: [{ goodsArrivalId: 'AR-1', itemName: 'x', unit: '件', quantity: 10 }] }), [arrival], [existed]).ok).toBe(true)
  })

  it('校验：同一领用单对同一到货单多行明细合计超剩余（防超领）', () => {
    const arrival = mkArrival({ quantity: 5, acceptedQty: 5 })
    const input = mkInput({
      items: [
        { goodsArrivalId: 'AR-1', itemName: '智驾域控制器 SoC', unit: '件', quantity: 4 },
        { goodsArrivalId: 'AR-1', itemName: '智驾域控制器 SoC', unit: '件', quantity: 4 }
      ]
    })
    const res = validateMaterialIssue(input, [arrival], [])
    expect(res.ok).toBe(false)
    expect(res.reason).toContain('超出剩余可领用量')
    expect(res.reason).toContain('1')
  })

  it('校验：同一领用单对同一到货单多行明细合计不超剩余（正向）', () => {
    const arrival = mkArrival({ quantity: 5, acceptedQty: 5 })
    const input = mkInput({
      items: [
        { goodsArrivalId: 'AR-1', itemName: '智驾域控制器 SoC', unit: '件', quantity: 2 },
        { goodsArrivalId: 'AR-1', itemName: '智驾域控制器 SoC', unit: '件', quantity: 3 }
      ]
    })
    expect(validateMaterialIssue(input, [arrival], []).ok).toBe(true)
  })
})
