/**
 * E-BOM 模板引擎（IPC-2581 口径，内置模板 + 投影实例化）
 *
 * 定位：把「图纸与 EBOM」中 E-BOM 的模板定义与投影逻辑收敛于此（单一权威）。
 *   - 内置模板是固定节点骨架，按 IPC-2581 电子装配数据交换标准组织字段：
 *     PartNumber（料号 materialCode）、Reference Designator（位号 refDes，同一料号多颗元件用位号区分）、
 *     Package（封装 package）、Alternate Part（替代料 alternate）、装配层级（level）、
 *     Make-Buy 制造分类（自制/外购/外协）。
 *   - 模板骨架 → BomNode 投影，落表/齐套/校验链路与 types.BomNode 完全一致
 *     （kitting.explodeBom / kitRate 可直接消费投影结果）。
 *
 * 设计约束（ARC-001）：
 *   纯函数、零 DOM、零 vue/pinia，可直接被 vitest 调用。
 *   本引擎是「E-BOM 模板定义与投影」的单一权威来源，禁止在视图/store 里自建模板或投影逻辑。
 */

import type { BomNode } from './types'

/** E-BOM 模板项（模板骨架里的单条定义，IPC-2581 字段口径） */
export interface EbomTemplateNode {
  /** 料号（IPC-2581 PartNumber） */
  materialCode: string
  /** 名称/描述 */
  name: string
  /** 位号 Reference Designator（如 R1/C2/U3，同一料号多颗元件用位号区分） */
  refDes?: string
  /** 型号（如 STM32F103C8T6、XC6206P332MR） */
  model?: string
  /** 规格（如 10KΩ±1% 0603、100nF 50V） */
  spec?: string
  /** 品牌（如 STMicroelectronics、Yageo、Intel） */
  brand?: string
  /** 备注（自由文本） */
  remark?: string
  /** 封装（如 0603、SOIC-8、QFP-144） */
  package?: string
  /** 替代料号（Alternate Part，可替代料号列表） */
  alternate?: string[]
  /** 层级（1 顶层，递增） */
  level: number
  /** 单机用量 */
  qty: number
  /** 父料号 */
  parentMaterialCode?: string
  /** 制造分类（IPC-2581 / IATF 语境：自制/外购/外协） */
  makeBuy: '自制' | '外购' | '外协'
  /** 详细描述 */
  description?: string
}

/** E-BOM 模板 */
export interface EbomTemplate {
  /** 模板 id，如 'TPL-EBOM-ELECTRONIC' */
  id: string
  /** 模板名 */
  name: string
  /** 行业标准，如 'IPC-2581' */
  standard: string
  /** 标签，如 '电子装配' */
  tag: string
  /** 模板版本 */
  version: number
  /** 模板说明 */
  description: string
  /** 骨架节点 */
  nodes: EbomTemplateNode[]
}

// ---------------------------------------------------------------------------
// 内置模板：电子装配三层 E-BOM（整机 → PCB Assy → 元件，IPC-2581 口径）
// ---------------------------------------------------------------------------

export const EBOM_TEMPLATE_ELECTRONIC: EbomTemplate = {
  id: 'TPL-EBOM-ELECTRONIC',
  name: '电子装配 E-BOM（三层）',
  standard: 'IPC-2581',
  tag: '电子装配',
  version: 1,
  description:
    '按 IPC-2581 口径组织的电子装配 E-BOM 骨架：整机 → 电路板组件（PCB Assy）→ 元件，体现位号/封装/替代料/制造分类。',
  nodes: [
    // L1 整机（顶层装配）
    {
      materialCode: 'ASSY-TOP-01',
      name: '电子整机',
      model: 'MF-ECU-01',
      spec: 'DC 12V / 2A，-40~85℃',
      brand: '魔程化解',
      remark: '顶层成品，含整机序列号',
      level: 1,
      qty: 1,
      makeBuy: '自制',
      description: '顶层成品（IPC-2581 装配根节点）'
    },
    // L2 电路板组件 PCB Assy
    {
      materialCode: 'PCB-ASSY-01',
      name: '主控电路板组件',
      model: 'MF-PCB-01',
      spec: '100×80mm，4 层，沉金',
      brand: '魔程化解',
      remark: '主控板，含贴片工艺',
      package: 'PCB-100x80',
      level: 2,
      qty: 1,
      parentMaterialCode: 'ASSY-TOP-01',
      makeBuy: '自制',
      description: '电路板组件（PCB Assy）'
    },
    // L3 元件级
    {
      materialCode: 'R-0603-10K',
      name: '贴片电阻 10KΩ',
      model: 'RC0603FR-0710KL',
      spec: '10KΩ ±1% 1/10W 0603',
      brand: 'Yageo',
      remark: '上拉电阻，精度要求 ±1%',
      refDes: 'R1',
      package: '0603',
      alternate: ['R-0603-10K-B', 'R-0603-10K-C'],
      level: 3,
      qty: 2,
      parentMaterialCode: 'PCB-ASSY-01',
      makeBuy: '外购'
    },
    {
      materialCode: 'C-0603-100N',
      name: '贴片电容 100nF',
      model: 'CC0603KRX7R9BB104',
      spec: '100nF ±10% 50V X7R 0603',
      brand: 'Murata',
      remark: '去耦电容',
      refDes: 'C1',
      package: '0603',
      level: 3,
      qty: 3,
      parentMaterialCode: 'PCB-ASSY-01',
      makeBuy: '外购'
    },
    {
      materialCode: 'U-SOIC8-MCU',
      name: 'MCU 微控制器',
      model: 'STM32F103C8T6',
      spec: 'ARM Cortex-M3 72MHz 64KB Flash',
      brand: 'STMicroelectronics',
      remark: '主控 MCU，需烧录固件',
      refDes: 'U3',
      package: 'SOIC-8',
      alternate: ['U-SOIC8-MCU-B'],
      level: 3,
      qty: 1,
      parentMaterialCode: 'PCB-ASSY-01',
      makeBuy: '外购'
    },
    {
      materialCode: 'U-QFP144-FPGA',
      name: 'FPGA 可编程逻辑',
      model: 'EP4CE22F17C8N',
      spec: 'Cyclone IV 22K LE QFP-144',
      brand: 'Intel',
      remark: '逻辑处理，需配置位流',
      refDes: 'U2',
      package: 'QFP-144',
      level: 3,
      qty: 1,
      parentMaterialCode: 'PCB-ASSY-01',
      makeBuy: '外协'
    }
  ]
}

/** 内置模板注册表（单一权威：模板定义只在此处） */
export const EBOM_TEMPLATES: EbomTemplate[] = [EBOM_TEMPLATE_ELECTRONIC]

// ---------------------------------------------------------------------------
// 模板元信息（供视图渲染模板卡片）
// ---------------------------------------------------------------------------

/** 模板轻量元信息 */
export interface EbomTemplateMeta {
  id: string
  name: string
  standard: string
  tag: string
  /** 模板节点数 */
  nodeCount: number
  version: number
}

/** 全部模板的元信息列表 */
export function ebomTemplateMetas(templates: EbomTemplate[] = EBOM_TEMPLATES): EbomTemplateMeta[] {
  return templates.map((t) => ({
    id: t.id,
    name: t.name,
    standard: t.standard,
    tag: t.tag,
    nodeCount: t.nodes.length,
    version: t.version
  }))
}

// ---------------------------------------------------------------------------
// 实例化投影：模板骨架 → BomNode（单一权威，禁止调用方自造）
// ---------------------------------------------------------------------------

/**
 * 把模板骨架节点投影为 BomNode 数组。
 *   - id 生成：`${seedId || 'EBOM'}-${materialCode}`（同一模板内料号唯一，保证稳定唯一）
 *   - projectId 透传
 *   - qty 透传；version 默认 'A1'
 *   - frozen 默认 false；supplierCode 留空（undefined）；stock/incoming 归零
 *   - parentMaterialCode / model / spec / brand / remark 透传
 *   - 未找到模板返回空数组
 */
export function instantiateEbomTemplate(
  templateId: string,
  projectId: string,
  opts?: { seedId?: string }
): BomNode[] {
  const tpl = EBOM_TEMPLATES.find((t) => t.id === templateId)
  if (!tpl) return []
  const seed = opts?.seedId || 'EBOM'
  return tpl.nodes.map((n) => ({
    id: `${seed}-${n.materialCode}`,
    projectId,
    materialCode: n.materialCode,
    name: n.name,
    model: n.model,
    spec: n.spec,
    brand: n.brand,
    remark: n.remark,
    parentMaterialCode: n.parentMaterialCode,
    qty: n.qty,
    version: 'A1',
    frozen: false,
    stock: 0,
    incoming: 0
  }))
}

// ---------------------------------------------------------------------------
// 校验（fail-closed）
// ---------------------------------------------------------------------------

/**
 * 模板骨架校验（fail-closed）。
 *   - name 非空
 *   - nodes 非空
 *   - 每个 node：materialCode 非空、level >= 1、qty > 0
 */
export function validateEbomTemplate(tpl: EbomTemplate): { ok: boolean; error?: string } {
  if (!tpl.name || !tpl.name.trim()) return { ok: false, error: '模板 name 不能为空' }
  if (!tpl.nodes || tpl.nodes.length === 0) return { ok: false, error: '模板 nodes 不能为空' }
  for (const n of tpl.nodes) {
    if (!n.materialCode || !n.materialCode.trim()) {
      return { ok: false, error: `节点 materialCode 不能为空（name=${n.name}）` }
    }
    if (typeof n.level !== 'number' || n.level < 1) {
      return { ok: false, error: `节点 level 必须 >= 1（${n.materialCode}）` }
    }
    if (typeof n.qty !== 'number' || n.qty <= 0) {
      return { ok: false, error: `节点 qty 必须 > 0（${n.materialCode}）` }
    }
  }
  return { ok: true }
}
