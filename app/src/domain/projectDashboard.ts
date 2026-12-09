import type { Project } from './types'

/**
 * 项目看板 · 按月分析引擎（单一权威，零 DOM / 零框架依赖）
 *
 * 口径：
 *   - 基准年由调用方传入 baseYear，默认当前年；窗口为 [baseYear-4, baseYear] 连续 5 年，
 *     每年 12 个月共 60 个自然月，升序排列，即便某月无任何数据也照常生成（值记为 0）。
 *   - 立项数（某月）：Project.start（YYYY-MM-DD）落在该月的项目数；start 空/非法不计入。
 *   - 结项（某月）：Project.archivedAt 落在该月的项目数；archivedAt 空则不计入。
 *   - 进行中（某月）：项目已立项（start 有效）且 status 非「策划中」，且该月仍处于进行中，
 *     即 start 所在月 ≤ 该月 且（无 archivedAt 或 archivedAt 所在月 ≥ 该月）。
 *     含义：立项月当月计入进行中；结项月当月仍算进行中；结项后的月份不再计入。
 *   - 产品线 × 平台两层对比：按 productLine 聚合（缺省归「未分类」），每个产品线内再按
 *     platform 细分（缺省归「未分类」），统计各自的项目总数（全时段，不分月）。
 *
 * 纯函数：不改入参，日期解析用字符串切分（YYYY-MM 前缀），非法日期 fail-safe。
 */

export interface MonthCell {
  year: number
  /** 1-12 */
  month: number
}

export interface MonthlyPoint {
  year: number
  month: number
  /** 形如 '2026-01' */
  label: string
  /** 立项数 */
  initiated: number
  /** 进行中 */
  ongoing: number
  /** 结项 */
  closed: number
}

export interface ProductLineBreakdown {
  productLine: string
  total: number
  platforms: { platform: string; total: number }[]
}

/** 生成「基准年前 4 年 + 基准年」共 5 年 × 12 月的月份序列（升序），每月都纳入 */
export function buildMonthRange(baseYear: number): MonthCell[] {
  const cells: MonthCell[] = []
  for (let y = baseYear - 4; y <= baseYear; y++) {
    for (let m = 1; m <= 12; m++) {
      cells.push({ year: y, month: m })
    }
  }
  return cells
}

/** 把 start/archivedAt 的 YYYY-MM 前缀解析为 { year, month }；空/非法返回 null */
function yearMonthOf(value: string | undefined | null): { year: number; month: number } | null {
  if (!value) return null
  const m = /^(\d{4})-(\d{2})/.exec(String(value))
  if (!m) return null
  const year = Number(m[1])
  const month = Number(m[2])
  if (!Number.isInteger(year) || year < 1900 || year > 9999) return null
  if (!Number.isInteger(month) || month < 1 || month > 12) return null
  return { year, month }
}

/** 月份序号（用于相邻月份比较；月份 1-12 保证序号连续） */
function monthIndex(year: number, month: number): number {
  return year * 12 + month
}

/** 计算项目看板聚合（立项数 / 进行中 / 结项按月 + 产品线 × 平台对比） */
export function computeProjectDashboard(
  projects: Project[],
  baseYear: number
): { months: MonthCell[]; byMonth: MonthlyPoint[]; byProductLine: ProductLineBreakdown[] } {
  const months = buildMonthRange(baseYear)
  const byMonth: MonthlyPoint[] = months.map((c) => ({
    year: c.year,
    month: c.month,
    label: `${c.year}-${String(c.month).padStart(2, '0')}`,
    initiated: 0,
    ongoing: 0,
    closed: 0
  }))
  // 月份序号 → byMonth 下标（O(1) 定位某月）
  const posByIndex = new Map<number, number>()
  months.forEach((c, i) => posByIndex.set(monthIndex(c.year, c.month), i))

  // 产品线 → 平台 → 项目数
  const lineMap = new Map<string, Map<string, number>>()

  for (const p of projects) {
    const startYm = yearMonthOf(p.start)
    const archYm = yearMonthOf(p.archivedAt)
    const startIdx = startYm ? monthIndex(startYm.year, startYm.month) : null
    const archIdx = archYm ? monthIndex(archYm.year, archYm.month) : null

    // 立项数：start 落在窗口内某月
    if (startIdx !== null) {
      const pos = posByIndex.get(startIdx)
      if (pos !== undefined) byMonth[pos].initiated += 1
    }

    // 结项：archivedAt 落在窗口内某月
    if (archIdx !== null) {
      const pos = posByIndex.get(archIdx)
      if (pos !== undefined) byMonth[pos].closed += 1
    }

    // 进行中：已立项（start 有效）且 status 非「策划中」，逐月判定
    if (startIdx !== null && p.status !== '策划中') {
      for (let i = 0; i < months.length; i++) {
        const cellIdx = monthIndex(months[i].year, months[i].month)
        if (startIdx <= cellIdx && (archIdx === null || archIdx >= cellIdx)) {
          byMonth[i].ongoing += 1
        }
      }
    }

    // 产品线 × 平台（全时段，不分月）
    const line = p.productLine?.trim() || '未分类'
    const platform = p.platform?.trim() || '未分类'
    let platformMap = lineMap.get(line)
    if (!platformMap) {
      platformMap = new Map()
      lineMap.set(line, platformMap)
    }
    platformMap.set(platform, (platformMap.get(platform) ?? 0) + 1)
  }

  const byProductLine: ProductLineBreakdown[] = Array.from(lineMap.entries())
    .map(([productLine, platformMap]) => {
      const platforms = Array.from(platformMap.entries())
        .map(([platform, total]) => ({ platform, total }))
        .sort((a, b) => b.total - a.total || a.platform.localeCompare(b.platform))
      const total = platforms.reduce((sum, x) => sum + x.total, 0)
      return { productLine, total, platforms }
    })
    .sort((a, b) => b.total - a.total || a.productLine.localeCompare(b.productLine))

  return { months, byMonth, byProductLine }
}
