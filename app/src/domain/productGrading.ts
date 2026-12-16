/**
 * 产品等级判定（研发过程 → 分级判定 → 新建产品等级判定）
 *
 * 职责边界（CLS-002 铁律）：
 *   - 本模块只做「模块属性聚合 → 生成 GradingInput → 调 grade() 查 14 行真值表」；
 *   - 等级结果一律取自 grade() 返回值，绝不在此另写等价布尔表达式自行判定等级。
 *
 * 推导口径（可解释、可测试；种类级属性 + 模块级属性「或」聚合，任一为 true 即抬升）：
 *   - selfDev：勾选任一 hasSoftware 模块或所属种类 hasSoftware → FULL；否则 NONE_HW（纯硬件，保守默认）；
 *     PARAM_ONLY / NONE_DOC 仅真值表兼容保留，本表单不做自动判定。
 *   - asil：勾选任一 safetyRelated 模块或所属种类 safetyRelated → 'B'（安全相关默认 ASIL B 保守起步）；否则 'QM'。
 *   - cal：勾选任一 calContribute（对外通信/信息安全）模块或所属种类 calContribute → 3；否则 0。
 *   - newArch：勾选任一所属种类 isNewArch → true；否则 false（电路级视角，由种类判定属性泛化）。
 *   - customerSafety：默认 false（客户强制安全要求为人工输入，本表单不自动判）。
 *
 * 功能模块为「电路功能块级」（比 IC 稍粗、比产品级细），由全局模块库维护：
 * 功能种类（大类）可增删改，预置六类 = 电源 / 通信 / 主控 / 采集 / 驱动 / 存储。
 */
import { grade } from './grading'
import type { ActorContext, GradingInput, GradingResult } from './types'

/** 功能模块（电路功能块级，带三个判定属性供聚合推导） */
export interface ProductModule {
  id: string
  name: string
  /** 模块大类（引用功能种类库 ProductModuleCategory.name） */
  category: string
  /** 是否含自研软件（true → 参与 selfDev=FULL 判定） */
  hasSoftware: boolean
  /** 是否安全相关（true → 参与 asil 安全等级抬升） */
  safetyRelated: boolean
  /** 是否涉及信息安全/对外通信（true → CAL 抬升） */
  calContribute: boolean
}

/** 功能种类（大类，可维护的种类库数据，带种类级判定属性参与推导聚合） */
export interface ProductModuleCategory {
  id: string
  /** 种类名称（唯一键，模块的 category 引用此 name） */
  name: string
  /** 种类级判定属性（新增种类时用户勾选，参与等级推导聚合） */
  hasSoftware: boolean
  safetyRelated: boolean
  calContribute: boolean
  /** 是否属「新架构」类（原 newArch 硬编码 '通信'/'主控' 的泛化） */
  isNewArch: boolean
}

/** 预置功能种类库（六类；判定属性对齐历史硬编码口径：通信/主控 isNewArch=true） */
export const DEFAULT_MODULE_CATEGORIES: ProductModuleCategory[] = [
  { id: 'CAT-PWR', name: '电源', hasSoftware: false, safetyRelated: false, calContribute: false, isNewArch: false },
  { id: 'CAT-COMM', name: '通信', hasSoftware: true, safetyRelated: true, calContribute: true, isNewArch: true },
  { id: 'CAT-CTRL', name: '主控', hasSoftware: true, safetyRelated: true, calContribute: true, isNewArch: true },
  { id: 'CAT-ACQ', name: '采集', hasSoftware: true, safetyRelated: false, calContribute: true, isNewArch: false },
  { id: 'CAT-DRV', name: '驱动', hasSoftware: false, safetyRelated: false, calContribute: false, isNewArch: false },
  { id: 'CAT-STOR', name: '存储', hasSoftware: true, safetyRelated: false, calContribute: false, isNewArch: false }
]

/**
 * 预置功能模块清单（电路功能块级，15 个，覆盖电源/通信/主控/采集/驱动/存储六大类）。
 */
export const DEFAULT_PRODUCT_MODULES: ProductModule[] = [
  // —— 电源（纯硬件，不参与软件/安全/CAL 抬升）——
  { id: 'MOD-PWR-MGMT', name: '电源管理模块', category: '电源', hasSoftware: false, safetyRelated: false, calContribute: false },
  { id: 'MOD-DCDC', name: 'DC-DC 变换', category: '电源', hasSoftware: false, safetyRelated: false, calContribute: false },
  { id: 'MOD-LDO', name: 'LDO 稳压', category: '电源', hasSoftware: false, safetyRelated: false, calContribute: false },
  // —— 通信（自研软件 + 安全相关 + 对外通信）——
  { id: 'MOD-CAN-TRX', name: 'CAN 收发电路', category: '通信', hasSoftware: true, safetyRelated: true, calContribute: true },
  { id: 'MOD-LIN-TRX', name: 'LIN 收发电路', category: '通信', hasSoftware: true, safetyRelated: true, calContribute: true },
  { id: 'MOD-ETH-PHY', name: '以太网 PHY', category: '通信', hasSoftware: true, safetyRelated: true, calContribute: true },
  // —— 主控（自研软件 + 安全相关 + 对外通信）——
  { id: 'MOD-MCU', name: 'MCU 主控', category: '主控', hasSoftware: true, safetyRelated: true, calContribute: true },
  { id: 'MOD-SOC', name: 'SoC 主控', category: '主控', hasSoftware: true, safetyRelated: true, calContribute: true },
  // —— 采集（混合属性）——
  { id: 'MOD-SENSOR', name: '传感器接口', category: '采集', hasSoftware: false, safetyRelated: false, calContribute: false },
  { id: 'MOD-ADC', name: 'ADC 采集', category: '采集', hasSoftware: true, safetyRelated: false, calContribute: true },
  // —— 驱动（纯硬件）——
  { id: 'MOD-MOTOR', name: '电机驱动', category: '驱动', hasSoftware: false, safetyRelated: false, calContribute: false },
  { id: 'MOD-LED', name: 'LED 驱动', category: '驱动', hasSoftware: false, safetyRelated: false, calContribute: false },
  { id: 'MOD-RELAY', name: '继电器驱动', category: '驱动', hasSoftware: false, safetyRelated: false, calContribute: false },
  // —— 存储（自研软件，不参与安全/CAL 抬升）——
  { id: 'MOD-EEPROM', name: 'EEPROM/Flash', category: '存储', hasSoftware: true, safetyRelated: false, calContribute: false },
  { id: 'MOD-DDR', name: 'DDR 存储', category: '存储', hasSoftware: true, safetyRelated: false, calContribute: false }
]

/** 模块 → 五项输入推导（纯函数，严格可测、可解释；种类级属性 + 模块级属性「或」聚合，任一为 true 即抬升，保守起步） */
export function deriveGradingInput(modules: ProductModule[], categories: ProductModuleCategory[]): GradingInput {
  const catOf = (name: string) => categories.find((c) => c.name === name)
  const selfDev = modules.some((m) => m.hasSoftware || !!catOf(m.category)?.hasSoftware) ? 'FULL' : 'NONE_HW'
  const asil = modules.some((m) => m.safetyRelated || !!catOf(m.category)?.safetyRelated) ? 'B' : 'QM'
  const cal = modules.some((m) => m.calContribute || !!catOf(m.category)?.calContribute) ? 3 : 0
  const newArch = modules.some((m) => !!catOf(m.category)?.isNewArch)
  const customerSafety = false
  return { asil, cal, selfDev, newArch, customerSafety }
}

/** 判定单（独立于项目基线 Project.grading 的新对象，留档可回看） */
export interface ProductGradingRecord {
  id: string
  projectId: string
  /** 产品名称（必填） */
  productName: string
  /** 产品线（可选，关联 ProductLine.id） */
  productLineId?: string
  /** 型号（可选） */
  model?: string
  /** 勾选的功能模块 id（必填，至少 1 个） */
  moduleIds: string[]
  /** 推导出的五项输入 */
  input: GradingInput
  /** grade() 的返回（等级唯一权威） */
  result: GradingResult
  /** 判定人（actor.userName） */
  decidedBy: string
  /** 判定时间（ISO） */
  decidedAt: string
}

/** 新建判定单草稿（表单输入） */
export interface ProductGradingDraft {
  productName: string
  moduleIds: string[]
  productLineId?: string
  model?: string
}

/** 校验 fail-closed：productName 非空、moduleIds 非空（至少勾选 1 个模块） */
export function validateProductGrading(p: { productName: string; moduleIds: string[] }): { ok: boolean; error?: string } {
  if (!p.productName || !p.productName.trim()) return { ok: false, error: '产品名称不能为空' }
  if (!Array.isArray(p.moduleIds) || p.moduleIds.length === 0) return { ok: false, error: '请至少勾选一个功能模块' }
  return { ok: true }
}

/** 种类库校验 fail-closed：name 非空 */
export function validateProductModuleCategory(c: { name: string }): { ok: boolean; error?: string } {
  if (!c.name || !c.name.trim()) return { ok: false, error: '功能种类名称不能为空' }
  return { ok: true }
}

/** 模块库校验 fail-closed：name 非空、category 必须在种类库内（按 name 引用） */
export function validateProductModule(m: { name: string; category: string }, categories: ProductModuleCategory[]): { ok: boolean; error?: string } {
  if (!m.name || !m.name.trim()) return { ok: false, error: '模块名称不能为空' }
  if (!categories.some((c) => c.name === m.category)) return { ok: false, error: `模块大类无效：${m.category}` }
  return { ok: true }
}

/** 新增模块（纯函数）：name 非空 + 大类在种类库内 + 名称不重复；id 自动生成保证唯一 */
export function addProductModule(
  library: ProductModule[],
  m: Omit<ProductModule, 'id'>,
  categories: ProductModuleCategory[]
): { list: ProductModule[]; item: ProductModule } | { error: string } {
  const v = validateProductModule(m, categories)
  if (!v.ok) return { error: v.error! }
  const name = m.name.trim()
  if (library.some((x) => x.name === name)) return { error: '模块名称已存在' }
  const item: ProductModule = {
    id: `MOD-${Date.now().toString(36)}-${String(library.length + 1).padStart(2, '0')}`,
    name,
    category: m.category,
    hasSoftware: !!m.hasSoftware,
    safetyRelated: !!m.safetyRelated,
    calContribute: !!m.calContribute
  }
  return { list: [...library, item], item }
}

/**
 * 删除模块（纯函数）：id 不存在返回 error；被判定单引用（moduleIds 含该 id）拒绝删除，
 * 保留历史判定单可追溯性（append-only 铁律）。引用集合由调用方（store）传入。
 */
export function removeProductModule(
  library: ProductModule[],
  id: string,
  referencedModuleIds: string[] = []
): { list: ProductModule[] } | { error: string } {
  if (!library.some((x) => x.id === id)) return { error: '模块不存在' }
  if (referencedModuleIds.includes(id)) return { error: '该模块已被判定单引用，不可删除' }
  return { list: library.filter((x) => x.id !== id) }
}

/** 编辑模块（纯函数）：名称/大类/三个属性整体校验后落表，名称不重复 */
export function updateProductModule(
  library: ProductModule[],
  id: string,
  patch: Partial<Omit<ProductModule, 'id'>>,
  categories: ProductModuleCategory[]
): { list: ProductModule[]; item: ProductModule } | { error: string } {
  const idx = library.findIndex((x) => x.id === id)
  if (idx < 0) return { error: '模块不存在' }
  const current = library[idx]
  const next: ProductModule = { ...current, ...patch, id: current.id }
  const v = validateProductModule(next, categories)
  if (!v.ok) return { error: v.error! }
  if (next.name !== current.name && library.some((x) => x.id !== id && x.name === next.name)) {
    return { error: '模块名称已存在' }
  }
  const list = [...library]
  list[idx] = next
  return { list, item: next }
}

/**
 * 新增功能种类（纯函数）：name 非空 + 不重复；id 自动生成保证唯一；
 * 四属性取布尔值兜底。返回新列表 + 新条目。
 */
export function addModuleCategory(
  library: ProductModuleCategory[],
  c: Omit<ProductModuleCategory, 'id'>
): { list: ProductModuleCategory[]; item: ProductModuleCategory } | { error: string } {
  const v = validateProductModuleCategory(c)
  if (!v.ok) return { error: v.error! }
  const name = c.name.trim()
  if (library.some((x) => x.name === name)) return { error: '功能种类名称已存在' }
  const item: ProductModuleCategory = {
    id: `CAT-${Date.now().toString(36)}`,
    name,
    hasSoftware: !!c.hasSoftware,
    safetyRelated: !!c.safetyRelated,
    calContribute: !!c.calContribute,
    isNewArch: !!c.isNewArch
  }
  return { list: [...library, item], item }
}

/** 编辑功能种类（纯函数）：name 非空 + 不重复；四属性整体校验后落表 */
export function updateModuleCategory(
  library: ProductModuleCategory[],
  id: string,
  patch: Partial<Omit<ProductModuleCategory, 'id'>>
): { list: ProductModuleCategory[]; item: ProductModuleCategory } | { error: string } {
  const idx = library.findIndex((x) => x.id === id)
  if (idx < 0) return { error: '功能种类不存在' }
  const current = library[idx]
  const next: ProductModuleCategory = { ...current, ...patch, id: current.id }
  const v = validateProductModuleCategory(next)
  if (!v.ok) return { error: v.error! }
  if (next.name !== current.name && library.some((x) => x.id !== id && x.name === next.name)) {
    return { error: '功能种类名称已存在' }
  }
  const list = [...library]
  list[idx] = next
  return { list, item: next }
}

/**
 * 删除功能种类（纯函数）：id 不存在返回 error；若该种类下仍有模块则拒绝删除，
 * 保证模块的 category 引用不悬空（模块数据完整性铁律）。
 */
export function removeModuleCategory(
  library: ProductModuleCategory[],
  id: string,
  modules: ProductModule[]
): { list: ProductModuleCategory[] } | { error: string } {
  const cat = library.find((x) => x.id === id)
  if (!cat) return { error: '功能种类不存在' }
  if (modules.some((m) => m.category === cat.name)) {
    return { error: '该种类下仍有功能模块，请先移除或迁移模块' }
  }
  return { list: library.filter((x) => x.id !== id) }
}

/**
 * 聚合判定入口（唯一权威）：
 * 校验 → moduleIds 从模块库查询 → deriveGradingInput → grade() 查真值表 → 组装判定单。
 * 判定等级只用 grade() 的返回，绝不自行计算。
 */
export function gradeProduct(
  draft: ProductGradingDraft,
  actor: ActorContext,
  projectId: string,
  existing: ProductGradingRecord[],
  moduleLibrary: ProductModule[],
  categories: ProductModuleCategory[]
): { record?: ProductGradingRecord; error?: string } {
  const v = validateProductGrading(draft)
  if (!v.ok) return { error: v.error }

  const modules: ProductModule[] = []
  for (const id of draft.moduleIds) {
    const m = moduleLibrary.find((x) => x.id === id)
    if (!m) return { error: `未知功能模块：${id}` }
    modules.push(m)
  }

  const input = deriveGradingInput(modules, categories)
  const result = grade(input, actor)

  const record: ProductGradingRecord = {
    // seq 用 existing.length + 1 防撞（同一批已有判定单递增）
    id: `PGR-${Date.now().toString(36)}-${existing.length + 1}`,
    projectId,
    productName: draft.productName.trim(),
    productLineId: draft.productLineId,
    model: draft.model,
    moduleIds: [...draft.moduleIds],
    input,
    result,
    decidedBy: actor.userName,
    decidedAt: actor.at || new Date().toISOString()
  }
  return { record }
}
