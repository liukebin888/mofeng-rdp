/**
 * BOM 模板引擎单测（E-BOM / 采购 BOM / 制造 BOM 三套内置模板 + 投影实例化）
 *
 * 验收覆盖：
 *   - 内置模板含 3 套且 category 区分，全部通过 validateEbomTemplate
 *   - validateEbomTemplate fail-closed（name/nodes/materialCode/level/qty）
 *   - ebomTemplateMetas 元信息（id/name/category/standard/tag/nodeCount/version）+ 按 category 过滤
 *   - instantiateEbomTemplate 投影（projectId/version/frozen/stock/incoming/parentMaterialCode + 采购/制造特征字段）
 *   - 未知模板 id 返回空数组
 */
import { describe, it, expect } from 'vitest'
import {
  EBOM_TEMPLATES,
  EBOM_TEMPLATE_ELECTRONIC,
  EBOM_TEMPLATE_PURCHASE,
  EBOM_TEMPLATE_MFG,
  validateEbomTemplate,
  ebomTemplateMetas,
  instantiateEbomTemplate,
  type EbomTemplate
} from '@/domain/ebomTemplate'

/** 深拷贝内置模板作为可安全变异的基线 */
function baseTemplate(): EbomTemplate {
  return JSON.parse(JSON.stringify(EBOM_TEMPLATE_ELECTRONIC)) as EbomTemplate
}

describe('BOM 模板引擎 · 内置模板', () => {
  it('EBOM_TEMPLATES 含 3 套模板且 category 区分', () => {
    expect(EBOM_TEMPLATES.length).toBe(3)
    expect(EBOM_TEMPLATES.map((t) => t.category)).toEqual(['EBOM', 'PBOM', 'MBOM'])
    expect(EBOM_TEMPLATE_ELECTRONIC.category).toBe('EBOM')
    expect(EBOM_TEMPLATE_PURCHASE.category).toBe('PBOM')
    expect(EBOM_TEMPLATE_MFG.category).toBe('MBOM')
  })

  it('每个模板通过校验', () => {
    for (const t of EBOM_TEMPLATES) {
      expect(validateEbomTemplate(t).ok).toBe(true)
    }
  })

  it('采购 BOM 节点含供应商/单价特征字段', () => {
    const purchaseNodes = EBOM_TEMPLATE_PURCHASE.nodes
    expect(purchaseNodes.some((n) => n.supplier)).toBe(true)
    expect(purchaseNodes.some((n) => n.price != null)).toBe(true)
  })

  it('制造 BOM 节点含工位/损耗率特征字段', () => {
    const mfgNodes = EBOM_TEMPLATE_MFG.nodes
    expect(mfgNodes.some((n) => n.station)).toBe(true)
    expect(mfgNodes.some((n) => n.lossRate != null)).toBe(true)
  })
})

describe('BOM 模板引擎 · validateEbomTemplate fail-closed', () => {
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

describe('BOM 模板引擎 · ebomTemplateMetas', () => {
  it('无 category 时返回全部模板且字段齐全', () => {
    const metas = ebomTemplateMetas()
    expect(metas.length).toBe(EBOM_TEMPLATES.length)
    const m = metas[0]
    const t = EBOM_TEMPLATES[0]
    expect(m.id).toBe(t.id)
    expect(m.name).toBe(t.name)
    expect(m.category).toBe(t.category)
    expect(m.standard).toBe(t.standard)
    expect(m.tag).toBe(t.tag)
    expect(m.nodeCount).toBe(t.nodes.length)
    expect(m.version).toBe(t.version)
  })

  it('按 category 过滤只返回该分类模板', () => {
    expect(ebomTemplateMetas('EBOM').map((m) => m.id)).toEqual(['TPL-EBOM-ELECTRONIC'])
    expect(ebomTemplateMetas('PBOM').map((m) => m.id)).toEqual(['TPL-PBOM-PURCHASE'])
    expect(ebomTemplateMetas('MBOM').map((m) => m.id)).toEqual(['TPL-MBOM-MFG'])
  })
})

describe('BOM 模板引擎 · instantiateEbomTemplate 投影', () => {
  it('实例化电子装配模板返回与 nodes 等长的 BomNode 数组，字段投影正确', () => {
    const nodes = instantiateEbomTemplate('TPL-EBOM-ELECTRONIC', 'P1')
    const tpl = EBOM_TEMPLATES.find((t) => t.id === 'TPL-EBOM-ELECTRONIC')
    expect(tpl).toBeTruthy()
    expect(nodes.length).toBe(tpl!.nodes.length)

    nodes.forEach((n, i) => {
      const src = tpl!.nodes[i]
      expect(n.projectId).toBe('P1')
      expect(n.version).toBe('EBOM-A1')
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

  it('采购 BOM 投影透传供应商/单价/交期/MOQ/最小包装', () => {
    const nodes = instantiateEbomTemplate('TPL-PBOM-PURCHASE', 'P1')
    const tpl = EBOM_TEMPLATE_PURCHASE
    expect(nodes.length).toBe(tpl.nodes.length)
    nodes.forEach((n, i) => {
      expect(n.supplier).toBe(tpl.nodes[i].supplier)
      expect(n.price).toBe(tpl.nodes[i].price)
      expect(n.moq).toBe(tpl.nodes[i].moq)
      expect(n.minPackQty).toBe(tpl.nodes[i].minPackQty)
      expect(n.leadTime).toBe(tpl.nodes[i].leadTime)
      expect(n.version).toBe('PBOM-A1')
    })
    expect(nodes.some((n) => n.supplier)).toBe(true)
    expect(nodes.some((n) => n.price != null)).toBe(true)
    expect(nodes.some((n) => n.moq != null)).toBe(true)
    expect(nodes.some((n) => n.minPackQty != null)).toBe(true)
    expect(nodes.some((n) => n.leadTime)).toBe(true)
  })

  it('制造 BOM 投影透传工位/损耗率/工序/存放仓库', () => {
    const nodes = instantiateEbomTemplate('TPL-MBOM-MFG', 'P1')
    const tpl = EBOM_TEMPLATE_MFG
    expect(nodes.length).toBe(tpl.nodes.length)
    nodes.forEach((n, i) => {
      expect(n.station).toBe(tpl.nodes[i].station)
      expect(n.lossRate).toBe(tpl.nodes[i].lossRate)
      expect(n.process).toBe(tpl.nodes[i].process)
      expect(n.warehouse).toBe(tpl.nodes[i].warehouse)
      expect(n.version).toBe('MBOM-A1')
    })
    expect(nodes.some((n) => n.station)).toBe(true)
    expect(nodes.some((n) => n.lossRate != null)).toBe(true)
    expect(nodes.some((n) => n.process)).toBe(true)
    expect(nodes.some((n) => n.warehouse)).toBe(true)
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
