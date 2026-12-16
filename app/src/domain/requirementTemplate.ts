/**
 * 需求条目模板引擎（内置模板 + 投影实例化）
 *
 * 定位：把「研发过程 → 需求条目库」下「需求条目模板」的模板定义与投影逻辑收敛于此（单一权威）。
 *   - 内置模板是固定字段骨架（标题前缀 / 需求类型 / 默认维度（产品功能需求/技术需求/性能需求/其他）/ 默认 ASIL / CAL / 验证方法），
 *     与 requirement.ts 的 REQ_TYPES（SG/FSR/TSR/HSR）+ SEC/TC/VER 多态口径一致。
 *   - 模板骨架 → Requirement 草稿投影：status='草稿'、version=1、asil/cal/owner/verifyMethod 按模板，
 *     categoryId（产品类别）/dimension（需求维度）由调用方透传；落表后直接进入 requirement.ts 的
 *     字段齐全率 / HARA-TARA 关联 / 版本化链路。
 *
 * 设计约束（ARC-001）：
 *   纯函数、零 DOM、零 vue/pinia，可直接被 vitest 调用。
 *   本引擎是「需求条目模板定义与投影」的单一权威来源，禁止在视图/store 里自建模板或投影逻辑。
 */

import type { Asil, ReqDimension, Requirement } from './types'

/** 需求条目模板分类：按需求类型区分（SG 安全目标 / FSR 功能 / TSR 技术 / HSR 硬件 / SEC 信息安全） */
export type RequirementTemplateCategory = 'SG' | 'FSR' | 'TSR' | 'HSR' | 'SEC'

/** 需求条目模板（字段骨架 + 元信息，实例化时投影为 Requirement 草稿） */
export interface RequirementTemplate {
  /** 模板 id，如 'TPL-REQ-SG' */
  id: string
  /** 模板分类：SG / FSR / TSR / HSR / SEC */
  category: RequirementTemplateCategory
  /** 模板名 */
  name: string
  /** 行业/管理标准，如 'ISO 26262 / 功能安全' */
  standard: string
  /** 标签 */
  tag: string
  /** 模板版本 */
  version: number
  /** 模板说明 */
  description: string
  /** 标题前缀（实例化 Requirement 的 title 骨架） */
  titlePrefix: string
  /** 需求类型（实例化 Requirement 的 type） */
  reqType: Requirement['type']
  /** 默认需求维度（产品功能需求 / 技术需求 / 性能需求 / 其他） */
  dimension: ReqDimension
  /** 默认 ASIL（实例化 Requirement 的 asil） */
  asil: Asil
  /** 默认 CAL（实例化 Requirement 的 cal） */
  cal: number
  /** 默认验证方法 */
  verifyMethod: string
}

// ---------------------------------------------------------------------------
// 内置模板：五套（SG / FSR / TSR / HSR / SEC 各一套）
// ---------------------------------------------------------------------------

export const REQUIREMENT_TEMPLATE_SG: RequirementTemplate = {
  id: 'TPL-REQ-SG',
  category: 'SG',
  name: '安全目标（SG）条目',
  standard: 'ISO 26262 / 功能安全',
  tag: '功能安全',
  version: 1,
  description:
    '安全目标需求条目骨架：功能维度，默认 ASIL 按安全完整性级别设置，验证方法为安全论证/故障注入。',
  titlePrefix: '安全目标：',
  reqType: 'SG',
  dimension: '产品功能需求',
  asil: 'C',
  cal: 3,
  verifyMethod: '安全论证 + 故障注入'
}

export const REQUIREMENT_TEMPLATE_FSR: RequirementTemplate = {
  id: 'TPL-REQ-FSR',
  category: 'FSR',
  name: '功能安全需求（FSR）条目',
  standard: 'ISO 26262 / 功能安全',
  tag: '功能安全',
  version: 1,
  description:
    '功能安全需求条目骨架：功能维度，承接 SG，验证方法为安全需求验证/测试用例追溯。',
  titlePrefix: '功能安全需求：',
  reqType: 'FSR',
  dimension: '产品功能需求',
  asil: 'B',
  cal: 2,
  verifyMethod: '需求验证 + 测试用例追溯'
}

export const REQUIREMENT_TEMPLATE_TSR: RequirementTemplate = {
  id: 'TPL-REQ-TSR',
  category: 'TSR',
  name: '技术安全需求（TSR）条目',
  standard: 'ISO 26262 / 功能安全',
  tag: '功能安全',
  version: 1,
  description:
    '技术安全需求条目骨架：功能维度，承接 FSR，验证方法为集成测试/故障注入。',
  titlePrefix: '技术安全需求：',
  reqType: 'TSR',
  dimension: '产品功能需求',
  asil: 'B',
  cal: 2,
  verifyMethod: '集成测试 + 故障注入'
}

export const REQUIREMENT_TEMPLATE_TECH: RequirementTemplate = {
  id: 'TPL-REQ-TECH',
  category: 'TSR',
  name: '技术需求（TSR）条目',
  standard: 'AUTOSAR / 车载网络通信',
  tag: '网络通信',
  version: 1,
  description:
    '技术需求条目骨架：技术维度，覆盖 CAN/LIN 等车载网络与通信类需求（报文周期、负载率、诊断、刷写、网关路由等），验证方法为总线仿真/一致性测试。',
  titlePrefix: '技术需求：',
  reqType: 'TSR',
  dimension: '技术需求',
  asil: 'QM',
  cal: 2,
  verifyMethod: '总线仿真 + 一致性测试'
}

export const REQUIREMENT_TEMPLATE_HSR: RequirementTemplate = {
  id: 'TPL-REQ-HSR',
  category: 'HSR',
  name: '硬件安全需求（HSR）条目',
  standard: 'ISO 26262 / 功能安全',
  tag: '硬件安全',
  version: 1,
  description:
    '硬件安全需求条目骨架：功能维度，承接 TSR，验证方法为硬件测试/环境试验。',
  titlePrefix: '硬件安全需求：',
  reqType: 'HSR',
  dimension: '产品功能需求',
  asil: 'B',
  cal: 2,
  verifyMethod: '硬件测试 + 环境试验'
}

export const REQUIREMENT_TEMPLATE_SEC: RequirementTemplate = {
  id: 'TPL-REQ-SEC',
  category: 'SEC',
  name: '信息安全需求（SEC）条目',
  standard: 'ISO 21434 / 信息安全',
  tag: '信息安全',
  version: 1,
  description:
    '信息安全需求条目骨架：功能维度，关联 TARA，验证方法为渗透测试/安全评审。',
  titlePrefix: '信息安全需求：',
  reqType: 'SEC',
  dimension: '产品功能需求',
  asil: 'QM',
  cal: 2,
  verifyMethod: '渗透测试 + 安全评审'
}

/** 内置模板注册表（单一权威：模板定义只在此处） */
export const REQUIREMENT_TEMPLATES: RequirementTemplate[] = [
  REQUIREMENT_TEMPLATE_SG,
  REQUIREMENT_TEMPLATE_FSR,
  REQUIREMENT_TEMPLATE_TSR,
  REQUIREMENT_TEMPLATE_TECH,
  REQUIREMENT_TEMPLATE_HSR,
  REQUIREMENT_TEMPLATE_SEC
]

// ---------------------------------------------------------------------------
// 模板元信息（供视图渲染模板卡片）
// ---------------------------------------------------------------------------

/** 模板轻量元信息 */
export interface RequirementTemplateMeta {
  id: string
  name: string
  category: RequirementTemplateCategory
  standard: string
  tag: string
  version: number
  titlePrefix: string
  reqType: Requirement['type']
  dimension: ReqDimension
  asil: Asil
  cal: number
  verifyMethod: string
}

/** 模板元信息列表；传 category 时仅返回该分类的模板，否则返回全部 */
export function requirementTemplateMetas(
  category?: RequirementTemplateCategory,
  templates: RequirementTemplate[] = REQUIREMENT_TEMPLATES
): RequirementTemplateMeta[] {
  const list = category ? templates.filter((t) => t.category === category) : templates
  return list.map((t) => ({
    id: t.id,
    name: t.name,
    category: t.category,
    standard: t.standard,
    tag: t.tag,
    version: t.version,
    titlePrefix: t.titlePrefix,
    reqType: t.reqType,
    dimension: t.dimension,
    asil: t.asil,
    cal: t.cal,
    verifyMethod: t.verifyMethod
  }))
}

// ---------------------------------------------------------------------------
// 实例化投影：模板骨架 → Requirement 草稿（单一权威，禁止调用方自造）
// ---------------------------------------------------------------------------

/** 实例化选项 */
export interface InstantiateRequirementOptions {
  /** 编号序号（code 序号位，如 3 → REQ-202612-003） */
  seq?: number
  /** 标题覆盖（默认用模板 titlePrefix） */
  title?: string
  /** 产品类别（一级分类，关联 ProductCategory.id） */
  categoryId?: string
  /** 产品线（二级下钻，关联 ProductLine.id） */
  lineId?: string
  /** 需求维度覆盖（默认用模板 dimension） */
  dimension?: ReqDimension
  /** 责任人覆盖 */
  owner?: string
}

/**
 * 把模板骨架投影为 Requirement 草稿。
 *   - id：`REQ-${Date.now().toString(36)}-${模板短码}-${序号}`（短码如 sg/fsr/tsr/hsr/sec）
 *   - code：`REQ-${yyyyMM}-${序号}`（序号 3 位补零）
 *   - status 固定 '草稿'、version 固定 1
 *   - type/asil/cal/verifyMethod 按模板；dimension/categoryId/lineId 由调用方透传（缺省用模板 dimension）
 *   - 未找到模板返回 null
 */
export function instantiateRequirementTemplate(
  templateId: string,
  projectId: string,
  opts?: InstantiateRequirementOptions
): Requirement | null {
  const tpl = REQUIREMENT_TEMPLATES.find((t) => t.id === templateId)
  if (!tpl) return null
  const seq = opts?.seq ?? 1
  const now = new Date()
  const yyyyMM = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}`
  const short = tpl.id.replace('TPL-REQ-', '').toLowerCase()
  return {
    id: `REQ-${Date.now().toString(36)}-${short}-${seq}`,
    code: `REQ-${yyyyMM}-${String(seq).padStart(3, '0')}`,
    projectId,
    type: tpl.reqType,
    title: opts?.title ?? tpl.titlePrefix,
    asil: tpl.asil,
    cal: tpl.cal,
    status: '草稿',
    version: 1,
    owner: opts?.owner ?? '',
    verifyMethod: tpl.verifyMethod,
    createdAt: now.toISOString(),
    categoryId: opts?.categoryId,
    lineId: opts?.lineId,
    dimension: opts?.dimension ?? tpl.dimension
  }
}

// ---------------------------------------------------------------------------
// 校验（fail-closed）
// ---------------------------------------------------------------------------

/**
 * 模板骨架校验（fail-closed）。
 *   - id / name / titlePrefix / verifyMethod 非空
 *   - reqType 在 Requirement 八类多态内
 *   - dimension 在 产品功能需求/技术需求/性能需求/其他 内
 *   - cal 为 1~4 的正整数
 */
export function validateRequirementTemplate(tpl: RequirementTemplate): { ok: boolean; error?: string } {
  if (!tpl.id || !tpl.id.trim()) return { ok: false, error: '模板 id 不能为空' }
  if (!tpl.name || !tpl.name.trim()) return { ok: false, error: '模板 name 不能为空' }
  if (!tpl.titlePrefix || !tpl.titlePrefix.trim()) return { ok: false, error: '模板 titlePrefix 不能为空' }
  if (!tpl.verifyMethod || !tpl.verifyMethod.trim()) return { ok: false, error: '模板 verifyMethod 不能为空' }
  const reqTypes: Requirement['type'][] = ['SG', 'FSR', 'TSR', 'HSR', 'SSSR', 'SEC', 'TC', 'VER']
  if (!reqTypes.includes(tpl.reqType)) return { ok: false, error: `reqType 非法：${tpl.reqType}` }
  const dims: ReqDimension[] = ['产品功能需求', '技术需求', '性能需求', '其他']
  if (!dims.includes(tpl.dimension)) return { ok: false, error: `dimension 非法：${tpl.dimension}` }
  if (typeof tpl.cal !== 'number' || tpl.cal < 1 || tpl.cal > 4) {
    return { ok: false, error: `cal 必须为 1~4（当前 ${tpl.cal}）` }
  }
  return { ok: true }
}
