/**
 * 产品等级判定领域引擎单测（研发过程 → 分级判定 → 新建产品等级判定）
 *
 * 验收覆盖：
 *   - deriveGradingInput 模块属性 → 五项输入聚合（纯函数）
 *   - gradeProduct 聚合判定（校验 → 查模块 → 推导 → grade() 查真值表）
 *   - validateProductGrading fail-closed
 *   - 判定单 id 无碰撞（seq 递增）
 */
import { describe, expect, it } from 'vitest'
import {
  PRODUCT_MODULES,
  deriveGradingInput,
  gradeProduct,
  validateProductGrading,
  type ProductGradingRecord,
  type ProductModule
} from '@/domain/productGrading'
import type { ActorContext } from '@/domain/types'

const actor: ActorContext = {
  userId: 'U001',
  userName: '寇豆码',
  roleCode: 'SE',
  roleName: '软件工程师',
  tenantId: 'T-1001',
  projectId: 'P1',
  at: '2026-12-16T10:00:00.000Z'
}

const mod = (...ids: string[]): ProductModule[] => ids.map((id) => PRODUCT_MODULES.find((m) => m.id === id)!).filter(Boolean)

describe('产品等级判定 · deriveGradingInput 模块 → 五项输入聚合', () => {
  it('勾选含软件模块 → selfDev=FULL', () => {
    expect(deriveGradingInput(mod('MOD-CAN')).selfDev).toBe('FULL')
    expect(deriveGradingInput(mod('MOD-HV-DRIVE')).selfDev).toBe('FULL')
  })

  it('勾选纯硬件模块 → selfDev=NONE_HW', () => {
    expect(deriveGradingInput(mod('MOD-WIN-CTRL', 'MOD-SEAT-CTRL')).selfDev).toBe('NONE_HW')
  })

  it('含安全模块 → asil=B（保守起步，不自动判 C/D）', () => {
    expect(deriveGradingInput(mod('MOD-RADAR')).asil).toBe('B')
  })

  it('含通信模块 → cal=3、newArch=true', () => {
    const input = deriveGradingInput(mod('MOD-CAN'))
    expect(input.cal).toBe(3)
    expect(input.newArch).toBe(true)
  })

  it('全纯硬件 → asil=QM、cal=0、newArch=false', () => {
    const input = deriveGradingInput(mod('MOD-WIN-CTRL', 'MOD-LAMP-CTRL'))
    expect(input.asil).toBe('QM')
    expect(input.cal).toBe(0)
    expect(input.newArch).toBe(false)
    expect(input.customerSafety).toBe(false)
  })
})

describe('产品等级判定 · gradeProduct 聚合判定（等级唯一权威来自 grade() 查表）', () => {
  it('含安全+通信模块 → 命中第 1 行 ASIL B → L1', () => {
    const r = gradeProduct(
      { productName: '智能域控制器', moduleIds: ['MOD-CAN', 'MOD-RADAR'] },
      actor,
      'P1',
      []
    )
    expect(r.error).toBeUndefined()
    expect(r.record).toBeDefined()
    expect(r.record!.result.level).toBe('L1')
    expect(r.record!.result.hitRowNo).toBe(1)
    expect(r.record!.input).toEqual({ asil: 'B', cal: 3, selfDev: 'FULL', newArch: true, customerSafety: false })
  })

  it('纯硬件 → L4（命中第 10 行）', () => {
    const r = gradeProduct(
      { productName: '车窗控制开关', moduleIds: ['MOD-WIN-CTRL'] },
      actor,
      'P1',
      []
    )
    expect(r.error).toBeUndefined()
    expect(r.record!.result.level).toBe('L4')
    expect(r.record!.result.hitRowNo).toBe(10)
  })

  it('空模块 → error（fail-closed）', () => {
    const r = gradeProduct({ productName: '某产品', moduleIds: [] }, actor, 'P1', [])
    expect(r.record).toBeUndefined()
    expect(r.error).toBeDefined()
  })

  it('空产品名 → error（fail-closed）', () => {
    const r = gradeProduct({ productName: '   ', moduleIds: ['MOD-CAN'] }, actor, 'P1', [])
    expect(r.record).toBeUndefined()
    expect(r.error).toBeDefined()
  })

  it('未知功能模块 → error（fail-closed）', () => {
    const r = gradeProduct({ productName: '某产品', moduleIds: ['MOD-NOPE'] }, actor, 'P1', [])
    expect(r.record).toBeUndefined()
    expect(r.error).toBeDefined()
  })
})

describe('产品等级判定 · validateProductGrading fail-closed', () => {
  it('产品名 + 至少一个模块 → ok', () => {
    expect(validateProductGrading({ productName: 'A', moduleIds: ['MOD-CAN'] }).ok).toBe(true)
  })
  it('产品名空白 → 不通过', () => {
    const v = validateProductGrading({ productName: '', moduleIds: ['MOD-CAN'] })
    expect(v.ok).toBe(false)
    expect(v.error).toBeTruthy()
  })
  it('模块为空 → 不通过', () => {
    const v = validateProductGrading({ productName: 'A', moduleIds: [] })
    expect(v.ok).toBe(false)
    expect(v.error).toBeTruthy()
  })
})

describe('产品等级判定 · 判定单 id 无碰撞', () => {
  it('连续两次 seq 递增（1 → 2）', () => {
    const first = gradeProduct({ productName: '产品一', moduleIds: ['MOD-CAN'] }, actor, 'P1', [])
    const second = gradeProduct(
      { productName: '产品二', moduleIds: ['MOD-LIN'] },
      actor,
      'P1',
      [first.record!] as ProductGradingRecord[]
    )
    expect(first.record!.id.endsWith('-1')).toBe(true)
    expect(second.record!.id.endsWith('-2')).toBe(true)
    expect(first.record!.id).not.toBe(second.record!.id)
  })
})
