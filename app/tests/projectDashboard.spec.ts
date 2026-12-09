/**
 * 项目看板按月分析引擎（projectDashboard）回归用例（QA）
 *
 * 覆盖（纯函数，vitest 直调，零 DOM）：
 *   a) 60 个月序列完整（5 年 × 12 月，升序）；
 *   b) 立项数按月归类正确（含跨年）；
 *   c) 结项数按月归类正确（用 archivedAt）；
 *   d) 进行中按月正确（立项月计入 / 结项月仍算 / 结项后不算 / 策划中不计入）；
 *   e) 空 start / 空 archivedAt 不误计；
 *   f) 产品线 × 平台两层对比正确（缺省归「未分类」）。
 */
import { describe, it, expect } from 'vitest'
import { buildMonthRange, computeProjectDashboard } from '@/domain/projectDashboard'
import type { Project } from '@/domain/types'

let seq = 0
/** 构造最小合法 Project，任意字段可覆盖 */
function proj(over: Partial<Project> = {}): Project {
  seq += 1
  return {
    id: `P-${seq}`,
    code: `CODE-${seq}`,
    name: `项目-${seq}`,
    customer: '客户',
    productLine: '智能驾驶',
    platform: '域控',
    owner: '负责人',
    start: '2024-03-15',
    end: '2024-12-31',
    status: '进行中',
    level: 'L4',
    budget: 0,
    spent: 0,
    strategic: 0,
    financial: 0,
    technology: 0,
    health: '绿',
    resourceRatio: 0,
    planFrozen: false,
    ...over
  }
}

/** 便捷取某月的聚合点 */
function cellOf(byMonth: ReturnType<typeof computeProjectDashboard>['byMonth'], year: number, month: number) {
  const found = byMonth.find((m) => m.year === year && m.month === month)
  if (!found) throw new Error(`missing month cell ${year}-${month}`)
  return found
}

describe('项目看板引擎 projectDashboard', () => {
  it('buildMonthRange：连续 5 年 × 12 个月，升序且每月都纳入', () => {
    const cells = buildMonthRange(2026)
    expect(cells).toHaveLength(60)
    expect(cells[0]).toEqual({ year: 2022, month: 1 })
    expect(cells[59]).toEqual({ year: 2026, month: 12 })

    for (let i = 1; i < cells.length; i++) {
      const prev = cells[i - 1]
      const cur = cells[i]
      expect(cur.year * 12 + cur.month).toBeGreaterThan(prev.year * 12 + prev.month)
    }
    for (let y = 2022; y <= 2026; y++) {
      expect(cells.filter((c) => c.year === y)).toHaveLength(12)
    }
  })

  it('立项数按月归类正确（含跨年）', () => {
    const projects = [
      proj({ start: '2025-01-10' }),
      proj({ start: '2025-01-20' }),
      proj({ start: '2026-06-05' }),
      proj({ start: '2022-12-31' }) // 窗口最前月
    ]
    const { byMonth } = computeProjectDashboard(projects, 2026)
    expect(cellOf(byMonth, 2025, 1).initiated).toBe(2)
    expect(cellOf(byMonth, 2026, 6).initiated).toBe(1)
    expect(cellOf(byMonth, 2022, 12).initiated).toBe(1)
    expect(cellOf(byMonth, 2025, 2).initiated).toBe(0)
  })

  it('结项数按月归类正确（用 archivedAt）', () => {
    const projects = [
      proj({ status: '已归档', archivedAt: '2025-06-30T10:00:00.000Z' }),
      proj({ status: '已归档', archivedAt: '2026-01-15' })
    ]
    const { byMonth } = computeProjectDashboard(projects, 2026)
    expect(cellOf(byMonth, 2025, 6).closed).toBe(1)
    expect(cellOf(byMonth, 2026, 1).closed).toBe(1)
    expect(cellOf(byMonth, 2025, 1).closed).toBe(0)
  })

  it('进行中按月正确：立项月计入、结项月仍算、结项后不算', () => {
    const p = proj({ start: '2025-03-10', status: '已归档', archivedAt: '2025-08-20' })
    const { byMonth } = computeProjectDashboard([p], 2026)
    expect(cellOf(byMonth, 2025, 2).ongoing).toBe(0) // 立项前
    expect(cellOf(byMonth, 2025, 3).ongoing).toBe(1) // 立项月计入
    expect(cellOf(byMonth, 2025, 7).ongoing).toBe(1)
    expect(cellOf(byMonth, 2025, 8).ongoing).toBe(1) // 结项月当月仍算进行中
    expect(cellOf(byMonth, 2025, 9).ongoing).toBe(0) // 结项后不算
  })

  it('进行中：未结项项目从立项月起持续计入，策划中不计入', () => {
    const a = proj({ start: '2025-05-01', status: '进行中' }) // 无 archivedAt
    const b = proj({ start: '2025-05-01', status: '策划中' }) // 策划中不计入
    const { byMonth } = computeProjectDashboard([a, b], 2026)
    expect(cellOf(byMonth, 2025, 4).ongoing).toBe(0)
    expect(cellOf(byMonth, 2025, 5).ongoing).toBe(1) // 仅 a
    expect(cellOf(byMonth, 2026, 12).ongoing).toBe(1) // a 持续到窗口末月
  })

  it('空 start / 空 archivedAt / 非法日期不误计', () => {
    const projects = [
      proj({ start: '', status: '进行中' }),
      proj({ start: '   ', status: '进行中' }),
      proj({ start: 'bad-date', status: '进行中' }),
      proj({ start: '2025-01-01', archivedAt: '', status: '进行中' }) // 空 archivedAt 不误计结项
    ]
    const { byMonth } = computeProjectDashboard(projects, 2026)
    const totalInitiated = byMonth.reduce((s, m) => s + m.initiated, 0)
    const totalClosed = byMonth.reduce((s, m) => s + m.closed, 0)
    expect(totalInitiated).toBe(1) // 仅 2025-01-01
    expect(totalClosed).toBe(0)
  })

  it('产品线 × 平台两层对比正确（缺省归「未分类」）', () => {
    const projects = [
      proj({ productLine: '智能驾驶', platform: '域控' }),
      proj({ productLine: '智能驾驶', platform: '域控' }),
      proj({ productLine: '智能驾驶', platform: '座舱' }),
      proj({ productLine: '底盘', platform: '' }), // 平台缺省
      proj({ productLine: '', platform: '雷达' }), // 产品线缺省
      proj({ productLine: '  ', platform: '  ' }) // 全缺省
    ]
    const { byProductLine } = computeProjectDashboard(projects, 2026)
    const line = (name: string) => byProductLine.find((l) => l.productLine === name)!

    expect(byProductLine.reduce((s, l) => s + l.total, 0)).toBe(6)

    expect(line('智能驾驶').total).toBe(3)
    expect(line('智能驾驶').platforms).toContainEqual({ platform: '域控', total: 2 })
    expect(line('智能驾驶').platforms).toContainEqual({ platform: '座舱', total: 1 })

    expect(line('底盘').total).toBe(1)
    expect(line('底盘').platforms).toContainEqual({ platform: '未分类', total: 1 })

    expect(line('未分类').total).toBe(2)
    expect(line('未分类').platforms).toContainEqual({ platform: '雷达', total: 1 })
    expect(line('未分类').platforms).toContainEqual({ platform: '未分类', total: 1 })
  })
})
