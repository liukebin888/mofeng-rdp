import { describe, it, expect } from 'vitest'
import {
  REQUIREMENT_TEMPLATES,
  requirementTemplateMetas,
  instantiateRequirementTemplate,
  validateRequirementTemplate,
  type RequirementTemplate
} from '@/domain/requirementTemplate'
import type { Requirement } from '@/domain/types'

describe('requirementTemplateMetas 模板元信息', () => {
  it('默认返回全部 6 套模板', () => {
    const metas = requirementTemplateMetas()
    expect(metas).toHaveLength(6)
    expect(metas.map((m) => m.id)).toEqual(['TPL-REQ-SG', 'TPL-REQ-FSR', 'TPL-REQ-TSR', 'TPL-REQ-TECH', 'TPL-REQ-HSR', 'TPL-REQ-SEC'])
  })

  it('传 category 仅返回该分类', () => {
    const metas = requirementTemplateMetas('SEC')
    expect(metas).toHaveLength(1)
    expect(metas[0].id).toBe('TPL-REQ-SEC')
    expect(metas[0].reqType).toBe('SEC')
  })

  it('每个模板元信息含维度/ASIL/CAL 骨架', () => {
    for (const m of requirementTemplateMetas()) {
      expect(m.dimension).toBeTruthy()
      expect(m.asil).toBeTruthy()
      expect(m.cal).toBeGreaterThanOrEqual(1)
      expect(m.cal).toBeLessThanOrEqual(4)
    }
  })
})

describe('instantiateRequirementTemplate 实例化投影', () => {
  it('SG 模板投影为草稿（status=草稿、version=1）', () => {
    const r = instantiateRequirementTemplate('TPL-REQ-SG', 'P-1', { seq: 1, categoryId: 'CAT-1' })
    expect(r).not.toBeNull()
    const d = r as Requirement
    expect(d.type).toBe('SG')
    expect(d.status).toBe('草稿')
    expect(d.version).toBe(1)
    expect(d.categoryId).toBe('CAT-1')
    expect(d.dimension).toBe('产品功能需求')
    expect(d.asil).toBe('C')
    expect(d.code).toMatch(/^REQ-\d{6}-\d{3}$/)
    expect(d.id).toMatch(/^REQ-[0-9a-z]+-sg-\d+$/)
  })

  it('未找到模板返回 null', () => {
    expect(instantiateRequirementTemplate('TPL-REQ-NOPE', 'P-1')).toBeNull()
  })

  it('dimension 可被 opts 覆盖（性能需求）', () => {
    const r = instantiateRequirementTemplate('TPL-REQ-FSR', 'P-1', { dimension: '性能需求' })
    expect(r?.dimension).toBe('性能需求')
  })

  it('title 可被 opts 覆盖', () => {
    const r = instantiateRequirementTemplate('TPL-REQ-SEC', 'P-1', { title: '自定义标题' })
    expect(r?.title).toBe('自定义标题')
  })

  it('owner 透传，缺省为空串', () => {
    expect(instantiateRequirementTemplate('TPL-REQ-HSR', 'P-1')?.owner).toBe('')
    expect(instantiateRequirementTemplate('TPL-REQ-HSR', 'P-1', { owner: '张三' })?.owner).toBe('张三')
  })

  it('SEC 模板 reqType=SEC、asil=QM', () => {
    const r = instantiateRequirementTemplate('TPL-REQ-SEC', 'P-1')
    expect(r?.type).toBe('SEC')
    expect(r?.asil).toBe('QM')
  })

  it('技术需求模板（TPL-REQ-TECH）维度=技术需求、reqType=TSR', () => {
    const r = instantiateRequirementTemplate('TPL-REQ-TECH', 'P-1', { seq: 1 })
    expect(r?.type).toBe('TSR')
    expect(r?.dimension).toBe('技术需求')
    expect(r?.title).toBe('技术需求：')
  })

  it('lineId 可被 opts 透传（产品线下钻）', () => {
    const r = instantiateRequirementTemplate('TPL-REQ-FSR', 'P-1', { lineId: 'PL-1' })
    expect(r?.lineId).toBe('PL-1')
    expect(instantiateRequirementTemplate('TPL-REQ-FSR', 'P-1')?.lineId).toBeUndefined()
  })
})

describe('validateRequirementTemplate 校验（fail-closed）', () => {
  const base: RequirementTemplate = REQUIREMENT_TEMPLATES[0]

  it('合法模板通过', () => {
    expect(validateRequirementTemplate(base).ok).toBe(true)
  })

  it('全部内置模板均通过校验', () => {
    for (const t of REQUIREMENT_TEMPLATES) {
      expect(validateRequirementTemplate(t).ok).toBe(true)
    }
  })

  it('id 为空 → 拒绝', () => {
    expect(validateRequirementTemplate({ ...base, id: '' }).ok).toBe(false)
  })

  it('reqType 非法 → 拒绝', () => {
    expect(validateRequirementTemplate({ ...base, reqType: 'XX' as Requirement['type'] }).ok).toBe(false)
  })

  it('dimension 非法 → 拒绝', () => {
    expect(validateRequirementTemplate({ ...base, dimension: 'XX' as RequirementTemplate['dimension'] }).ok).toBe(false)
  })

  it('cal 越界 → 拒绝', () => {
    expect(validateRequirementTemplate({ ...base, cal: 0 }).ok).toBe(false)
    expect(validateRequirementTemplate({ ...base, cal: 5 }).ok).toBe(false)
  })

  it('verifyMethod 为空 → 拒绝', () => {
    expect(validateRequirementTemplate({ ...base, verifyMethod: '' }).ok).toBe(false)
  })
})
