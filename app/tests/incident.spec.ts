/**
 * 重大质量事故领域引擎单测（质量管理：重大一级）
 *
 * 验收覆盖：
 *   - validateIncident fail-closed（标题/描述/发生时间/报告人必填）
 *   - canTransition 顺序推进 + 审批门禁（审批中→已关闭 须审批通过；审批中→纠正预防 驳回退回）
 *   - canCloseIncident / incidentApprovalReady 复用 canClose8D（8D 缺步不可关闭 + D4 根因验证）
 *   - incidentKpis / nextIncidentCode
 *   - stateMigration 第 14 处迁移（incidents 补齐 []）
 */
import { describe, it, expect } from 'vitest'
import { buildSeed, SEED_VERSION } from '@/data/seed'
import { migrateSampleReviewState, SAMPLE_REVIEW_TEMPLATE_DEF_ID } from '@/domain/stateMigration'
import {
  INCIDENT_STATUSES,
  validateIncident,
  canTransition,
  canCloseIncident,
  incidentApprovalReady,
  incidentKpis,
  nextIncidentCode,
  type QualityIncident,
  type IncidentStatus
} from '@/domain/incident'
import { EIGHT_D_STEPS } from '@/domain/defect'

function makeIncident(overrides: Partial<QualityIncident> = {}): QualityIncident {
  return {
    id: 'QI-1',
    projectId: 'P1',
    code: 'QI-001',
    title: '组合开关批量短路',
    description: 'SMT 车间批量短路烧蚀',
    occurredAt: '2026-12-01',
    location: 'SMT 车间 2 号线',
    reporter: '张三',
    status: '事故报告',
    completed8DSteps: [],
    createdAt: '2026-12-01T08:00:00.000Z',
    ...overrides
  }
}

describe('重大质量事故 · validateIncident fail-closed', () => {
  it('标题/描述/发生时间/报告人 必填', () => {
    const v = validateIncident(makeIncident())
    expect(v.ok).toBe(true)
    expect(v.errors).toEqual([])

    expect(validateIncident(makeIncident({ title: '' })).ok).toBe(false)
    expect(validateIncident(makeIncident({ description: '  ' })).ok).toBe(false)
    expect(validateIncident(makeIncident({ occurredAt: '' })).ok).toBe(false)
    expect(validateIncident(makeIncident({ reporter: '' })).ok).toBe(false)
  })

  it('非法状态 fail-closed', () => {
    const v = validateIncident(makeIncident({ status: '非法状态' as IncidentStatus }))
    expect(v.ok).toBe(false)
    expect(v.errors).toContain('事故状态非法')
  })
})

describe('重大质量事故 · 状态机 canTransition', () => {
  it('顺序推进：只能前进一格', () => {
    expect(canTransition('事故报告', '应急响应').ok).toBe(true)
    expect(canTransition('应急响应', '调查与根因').ok).toBe(true)
    expect(canTransition('调查与根因', '纠正预防').ok).toBe(true)
    expect(canTransition('纠正预防', '审批中').ok).toBe(true)
    expect(canTransition('审批中', '已关闭', { approved: true }).ok).toBe(true)
  })

  it('跨态 / 回退 / 自转一律拒绝', () => {
    expect(canTransition('事故报告', '调查与根因').ok).toBe(false)
    expect(canTransition('应急响应', '事故报告').ok).toBe(false)
    expect(canTransition('事故报告', '事故报告').ok).toBe(false)
  })

  it('审批中 → 已关闭 须审批通过；审批中 → 纠正预防 允许（驳回退回）', () => {
    expect(canTransition('审批中', '已关闭').ok).toBe(false)
    expect(canTransition('审批中', '已关闭').reason).toContain('审批通过')
    expect(canTransition('审批中', '纠正预防').ok).toBe(true)
  })

  it('六态常量顺序正确', () => {
    expect(INCIDENT_STATUSES).toEqual(['事故报告', '应急响应', '调查与根因', '纠正预防', '审批中', '已关闭'])
  })
})

describe('重大质量事故 · 8D 关闭门禁（复用 canClose8D）', () => {
  it('8D 八步齐备 + 根因验证 + 纠正/预防齐备 + 审批通过 → 可关闭', () => {
    const inc = makeIncident({
      completed8DSteps: [...EIGHT_D_STEPS],
      rootCause: '焊盘间距不足',
      rootCauseVerified: true,
      correctiveAction: '加宽焊盘间距',
      preventiveAction: '更新 DFM 检查清单'
    })
    expect(canCloseIncident(inc, true).ok).toBe(true)
    expect(canCloseIncident(inc, true).blockers).toEqual([])
  })

  it('8D 缺步不可关闭（复用 canClose8D）', () => {
    const inc = makeIncident({
      completed8DSteps: EIGHT_D_STEPS.filter((s) => s !== 'D4 根本原因分析'),
      rootCause: '焊盘间距不足',
      rootCauseVerified: true,
      correctiveAction: '加宽焊盘间距',
      preventiveAction: '更新 DFM 检查清单'
    })
    const r = canCloseIncident(inc, true)
    expect(r.ok).toBe(false)
    expect(r.blockers.some((b) => b.includes('D4'))).toBe(true)
  })

  it('D4 根因未验证不可关闭', () => {
    const inc = makeIncident({
      completed8DSteps: [...EIGHT_D_STEPS],
      rootCause: '焊盘间距不足',
      rootCauseVerified: false,
      correctiveAction: '加宽焊盘间距',
      preventiveAction: '更新 DFM 检查清单'
    })
    expect(canCloseIncident(inc, true).ok).toBe(false)
  })

  it('纠正/预防措施缺失不可关闭；未审批通过不可关闭', () => {
    const base = {
      completed8DSteps: [...EIGHT_D_STEPS],
      rootCause: '焊盘间距不足',
      rootCauseVerified: true
    }
    expect(canCloseIncident(makeIncident({ ...base, correctiveAction: '' }), true).ok).toBe(false)
    expect(canCloseIncident(makeIncident({ ...base, preventiveAction: '' }), true).ok).toBe(false)
    expect(
      canCloseIncident(makeIncident({ ...base, correctiveAction: 'A', preventiveAction: 'B' }), false).ok
    ).toBe(false)
  })

  it('incidentApprovalReady：提交审批门禁不含审批通过项', () => {
    const inc = makeIncident({
      completed8DSteps: [...EIGHT_D_STEPS],
      rootCause: '焊盘间距不足',
      rootCauseVerified: true,
      correctiveAction: '加宽焊盘间距',
      preventiveAction: '更新 DFM 检查清单'
    })
    expect(incidentApprovalReady(inc).ok).toBe(true)
    expect(incidentApprovalReady(makeIncident({ completed8DSteps: [] })).ok).toBe(false)
  })
})

describe('重大质量事故 · KPI 与编号', () => {
  it('incidentKpis：总数 + 六态计数', () => {
    const incs = [
      makeIncident({ id: 'QI-1', status: '事故报告' }),
      makeIncident({ id: 'QI-2', status: '应急响应' }),
      makeIncident({ id: 'QI-3', status: '已关闭' })
    ]
    const k = incidentKpis(incs)
    expect(k.total).toBe(3)
    expect(k.byStatus['事故报告']).toBe(1)
    expect(k.byStatus['应急响应']).toBe(1)
    expect(k.byStatus['已关闭']).toBe(1)
    expect(k.byStatus['调查与根因']).toBe(0)
  })

  it('nextIncidentCode：同一项目内递增（QI-001 → QI-002）', () => {
    const incs = [
      makeIncident({ id: 'QI-1', projectId: 'P1', code: 'QI-001' }),
      makeIncident({ id: 'QI-2', projectId: 'P2', code: 'QI-005' })
    ]
    expect(nextIncidentCode(incs, 'P1')).toBe('QI-002')
    expect(nextIncidentCode(incs, 'P2')).toBe('QI-006')
    expect(nextIncidentCode(incs, 'P3')).toBe('QI-001')
  })
})

describe('重大质量事故 · stateMigration 第 14 处（incidents 补齐 []）', () => {
  it('旧 data 缺 incidents 字段会补齐 [] 且 changed 包含 incidents', () => {
    const def = buildSeed().flowDefinitions.find((d) => d.id === SAMPLE_REVIEW_TEMPLATE_DEF_ID)
    if (!def) throw new Error('seed 缺少 DEF-TRIAL-REVIEW')
    const prev: Record<string, unknown> = {
      version: 'mofeng.rdp.v1.0.41',
      projects: [{ id: 'P1' }],
      flowDefinitions: [def]
    }
    const r = migrateSampleReviewState(prev, def, SEED_VERSION)
    expect(r.changed).toContain('incidents')
    expect(Array.isArray(r.data.incidents)).toBe(true)
    expect(r.data.incidents).toEqual([])
  })

  it('seed 返回 incidents 空数组（数据四件套之 seed 侧）', () => {
    const seed = buildSeed()
    expect(Array.isArray(seed.incidents)).toBe(true)
    expect(seed.incidents).toEqual([])
    // 审批链 defId/defCode 一致性铁律
    const def = seed.flowDefinitions.find((d) => d.id === 'DEF-INCIDENT')
    expect(def).toBeTruthy()
    expect(def?.code).toBe('FLOW-INCIDENT')
    expect(def?.name).toBe('重大质量事故审批')
  })
})
