/**
 * 产品等级判定领域引擎单测（研发过程 → 分级判定 → 新建产品等级判定）
 *
 * 验收覆盖：
 *   - deriveGradingInput 电路级模块属性 + 种类级属性 → 五项输入聚合（纯函数）
 *   - gradeProduct 聚合判定（校验 → 查模块库 → 推导 → grade() 查真值表）
 *   - validateProductGrading / validateProductModule / validateProductModuleCategory fail-closed
 *   - addProductModule / removeProductModule / updateProductModule（含名称重复、id 不存在、被引用删除拒绝）
 *   - addModuleCategory / removeModuleCategory / updateModuleCategory（含名称重复、被模块占用删除拒绝）
 *   - 判定单 id 无碰撞（seq 递增）
 */
import { describe, expect, it } from 'vitest'
import {
  DEFAULT_PRODUCT_MODULES,
  DEFAULT_MODULE_CATEGORIES,
  deriveGradingInput,
  gradeProduct,
  validateProductGrading,
  validateProductModule,
  validateProductModuleCategory,
  addProductModule,
  removeProductModule,
  updateProductModule,
  addModuleCategory,
  removeModuleCategory,
  updateModuleCategory,
  type ProductGradingRecord,
  type ProductModule,
  type ProductModuleCategory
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
const CATS = DEFAULT_MODULE_CATEGORIES
const mod = (...ids: string[]): ProductModule[] => ids.map((id) => LIB.find((m) => m.id === id)!).filter(Boolean)

describe('产品等级判定 · 电路级模块清单（电路功能块级）', () => {
  it('功能种类库六类齐全且 id 唯一、name 唯一', () => {
    expect(CATS).toHaveLength(6)
    expect(CATS.map((c) => c.name)).toEqual(['电源', '通信', '主控', '采集', '驱动', '存储'])
    expect(new Set(CATS.map((c) => c.id)).size).toBe(6)
    expect(new Set(CATS.map((c) => c.name)).size).toBe(6)
  })

  it('预置清单 15 个且 id 唯一、name 唯一', () => {
    expect(LIB).toHaveLength(15)
    expect(new Set(LIB.map((m) => m.id)).size).toBe(15)
    expect(new Set(LIB.map((m) => m.name)).size).toBe(15)
  })

  it('每个模块大类都在功能种类库内（按 name 引用）', () => {
    for (const m of LIB) expect(CATS.some((c) => c.name === m.category)).toBe(true)
  })
})

describe('产品等级判定 · deriveGradingInput 模块 + 种类属性 → 五项输入聚合', () => {
  it('含通信模块（CAN 收发电路）→ selfDev=FULL、asil=B、cal=3、newArch=true', () => {
    const input = deriveGradingInput(mod('MOD-CAN-TRX'), CATS)
    expect(input.selfDev).toBe('FULL')
    expect(input.asil).toBe('B')
    expect(input.cal).toBe(3)
    expect(input.newArch).toBe(true)
  })

  it('含主控模块（MCU 主控）→ newArch=true（电路级视角：主控种类 isNewArch）', () => {
    expect(deriveGradingInput(mod('MOD-MCU'), CATS).newArch).toBe(true)
  })

  it('纯电源模块 → selfDev=NONE_HW、asil=QM、cal=0、newArch=false', () => {
    const input = deriveGradingInput(mod('MOD-PWR-MGMT', 'MOD-LDO'), CATS)
    expect(input.selfDev).toBe('NONE_HW')
    expect(input.asil).toBe('QM')
    expect(input.cal).toBe(0)
    expect(input.newArch).toBe(false)
    expect(input.customerSafety).toBe(false)
  })

  it('ADC 采集（种类含软件但非新架构）→ FULL、QM、cal=3、newArch=false', () => {
    const input = deriveGradingInput(mod('MOD-ADC'), CATS)
    expect(input.selfDev).toBe('FULL')
    expect(input.asil).toBe('QM')
    expect(input.cal).toBe(3)
    expect(input.newArch).toBe(false)
  })

  it('自定义「射频」种类 isNewArch=true + hasSoftware=true → 勾选其下模块 newArch=true、selfDev=FULL', () => {
    const rf: ProductModuleCategory = { id: 'CAT-RF', name: '射频', hasSoftware: true, safetyRelated: false, calContribute: false, isNewArch: true }
    const m: ProductModule = { id: 'MOD-RF', name: '射频前端', category: '射频', hasSoftware: false, safetyRelated: false, calContribute: false }
    const input = deriveGradingInput([m], [...CATS, rf])
    expect(input.newArch).toBe(true)
    expect(input.selfDev).toBe('FULL')
  })

  it('种类级属性聚合：种类 safetyRelated=true 但模块 safetyRelated=false → asil 仍抬升 B', () => {
    const c: ProductModuleCategory = { id: 'CAT-X', name: '测试类', hasSoftware: false, safetyRelated: true, calContribute: false, isNewArch: false }
    const m: ProductModule = { id: 'MOD-X', name: '某模块', category: '测试类', hasSoftware: false, safetyRelated: false, calContribute: false }
    expect(deriveGradingInput([m], [c]).asil).toBe('B')
  })
})

describe('产品等级判定 · gradeProduct 聚合判定（等级唯一权威来自 grade() 查表）', () => {
  it('CAN 收发电路 + MCU 主控 → ASIL B / CAL3 / 自研 / 新架构 → 命中第 1 行 L1', () => {
    const r = gradeProduct(
      { productName: '车载域控板', moduleIds: ['MOD-CAN-TRX', 'MOD-MCU'] },
      actor,
      'P1',
      [],
      LIB,
      CATS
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
      LIB,
      CATS
    )
    expect(r.error).toBeUndefined()
    expect(r.record!.result.level).toBe('L4')
    expect(r.record!.result.hitRowNo).toBe(10)
  })

  it('空模块 → error（fail-closed）', () => {
    const r = gradeProduct({ productName: '某产品', moduleIds: [] }, actor, 'P1', [], LIB, CATS)
    expect(r.record).toBeUndefined()
    expect(r.error).toBeDefined()
  })

  it('空产品名 → error（fail-closed）', () => {
    const r = gradeProduct({ productName: '   ', moduleIds: ['MOD-MCU'] }, actor, 'P1', [], LIB, CATS)
    expect(r.record).toBeUndefined()
    expect(r.error).toBeDefined()
  })

  it('未知功能模块 → error（fail-closed）', () => {
    const r = gradeProduct({ productName: '某产品', moduleIds: ['MOD-NOPE'] }, actor, 'P1', [], LIB, CATS)
    expect(r.record).toBeUndefined()
    expect(r.error).toBe('未知功能模块：MOD-NOPE')
  })
})

describe('产品等级判定 · validateProductGrading / validateProductModule / validateProductModuleCategory fail-closed', () => {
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
    const v = validateProductModule({ name: '  ', category: '通信' }, CATS)
    expect(v.ok).toBe(false)
    expect(v.error).toBeTruthy()
  })
  it('模块大类不在种类库 → 不通过', () => {
    const v = validateProductModule({ name: '某模块', category: '车身控制' }, CATS)
    expect(v.ok).toBe(false)
    expect(v.error).toContain('大类无效')
  })
  it('合法模块 → ok', () => {
    expect(validateProductModule({ name: 'CAN 收发电路', category: '通信' }, CATS).ok).toBe(true)
  })
  it('种类名空白 → 不通过', () => {
    const v = validateProductModuleCategory({ name: '  ' })
    expect(v.ok).toBe(false)
    expect(v.error).toBeTruthy()
  })
  it('合法种类 → ok', () => {
    expect(validateProductModuleCategory({ name: '射频' }).ok).toBe(true)
  })
})

describe('产品等级判定 · 模块库增删改（纯函数，fail-closed）', () => {
  it('新增合法模块 → 列表 +1，id 以 MOD- 开头且唯一', () => {
    const r = addProductModule(LIB, { name: 'USB 接口', category: '通信', hasSoftware: true, safetyRelated: true, calContribute: true }, CATS)
    expect('error' in r).toBe(false)
    if ('error' in r) return
    expect(r.list).toHaveLength(LIB.length + 1)
    expect(r.item.id.startsWith('MOD-')).toBe(true)
    expect(r.list.some((x) => x.id === r.item.id)).toBe(true)
  })

  it('名称重复 → error', () => {
    const r = addProductModule(LIB, { name: 'MCU 主控', category: '主控', hasSoftware: true, safetyRelated: true, calContribute: true }, CATS)
    expect('error' in r).toBe(true)
    if ('error' in r) expect(r.error).toBe('模块名称已存在')
  })

  it('空名称 → error', () => {
    const r = addProductModule(LIB, { name: '', category: '通信', hasSoftware: false, safetyRelated: false, calContribute: false }, CATS)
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
    const r = updateProductModule(LIB, 'MOD-SENSOR', { hasSoftware: true }, CATS)
    expect('error' in r).toBe(false)
    if ('error' in r) return
    expect(r.list).toHaveLength(LIB.length)
    const updated = r.list.find((x) => x.id === 'MOD-SENSOR')
    expect(updated?.hasSoftware).toBe(true)
    expect(updated?.name).toBe('传感器接口')
  })

  it('编辑成重名 → error；编辑不存在的 id → error', () => {
    const dup = updateProductModule(LIB, 'MOD-SENSOR', { name: 'MCU 主控' }, CATS)
    expect('error' in dup).toBe(true)
    const missing = updateProductModule(LIB, 'MOD-NOPE', { name: '新名' }, CATS)
    expect('error' in missing).toBe(true)
  })
})

describe('产品等级判定 · 功能种类库增删改（纯函数，fail-closed）', () => {
  it('新增合法种类 → 列表 +1，id 以 CAT- 开头且唯一', () => {
    const r = addModuleCategory(CATS, { name: '射频', hasSoftware: true, safetyRelated: false, calContribute: false, isNewArch: true })
    expect('error' in r).toBe(false)
    if ('error' in r) return
    expect(r.list).toHaveLength(CATS.length + 1)
    expect(r.item.id.startsWith('CAT-')).toBe(true)
    expect(r.list.some((x) => x.id === r.item.id)).toBe(true)
  })

  it('种类名称重复 → error', () => {
    const r = addModuleCategory(CATS, { name: '电源', hasSoftware: false, safetyRelated: false, calContribute: false, isNewArch: false })
    expect('error' in r).toBe(true)
    if ('error' in r) expect(r.error).toBe('功能种类名称已存在')
  })

  it('种类空名称 → error', () => {
    const r = addModuleCategory(CATS, { name: '  ', hasSoftware: false, safetyRelated: false, calContribute: false, isNewArch: false })
    expect('error' in r).toBe(true)
  })

  it('删除无模块占用的种类 → 列表 -1', () => {
    const cats = [...CATS, { id: 'CAT-EMPTY', name: '空闲类', hasSoftware: false, safetyRelated: false, calContribute: false, isNewArch: false }]
    const r = removeModuleCategory(cats, 'CAT-EMPTY', LIB)
    expect('error' in r).toBe(false)
    if ('error' in r) return
    expect(r.list).toHaveLength(cats.length - 1)
    expect(r.list.some((x) => x.id === 'CAT-EMPTY')).toBe(false)
  })

  it('删除仍有模块占用的种类 → 拒绝（模块 category 不悬空）', () => {
    const r = removeModuleCategory(CATS, 'CAT-PWR', LIB)
    expect('error' in r).toBe(true)
    if ('error' in r) expect(r.error).toBe('该种类下仍有功能模块，请先移除或迁移模块')
  })

  it('删除不存在的种类 → error', () => {
    const r = removeModuleCategory(CATS, 'CAT-NOPE', LIB)
    expect('error' in r).toBe(true)
    if ('error' in r) expect(r.error).toBe('功能种类不存在')
  })

  it('编辑种类名称/属性 → 内容更新且长度不变', () => {
    const r = updateModuleCategory(CATS, 'CAT-PWR', { safetyRelated: true })
    expect('error' in r).toBe(false)
    if ('error' in r) return
    expect(r.list).toHaveLength(CATS.length)
    const updated = r.list.find((x) => x.id === 'CAT-PWR')
    expect(updated?.safetyRelated).toBe(true)
    expect(updated?.name).toBe('电源')
  })

  it('编辑成重名 → error；编辑不存在的 id → error', () => {
    const dup = updateModuleCategory(CATS, 'CAT-PWR', { name: '通信' })
    expect('error' in dup).toBe(true)
    const missing = updateModuleCategory(CATS, 'CAT-NOPE', { name: '新类' })
    expect('error' in missing).toBe(true)
  })
})

describe('产品等级判定 · 判定单 id 无碰撞', () => {
  it('连续两次 seq 递增（1 → 2）', () => {
    const first = gradeProduct({ productName: '产品一', moduleIds: ['MOD-CAN-TRX'] }, actor, 'P1', [], LIB, CATS)
    const second = gradeProduct(
      { productName: '产品二', moduleIds: ['MOD-LIN-TRX'] },
      actor,
      'P1',
      [first.record!] as ProductGradingRecord[],
      LIB,
      CATS
    )
    expect(first.record!.id.endsWith('-1')).toBe(true)
    expect(second.record!.id.endsWith('-2')).toBe(true)
    expect(first.record!.id).not.toBe(second.record!.id)
  })
})
