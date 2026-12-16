import { describe, it, expect } from 'vitest'
import {
  REQ_IMPORT_COLUMNS,
  parseRequirementsCsv,
  parseRequirementsRows,
  serializeRequirements,
  requirementsToCsv
} from '@/domain/requirementImportExport'
import type { Requirement } from '@/domain/types'

const header = REQ_IMPORT_COLUMNS.map((c) => c.label).join(',')

/** 按列定义顺序把字段对象拼成一行（未提供的字段留空） */
function row(values: Partial<Record<(typeof REQ_IMPORT_COLUMNS)[number]['key'], string | number>>): string {
  return REQ_IMPORT_COLUMNS.map((c) => (values[c.key] === undefined ? '' : String(values[c.key]))).join(',')
}

function sampleReq(over: Partial<Requirement> = {}): Requirement {
  return {
    id: 'REQ-x-1',
    code: 'REQ-202612-001',
    projectId: 'P-1',
    type: 'TSR',
    title: 'CAN 报文周期',
    asil: 'QM',
    cal: 2,
    status: '草稿',
    version: 1,
    owner: '张三',
    verifyMethod: '总线仿真',
    createdAt: '2026-12-16',
    categoryId: 'CAT-1',
    lineId: 'PL-1',
    dimension: '技术需求',
    ...over
  }
}

describe('parseRequirementsCsv 导入（happy path）', () => {
  it('解析一条合法技术需求', () => {
    const csv = [
      header,
      row({ title: 'CAN 报文周期', type: 'TSR', asil: 'QM', cal: 2, dimension: '技术需求', categoryId: 'CAT-1', lineId: 'PL-1', owner: '张三', verifyMethod: '总线仿真', status: '草稿', version: 1 })
    ].join('\n')
    const r = parseRequirementsCsv(csv, [])
    expect(r.errors).toHaveLength(0)
    expect(r.list).toHaveLength(1)
    const d = r.list[0]
    expect(d.type).toBe('TSR')
    expect(d.dimension).toBe('技术需求')
    expect(d.lineId).toBe('PL-1')
    expect(d.categoryId).toBe('CAT-1')
    expect(d.status).toBe('草稿')
    expect(d.version).toBe(1)
    expect(d.code).toMatch(/^REQ-\d{6}-\d{3}$/)
    expect(d.id).toMatch(/^REQ-[0-9a-z]+-\d+$/)
  })

  it('无表头时按列位置解析（位置式回退）', () => {
    const csv = [row({ code: '', type: 'FSR', title: '方向盘开关', asil: 'B', cal: 1, dimension: '产品功能需求' })].join('\n')
    const r = parseRequirementsCsv(csv, [])
    expect(r.errors).toHaveLength(0)
    expect(r.list).toHaveLength(1)
    expect(r.list[0].dimension).toBe('产品功能需求')
  })
})

describe('parseRequirementsCsv 逐行校验与按行号回执', () => {
  it('标题必填缺失 → 拒绝', () => {
    const r = parseRequirementsCsv([header, row({ title: '', type: 'TSR', asil: 'QM', cal: 2 })].join('\n'), [])
    expect(r.errors).toHaveLength(1)
    expect(r.errors[0].line).toBe(2)
    expect(r.errors[0].note).toContain('标题必填')
    expect(r.list).toHaveLength(0)
  })

  it('type 非法 → 拒绝', () => {
    const r = parseRequirementsCsv([header, row({ title: 'X', type: 'BAD', asil: 'QM', cal: 2 })].join('\n'), [])
    expect(r.errors[0].note).toContain('类型非法')
  })

  it('asil 非法 → 拒绝', () => {
    const r = parseRequirementsCsv([header, row({ title: 'X', type: 'TSR', asil: 'Z', cal: 2 })].join('\n'), [])
    expect(r.errors[0].note).toContain('ASIL 非法')
  })

  it('dimension 非法 → 拒绝', () => {
    const r = parseRequirementsCsv([header, row({ title: 'X', type: 'TSR', asil: 'QM', cal: 2, dimension: '功能需求' })].join('\n'), [])
    expect(r.errors[0].note).toContain('需求维度非法')
  })

  it('cal 非法 → 拒绝', () => {
    const r = parseRequirementsCsv([header, row({ title: 'X', type: 'TSR', asil: 'QM', cal: 9 })].join('\n'), [])
    expect(r.errors[0].note).toContain('CAL 非法')
  })

  it('多行：错误按真实行号回执，合法行仍入库', () => {
    const csv = [
      header,
      row({ title: 'X', type: 'BAD', asil: 'QM', cal: 2 }),
      row({ title: 'Y', type: 'TSR', asil: 'QM', cal: 2, dimension: '技术需求' }),
      row({ title: '', type: 'TSR', asil: 'QM', cal: 2 })
    ].join('\n')
    const r = parseRequirementsCsv(csv, [])
    expect(r.errors).toHaveLength(2)
    expect(r.errors[0].line).toBe(2)
    expect(r.errors[1].line).toBe(4)
    expect(r.list).toHaveLength(1)
    expect(r.list[0].title).toBe('Y')
  })

  it('提供的编号重复 → 拒绝', () => {
    const existing = [sampleReq({ code: 'REQ-202612-001' })]
    const r = parseRequirementsCsv([header, row({ code: 'REQ-202612-001', title: 'Z', type: 'TSR', asil: 'QM', cal: 2 })].join('\n'), existing)
    expect(r.errors[0].note).toContain('编号重复')
  })
})

describe('serializeRequirements / requirementsToCsv 导出与往返一致', () => {
  it('序列化键对齐列定义', () => {
    const rows = serializeRequirements([sampleReq()])
    expect(rows).toHaveLength(1)
    for (const col of REQ_IMPORT_COLUMNS) {
      expect(rows[0]).toHaveProperty(col.key)
    }
  })

  it('导出再导入：内容字段往返一致', () => {
    const src = [
      sampleReq(),
      sampleReq({ id: 'REQ-x-2', code: 'REQ-202612-002', type: 'FSR', title: '方向盘开关', asil: 'B', cal: 1, dimension: '产品功能需求', lineId: 'PL-2', status: '已批准', version: 3 })
    ]
    const csv = requirementsToCsv(src)
    const r = parseRequirementsCsv(csv, [])
    expect(r.errors).toHaveLength(0)
    expect(r.list).toHaveLength(2)
    r.list.forEach((got, i) => {
      for (const col of REQ_IMPORT_COLUMNS) {
        const expectVal = (src[i] as unknown as Record<string, unknown>)[col.key] ?? ''
        expect((got as unknown as Record<string, unknown>)[col.key]).toBe(expectVal)
      }
    })
  })
})

describe('parseRequirementsRows（xlsx 二维数组）', () => {
  it('跳过元数据/空行/表头，解析数据行并保持行号回执', () => {
    const rows: unknown[][] = [
      ['# 数据口径:需求条目库快照'],
      ['# 导出时间:2026-12-16T00:00:00.000Z'],
      ['# 记录数:2'],
      [],
      REQ_IMPORT_COLUMNS.map((c) => c.label),
      ['', 'TSR', 'LIN 报文', 'QM', 2, '技术需求', 'CAT-1', 'PL-3', '李四', '总线仿真', '草稿', 1],
      ['', 'BAD', '坏行', 'QM', 2, '技术需求', '', '', '', '', '', 1]
    ]
    const r = parseRequirementsRows(rows, [])
    expect(r.errors).toHaveLength(1)
    expect(r.errors[0].line).toBe(7)
    expect(r.errors[0].note).toContain('类型非法')
    expect(r.list).toHaveLength(1)
    expect(r.list[0].title).toBe('LIN 报文')
    expect(r.list[0].cal).toBe(2)
    expect(r.list[0].lineId).toBe('PL-3')
  })

  it('空表返回文件为空', () => {
    const r = parseRequirementsRows([[]], [])
    expect(r.errors[0].note).toContain('文件为空')
  })
})
