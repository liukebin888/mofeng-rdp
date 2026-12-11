/**
 * 开发计划领域引擎（SUB-PLN-001~005，单一权威）
 *
 * 定位：在「研发过程」下新增「开发计划」。
 *   - 开发计划共 6 类（结构/电子/过程/模具/测试验证/外购外协件），
 *     其中「电子」= 原「硬件 + 软件」合并（责任角色定为「电子工程师」）。
 *   - 模板形态 = 节点骨架模板：每类开发计划预置一套 PlanNode 骨架，
 *     新建开发计划时从模板加载节点骨架，用户仅填时间/负责人。
 *   - 与主计划关系 = 开发计划挂项目 + 关联项目主计划；主计划集成视图按泳道投影（现有机制）。
 *
 * 红线：
 *   - 纯函数、零 DOM、零 vue/pinia（ARC-001）。
 *   - 6 类开发计划文案一字不改；判定逻辑单一权威，禁止调用方自造。
 */

import type { PlanNode } from './fourLevelPlan'

/** 6 类开发计划类型（文案一字不改，与需求方决策一致） */
export type SubPlanType =
  | '结构开发计划'
  | '电子开发计划'
  | '过程开发计划'
  | '模具开发计划'
  | '测试验证计划'
  | '外购外协件开发计划'

/** 6 类开发计划类型常量（顺序即展示顺序） */
export const SUB_PLAN_TYPES: SubPlanType[] = [
  '结构开发计划',
  '电子开发计划',
  '过程开发计划',
  '模具开发计划',
  '测试验证计划',
  '外购外协件开发计划'
]

/** 开发计划 key（结构/电子/过程/模具/测试验证/外购外协件） */
export type SubPlanKey = 'st' | 'el' | 'pr' | 'md' | 'tv' | 'op'

/** 开发计划 key 顺序 */
export const SUB_PLAN_KEYS: SubPlanKey[] = ['st', 'el', 'pr', 'md', 'tv', 'op']

/**
 * 开发计划状态。
 * 状态流：草稿 → 审批中 → 已批准（生效/存档）→ 已驳回（退回草稿，可再改再提）。
 * 「已发布」为历史兼容态，视同「已批准」（已生效）。
 */
export type SubPlanStatus = '草稿' | '审批中' | '已批准' | '已驳回' | '已发布'

/** 开发计划类型元信息（key / 模板前缀 / 泳道色 / 默认责任角色） */
export interface SubPlanTypeMeta {
  key: SubPlanKey
  type: SubPlanType
  /** 模板 code 前缀（复用 L4_SPECIALTIES 的 templatePrefix，单一权威） */
  templatePrefix: string
  /** 泳道色值（主计划集成视图投影用） */
  hue: string
  /** 默认责任角色 */
  ownerRole: string
}

/** 6 类开发计划类型元信息（顺序即展示顺序） */
export const SUB_PLAN_TYPE_META: SubPlanTypeMeta[] = [
  { key: 'st', type: '结构开发计划', templatePrefix: 'PLT-STR-', hue: '#d97706', ownerRole: '结构工程师' },
  { key: 'el', type: '电子开发计划', templatePrefix: 'PLT-ELC-', hue: '#7c3aed', ownerRole: '电子工程师' },
  { key: 'pr', type: '过程开发计划', templatePrefix: 'PLT-PRC-', hue: '#059669', ownerRole: '过程工程师' },
  { key: 'md', type: '模具开发计划', templatePrefix: 'PLT-MLD-', hue: '#db2777', ownerRole: '模具工程师' },
  { key: 'tv', type: '测试验证计划', templatePrefix: 'PLT-TST-', hue: '#2563eb', ownerRole: '测试工程师' },
  { key: 'op', type: '外购外协件开发计划', templatePrefix: 'PLT-PUR-', hue: '#6366f1', ownerRole: '采购工程师' }
]

/** 按类型取元信息（未识别返回 null，fail-closed） */
export function subPlanMetaOf(type: SubPlanType): SubPlanTypeMeta | null {
  return SUB_PLAN_TYPE_META.find((m) => m.type === type) ?? null
}

/** 按 key 取元信息（未识别返回 null，fail-closed） */
export function subPlanMetaOfKey(key: SubPlanKey): SubPlanTypeMeta | null {
  return SUB_PLAN_TYPE_META.find((m) => m.key === key) ?? null
}

/** 开发计划（挂项目 + 关联项目主计划，含节点骨架落地数据） */
export interface SubPlan {
  id: string
  /** 关联项目 id（开发计划项目专用，必须挂项目） */
  projectId: string
  /** 关联项目名（冗余展示，避免视图二次 join） */
  projectName: string
  type: SubPlanType
  name: string
  code: string
  ownerName: string
  ownerRole: string
  status: SubPlanStatus
  /** 计划版本（A1→A2→…，复用 planVersion 单一权威；新建默认 A1，变更审批通过后升版） */
  version?: string
  /** 关联审批流程实例 id（提交审批后写入，批准后据此回写生效） */
  flowInstanceId?: string
  nodes: PlanNode[]
  createdAt: string
  updatedAt: string
}

/** 开发计划模板（节点骨架，date/ownerName 留空） */
export interface SubPlanTemplate {
  type: SubPlanType
  name: string
  desc: string
  nodes: PlanNode[]
}

/** 构造一个 L4 骨架节点（date 留空、ownerName 留空、ownerRole 取默认角色） */
function mkNode(meta: SubPlanTypeMeta, seq: number, name: string, milestone: boolean): PlanNode {
  const suffix = String(seq).padStart(2, '0')
  return {
    id: `${meta.key}-${suffix}`,
    level: 'L4',
    code: `${meta.templatePrefix}${suffix}`,
    name,
    date: '',
    milestone,
    ownerRole: meta.ownerRole
  }
}

/** 按名称清单 + 里程碑序号构造一套节点骨架 */
function buildNodes(key: SubPlanKey, names: string[], milestoneIndexes: number[] = []): PlanNode[] {
  const meta = subPlanMetaOfKey(key)
  if (!meta) return []
  return names.map((name, i) => mkNode(meta, i + 1, name, milestoneIndexes.includes(i)))
}

/**
 * 6 套开发计划节点骨架模板（SUB-PLN-004 单一权威）。
 * 阶段命名参照 projectMasterPlan.DEV_PLANS 各分计划 timeline，真实、专业、可复用。
 * 每套 8~12 个节点，level 固定 L4，date 留空、ownerName 留空、ownerRole 填默认角色。
 * 电子开发计划 = 硬件 + 软件合并，节点骨架同时覆盖硬件线与软件线两条关键活动。
 */
export const SUB_PLAN_TEMPLATES: SubPlanTemplate[] = [
  {
    type: '结构开发计划',
    name: '结构开发计划',
    desc: '结构件设计→DFM→样件试制→尺寸/性能验证→模具验收→发布基线（结构线专项）。',
    nodes: buildNodes('st', [
      '结构开发启动与计划',
      '结构需求分析',
      '结构方案设计',
      '详细设计 / DFM',
      '结构 DFMEA 与可靠性分析',
      '结构配置管理与变更控制',
      '样件试制（T1）',
      '尺寸验证（T1/T2）',
      '材料 / 性能验证',
      '模具验收（T2/T3）',
      '结构件发布',
      '结构发布与基线'
    ], [9, 11])
  },
  {
    type: '电子开发计划',
    name: '电子开发计划',
    desc: '电子（硬件+软件合并）开发线：需求分析→硬件/软件架构→硬件/软件详细设计→FMEDA→单元/集成/合格性测试→系统集成→发布基线。',
    nodes: buildNodes('el', [
      '电子开发启动与计划',
      '电子需求分析',
      '硬件架构设计',
      '软件架构设计',
      '硬件详细设计 / PCB',
      '软件详细设计',
      '硬件安全分析（FMEDA）',
      '软件单元实现与测试',
      '电子集成与接口测试',
      '电子合格性测试',
      '系统集成与系统测试',
      '电子发布与基线'
    ], [9, 11])
  },
  {
    type: '过程开发计划',
    name: '过程开发计划',
    desc: '过程策划→PFMEA→控制计划→SOP→工装/产线→试生产→过程能力→量产放行（过程/体系线专项）。',
    nodes: buildNodes('pr', [
      '过程开发启动与计划',
      '过程配置管理与变更控制',
      '过程策划 / 过程流程图',
      'PFMEA',
      '过程功能安全（来料 / 制造环节安全落地）',
      '控制计划设计（试生产）',
      '作业指导书（SOP）',
      '工装 / 设备 / 产线准备',
      '过程信息安全（产线数据封堵 / 防篡改）',
      '试生产 / Run@Rate',
      '过程能力研究（CPK/PPK · MSA）',
      '过程发布与量产放行基线'
    ], [11])
  },
  {
    type: '模具开发计划',
    name: '模具开发计划',
    desc: '模具方案→设计→模流分析→DFM→制造→试模→修模→验收→移交（模具从“过程”独立出来的专项）。',
    nodes: buildNodes('md', [
      '模具方案评审',
      '模具设计（3D / 2D）',
      '模流分析（Moldflow）',
      '模具 DFM 确认',
      '模具制造 / 加工',
      '模具装配与调试',
      '试模（T0 / T1）',
      '修模 / 优化',
      '模具验收（T2 / T3）',
      '模具移交量产'
    ], [8, 9])
  },
  {
    type: '测试验证计划',
    name: '测试验证计划',
    desc: '测试策略→需求/方案/环境→功能安全/信息安全测试→单元/集成/合格性测试→DV/PV 型式试验→总结发布（测试线专项）。',
    nodes: buildNodes('tv', [
      '测试策略与计划',
      '测试配置管理与变更控制',
      '测试需求分析',
      '测试方案设计',
      '测试环境设计',
      '测试台架 / 环境集成',
      '功能安全测试',
      '信息安全测试',
      '单元/集成测试执行',
      '软件/系统合格性测试',
      '整车/DV/PV 型式试验与发布',
      '测试总结与发布基线'
    ], [10, 11])
  },
  {
    type: '外购外协件开发计划',
    name: '外购外协件开发计划',
    desc: '清单确认→供应商定点→技术交底→过程审核→首件→小批→认可→PPAP→量产供货（外购外协件从“过程”独立出来的专项）。',
    nodes: buildNodes('op', [
      '外购外协件清单确认',
      '供应商定点',
      '技术交底（图纸 / 规范）',
      '供应商过程审核',
      '首件（FAI）检验',
      '小批试制 / 试装',
      '尺寸 / 材质 / 性能认可',
      'PPAP 提交与批准',
      '量产供货准备',
      '量产供货与来料控制'
    ], [7, 9])
  }
]

/** 取某类型的节点骨架模板（未识别返回 null，fail-closed） */
export function subPlanTemplateOf(type: SubPlanType): SubPlanTemplate | null {
  return SUB_PLAN_TEMPLATES.find((t) => t.type === type) ?? null
}

/**
 * 新建开发计划的节点骨架深拷贝（SUB-PLN-003 单一权威）。
 * 返回新对象数组：date 空、ownerName 空，不共享模板节点引用，供用户编辑。
 */
export function createSubPlanNodes(type: SubPlanType): PlanNode[] {
  const tpl = subPlanTemplateOf(type)
  if (!tpl) return []
  return tpl.nodes.map((n) => ({ ...n, date: '', ownerName: '' }))
}

/** 开发计划校验输入（仅校验必需字段） */
export type SubPlanInput = Pick<SubPlan, 'type' | 'name' | 'code' | 'projectId' | 'status' | 'nodes'>

/** 开发计划校验结果 */
export interface SubPlanValidationResult {
  ok: boolean
  errors: string[]
}

/**
 * 开发计划整体校验（SUB-PLN-005 单一权威）。
 * fail-closed 规则：
 *   1. 类型必须是 6 类开发计划之一；
 *   2. 名称 / 编号非空；
 *   3. 至少 1 个节点；
 *   4. 已发布 / 已批准 状态要求全部节点 date 已填；草稿 / 审批中 / 已驳回 允许 date 留空；
 *   5. 开发计划项目专用，必须关联项目。
 */
export function validateSubPlan(input: SubPlanInput): SubPlanValidationResult {
  const errors: string[] = []
  if (!SUB_PLAN_TYPES.includes(input.type)) errors.push('开发计划类型非法')
  if (!input.name || !input.name.trim()) errors.push('开发计划名称不能为空')
  if (!input.code || !input.code.trim()) errors.push('开发计划编号不能为空')
  if (!input.projectId || !input.projectId.trim()) errors.push('开发计划必须关联项目')
  if (!Array.isArray(input.nodes) || input.nodes.length === 0) {
    errors.push('开发计划至少需要一个节点')
  } else if (input.status === '已发布' || input.status === '已批准') {
    const missing = input.nodes.filter((n) => !n.date || !n.date.trim())
    if (missing.length > 0) errors.push(`${input.status}开发计划存在 ${missing.length} 个节点未填写计划日期`)
  }
  return { ok: errors.length === 0, errors }
}

/** 开发计划 KPI 汇总 */
export interface SubPlanKpis {
  total: number
  /** 已生效（已发布 + 已批准） */
  published: number
  /** 审批中 */
  pending: number
  /** 未生效草稿（草稿 + 已驳回） */
  draft: number
  byType: Record<SubPlanType, number>
}

/**
 * 开发计划 KPI 汇总（总数 / 已生效 / 审批中 / 草稿 / 各类型计数，单一权威）。
 * 五态映射：published = 已发布 + 已批准；pending = 审批中；draft = 草稿 + 已驳回。
 */
export function subPlanKpis(subPlans: SubPlan[]): SubPlanKpis {
  const byType = {} as Record<SubPlanType, number>
  for (const t of SUB_PLAN_TYPES) byType[t] = 0
  let published = 0
  let pending = 0
  let draft = 0
  for (const s of subPlans) {
    if (s.status === '已发布' || s.status === '已批准') published++
    else if (s.status === '审批中') pending++
    else draft++
    if (byType[s.type] !== undefined) byType[s.type]++
  }
  return { total: subPlans.length, published, pending, draft, byType }
}
