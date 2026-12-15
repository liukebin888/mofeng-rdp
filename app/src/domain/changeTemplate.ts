/**
 * 变更单模板引擎（内置模板 + 投影实例化）
 *
 * 定位：把「研发过程 → ECR/ECN」下「变更单模板」的模板定义与投影逻辑收敛于此（单一权威）。
 *   - 内置模板是固定字段骨架（标题前缀 / 来源对象类型 / 默认影响维度 / 影响闭包预设对象类型 / 高风险默认值），
 *     按 ECR 四维影响评估口径组织（软件/硬件/安全/供应链，与 change.IMPACT_DIMS 一一对应）。
 *   - 模板骨架 → EcrItem 草稿投影：stage='影响评估'、impacts 按模板预设维度生成（assessed=false）、
 *     closure=[]（由用户在台账逐项建立）、highRisk 按模板；落表后直接进入 change.ts 的四维影响评估链路。
 *
 * 设计约束（ARC-001）：
 *   纯函数、零 DOM、零 vue/pinia，可直接被 vitest 调用。
 *   本引擎是「变更单模板定义与投影」的单一权威来源，禁止在视图/store 里自建模板或投影逻辑。
 */

import { IMPACT_DIMS } from './change'
import type { EcrItem } from './types'

/** 变更单模板分类：与 ECR 四维影响维度（软件/硬件/安全/供应链）一一对应 */
export type ChangeCategory = '硬件变更' | '软件变更' | '安全变更' | '供应链变更'

/** 变更单模板（字段骨架 + 元信息，实例化时投影为 EcrItem 草稿） */
export interface ChangeTemplate {
  /** 模板 id，如 'TPL-CHG-HW' */
  id: string
  /** 模板分类：硬件变更 / 软件变更 / 安全变更 / 供应链变更 */
  category: ChangeCategory
  /** 模板名 */
  name: string
  /** 行业/管理标准，如 'ASPICE / 软件变更管理' */
  standard: string
  /** 标签，如 '硬件' */
  tag: string
  /** 模板版本 */
  version: number
  /** 模板说明 */
  description: string
  /** 标题前缀（实例化 ECR 的 title 骨架） */
  titlePrefix: string
  /** 来源对象类型（实例化 ECR 的 sourceObjType 骨架） */
  sourceObjType: string
  /** 默认影响维度（实例化 ECR 的 impacts 预设，须为 ECR 四维子集/全集） */
  impactDims: string[]
  /** 影响闭包预设对象类型（骨架说明；实例化时 closure 仍为空，由用户逐项建立） */
  closureObjTypes: string[]
  /** 高风险默认值（实例化 ECR 的 highRisk 骨架） */
  highRisk: boolean
}

// ---------------------------------------------------------------------------
// 内置模板：四套（硬件 / 软件 / 安全 / 供应链变更各一套）
// ---------------------------------------------------------------------------

export const CHANGE_TEMPLATE_HW: ChangeTemplate = {
  id: 'TPL-CHG-HW',
  category: '硬件变更',
  name: '硬件变更单',
  standard: '4M 变更管理（硬件）',
  tag: '硬件',
  version: 1,
  description:
    '硬件设计变更（结构/电子/图纸/E-BOM）标准字段骨架：默认影响维度以「硬件」为首，覆盖软件/安全/供应链联动评估。',
  titlePrefix: '硬件变更：',
  sourceObjType: '硬件',
  impactDims: ['硬件', '软件', '安全', '供应链'],
  closureObjTypes: ['图纸', 'E-BOM', '结构件'],
  highRisk: false
}

export const CHANGE_TEMPLATE_SW: ChangeTemplate = {
  id: 'TPL-CHG-SW',
  category: '软件变更',
  name: '软件变更单',
  standard: 'ASPICE / 软件变更管理',
  tag: '软件',
  version: 1,
  description:
    '软件变更（需求/代码/测试用例）标准字段骨架：默认影响维度以「软件」为首，覆盖硬件/安全/供应链联动评估。',
  titlePrefix: '软件变更：',
  sourceObjType: '软件',
  impactDims: ['软件', '硬件', '安全', '供应链'],
  closureObjTypes: ['软件需求', '代码', '测试用例'],
  highRisk: false
}

export const CHANGE_TEMPLATE_SAFETY: ChangeTemplate = {
  id: 'TPL-CHG-SAFETY',
  category: '安全变更',
  name: '安全变更单',
  standard: 'ISO 26262 / 功能安全变更',
  tag: '安全',
  version: 1,
  description:
    '功能安全变更（安全架构/安全需求/安全分析）标准字段骨架：默认影响维度以「安全」为首；改安全架构属高风险，自动增补审批。',
  titlePrefix: '安全变更：',
  sourceObjType: '安全',
  impactDims: ['安全', '软件', '硬件', '供应链'],
  closureObjTypes: ['安全架构', '安全需求', '安全分析'],
  highRisk: true
}

export const CHANGE_TEMPLATE_SUPPLY: ChangeTemplate = {
  id: 'TPL-CHG-SUPPLY',
  category: '供应链变更',
  name: '供应链变更单',
  standard: 'IATF 16949 / 供应链变更',
  tag: '供应链',
  version: 1,
  description:
    '供应链变更（供应商/物料/PPAP）标准字段骨架：默认影响维度以「供应链」为首；换供应商属高风险，自动增补审批。',
  titlePrefix: '供应链变更：',
  sourceObjType: '供应链',
  impactDims: ['供应链', '软件', '硬件', '安全'],
  closureObjTypes: ['供应商', '物料', 'PPAP'],
  highRisk: true
}

/** 内置模板注册表（单一权威：模板定义只在此处） */
export const CHANGE_TEMPLATES: ChangeTemplate[] = [
  CHANGE_TEMPLATE_HW,
  CHANGE_TEMPLATE_SW,
  CHANGE_TEMPLATE_SAFETY,
  CHANGE_TEMPLATE_SUPPLY
]

// ---------------------------------------------------------------------------
// 模板元信息（供视图渲染模板卡片）
// ---------------------------------------------------------------------------

/** 模板轻量元信息（含字段骨架，供卡片展示） */
export interface ChangeTemplateMeta {
  id: string
  name: string
  category: ChangeCategory
  standard: string
  tag: string
  version: number
  highRisk: boolean
  titlePrefix: string
  sourceObjType: string
  impactDims: string[]
  closureObjTypes: string[]
}

/** 模板元信息列表；传 category 时仅返回该分类的模板，否则返回全部 */
export function changeTemplateMetas(
  category?: ChangeCategory,
  templates: ChangeTemplate[] = CHANGE_TEMPLATES
): ChangeTemplateMeta[] {
  const list = category ? templates.filter((t) => t.category === category) : templates
  return list.map((t) => ({
    id: t.id,
    name: t.name,
    category: t.category,
    standard: t.standard,
    tag: t.tag,
    version: t.version,
    highRisk: t.highRisk,
    titlePrefix: t.titlePrefix,
    sourceObjType: t.sourceObjType,
    impactDims: t.impactDims,
    closureObjTypes: t.closureObjTypes
  }))
}

// ---------------------------------------------------------------------------
// 实例化投影：模板骨架 → EcrItem 草稿（单一权威，禁止调用方自造）
// ---------------------------------------------------------------------------

/** 实例化选项 */
export interface InstantiateChangeOptions {
  /** 编号序号（code 序号位，如 3 → ECR-202612-003） */
  seq?: number
  /** 标题覆盖（默认用模板 titlePrefix） */
  title?: string
  /** 来源对象 id（sourceObjId，默认空串） */
  sourceObjId?: string
  /** 变更内容（多行文本，必填） */
  content?: string
  /** 变更处数（整数） */
  count?: number
  /** 变更原因 */
  reason?: string
  /** 变更类别 */
  category?: string
  /** 期望完成日期（YYYY-MM-DD） */
  expectedDate?: string
}

/**
 * 把模板骨架投影为 EcrItem 草稿。
 *   - id：`ECR-${Date.now().toString(36)}-${模板短码}-${序号}`（短码如 hw/sw/safety/supply；序号后缀避免同毫秒重复）
 *   - code：`ECR-${yyyyMM}-${序号}`（序号 3 位补零）
 *   - stage 固定 '影响评估'
 *   - impacts 按模板预设维度生成（assessed=false，note 空）
 *   - closure=[]（由用户在台账逐项建立）、highRisk 按模板
 *   - 未找到模板返回 null
 */
export function instantiateChangeTemplate(
  templateId: string,
  projectId: string,
  opts?: InstantiateChangeOptions
): EcrItem | null {
  const tpl = CHANGE_TEMPLATES.find((t) => t.id === templateId)
  if (!tpl) return null
  const seq = opts?.seq ?? 1
  const now = new Date()
  const yyyyMM = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}`
  const short = tpl.id.replace('TPL-CHG-', '').toLowerCase()
  return {
    id: `ECR-${Date.now().toString(36)}-${short}-${seq}`,
    projectId,
    code: `ECR-${yyyyMM}-${String(seq).padStart(3, '0')}`,
    title: opts?.title ?? tpl.titlePrefix,
    sourceObjType: tpl.sourceObjType,
    sourceObjId: opts?.sourceObjId ?? '',
    stage: '影响评估',
    impacts: tpl.impactDims.map((dim) => ({ dim, assessed: false, note: '' })),
    closure: [],
    highRisk: tpl.highRisk,
    content: opts?.content,
    count: opts?.count,
    reason: opts?.reason,
    category: opts?.category,
    expectedDate: opts?.expectedDate
  }
}

// ---------------------------------------------------------------------------
// 校验（fail-closed）
// ---------------------------------------------------------------------------

/**
 * 模板骨架校验（fail-closed）。
 *   - id / name / titlePrefix / sourceObjType 非空
 *   - impactDims 非空且每个维度都在 ECR 四维（软件/硬件/安全/供应链）内
 */
export function validateChangeTemplate(tpl: ChangeTemplate): { ok: boolean; error?: string } {
  if (!tpl.id || !tpl.id.trim()) return { ok: false, error: '模板 id 不能为空' }
  if (!tpl.name || !tpl.name.trim()) return { ok: false, error: '模板 name 不能为空' }
  if (!tpl.titlePrefix || !tpl.titlePrefix.trim()) return { ok: false, error: '模板 titlePrefix 不能为空' }
  if (!tpl.sourceObjType || !tpl.sourceObjType.trim()) return { ok: false, error: '模板 sourceObjType 不能为空' }
  if (!tpl.impactDims || tpl.impactDims.length === 0) return { ok: false, error: '模板 impactDims 不能为空' }
  for (const d of tpl.impactDims) {
    if (!(IMPACT_DIMS as readonly string[]).includes(d)) {
      return { ok: false, error: `影响维度非法：${d}（须为 软件/硬件/安全/供应链 之一）` }
    }
  }
  return { ok: true }
}
