/**
 * 评审管理领域引擎独立 QA 用例（REV）
 * 覆盖：五大类常量 / 结论四态 / validateReview fail-closed / reviewKpis 计数 / 状态守卫
 * 以及 store 层审批编排（提交守卫 / 批准回写已批准 + 归档 / 驳回回写已驳回且可再提）。
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  REVIEW_CATEGORIES,
  REVIEW_CONCLUSIONS,
  reviewKpis,
  validateReview,
  type Review,
  type ReviewCategory,
  type ReviewConclusion,
  type ReviewStatus
} from '@/domain/reviewManagement'

/** 构造一个合法的校验输入 */
function makeInput(overrides: Partial<Pick<Review, 'category' | 'name' | 'projectId' | 'reviewerName' | 'reviewGroup' | 'conclusion' | 'status'>> = {}) {
  return {
    category: '技术评审' as ReviewCategory,
    name: '组合开关电子设计评审',
    projectId: 'PRJ-001',
    reviewerName: '张三',
    reviewGroup: '电子研发中心',
    conclusion: '待评审' as ReviewConclusion,
    status: '草稿' as ReviewStatus,
    ...overrides
  }
}

/** 构造一条完整评审（供 KPI 汇总） */
function makeReview(category: ReviewCategory, status: ReviewStatus): Review {
  return {
    id: `RV-${category}`,
    category,
    name: category,
    projectId: 'PRJ-001',
    projectName: '演示项目',
    reviewerName: '张三',
    reviewGroup: '',
    reviewDate: '',
    conclusion: '通过',
    attachments: [],
    remark: '',
    status,
    createdAt: '2026-01-01T00:00:00+08:00',
    updatedAt: '2026-01-01T00:00:00+08:00'
  }
}

describe('评审管理：五大类与结论四态常量', () => {
  it('五大类文案一字不差（顺序即展示顺序）', () => {
    expect(REVIEW_CATEGORIES).toEqual(['技术评审', '风险评审', '进度评审', '资源评审', '自定义评审'])
  })

  it('结论四态文案一字不差', () => {
    expect(REVIEW_CONCLUSIONS).toEqual(['待评审', '通过', '有条件通过', '不通过'])
  })
})

describe('评审管理：validateReview fail-closed', () => {
  it('合法草稿（评审人已填）→ 通过', () => {
    expect(validateReview(makeInput()).ok).toBe(true)
  })

  it('非法大类 → 失败', () => {
    expect(validateReview(makeInput({ category: '不存在的评审' as ReviewCategory })).ok).toBe(false)
  })

  it('名称为空 → 失败', () => {
    expect(validateReview(makeInput({ name: '' })).ok).toBe(false)
    expect(validateReview(makeInput({ name: '   ' })).ok).toBe(false)
  })

  it('未关联项目 → 失败', () => {
    expect(validateReview(makeInput({ projectId: '' })).ok).toBe(false)
  })

  it('评审人空 → 失败（评审人必填，评审组可空）', () => {
    expect(validateReview(makeInput({ reviewerName: '', reviewGroup: '电子研发中心' })).ok).toBe(false)
    expect(validateReview(makeInput({ reviewerName: '张三', reviewGroup: '' })).ok).toBe(true)
  })

  it('非法结论 → 失败', () => {
    expect(validateReview(makeInput({ conclusion: '不存在的结论' as ReviewConclusion })).ok).toBe(false)
  })

  it('已批准 + 结论为「待评审」→ 失败（已批准须已定论）', () => {
    expect(validateReview(makeInput({ status: '已批准', conclusion: '待评审' })).ok).toBe(false)
  })

  it('已批准 + 结论为「通过/有条件通过/不通过」→ 通过', () => {
    expect(validateReview(makeInput({ status: '已批准', conclusion: '通过' })).ok).toBe(true)
    expect(validateReview(makeInput({ status: '已批准', conclusion: '有条件通过' })).ok).toBe(true)
    expect(validateReview(makeInput({ status: '已批准', conclusion: '不通过' })).ok).toBe(true)
  })

  it('审批中 / 已驳回 允许结论为「待评审」→ 通过', () => {
    expect(validateReview(makeInput({ status: '审批中' })).ok).toBe(true)
    expect(validateReview(makeInput({ status: '已驳回' })).ok).toBe(true)
  })
})

describe('评审管理：reviewKpis 汇总（四态）', () => {
  it('四态计数正确：approved=已批准，pending=审批中，draft=草稿+已驳回', () => {
    const k = reviewKpis([
      makeReview('技术评审', '草稿'),
      makeReview('风险评审', '审批中'),
      makeReview('进度评审', '已批准'),
      makeReview('资源评审', '已驳回'),
      makeReview('自定义评审', '已批准')
    ])
    expect(k.total).toBe(5)
    expect(k.approved).toBe(2)
    expect(k.pending).toBe(1)
    expect(k.draft).toBe(2)
    expect(k.byCategory['技术评审']).toBe(1)
    expect(k.byCategory['风险评审']).toBe(1)
    expect(k.byCategory['进度评审']).toBe(1)
    expect(k.byCategory['资源评审']).toBe(1)
    expect(k.byCategory['自定义评审']).toBe(1)
  })

  it('空数组 → 全部为 0', () => {
    const k = reviewKpis([])
    expect(k.total).toBe(0)
    expect(k.approved).toBe(0)
    expect(k.pending).toBe(0)
    expect(k.draft).toBe(0)
    expect(k.byCategory['自定义评审']).toBe(0)
  })
})

describe('评审管理：审批流程 store 编排（提交/驳回/批准存档）', () => {
  let store: ReturnType<typeof import('@/store/app')['useAppStore']>

  beforeEach(async () => {
    const mem = new Map<string, string>()
    vi.stubGlobal('localStorage', {
      getItem: vi.fn((k: string) => mem.get(k) ?? null),
      setItem: vi.fn((k: string, v: string) => { mem.set(k, v) }),
      removeItem: vi.fn((k: string) => { mem.delete(k) }),
      clear: vi.fn(() => { mem.clear() })
    })
    const sessionMem = new Map<string, string>()
    vi.stubGlobal('sessionStorage', {
      getItem: vi.fn((k: string) => sessionMem.get(k) ?? null),
      setItem: vi.fn((k: string, v: string) => { sessionMem.set(k, v) }),
      removeItem: vi.fn((k: string) => { sessionMem.delete(k) })
    })
    const { createPinia, setActivePinia } = await import('pinia')
    const { useAppStore } = await import('@/store/app')
    setActivePinia(createPinia())
    store = useAppStore()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  /** 落一条草稿评审；目标状态非草稿时直接改库内状态（绕过校验，仅测提交守卫） */
  function seedReview(status: ReviewStatus, conclusion: ReviewConclusion = '通过'): Review {
    const created = store.createReview({
      category: '技术评审',
      name: '测试技术评审',
      projectId: 'PRJ-001',
      reviewerName: '张三',
      reviewGroup: '电子研发中心',
      conclusion,
      status: '草稿'
    })
    expect(created).not.toBeNull()
    if (status !== '草稿') {
      const idx = store.data.reviews.findIndex((r) => r.id === created!.id)
      store.data.reviews[idx] = { ...store.data.reviews[idx], status }
    }
    return store.reviews.find((r) => r.id === created!.id)!
  }

  it('草稿可提交审批 → 状态审批中 + flowInstanceId 写入', () => {
    const review = seedReview('草稿')
    expect(store.submitReviewForApproval(review)).toBe(true)
    const saved = store.reviews.find((r) => r.id === review.id)!
    expect(saved.status).toBe('审批中')
    expect(saved.flowInstanceId).toBeTruthy()
  })

  it('已驳回可提交审批 → 状态审批中', () => {
    const review = seedReview('已驳回')
    expect(store.submitReviewForApproval(review)).toBe(true)
    const saved = store.reviews.find((r) => r.id === review.id)!
    expect(saved.status).toBe('审批中')
    expect(saved.flowInstanceId).toBeTruthy()
  })

  it('结论=待评审 提交审批 → DENY 拒绝且状态不变、无流程实例产生', () => {
    const review = seedReview('草稿', '待评审')
    const beforeFlowCount = store.data.flowInstances.length
    expect(store.submitReviewForApproval(review)).toBe(false)
    const after = store.reviews.find((r) => r.id === review.id)!
    expect(after.status).toBe('草稿')
    expect(after.flowInstanceId).toBeUndefined()
    expect(store.data.flowInstances.length).toBe(beforeFlowCount)
  })

  it('结论改为「通过」后提交 → 正常进入审批中', () => {
    const review = seedReview('草稿', '待评审')
    expect(store.submitReviewForApproval(review)).toBe(false)
    // 补全结论后再提：应正常进入审批中
    const ok = store.updateReview(review.id, { conclusion: '通过' })
    expect(ok).toBe(true)
    const updated = store.reviews.find((r) => r.id === review.id)!
    expect(store.submitReviewForApproval(updated)).toBe(true)
    expect(store.reviews.find((r) => r.id === review.id)!.status).toBe('审批中')
  })

  it('审批中 / 已批准 提交审批 → DENY 拒绝且状态不变', () => {
    for (const status of ['审批中', '已批准'] as ReviewStatus[]) {
      const review = seedReview(status)
      expect(store.submitReviewForApproval(review)).toBe(false)
      expect(store.reviews.find((r) => r.id === review.id)!.status).toBe(status)
    }
  })

  it('删除守卫：仅草稿/已驳回可删除，审批中/已批准不可删', () => {
    const draft = seedReview('草稿')
    expect(store.deleteReview(draft.id)).toBe(true)
    const rejected = seedReview('已驳回')
    expect(store.deleteReview(rejected.id)).toBe(true)
    const pending = seedReview('审批中')
    expect(store.deleteReview(pending.id)).toBe(false)
    const approved = seedReview('已批准')
    expect(store.deleteReview(approved.id)).toBe(false)
  })

  it('驳回回写已驳回：rejectFlow 分支自动回写且可再次提交', () => {
    const review = seedReview('草稿')
    expect(store.submitReviewForApproval(review)).toBe(true)
    const instId = store.reviews.find((r) => r.id === review.id)!.flowInstanceId!
    store.rejectFlow(instId, '评审不通过')
    const after = store.reviews.find((r) => r.id === review.id)!
    expect(after.status).toBe('已驳回')
    // 已驳回可再次提交（重新进入审批中）
    expect(store.submitReviewForApproval(after)).toBe(true)
    expect(store.reviews.find((r) => r.id === review.id)!.status).toBe('审批中')
  })

  it('批准走完后归档卷 records>0 且状态已批准（结论已定论）', () => {
    const created = store.createReview({
      category: '风险评审',
      name: '测试风险评审',
      projectId: 'PRJ-001',
      reviewerName: '李四',
      reviewGroup: '质量中心',
      conclusion: '通过',
      status: '草稿'
    })
    expect(created).not.toBeNull()
    expect(store.submitReviewForApproval(created!)).toBe(true)
    const rv = store.reviews.find((r) => r.id === created!.id)!
    const instId = rv.flowInstanceId!
    // 直接把流程实例推进到最后一个批准节点，模拟审批链走完（发起→审核→会签→批准）
    const inst = store.data.flowInstances.find((x) => x.id === instId)!
    inst.currentNodeId = 'ap'
    inst.passedNodeIds = ['st', 'rv', 'sg']
    // 切换到与提交人不同的用户，满足 SOD-01（提交人 ≠ 审批人）
    const other = store.data.users.find((u) => u.name !== inst.submitter)!
    store.setUser(other.id)
    store.approveFlow(instId)
    expect(store.reviews.find((r) => r.id === created!.id)!.status).toBe('已批准')
    const vol = store.archiveVolumes.find((v) => v.id.startsWith(`AV-${created!.id}-`))
    expect(vol).toBeTruthy()
    expect(vol!.records.length).toBeGreaterThan(0)
  })
})
