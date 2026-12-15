import { describe, it, expect } from 'vitest'
import { submitEcrGuard, approversWithSupplyChain, requiredApprovers, supplyChainInvolved } from '@/domain/change'
import type { EcrItem } from '@/domain/types'

/** 四维影响评估全部完成的合格 ECR 工厂（用于 ok 场景） */
const ecr = (p: Partial<EcrItem> = {}): EcrItem => ({
  id: 'E-1',
  projectId: 'P-1',
  code: 'ECR-001',
  title: '变更标题',
  sourceObjType: '图纸',
  sourceObjId: 'D-1',
  stage: '影响评估',
  impacts: [
    { dim: '软件', assessed: true, note: '' },
    { dim: '硬件', assessed: true, note: '' },
    { dim: '安全', assessed: true, note: '' },
    { dim: '供应链', assessed: true, note: '' }
  ],
  closure: [],
  highRisk: false,
  content: '将 R1 电阻由 10KΩ 改为 22KΩ',
  ...p
})

describe('submitEcrGuard 提交审批前置校验（fail-closed）', () => {
  it('四维影响评估未完成 → ECR_IMPACT_INCOMPLETE', () => {
    const e = ecr({ impacts: [{ dim: '软件', assessed: true, note: '' }, { dim: '硬件', assessed: false, note: '' }] })
    expect(submitEcrGuard(e)).toEqual({ ok: false, code: 'ECR_IMPACT_INCOMPLETE', message: expect.stringContaining('影响评估未完成') })
  })

  it('阶段「审批中」→ ECR_STAGE', () => {
    const e = ecr({ stage: '审批中' })
    const r = submitEcrGuard(e)
    expect(r.ok).toBe(false)
    expect(r.code).toBe('ECR_STAGE')
  })

  it('阶段「ECN执行」→ ECR_STAGE', () => {
    const e = ecr({ stage: 'ECN执行' })
    const r = submitEcrGuard(e)
    expect(r.ok).toBe(false)
    expect(r.code).toBe('ECR_STAGE')
  })

  it('标题空串 → ECR_TITLE', () => {
    const e = ecr({ title: '' })
    const r = submitEcrGuard(e)
    expect(r.ok).toBe(false)
    expect(r.code).toBe('ECR_TITLE')
  })

  it('标题纯空格 → ECR_TITLE', () => {
    const e = ecr({ title: '   ' })
    const r = submitEcrGuard(e)
    expect(r.ok).toBe(false)
    expect(r.code).toBe('ECR_TITLE')
  })

  it('变更内容为空 → ECR_CONTENT_REQUIRED', () => {
    const e = ecr({ content: '' })
    const r = submitEcrGuard(e)
    expect(r.ok).toBe(false)
    expect(r.code).toBe('ECR_CONTENT_REQUIRED')
  })

  it('变更内容纯空格 → ECR_CONTENT_REQUIRED', () => {
    const e = ecr({ content: '   ' })
    const r = submitEcrGuard(e)
    expect(r.ok).toBe(false)
    expect(r.code).toBe('ECR_CONTENT_REQUIRED')
  })

  it('阶段「影响评估」+ 四维已评估 + 有标题 + 有内容 → ok', () => {
    const r = submitEcrGuard(ecr())
    expect(r).toEqual({ ok: true, message: expect.stringContaining('可提交审批') })
  })

  it('阶段「已驳回」+ 四维已评估 + 有标题 → ok（驳回后可重提）', () => {
    const r = submitEcrGuard(ecr({ stage: '已驳回' }))
    expect(r.ok).toBe(true)
  })
})

describe('approversWithSupplyChain 增补审批角色（CHG-003 高风险 + CHG-004 供应链）', () => {
  it('普通变更（非高风险）→ 仅基础审批人，无高风险增补', () => {
    const r = requiredApprovers(ecr({ highRisk: false }))
    expect(r).toEqual(['研发项目经理', '系统工程师'])
  })

  it('高风险变更 → 增补功能安全经理/信息安全经理/架构师（CHG-003）', () => {
    const r = requiredApprovers(ecr({ highRisk: true }))
    expect(r).toContain('功能安全经理')
    expect(r).toContain('信息安全经理')
    expect(r).toContain('架构师')
  })

  it('供应链维度已评估 → 增补供应链经理（CHG-004）', () => {
    const e = ecr({ highRisk: false, impacts: [{ dim: '供应链', assessed: true, note: '' }] })
    expect(supplyChainInvolved(e)).toBe(true)
    expect(approversWithSupplyChain(e)).toContain('供应链经理')
  })

  it('供应链维度未评估 → 不增补供应链经理', () => {
    const e = ecr({ highRisk: false, impacts: [{ dim: '供应链', assessed: false, note: '' }] })
    expect(supplyChainInvolved(e)).toBe(false)
    expect(approversWithSupplyChain(e)).not.toContain('供应链经理')
  })

  it('高风险 + 供应链参与 → 同时增补高风险角色与供应链经理', () => {
    const e = ecr({ highRisk: true, impacts: [{ dim: '供应链', assessed: true, note: '' }] })
    const r = approversWithSupplyChain(e)
    expect(r).toContain('功能安全经理')
    expect(r).toContain('供应链经理')
  })
})
