/**
 * 变更单模板引擎单测（硬件/软件/安全/供应链变更四套内置模板 + 投影实例化）
 *
 * 验收覆盖：
 *   - 内置模板含 4 套且 category 区分，全部通过 validateChangeTemplate
 *   - validateChangeTemplate fail-closed（id/name/titlePrefix/sourceObjType/impactDims/非法维度）
 *   - changeTemplateMetas 元信息 + 按 category 过滤
 *   - instantiateChangeTemplate 投影（stage='影响评估'、impacts 维度与模板对应、closure 空、code/id 格式、highRisk 按模板）
 *   - 未知模板 id 返回 null
 */
import { describe, it, expect } from 'vitest'
import {
  CHANGE_TEMPLATES,
  CHANGE_TEMPLATE_HW,
  CHANGE_TEMPLATE_SW,
  CHANGE_TEMPLATE_SAFETY,
  CHANGE_TEMPLATE_SUPPLY,
  validateChangeTemplate,
  changeTemplateMetas,
  instantiateChangeTemplate,
  type ChangeTemplate
} from '@/domain/changeTemplate'

/** 深拷贝内置模板作为可安全变异的基线 */
function baseTemplate(): ChangeTemplate {
  return JSON.parse(JSON.stringify(CHANGE_TEMPLATE_HW)) as ChangeTemplate
}

describe('变更单模板引擎 · 内置模板', () => {
  it('CHANGE_TEMPLATES 含 4 套模板且 category 区分', () => {
    expect(CHANGE_TEMPLATES.length).toBe(4)
    expect(CHANGE_TEMPLATES.map((t) => t.category)).toEqual(['硬件变更', '软件变更', '安全变更', '供应链变更'])
    expect(CHANGE_TEMPLATE_HW.category).toBe('硬件变更')
    expect(CHANGE_TEMPLATE_SW.category).toBe('软件变更')
    expect(CHANGE_TEMPLATE_SAFETY.category).toBe('安全变更')
    expect(CHANGE_TEMPLATE_SUPPLY.category).toBe('供应链变更')
  })

  it('每个模板通过校验', () => {
    for (const t of CHANGE_TEMPLATES) {
      expect(validateChangeTemplate(t).ok).toBe(true)
    }
  })

  it('模板分类与 ECR 四维影响维度一一对应（各自维度为首）', () => {
    expect(CHANGE_TEMPLATE_HW.impactDims[0]).toBe('硬件')
    expect(CHANGE_TEMPLATE_SW.impactDims[0]).toBe('软件')
    expect(CHANGE_TEMPLATE_SAFETY.impactDims[0]).toBe('安全')
    expect(CHANGE_TEMPLATE_SUPPLY.impactDims[0]).toBe('供应链')
  })

  it('安全/供应链变更默认为高风险，硬件/软件变更默认非高风险', () => {
    expect(CHANGE_TEMPLATE_SAFETY.highRisk).toBe(true)
    expect(CHANGE_TEMPLATE_SUPPLY.highRisk).toBe(true)
    expect(CHANGE_TEMPLATE_HW.highRisk).toBe(false)
    expect(CHANGE_TEMPLATE_SW.highRisk).toBe(false)
  })
})

describe('变更单模板引擎 · validateChangeTemplate fail-closed', () => {
  it('空 id 返回 error', () => {
    const t = baseTemplate()
    t.id = '  '
    const v = validateChangeTemplate(t)
    expect(v.ok).toBe(false)
    expect(v.error).toContain('id')
  })

  it('空 name 返回 error', () => {
    const t = baseTemplate()
    t.name = ''
    const v = validateChangeTemplate(t)
    expect(v.ok).toBe(false)
    expect(v.error).toContain('name')
  })

  it('空 titlePrefix 返回 error', () => {
    const t = baseTemplate()
    t.titlePrefix = ''
    const v = validateChangeTemplate(t)
    expect(v.ok).toBe(false)
    expect(v.error).toContain('titlePrefix')
  })

  it('空 sourceObjType 返回 error', () => {
    const t = baseTemplate()
    t.sourceObjType = '  '
    const v = validateChangeTemplate(t)
    expect(v.ok).toBe(false)
    expect(v.error).toContain('sourceObjType')
  })

  it('空 impactDims 返回 error', () => {
    const t = baseTemplate()
    t.impactDims = []
    const v = validateChangeTemplate(t)
    expect(v.ok).toBe(false)
    expect(v.error).toContain('impactDims')
  })

  it('非法影响维度返回 error', () => {
    const t = baseTemplate()
    t.impactDims = ['硬件', '成本']
    const v = validateChangeTemplate(t)
    expect(v.ok).toBe(false)
    expect(v.error).toContain('成本')
  })
})

describe('变更单模板引擎 · changeTemplateMetas', () => {
  it('无 category 时返回全部模板且字段齐全', () => {
    const metas = changeTemplateMetas()
    expect(metas.length).toBe(CHANGE_TEMPLATES.length)
    const m = metas[0]
    const t = CHANGE_TEMPLATES[0]
    expect(m.id).toBe(t.id)
    expect(m.name).toBe(t.name)
    expect(m.category).toBe(t.category)
    expect(m.standard).toBe(t.standard)
    expect(m.tag).toBe(t.tag)
    expect(m.version).toBe(t.version)
    expect(m.highRisk).toBe(t.highRisk)
    expect(m.impactDims).toEqual(t.impactDims)
    expect(m.closureObjTypes).toEqual(t.closureObjTypes)
  })

  it('按 category 过滤只返回该分类模板', () => {
    expect(changeTemplateMetas('硬件变更').map((m) => m.id)).toEqual(['TPL-CHG-HW'])
    expect(changeTemplateMetas('软件变更').map((m) => m.id)).toEqual(['TPL-CHG-SW'])
    expect(changeTemplateMetas('安全变更').map((m) => m.id)).toEqual(['TPL-CHG-SAFETY'])
    expect(changeTemplateMetas('供应链变更').map((m) => m.id)).toEqual(['TPL-CHG-SUPPLY'])
  })
})

describe('变更单模板引擎 · instantiateChangeTemplate 投影', () => {
  it('实例化硬件变更模板返回 EcrItem 草稿，字段投影正确', () => {
    const ecr = instantiateChangeTemplate('TPL-CHG-HW', 'P1', { seq: 3 })
    expect(ecr).toBeTruthy()
    expect(ecr!.projectId).toBe('P1')
    expect(ecr!.stage).toBe('影响评估')
    expect(ecr!.title).toBe(CHANGE_TEMPLATE_HW.titlePrefix)
    expect(ecr!.sourceObjType).toBe('硬件')
    expect(ecr!.sourceObjId).toBe('')
    expect(ecr!.highRisk).toBe(false)
    expect(ecr!.closure).toEqual([])
    expect(ecr!.impacts.map((i) => i.dim)).toEqual(CHANGE_TEMPLATE_HW.impactDims)
    expect(ecr!.impacts.every((i) => i.assessed === false && i.note === '')).toBe(true)
  })

  it('code 格式为 ECR-yyyyMM-序号（3 位补零）', () => {
    const ecr = instantiateChangeTemplate('TPL-CHG-HW', 'P1', { seq: 7 })
    expect(ecr!.code).toMatch(/^ECR-\d{6}-007$/)
  })

  it('id 格式为 ECR-时间戳36进制-模板短码-序号（序号后缀避免同毫秒重复）', () => {
    const ecr = instantiateChangeTemplate('TPL-CHG-SAFETY', 'P1')
    expect(ecr!.id).toMatch(/^ECR-[0-9a-z]+-safety-\d+$/)
    expect(instantiateChangeTemplate('TPL-CHG-HW', 'P1')!.id).toMatch(/^ECR-[0-9a-z]+-hw-\d+$/)
  })

  it('高风险按模板投影（安全/供应链变更 highRisk=true）', () => {
    expect(instantiateChangeTemplate('TPL-CHG-SAFETY', 'P1')!.highRisk).toBe(true)
    expect(instantiateChangeTemplate('TPL-CHG-SUPPLY', 'P1')!.highRisk).toBe(true)
    expect(instantiateChangeTemplate('TPL-CHG-SW', 'P1')!.highRisk).toBe(false)
  })

  it('标题覆盖与 sourceObjId 透传', () => {
    const ecr = instantiateChangeTemplate('TPL-CHG-SW', 'P1', { title: '软件变更：修复登录缺陷', sourceObjId: 'REQ-1' })
    expect(ecr!.title).toBe('软件变更：修复登录缺陷')
    expect(ecr!.sourceObjId).toBe('REQ-1')
  })

  it('未知模板 id 返回 null', () => {
    expect(instantiateChangeTemplate('不存在的id', 'P1')).toBeNull()
  })
})
