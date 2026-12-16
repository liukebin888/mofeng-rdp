/**
 * 需求条目导入 / 导出引擎（CSV + xlsx 二维数组共用同一套解析核心）
 *
 * 定位：把「需求条目库」的导入导出收敛于此（单一权威）。与 basicData.ts 的导入导出同构：
 *   - 导出：Requirement[] → 序列化行（Record<string, unknown>[]）→ CSV / xlsx。
 *   - 导入：CSV 文本 / xlsx 二维数组 → 逐行校验 → { list, errors }，错误按行号回执。
 *
 * 设计约束（ARC-001）：
 *   纯函数、零 DOM、零 vue/pinia，可直接被 vitest 调用。
 *   本引擎是「需求条目导入导出」的单一权威来源，禁止在视图/store 里自建解析逻辑。
 *
 * 安全边界（配合 audit 豁免）：
 *   xlsx 导入只接受平台自己导出的标准需求条目模板（表头白名单 + 字段白名单校验），
 *   拒绝公式/外部链接；本引擎只消费解析后的单元格「值」，不做对象反序列化。
 */
import type { Asil, ReqDimension, Requirement } from './types'

// ---------------------------------------------------------------------------
// 列定义（单一权威：表头白名单 = 导出列 = 导入列）
// ---------------------------------------------------------------------------

export type ReqImportField =
  | 'code'
  | 'type'
  | 'title'
  | 'asil'
  | 'cal'
  | 'dimension'
  | 'categoryId'
  | 'lineId'
  | 'owner'
  | 'verifyMethod'
  | 'status'
  | 'version'

export interface ReqImportColumn {
  key: ReqImportField
  label: string
}

/** 需求条目导入导出列定义（表头白名单，对齐 Requirement 字段） */
export const REQ_IMPORT_COLUMNS: ReqImportColumn[] = [
  { key: 'code', label: '编号' },
  { key: 'type', label: '类型' },
  { key: 'title', label: '标题' },
  { key: 'asil', label: 'ASIL' },
  { key: 'cal', label: 'CAL' },
  { key: 'dimension', label: '需求维度' },
  { key: 'categoryId', label: '产品类别' },
  { key: 'lineId', label: '产品线' },
  { key: 'owner', label: '责任人' },
  { key: 'verifyMethod', label: '验证方法' },
  { key: 'status', label: '状态' },
  { key: 'version', label: '版本' }
]

export interface RequirementImportResult {
  list: Requirement[]
  errors: { line: number; note: string }[]
}

// ---------------------------------------------------------------------------
// 校验常量（白名单）
// ---------------------------------------------------------------------------

const VALID_TYPES: Requirement['type'][] = ['SG', 'FSR', 'TSR', 'HSR', 'SSSR', 'SEC', 'TC', 'VER']
const VALID_ASILS: Asil[] = ['D', 'C', 'B', 'A', 'QM']
const VALID_DIMENSIONS: ReqDimension[] = ['产品功能需求', '技术需求', '性能需求', '其他']
const VALID_STATUS: Requirement['status'][] = ['草稿', '评审中', '已批准', '已基线化', '变更中', '已废弃']

// ---------------------------------------------------------------------------
// 序列化（导出）
// ---------------------------------------------------------------------------

/** 把需求条目序列化为导出行（键对齐 REQ_IMPORT_COLUMNS，供 exportCsv/exportXlsx 复用） */
export function serializeRequirements(reqs: Requirement[]): Record<string, unknown>[] {
  return reqs.map((r) => {
    const row: Record<string, unknown> = {}
    for (const col of REQ_IMPORT_COLUMNS) {
      const v = (r as unknown as Record<string, unknown>)[col.key]
      row[col.key] = v === undefined || v === null ? '' : v
    }
    return row
  })
}

/** CSV 转义（与 exportCsv.ts 口径一致） */
function csvEsc(v: unknown): string {
  const s = v === null || v === undefined ? '' : String(v)
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

/** 需求条目导出为 CSV 文本（含 BOM + 口径元数据行 + 表头；只读，零 DOM） */
export function requirementsToCsv(reqs: Requirement[]): string {
  const meta = [
    `# 导出时间,${new Date().toISOString()}`,
    '# 数据口径,需求条目库快照（只读，不回写事务数据）',
    `# 记录数,${reqs.length}`
  ]
  const header = REQ_IMPORT_COLUMNS.map((c) => csvEsc(c.label)).join(',')
  const body = serializeRequirements(reqs).map((r) => REQ_IMPORT_COLUMNS.map((c) => csvEsc(r[c.key])).join(','))
  return '\uFEFF' + [...meta, header, ...body].join('\r\n')
}

// ---------------------------------------------------------------------------
// 解析（导入）公共核心
// ---------------------------------------------------------------------------

function cellText(v: unknown): string {
  if (v === null || v === undefined) return ''
  return String(v).trim()
}

/** 极小 CSV 行解析（尊重双引号转义与引号内逗号） */
function parseCsvLine(line: string): string[] {
  const cells: string[] = []
  let cur = ''
  let inQuotes = false
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (inQuotes) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          cur += '"'
          i++
        } else {
          inQuotes = false
        }
      } else {
        cur += ch
      }
    } else if (ch === '"') {
      inQuotes = true
    } else if (ch === ',') {
      cells.push(cur)
      cur = ''
    } else {
      cur += ch
    }
  }
  cells.push(cur)
  return cells
}

function isHeaderRow(cells: string[]): boolean {
  return cells.some((c) => REQ_IMPORT_COLUMNS.some((col) => col.label === c || col.key === c.toLowerCase()))
}

function buildColIndex(headerCells: string[]): Map<ReqImportField, number> {
  const map = new Map<ReqImportField, number>()
  headerCells.forEach((cell, i) => {
    const col = REQ_IMPORT_COLUMNS.find((c) => c.label === cell || c.key === cell.toLowerCase())
    if (col) map.set(col.key, i)
  })
  return map
}

function positionalColIndex(): Map<ReqImportField, number> {
  const map = new Map<ReqImportField, number>()
  REQ_IMPORT_COLUMNS.forEach((c, i) => map.set(c.key, i))
  return map
}

function fieldMapFromRow(row: unknown[], colIndex: Map<ReqImportField, number>): Record<ReqImportField, string> {
  const map = {} as Record<ReqImportField, string>
  for (const col of REQ_IMPORT_COLUMNS) {
    const idx = colIndex.get(col.key)
    map[col.key] = idx !== undefined && idx >= 0 && idx < row.length ? cellText(row[idx]) : ''
  }
  return map
}

/** 生成 id（与 requirementTemplate 同口径，序号位避让现有长度） */
function genId(seq: number): string {
  return `REQ-${Date.now().toString(36)}-${seq}`
}

/** 生成 code（与 requirementTemplate 同口径，yyyyMM + 3 位序号） */
function genCode(seq: number): string {
  const now = new Date()
  const yyyyMM = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}`
  return `REQ-${yyyyMM}-${String(seq).padStart(3, '0')}`
}

interface BuildResult {
  req?: Requirement
  error?: string
}

function validateAndBuild(
  fields: Record<ReqImportField, string>,
  seq: number,
  projectId: string,
  existing: Requirement[],
  out: Requirement[]
): BuildResult {
  const title = fields.title
  if (!title) return { error: '标题必填' }
  const type = fields.type.toUpperCase()
  if (!VALID_TYPES.includes(type as Requirement['type'])) return { error: `类型非法：${fields.type || '(空)'}` }
  const asil = fields.asil.toUpperCase()
  if (!VALID_ASILS.includes(asil as Asil)) return { error: `ASIL 非法：${fields.asil || '(空)'}` }
  const calRaw = fields.cal
  const calNum = calRaw === '' ? NaN : Number(calRaw)
  if (calRaw === '' || !Number.isInteger(calNum) || calNum < 0 || calNum > 4) {
    return { error: `CAL 非法：${calRaw || '(空)'}` }
  }
  let dimension: ReqDimension = '其他'
  if (fields.dimension) {
    if (!VALID_DIMENSIONS.includes(fields.dimension as ReqDimension)) {
      return { error: `需求维度非法：${fields.dimension}` }
    }
    dimension = fields.dimension as ReqDimension
  }
  let status: Requirement['status'] = '草稿'
  if (fields.status) {
    if (!VALID_STATUS.includes(fields.status as Requirement['status'])) {
      return { error: `状态非法：${fields.status}` }
    }
    status = fields.status as Requirement['status']
  }
  let version = 1
  if (fields.version) {
    const v = Number(fields.version)
    if (!Number.isInteger(v) || v < 1) return { error: `版本非法：${fields.version}` }
    version = v
  }

  // 编号：提供则要求唯一，否则按序号生成（与 requirementTemplate 同口径）
  let code = fields.code
  if (!code) {
    let s = seq
    code = genCode(s)
    while (existing.some((r) => r.code === code) || out.some((r) => r.code === code)) {
      s += 1
      code = genCode(s)
    }
  } else if (existing.some((r) => r.code === code) || out.some((r) => r.code === code)) {
    return { error: `编号重复：${code}` }
  }

  const req: Requirement = {
    id: genId(seq),
    code,
    projectId,
    type: type as Requirement['type'],
    title,
    asil: asil as Asil,
    cal: calNum,
    status,
    version,
    owner: fields.owner,
    verifyMethod: fields.verifyMethod,
    createdAt: new Date().toISOString(),
    categoryId: fields.categoryId || undefined,
    lineId: fields.lineId || undefined,
    dimension
  }
  return { req }
}

function isBlankRow(row: unknown[]): boolean {
  return row.every((c) => cellText(c) === '')
}

// ---------------------------------------------------------------------------
// 解析入口
// ---------------------------------------------------------------------------

/** CSV 文本导入：逐行校验（跳过 BOM / 空行 / # 元数据行 / 表头），错误按原始行号回执 */
export function parseRequirementsCsv(text: string, existing: Requirement[], projectId = ''): RequirementImportResult {
  const errors: { line: number; note: string }[] = []
  const rawLines = text.replace(/^\uFEFF/, '').split(/\r?\n/)
  const rows: { cells: string[]; no: number }[] = []
  for (let i = 0; i < rawLines.length; i++) {
    const raw = rawLines[i]
    if (!raw.trim()) continue
    const cells = parseCsvLine(raw).map((s) => s.trim())
    if (cells[0]?.startsWith('#')) continue
    rows.push({ cells, no: i + 1 })
  }
  if (rows.length === 0) return { list: existing, errors: [{ line: 0, note: '文件为空' }] }

  let dataStart = 0
  let colIndex: Map<ReqImportField, number>
  if (isHeaderRow(rows[0].cells)) {
    colIndex = buildColIndex(rows[0].cells)
    dataStart = 1
  } else {
    colIndex = positionalColIndex()
  }

  const out = [...existing]
  let seq = existing.length
  for (let i = dataStart; i < rows.length; i++) {
    seq += 1
    const fields = fieldMapFromRow(rows[i].cells, colIndex)
    const built = validateAndBuild(fields, seq, projectId, existing, out)
    if (built.error) {
      errors.push({ line: rows[i].no, note: built.error })
      continue
    }
    out.push(built.req!)
  }
  return { list: out, errors }
}

/** xlsx 二维数组导入：与 CSV 共用解析核心，错误按二维数组行号（1 基）回执 */
export function parseRequirementsRows(rows: unknown[][], existing: Requirement[], projectId = ''): RequirementImportResult {
  const errors: { line: number; note: string }[] = []
  const dataRows: { cells: unknown[]; no: number }[] = []
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i] ?? []
    if (isBlankRow(row)) continue
    const first = cellText(row.find((c) => cellText(c) !== ''))
    if (first.startsWith('#')) continue
    dataRows.push({ cells: row, no: i + 1 })
  }
  if (dataRows.length === 0) return { list: existing, errors: [{ line: 0, note: '文件为空' }] }

  let dataStart = 0
  let colIndex: Map<ReqImportField, number>
  const firstCells = dataRows[0].cells.map(cellText)
  if (isHeaderRow(firstCells)) {
    colIndex = buildColIndex(firstCells)
    dataStart = 1
  } else {
    colIndex = positionalColIndex()
  }

  const out = [...existing]
  let seq = existing.length
  for (let i = dataStart; i < dataRows.length; i++) {
    seq += 1
    const fields = fieldMapFromRow(dataRows[i].cells, colIndex)
    const built = validateAndBuild(fields, seq, projectId, existing, out)
    if (built.error) {
      errors.push({ line: dataRows[i].no, note: built.error })
      continue
    }
    out.push(built.req!)
  }
  return { list: out, errors }
}
