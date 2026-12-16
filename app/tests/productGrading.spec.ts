/**
 * 产品等级判定领域引擎单测（研发过程 → 分级判定 → 新建产品等级判定）
 *
 * 验收覆盖：
 *   - deriveGradingInput 电路级模块属性 → 五项输入聚合（纯函数）
 *   - gradeProduct 聚合判定（校验 → 查模块库 → 推导 → grade() 查真值表）
 *   - validateProductGrading / validateProductModule fail-closed
 *   - addProductModule / removeProductModule / updateProductModule（含名称重复、id 不存在、被引用删除拒绝）
 *   - 判定单 id 无碰撞（seq 递增）
 */
import { describe, expect, it } from 'vitest'
import {
  DEFAULT_PRODUCT_MODULES,
  MODULE_CATEGORIES,
  deriveGradingInput,
  gradeProduct,
  validateProductGrading,
  validateProductModule,
  addProductModule,
  removeProductModule,
  updateProductModule,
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

const LIB = DEFAULT_PRODUCT_MODULES
const mod = (...ids: string[]): ProductModule[] => ids.map((id) => LIB.find((m) => m.id === id)!).filter(Boolean)

describe('产品等级判定 · 电路级模块清单（电路功能块级）', () => {
  it('六大类齐全', () => {
    expect(MODULE_CATEGORIES).toEqual(['电源', '通信', '主控', '采集', '驱动', '存储'])
  })

  it('预置清单 15 个且 id 唯一、name 唯一', () => {
    expect(LIB).toHaveLength(15)
    expect(new Set(LIB.map((m) => m.id)).size).toBe(15)
    expect(new Set(LIB.map((m) => m.name)).size).toBe(15)
  })

  it('每个模块大类都在六大类内', () => {
    for (const m of LIB) expect(MODULE_CATEGORIES).toContain(m.category)
  })
})

describe('产品等级判定 · deriveGradingInput 模块 → 五项输入聚合', () => {
  it('含通信模块（CAN 收发电路）→ selfDev=FULL、asil=B、cal=3、newArch=true', () => {
    const input = deriveGradingInput(mod('MOD-CAN-TRX'))
    expect(input.selfDev).toBe('FULL')
    expect(input.asil).toBe('B')
    expect(input.cal).toBe(3)
    expect(input.newArch).toBe(true)
  })

  it('含主控模块（MCU 主控）→ newArch=true（电路级视角：主控即新架构）', () => {
    expect(deriveGradingInput(mod('MOD-MCU')).newArch).toBe(true)
  })

  it('纯电源模块 → selfDev=NONE_HW、asil=QM、cal=0、newArch=false', () => {
    const input = deriveGradingInput(mod('MOD-PWR-MGMT', 'MOD-LDO'))
    expect(input.selfDev).toBe('NONE_HW')
    expect(input.asil).toBe('QM')
    expect(input.cal).toBe(0)
    expect(input.newArch).toBe(false)
    expect(input.customerSafety).toBe(false)
  })

  it('ADC 采集（含软件但非通信/主控）→ FULL、QM、cal=3、newArch=false', () => {
    const input = deriveGradingInput(mod('MOD-ADC'))
    expect(input.selfDev).toBe('FULL')
    expect(input.asil).toBe('QM')
    expect(input.cal).toBe(3)
    expect(input.newArch).toBe(false)
  })
})

describe('产品等级判定 · gradeProduct 聚合判定（等级唯一权威来自 grade() 查表）', () => {
  it('CAN 收发电路 + MCU 主控 → ASIL B / CAL3 / 自研 / 新架构 → 命中第 1 行 L1', () => {
    const r = gradeProduct(
      { productName: '车载域控板', moduleIds: ['MOD-CAN-TRX', 'MOD-MCU'] },
      actor,
      'P1',
      [],
      LIB
    )
    expect(r.error).toBeUndefined()
    expect(r.record).toBeDefined()
    expect(r.record!.result.level).toBe('L1')
    expect(r.record!.result.hitRowNo).toBe(1)
    expect(r.record!.input).toEqual({ asil: 'B', cal: 3, selfDev: 'FULL', newArch: true, customerSafety: false })
  })

  it('纯电源模块 → L4（命中第 10 行）', () => {
    const r = gradeProduct(
      { productName: '电源板', moduleIds: ['MOD-PWR-MGMT'] },
      actor,
      'P1',
      [],
      LIB
    )
    expect(r.error).toBeUndefined()
    expect(r.record!.result.level).toBe('L4')
    expect(r.record!.result.hitRowNo).toBe(10)
  })

  it('空模块 → error（fail-closed）', () => {
    const r = gradeProduct({ productName: '某产品', moduleIds: [] }, actor, 'P1', [], LIB)
    expect(r.record).toBeUndefined()
    expect(r.error).toBeDefined()
  })

  it('空产品名 → error（fail-closed）', () => {
    const r = gradeProduct({ productName: '   ', moduleIds: ['MOD-MCU'] }, actor, 'P1', [], LIB)
    expect(r.record).toBeUndefined()
    expect(r.error).toBeDefined()
  })

  it('未知功能模块 → error（fail-closed）', () => {
    const r = gradeProduct({ productName: '某产品', moduleIds: ['MOD-NOPE'] }, actor, 'P1', [], LIB)
    expect(r.record).toBeUndefined()
    expect(r.error).toBe('未知功能模块：MOD-NOPE')
  })
})

describe('产品等级判定 · validateProductGrading / validateProductModule fail-closed', () => {
  it('产品名 + 至少一个模块 → ok', () => {
    expect(validateProductGrading({ productName: 'A', moduleIds: ['MOD-MCU'] }).ok).toBe(true)
  })
  it('产品名空白 → 不通过', () => {
    const v = validateProductGrading({ productName: '', moduleIds: ['MOD-MCU'] })
    expect(v.ok).toBe(false)
    expect(v.error).toBeTruthy()
  })
  it('模块为空 → 不通过', () => {
    const v = validateProductGrading({ productName: 'A', moduleIds: [] })
    expect(v.ok).toBe(false)
    expect(v.error).toBeTruthy()
  })
  it('模块名空白 → 不通过', () => {
    const v = validateProductModule({ name: '  ', category: '通信' })
    expect(v.ok).toBe(false)
    expect(v.error).toBeTruthy()
  })
  it('大类非法 → 不通过', () => {
    const v = validateProductModule({ name: '某模块', category: '车身控制' })
    expect(v.ok).toBe(false)
    expect(v.error).toContain('大类无效')
  })
  it('合法模块 → ok', () => {
    expect(validateProductModule({ name: 'CAN 收发电路', category: '通信' }).ok).toBe(true)
  })
})

describe('产品等级判定 · 模块库增删改（纯函数，fail-closed）', () => {
  it('新增合法模块 → 列表 +1，id 以 MOD- 开头且唯一', () => {
    const r = addProductModule(LIB, { name: 'USB 接口', category: '通信', hasSoftware: true, safetyRelated: true, calContribute: true })
    expect('error' in r).toBe(false)
    if ('error' in r) return
    expect(r.list).toHaveLength(LIB.length + 1)
    expect(r.item.id.startsWith('MOD-')).toBe(true)
    expect(r.list.some((x) => x.id === r.item.id)).toBe(true)
  })

  it('名称重复 → error', () => {
    const r = addProductModule(LIB, { name: 'MCU 主控', category: '主控', hasSoftware: true, safetyRelated: true, calContribute: true })
    expect('error' in r).toBe(true)
    if ('error' in r) expect(r.error).toBe('模块名称已存在')
  })

  it('空名称 → error', () => {
    const r = addProductModule(LIB, { name: '', category: '通信', hasSoftware: false, safetyRelated: false, calContribute: false })
    expect('error' in r).toBe(true)
  })

  it('删除存在且未被引用的模块 → 列表 -1', () => {
    const r = removeProductModule(LIB, 'MOD-LDO')
    expect('error' in r).toBe(false)
    if ('error' in r) return
    expect(r.list).toHaveLength(LIB.length - 1)
    expect(r.list.some((x) => x.id === 'MOD-LDO')).toBe(false)
  })

  it('删除不存在的模块 → error', () => {
    const r = removeProductModule(LIB, 'MOD-NOPE')
    expect('error' in r).toBe(true)
    if ('error' in r) expect(r.error).toBe('模块不存在')
  })

  it('删除被判定单引用的模块 → 拒绝（append-only 铁律）', () => {
    const r = removeProductModule(LIB, 'MOD-MCU', ['MOD-MCU'])
    expect('error' in r).toBe(true)
    if ('error' in r) expect(r.error).toBe('该模块已被判定单引用，不可删除')
  })

  it('编辑模块名称/属性 → 列表长度不变、内容更新', () => {
    const r = updateProductModule(LIB, 'MOD-SENSOR', { hasSoftware: true })
    expect('error' in r).toBe(false)
    if ('error' in r) return
    expect(r.list).toHaveLength(LIB.length)
    const updated = r.list.find((x) => x.id === 'MOD-SENSOR')
    expect(updated?.hasSoftware).toBe(true)
    expect(updated?.name).toBe('传感器接口')
  })

  it('编辑成重名 → error；编辑不存在的 id → error', () => {
    const dup = updateProductModule(LIB, 'MOD-SENSOR', { name: 'MCU 主控' })
    expect('error' in dup).toBe(true)
    const missing = updateProductModule(LIB, 'MOD-NOPE', { name: '新名' })
    expect('error' in missing).toBe(true)
  })
})

describe('产品等级判定 · 判定单 id 无碰撞', () => {
  it('连续两次 seq 递增（1 → 2）', () => {
    const first = gradeProduct({ productName: '产品一', moduleIds: ['MOD-CAN-TRX'] }, actor, 'P1', [], LIB)
    const second = gradeProduct(
      { productName: '产品二', moduleIds: ['MOD-LIN-TRX'] },
      actor,
      'P1',
      [first.record!] as ProductGradingRecord[],
      LIB
    )
    expect(first.record!.id.endsWith('-1')).toBe(true)
    expect(second.record!.id.endsWith('-2')).toBe(true)
    expect(first.record!.id).not.toBe(second.record!.id)
  })
})
