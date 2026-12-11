/**
 * 计划变更申请单领域引擎单测（针对开发计划的标准化变更申请）
 *
 * 验收覆盖：
 *   - validatePlanChange fail-closed（项目/开发计划/类型/变更类型/原因/内容/版本必填）
 *   - targetVersionOf 复用 planVersion 升版（A1→A2→…→A4→B1）
 *   - nextPlanChangeCode 编号生成（按项目分组递增）
 *   - planChangeKpis（总数/草稿/审批中/已批准/已驳回/类型覆盖）
 *   - stateMigration 第 15 处迁移（planChanges 补齐 []）
 */
import { describe, it, expect } from 'vitest'
import { buildSeed, SEED_VERSION } from '@/data/seed'
import { migrateSampleReviewState, SAMPLE_REVIEW_TEMPLATE_DEF_ID } from '@/domain/stateMigration'
import {
  PLAN_CHANGE_TYPES,
  validatePlanChange,
  nextPlanChangeCode,
  targetVersionOf,
  planChangeKpis,
  type PlanChangeRequest
} from '@/domain/planChange'

function makeChange(overrides: Partial<PlanChangeRequest> = {}): PlanChangeRequest {
  return {
    id: 'PCR-1',
    code: 'PCR-202612-001',
    projectId: 'P1',
    projectName: '组合开关项目',
    subPlanId: 'SP-1',
    subPlanName: '组合开关结构开发计划',
    subPlanType: '结构开发计划',
    changeType: '时间调整',
    reason: 'MCU 交期延长，样件计划顺延',
    impact: '进度/交付',
    content: 'B 样件计划顺延 6 周',
    fromVersion: 'A1',
    toVersion: 'A2',
    status: '草稿',
    createdAt: '2026-12-11T08:00:00.000Z',
    updatedAt: '2026-12-11T08:00:00.000Z',
    ...overrides
  }
}

describe('计划变更申请单 · validatePlanChange fail-closed', () => {
  it('完整字段通过校验', () => {
    const v = validatePlanChange(makeChange())
    expect(v.ok).toBe(true)
    expect(v.errors).toEqual([])
  })

  it('必填字段缺失 fail-closed', () => {
    expect(validatePlanChange(makeChange({ projectId: '' })).ok).toBe(false)
    expect(validatePlanChange(makeChange({ subPlanId: '  ' })).ok).toBe(false)
    expect(validatePlanChange(makeChange({ reason: '' })).ok).toBe(false)
    expect(validatePlanChange(makeChange({ content: '  ' })).ok).toBe(false)
    expect(validatePlanChange(makeChange({ fromVersion: '' })).ok).toBe(false)
    expect(validatePlanChange(makeChange({ toVersion: '' })).ok).toBe(false)
  })

  it('开发计划类型非法 fail-closed', () => {
    const v = validatePlanChange(makeChange({ subPlanType: '非法类型' as never }))
    expect(v.ok).toBe(false)
    expect(v.errors).toContain('开发计划类型非法')
  })

  it('变更类型非法 fail-closed', () => {
    const v = validatePlanChange(makeChange({ changeType: '非法变更' as never }))
    expect(v.ok).toBe(false)
    expect(v.errors).toContain('变更类型非法')
  })
})

describe('计划变更申请单 · targetVersionOf 升版（复用 planVersion 单一权威）', () => {
  it('A1→A2→A3→A4→B1 序列', () => {
    expect(targetVersionOf('A1')).toBe('A2')
    expect(targetVersionOf('A2')).toBe('A3')
    expect(targetVersionOf('A3')).toBe('A4')
    expect(targetVersionOf('A4')).toBe('B1')
  })

  it('空版本 / undefined 视为首个版本 A1', () => {
    expect(targetVersionOf(undefined)).toBe('A1')
    expect(targetVersionOf('')).toBe('A1')
    expect(targetVersionOf('  ')).toBe('A1')
  })

  it('非法版本 fail-closed 返回原值（不臆造）', () => {
    expect(targetVersionOf('A5')).toBe('A5')
    expect(targetVersionOf('XYZ')).toBe('XYZ')
  })
})

describe('计划变更申请单 · nextPlanChangeCode 编号', () => {
  it('按项目分组递增，格式 PCR-yyyyMM-序号', () => {
    const c1 = makeChange({ projectId: 'P1' })
    const c2 = makeChange({ projectId: 'P1', id: 'PCR-2' })
    const c3 = makeChange({ projectId: 'P2', id: 'PCR-3' })
    const code1 = nextPlanChangeCode([c1], 'P1')
    const code2 = nextPlanChangeCode([c1, c2], 'P1')
    const code3 = nextPlanChangeCode([c1, c2, c3], 'P2')
    expect(code1).toMatch(/^PCR-\d{6}-\d{3}$/)
    expect(code1).toBe('PCR-202612-002') // P1 已有 1 条 → 新增为 002
    expect(code2).toBe('PCR-202612-003') // P1 已有 2 条 → 新增为 003
    expect(code3).toBe('PCR-202612-002') // P2 已有 1 条 → 新增为 002
  })
})

describe('计划变更申请单 · planChangeKpis', () => {
  it('统计总数与各状态数量 + 已批准类型覆盖', () => {
    const list = [
      makeChange({ id: '1', status: '草稿' }),
      makeChange({ id: '2', status: '审批中' }),
      makeChange({ id: '3', status: '已批准', changeType: '时间调整' }),
      makeChange({ id: '4', status: '已批准', changeType: '节点增删' }),
      makeChange({ id: '5', status: '已驳回' })
    ]
    const k = planChangeKpis(list)
    expect(k.total).toBe(5)
    expect(k.draft).toBe(1)
    expect(k.pending).toBe(1)
    expect(k.approved).toBe(2)
    expect(k.rejected).toBe(1)
    expect(k.typeCoverage).toBe(2)
  })
})

describe('计划变更申请单 · 变更类型常量', () => {
  it('五类变更类型文案一字不改', () => {
    expect(PLAN_CHANGE_TYPES).toEqual(['节点增删', '时间调整', '负责人变更', '里程碑调整', '范围变更'])
  })
})

describe('计划变更申请单 · stateMigration 第 15 处迁移（planChanges 补齐）', () => {
  it('旧 data 缺 planChanges 字段会补齐 [] 且 changed 包含 planChanges', () => {
    const def = buildSeed().flowDefinitions.find((d) => d.id === SAMPLE_REVIEW_TEMPLATE_DEF_ID)
    if (!def) throw new Error('seed 缺少 DEF-TRIAL-REVIEW')
    const prev: Record<string, unknown> = {
      version: 'mofeng.rdp.v1.0.41',
      projects: [{ id: 'P1' }],
      flowDefinitions: [def]
    }
    const r = migrateSampleReviewState(prev, def, SEED_VERSION)
    expect(r.changed).toContain('planChanges')
    expect(Array.isArray(r.data.planChanges)).toBe(true)
    expect(r.data.planChanges).toEqual([])
  })

  it('seed 返回 planChanges 空数组 + 审批链 defId/defCode 一致性', () => {
    const seed = buildSeed()
    expect(Array.isArray(seed.planChanges)).toBe(true)
    expect(seed.planChanges).toEqual([])
    const def = seed.flowDefinitions.find((d) => d.id === 'DEF-PLAN-CHANGE')
    expect(def).toBeTruthy()
    expect(def?.code).toBe('FLOW-PLAN-CHANGE')
    expect(def?.name).toBe('计划变更审批')
  })
})
