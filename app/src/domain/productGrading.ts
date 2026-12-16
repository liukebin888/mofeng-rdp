/**
 * 产品等级判定（研发过程 → 分级判定 → 新建产品等级判定）
 *
 * 职责边界（CLS-002 铁律）：
 *   - 本模块只做「模块属性聚合 → 生成 GradingInput → 调 grade() 查 14 行真值表」；
 *   - 等级结果一律取自 grade() 返回值，绝不在此另写等价布尔表达式自行判定等级。
 *
 * 推导口径（可解释、可测试）：
 *   - selfDev：勾选任一 hasSoftware 模块 → FULL；否则 NONE_HW（纯硬件，保守默认）；
 *     PARAM_ONLY / NONE_DOC 仅真值表兼容保留，本表单不做自动判定。
 *   - asil：勾选任一 safetyRelated 模块 → 'B'（安全相关默认 ASIL B 保守起步）；否则 'QM'。
 *     不自动判 C/D —— 那是人工安全分析职责，系统只给保守起步值，避免越权。
 *   - cal：勾选任一 calContribute（对外通信/信息安全）模块 → 3；否则 0。
 *   - newArch：勾选「驾驶辅助」或「网络通信」大类模块 → true；否则 false。
 *   - customerSafety：默认 false（客户强制安全要求为人工输入，本表单不自动判）。
 */
import { grade } from './grading'
import type { ActorContext, GradingInput, GradingResult } from './types'

/** 功能模块（预置清单，带三个判定属性供聚合推导） */
export interface ProductModule {
  id: string
  name: string
  /** 模块大类：车身控制 / 网络通信 / 驾驶辅助 / 动力能源 */
  category: string
  /** 是否含自研软件（true → 参与 selfDev=FULL 判定） */
  hasSoftware: boolean
  /** 是否安全相关（true → 参与 asil 安全等级抬升） */
  safetyRelated: boolean
  /** 是否涉及信息安全/对外通信（true → CAL 抬升） */
  calContribute: boolean
}

/** 模块大类（预置四类） */
export const MODULE_CATEGORIES = ['车身控制', '网络通信', '驾驶辅助', '动力能源'] as const

/**
 * 预置功能模块清单（15 个，覆盖车身/网络/驾驶/动力四大类）。
 * 保留用户点名关键词：车窗控制/座椅控制/灯光控制/组合开关/方向盘开关/CAN通信/
 * LIN通信/雷达/摄像头/域控制器/高压电驱/BMS电池管理。
 */
export const PRODUCT_MODULES: ProductModule[] = [
  // —— 车身控制（纯硬件，不参与软件/安全/CAL 抬升）——
  { id: 'MOD-WIN-CTRL', name: '车窗控制', category: '车身控制', hasSoftware: false, safetyRelated: false, calContribute: false },
  { id: 'MOD-SEAT-CTRL', name: '座椅控制', category: '车身控制', hasSoftware: false, safetyRelated: false, calContribute: false },
  { id: 'MOD-LAMP-CTRL', name: '灯光控制', category: '车身控制', hasSoftware: false, safetyRelated: false, calContribute: false },
  { id: 'MOD-COMBO-SW', name: '组合开关', category: '车身控制', hasSoftware: false, safetyRelated: false, calContribute: false },
  { id: 'MOD-STEER-SW', name: '方向盘开关', category: '车身控制', hasSoftware: false, safetyRelated: false, calContribute: false },
  { id: 'MOD-CENTER-PANEL', name: '中控面板', category: '车身控制', hasSoftware: false, safetyRelated: false, calContribute: false },
  // —— 网络通信（自研软件 + 安全相关 + 对外通信）——
  { id: 'MOD-CAN', name: 'CAN 通信', category: '网络通信', hasSoftware: true, safetyRelated: true, calContribute: true },
  { id: 'MOD-LIN', name: 'LIN 通信', category: '网络通信', hasSoftware: true, safetyRelated: true, calContribute: true },
  { id: 'MOD-GW-ROUTE', name: '网关路由', category: '网络通信', hasSoftware: true, safetyRelated: true, calContribute: true },
  { id: 'MOD-OTA', name: 'OTA 刷写', category: '网络通信', hasSoftware: true, safetyRelated: true, calContribute: true },
  // —— 驾驶辅助（自研软件 + 安全相关 + 对外通信）——
  { id: 'MOD-RADAR', name: '雷达（毫米波/激光）', category: '驾驶辅助', hasSoftware: true, safetyRelated: true, calContribute: true },
  { id: 'MOD-CAMERA', name: '摄像头', category: '驾驶辅助', hasSoftware: true, safetyRelated: true, calContribute: true },
  { id: 'MOD-DOMAIN-CTRL', name: '域控制器（智驾）', category: '驾驶辅助', hasSoftware: true, safetyRelated: true, calContribute: true },
  // —— 动力能源（自研软件 + 安全相关，不涉及对外通信）——
  { id: 'MOD-HV-DRIVE', name: '高压电驱', category: '动力能源', hasSoftware: true, safetyRelated: true, calContribute: false },
  { id: 'MOD-BMS', name: 'BMS 电池管理', category: '动力能源', hasSoftware: true, safetyRelated: true, calContribute: false }
]

const MODULE_BY_ID: ReadonlyMap<string, ProductModule> = new Map(PRODUCT_MODULES.map((m) => [m.id, m]))

/** 模块 → 五项输入推导（纯函数，严格可测、可解释） */
export function deriveGradingInput(modules: ProductModule[]): GradingInput {
  const selfDev = modules.some((m) => m.hasSoftware) ? 'FULL' : 'NONE_HW'
  const asil = modules.some((m) => m.safetyRelated) ? 'B' : 'QM'
  const cal = modules.some((m) => m.calContribute) ? 3 : 0
  const newArch = modules.some((m) => m.category === '驾驶辅助' || m.category === '网络通信')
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

/**
 * 聚合判定入口（唯一权威）：
 * 校验 → moduleIds 查预置模块 → deriveGradingInput → grade() 查真值表 → 组装判定单。
 * 判定等级只用 grade() 的返回，绝不自行计算。
 */
export function gradeProduct(
  draft: ProductGradingDraft,
  actor: ActorContext,
  projectId: string,
  existing: ProductGradingRecord[]
): { record?: ProductGradingRecord; error?: string } {
  const v = validateProductGrading(draft)
  if (!v.ok) return { error: v.error }

  const modules: ProductModule[] = []
  for (const id of draft.moduleIds) {
    const m = MODULE_BY_ID.get(id)
    if (!m) return { error: `未知功能模块：${id}` }
    modules.push(m)
  }

  const input = deriveGradingInput(modules)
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
