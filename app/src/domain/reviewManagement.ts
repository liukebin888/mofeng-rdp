/**
 * 评审管理领域引擎（REV-001~005，单一权威）
 *
 * 定位：在「质量管理」下把原「评审条件定义」改造为「评审管理」，
 *   新增评审台账（五大类 + 完整字段集 + 接入标准四步审批链）。
 *
 * 五大类（需求方拍板）：技术评审 / 风险评审 / 进度评审 / 资源评审 / 自定义评审。
 * 评审结论四态：待评审 / 通过 / 有条件通过 / 不通过。
 * 评审状态四态：草稿 → 审批中 → 已批准（生效/存档）→ 已驳回（退回可再提）。
 *
 * 红线：
 *   - 纯函数、零 DOM、零 vue/pinia（ARC-001），可直接被 vitest 调用；
 *   - 五大类文案一字不改；判定逻辑单一权威，禁止调用方自造。
 */

/** 评审大类（顺序即展示顺序） */
export type ReviewCategory = '技术评审' | '风险评审' | '进度评审' | '资源评审' | '自定义评审'

/** 评审大类常量（顺序即展示顺序） */
export const REVIEW_CATEGORIES: ReviewCategory[] = [
  '技术评审',
  '风险评审',
  '进度评审',
  '资源评审',
  '自定义评审'
]

/** 评审结论四态 */
export type ReviewConclusion = '待评审' | '通过' | '有条件通过' | '不通过'

/** 评审结论常量 */
export const REVIEW_CONCLUSIONS: ReviewConclusion[] = ['待评审', '通过', '有条件通过', '不通过']

/** 评审状态四态 */
export type ReviewStatus = '草稿' | '审批中' | '已批准' | '已驳回'

/** 评审状态常量 */
export const REVIEW_STATUSES: ReviewStatus[] = ['草稿', '审批中', '已批准', '已驳回']

/** 评审台账实体 */
export interface Review {
  id: string
  /** 评审大类（五大类之一） */
  category: ReviewCategory
  /** 评审名称 */
  name: string
  /** 关联项目 id（评审必须挂项目） */
  projectId: string
  /** 关联项目名（冗余展示，避免视图二次 join） */
  projectName: string
  /** 评审人 */
  reviewerName: string
  /** 评审组 */
  reviewGroup: string
  /** 评审时间（YYYY-MM-DD，允许留空待定） */
  reviewDate: string
  /** 评审结论（四态之一） */
  conclusion: ReviewConclusion
  /** 附件（文件名 / 链接清单） */
  attachments: string[]
  /** 备注 */
  remark: string
  status: ReviewStatus
  /** 关联审批流程实例 id（提交审批后写入，批准后据此回写生效） */
  flowInstanceId?: string
  createdAt: string
  updatedAt: string
}

/** 评审校验输入（仅校验必需字段） */
export type ReviewInput = Pick<
  Review,
  'category' | 'name' | 'projectId' | 'reviewerName' | 'reviewGroup' | 'conclusion' | 'status'
>

/** 评审校验结果 */
export interface ReviewValidationResult {
  ok: boolean
  errors: string[]
}

/**
 * 评审整体校验（REV-005 单一权威）。
 * fail-closed 规则：
 *   1. 大类必须是五大类之一；
 *   2. 名称非空；
 *   3. 评审必须关联项目；
 *   4. 评审人必填（评审组可选，作为辅助评审力量）；
 *   5. 评审结论必须是四态之一；
 *   6. 已批准状态要求评审结论非「待评审」（已批准 = 已定论）。
 */
export function validateReview(input: ReviewInput): ReviewValidationResult {
  const errors: string[] = []
  if (!REVIEW_CATEGORIES.includes(input.category)) errors.push('评审大类非法')
  if (!input.name || !input.name.trim()) errors.push('评审名称不能为空')
  if (!input.projectId || !input.projectId.trim()) errors.push('评审必须关联项目')
  if (!input.reviewerName || !input.reviewerName.trim()) errors.push('评审人不能为空')
  if (!REVIEW_CONCLUSIONS.includes(input.conclusion)) errors.push('评审结论非法')
  if (input.status === '已批准' && input.conclusion === '待评审') {
    errors.push('已批准的评审必须给出结论（通过/有条件通过/不通过）')
  }
  return { ok: errors.length === 0, errors }
}

/** 评审 KPI 汇总 */
export interface ReviewKpis {
  total: number
  /** 审批中 */
  pending: number
  /** 已批准（生效/存档） */
  approved: number
  /** 未生效草稿（草稿 + 已驳回） */
  draft: number
  byCategory: Record<ReviewCategory, number>
}

/**
 * 评审 KPI 汇总（总数 / 审批中 / 已批准 / 草稿 / 五大类计数，单一权威）。
 * 四态映射：pending = 审批中；approved = 已批准；draft = 草稿 + 已驳回。
 */
export function reviewKpis(reviews: Review[]): ReviewKpis {
  const byCategory = {} as Record<ReviewCategory, number>
  for (const c of REVIEW_CATEGORIES) byCategory[c] = 0
  let pending = 0
  let approved = 0
  let draft = 0
  for (const r of reviews) {
    if (r.status === '审批中') pending++
    else if (r.status === '已批准') approved++
    else draft++
    if (byCategory[r.category] !== undefined) byCategory[r.category]++
  }
  return { total: reviews.length, pending, approved, draft, byCategory }
}

/** 大类是否合法（未识别返回 false，fail-closed） */
export function isReviewCategory(value: unknown): value is ReviewCategory {
  return typeof value === 'string' && (REVIEW_CATEGORIES as string[]).includes(value)
}

/** 结论是否合法（未识别返回 false，fail-closed） */
export function isReviewConclusion(value: unknown): value is ReviewConclusion {
  return typeof value === 'string' && (REVIEW_CONCLUSIONS as string[]).includes(value)
}
