/**
 * 图纸受控台账引擎单测（图文档审签 · 复用 docEngine 生命周期）
 *
 * 验收覆盖：
 *   - validateDrawing fail-closed（图号/图名/格式/版本/项目必填）
 *   - nextDrawingNo 图号生成（空表 → DWG-001，按最大序号 +1，非纯数字图号也可解析）
 *   - drawingKpis 四态统计（total/published/inSignoff/draft/obsolete）
 *   - 审签转发：submitDrawingForSignoff / signDrawing / publishDrawing / revisionUpDrawing
 *     （判定逻辑单一权威在 docEngine，此处仅验证透传语义，不做过度构造）
 */
import { describe, it, expect } from 'vitest'
import {
  validateDrawing,
  nextDrawingNo,
  drawingKpis,
  submitDrawingForSignoff,
  signDrawing,
  publishDrawing,
  revisionUpDrawing,
  type Drawing
} from '@/domain/drawing'

function makeDrawing(overrides: Partial<Drawing> = {}): Drawing {
  return {
    id: 'DWG-1',
    projectId: 'P1',
    drawingNo: 'DWG-001',
    name: '总装图',
    format: 'PDF',
    version: 'A',
    status: '草稿',
    discipline: '图纸',
    signoffs: [
      { role: '结构', signed: false },
      { role: '工艺', signed: false }
    ],
    comments: [],
    versionChain: [{ version: 'A', status: '草稿', author: '张三' }],
    ...overrides
  }
}

describe('图纸受控台账 · validateDrawing fail-closed', () => {
  it('完整字段通过校验', () => {
    expect(validateDrawing(makeDrawing()).ok).toBe(true)
  })

  it('关键字段缺失各自 fail-closed 且错误文案明确', () => {
    expect(validateDrawing(makeDrawing({ drawingNo: '' }))).toEqual({ ok: false, error: '图号不能为空' })
    expect(validateDrawing(makeDrawing({ drawingNo: '  ' })).ok).toBe(false)
    expect(validateDrawing(makeDrawing({ name: '' }))).toEqual({ ok: false, error: '图名不能为空' })
    expect(validateDrawing(makeDrawing({ format: '  ' }))).toEqual({ ok: false, error: '图档格式不能为空' })
    expect(validateDrawing(makeDrawing({ version: '' }))).toEqual({ ok: false, error: '图纸版本不能为空' })
    expect(validateDrawing(makeDrawing({ projectId: '' }))).toEqual({ ok: false, error: '所属项目不能为空' })
  })
})

describe('图纸受控台账 · nextDrawingNo 图号生成', () => {
  it('空数组返回 DWG-001', () => {
    expect(nextDrawingNo([])).toBe('DWG-001')
  })

  it('给定 [DWG-001, DWG-005] 返回最大序号 +1 的 DWG-006', () => {
    const list = [
      makeDrawing({ id: 'a', drawingNo: 'DWG-001' }),
      makeDrawing({ id: 'b', drawingNo: 'DWG-005' })
    ]
    expect(nextDrawingNo(list)).toBe('DWG-006')
  })

  it('图号含非数字部分（字母/前缀）也能解析出末尾序号', () => {
    const list = [
      makeDrawing({ id: 'a', drawingNo: 'PRJ-DWG-002' }),
      makeDrawing({ id: 'b', drawingNo: 'DWG-007' }),
      makeDrawing({ id: 'c', drawingNo: 'DWG-012' })
    ]
    expect(nextDrawingNo(list)).toBe('DWG-013')
  })
})

describe('图纸受控台账 · drawingKpis 四态统计', () => {
  it('混合四态数组正确统计 total/published/inSignoff/draft/obsolete', () => {
    const list = [
      makeDrawing({ id: '1', status: '已发布' }),
      makeDrawing({ id: '2', status: '已发布' }),
      makeDrawing({ id: '3', status: '会签中' }),
      makeDrawing({ id: '4', status: '草稿' }),
      makeDrawing({ id: '5', status: '已作废' }),
      makeDrawing({ id: '6', status: '草稿' })
    ]
    const k = drawingKpis(list)
    expect(k.total).toBe(6)
    expect(k.published).toBe(2)
    expect(k.inSignoff).toBe(1)
    expect(k.draft).toBe(2)
    expect(k.obsolete).toBe(1)
  })
})

describe('图纸受控台账 · 审签转发（复用 docEngine 单一权威）', () => {
  it('submitDrawingForSignoff：草稿 → 会签中', () => {
    const r = submitDrawingForSignoff(makeDrawing({ status: '草稿' }), 'u1')
    expect(r.ok).toBe(true)
    expect(r.doc?.status).toBe('会签中')
  })

  it('submitDrawingForSignoff fail：已作废文档不得发起会签', () => {
    const r = submitDrawingForSignoff(makeDrawing({ status: '已作废' }), 'u1')
    expect(r.ok).toBe(false)
    expect(r.code).toBe('OBSOLETE')
  })

  it('signDrawing：会签中状态登记会签', () => {
    const d = makeDrawing({ status: '会签中', signoffs: [{ role: '结构', signed: false }] })
    const r = signDrawing(d, '结构', '张三', '2026-12-15T10:00:00.000Z')
    expect(r.ok).toBe(true)
    expect(r.doc?.signoffs[0].signed).toBe(true)
    expect(r.doc?.signoffs[0].signedBy).toBe('张三')
  })

  it('signDrawing fail：非会签中状态登记会签被拒', () => {
    const r = signDrawing(makeDrawing({ status: '草稿' }), '结构', '张三', '2026-12-15T10:00:00.000Z')
    expect(r.ok).toBe(false)
    expect(r.code).toBe('WRONG_STATE')
  })

  it('publishDrawing：会签齐备后发布', () => {
    const d = makeDrawing({
      status: '会签中',
      signoffs: [
        { role: '结构', signed: true },
        { role: '工艺', signed: true }
      ],
      comments: [],
      versionChain: [{ version: 'A', status: '草稿', author: '张三' }]
    })
    const r = publishDrawing(d, '张三', '2026-12-15T10:00:00.000Z')
    expect(r.ok).toBe(true)
    expect(r.doc?.status).toBe('已发布')
    expect(r.doc?.effectiveFlag).toBe(true)
    expect(r.doc?.hash).toBeTruthy()
  })

  it('publishDrawing fail：会签未齐不得发布', () => {
    const r = publishDrawing(
      makeDrawing({ status: '会签中', signoffs: [{ role: '结构', signed: false }] }),
      '张三',
      '2026-12-15T10:00:00.000Z'
    )
    expect(r.ok).toBe(false)
    expect(r.code).toBe('SIGNOFF_INCOMPLETE')
  })

  it('revisionUpDrawing：已发布图纸升版回草稿并重置会签', () => {
    const d = makeDrawing({
      status: '已发布',
      version: 'A',
      effectiveFlag: true,
      signoffs: [{ role: '结构', signed: true }],
      versionChain: [{ version: 'A', status: '有效', author: '张三' }]
    })
    const r = revisionUpDrawing(d, 'B', '李四')
    expect(r.ok).toBe(true)
    expect(r.doc?.version).toBe('B')
    expect(r.doc?.status).toBe('草稿')
    expect(r.doc?.effectiveFlag).toBe(false)
    expect(r.doc?.signoffs.every((s) => !s.signed)).toBe(true)
  })
})
