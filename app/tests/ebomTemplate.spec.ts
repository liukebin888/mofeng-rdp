/**
 * E-BOM 模板引擎单测（IPC-2581 口径 · 内置模板 + 投影实例化）
 *
 * 验收覆盖：
 *   - 内置模板非空且全部通过 validateEbomTemplate
 *   - validateEbomTemplate fail-closed（name/nodes/materialCode/level/qty）
 *   - ebomTemplateMetas 元信息（id/name/standard/tag/nodeCount/version）
 *   - instantiateEbomTemplate 投影（projectId/version/frozen/stock/incoming/parentMaterialCode）
 *   - 未知模板 id 返回空数组
 */
import { describe, it, expect } from 'vitest'
import {
  EBOM_TEMPLATES,
  validateEbomTemplate,
  ebomTemplateMetas,
  instantiateEbomTemplate,
  type EbomTemplate
} from '@/domain/ebomTemplate'

/** 深拷贝内置模板作为可安全变异的基线 */
function baseTemplate(): EbomTemplate {
  return JSON.parse(JSON.stringify(EBOM_TEMPLATES[0])) as EbomTemplate
}

describe('E-BOM 模板引擎 · 内置模板', () => {
  it('EBOM_TEMPLATES 非空且每个模板通过校验', () => {
    expect(EBOM_TEMPLATES.length).toBeGreaterThan(0)
    for (const t of EBOM_TEMPLATES) {
      expect(validateEbomTemplate(t).ok).toBe(true)
    }
  })
})

describe('E-BOM 模板引擎 · validateEbomTemplate fail-closed', () => {
  it('空 name 返回 error', () => {
    const t = baseTemplate()
    t.name = ''
    const v = validateEbomTemplate(t)
    expect(v.ok).toBe(false)
    expect(v.error).toContain('name')
  })

  it('空 nodes 返回 error', () => {
    const t = baseTemplate()
    t.nodes = []
    const v = validateEbomTemplate(t)
    expect(v.ok).toBe(false)
    expect(v.error).toContain('nodes')
  })

  it('某节点空 materialCode 返回 error', () => {
    const t = baseTemplate()
    t.nodes[0].materialCode = '  '
    const v = validateEbomTemplate(t)
    expect(v.ok).toBe(false)
    expect(v.error).toContain('materialCode')
  })

  it('节点 level < 1 返回 error', () => {
    const t = baseTemplate()
    t.nodes[1].level = 0
    const v = validateEbomTemplate(t)
    expect(v.ok).toBe(false)
    expect(v.error).toContain('level')
  })

  it('节点 qty <= 0 返回 error', () => {
    const t1 = baseTemplate()
    t1.nodes[2].qty = 0
    expect(validateEbomTemplate(t1).ok).toBe(false)

    const t2 = baseTemplate()
    t2.nodes[2].qty = -1
    expect(validateEbomTemplate(t2).ok).toBe(false)
  })
})

describe('E-BOM 模板引擎 · ebomTemplateMetas', () => {
  it('meta 数量等于模板数且字段齐全', () => {
    const metas = ebomTemplateMetas()
    expect(metas.length).toBe(EBOM_TEMPLATES.length)
    const m = metas[0]
    const t = EBOM_TEMPLATES[0]
    expect(m.id).toBe(t.id)
    expect(m.name).toBe(t.name)
    expect(m.standard).toBe(t.standard)
    expect(m.tag).toBe(t.tag)
    expect(m.nodeCount).toBe(t.nodes.length)
    expect(m.version).toBe(t.version)
  })
})

describe('E-BOM 模板引擎 · instantiateEbomTemplate 投影', () => {
  it('实例化电子装配模板返回与 nodes 等长的 BomNode 数组，字段投影正确', () => {
    const nodes = instantiateEbomTemplate('TPL-EBOM-ELECTRONIC', 'P1')
    const tpl = EBOM_TEMPLATES.find((t) => t.id === 'TPL-EBOM-ELECTRONIC')
    expect(tpl).toBeTruthy()
    expect(nodes.length).toBe(tpl!.nodes.length)

    nodes.forEach((n, i) => {
      const src = tpl!.nodes[i]
      expect(n.projectId).toBe('P1')
      expect(n.version).toBe('A1')
      expect(n.frozen).toBe(false)
      expect(n.stock).toBe(0)
      expect(n.incoming).toBe(0)
      expect(n.materialCode).toBe(src.materialCode)
      expect(n.name).toBe(src.name)
      expect(n.model).toBe(src.model)
      expect(n.spec).toBe(src.spec)
      expect(n.brand).toBe(src.brand)
      expect(n.remark).toBe(src.remark)
      expect(n.qty).toBe(src.qty)
      expect(n.parentMaterialCode).toBe(src.parentMaterialCode)
    })
  })

  it('parentMaterialCode 按层级正确透传', () => {
    const nodes = instantiateEbomTemplate('TPL-EBOM-ELECTRONIC', 'P1')
    expect(nodes[0].parentMaterialCode).toBeUndefined() // L1 顶层无父料号
    expect(nodes[1].parentMaterialCode).toBe('ASSY-TOP-01') // L2 父料号
    expect(nodes[2].parentMaterialCode).toBe('PCB-ASSY-01') // L3 父料号
  })

  it('未知模板 id 返回空数组', () => {
    expect(instantiateEbomTemplate('不存在的id', 'P1')).toEqual([])
  })
})
