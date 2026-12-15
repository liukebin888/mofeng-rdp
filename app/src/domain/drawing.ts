/**
 * 图纸受控台账引擎（图文档审签 · 复用 docEngine 生命周期）
 *
 * 定位：「图纸与 EBOM」拆分后的「图纸」独立台账 + 图文档审签。
 * 图纸 = 受控文档的一种（discipline 固定为 '图纸'），其会签 / 否决 / 发布 / 升版
 * 判定逻辑全部复用 docEngine.ts，本文件不复制改写任何判定逻辑（单一权威）。
 *
 * ARC-001 约束：纯函数、零 DOM、零 vue/pinia，可被 vitest 直接调用；
 * 视图 / store 只消费本引擎返回值，不承载判定逻辑。
 *
 * 审签流转复用 docEngine 的：
 *   submitForSignoff / signoff / veto / publish / revisionUp（+ checkout / checkin）
 * 图号 drawingNo 在语义上对应 docEngine ControlledDoc 的 code 字段。
 */

import { submitForSignoff, signoff, veto, publish, revisionUp } from './docEngine'
import type { ControlledDoc, DocOpResult, DocStatus, SignoffItem, DocVersionNode } from './docEngine'
import type { DocComment } from './types'

// —— 图纸实体（受控文档的「图纸」专业形态，在 DocItem 基础上扩展图纸专属字段）——
export interface Drawing {
  id: string
  projectId: string
  /** 图号（如 'DWG-001'） */
  drawingNo: string
  /** 图名 */
  name: string
  /** 图档格式（如 'PDF' | 'DWG' | 'DXF' | 'STEP' | 'IGES'） */
  format: string
  /** 图纸版本（如 'A'） */
  version: string
  /** 复用 docEngine 的四态 */
  status: DocStatus
  /** 固定 '图纸' */
  discipline: string
  /** 关联物料号（E-BOM 物料） */
  materialCode?: string
  /** 复用 docEngine 的会签结构 */
  signoffs: SignoffItem[]
  /** 复用 DocComment（与 docEngine 的 ReviewComment 结构一致） */
  comments: DocComment[]
  /** 复用版本链 */
  versionChain: DocVersionNode[]
  checkoutBy?: string
  checkoutAt?: string
  effectiveFlag?: boolean
  hash?: string
}

/** 图纸操作结果（与 docEngine DocOpResult 同构，doc 类型收窄为 Drawing） */
export interface DrawingOpResult {
  ok: boolean
  doc?: Drawing
  error?: string
  code?: string
}

/** 将 docEngine 返回结果中的 doc 从 ControlledDoc 转回 Drawing（类型断言） */
function toDrawingResult(r: DocOpResult): DrawingOpResult {
  return {
    ok: r.ok,
    error: r.error,
    code: r.code,
    doc: r.doc ? (r.doc as unknown as Drawing) : undefined
  }
}

/** 图纸校验（fail-closed）：关键字段任一为空即拒绝 */
export function validateDrawing(input: Partial<Drawing>): { ok: boolean; error?: string } {
  if (!input.drawingNo || !input.drawingNo.trim()) return { ok: false, error: '图号不能为空' }
  if (!input.name || !input.name.trim()) return { ok: false, error: '图名不能为空' }
  if (!input.format || !input.format.trim()) return { ok: false, error: '图档格式不能为空' }
  if (!input.version || !input.version.trim()) return { ok: false, error: '图纸版本不能为空' }
  if (!input.projectId || !input.projectId.trim()) return { ok: false, error: '所属项目不能为空' }
  return { ok: true }
}

/** 图号生成：解析已有图号数字部分，按最大序号 +1 生成 'DWG-001'、'DWG-002'… */
export function nextDrawingNo(existing: Drawing[]): string {
  let max = 0
  for (const d of existing) {
    const m = /(\d+)\s*$/.exec(d.drawingNo)
    if (m) {
      const n = parseInt(m[1], 10)
      if (Number.isFinite(n) && n > max) max = n
    }
  }
  return `DWG-${String(max + 1).padStart(3, '0')}`
}

/** 图纸 KPI 汇总：按四态分类统计 */
export function drawingKpis(drawings: Drawing[]): {
  total: number
  published: number
  inSignoff: number
  draft: number
  obsolete: number
} {
  let published = 0
  let inSignoff = 0
  let draft = 0
  let obsolete = 0
  for (const d of drawings) {
    if (d.status === '已发布') published++
    else if (d.status === '会签中') inSignoff++
    else if (d.status === '草稿') draft++
    else if (d.status === '已作废') obsolete++
  }
  return { total: drawings.length, published, inSignoff, draft, obsolete }
}

// —— 审签 / 发布 / 升版转发（薄封装：直接透传 docEngine，保持单一权威）——

export function submitDrawingForSignoff(d: Drawing, actorId: string): DrawingOpResult {
  return toDrawingResult(submitForSignoff(d as unknown as ControlledDoc, actorId))
}

export function signDrawing(d: Drawing, role: string, actorName: string, at: string): DrawingOpResult {
  return toDrawingResult(signoff(d as unknown as ControlledDoc, role, actorName, at))
}

export function vetoDrawing(d: Drawing, role: string, actorName: string, comment: string, at: string): DrawingOpResult {
  return toDrawingResult(veto(d as unknown as ControlledDoc, role, actorName, comment, at))
}

export function publishDrawing(d: Drawing, actorName: string, at: string): DrawingOpResult {
  return toDrawingResult(publish(d as unknown as ControlledDoc, actorName, at))
}

export function revisionUpDrawing(d: Drawing, newVersion: string, actorName: string): DrawingOpResult {
  return toDrawingResult(revisionUp(d as unknown as ControlledDoc, newVersion, actorName))
}
