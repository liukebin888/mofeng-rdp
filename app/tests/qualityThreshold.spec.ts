/**
 * 质量阈值可编辑（SCH-026 增强）store 层回归用例（QA）
 *
 * 覆盖：
 *   1) 引擎已在 qa.spec.ts 覆盖（negLagPct 覆盖重算 + 默认零回归）；
 *   2) 本文件覆盖 store 的 updateQualityThreshold 编排：
 *      - 数值越界 / NaN / 空理由 → 拒绝并返回 false，不持久化不留痕；
 *      - 首次修改：新建项目配置，未改项回退默认值；
 *      - 二次修改：仅覆盖目标 key，before 为旧值；
 *      - 留痕走 append-only 审计链，含 { key, before, after, reason }；
 *      - quality / qualityThresholdOverrides 联动（阈值字符串随覆盖变化）。
 *
 * 只构造内存样本，绝不读写 server/data/*.json，不发真实网络请求（repoMode 保持 'local'）。
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { DEFAULT_QUALITY_THRESHOLDS } from '@/domain/schedule'
import type { useAppStore as UseAppStore } from '@/store/app'

type AppStore = ReturnType<typeof UseAppStore>

async function freshStore(): Promise<AppStore> {
  const { createPinia, setActivePinia } = await import('pinia')
  const { useAppStore } = await import('@/store/app')
  setActivePinia(createPinia())
  return useAppStore()
}

describe('质量阈值可编辑：store 编排（updateQualityThreshold）', () => {
  beforeEach(() => {
    const mem = new Map<string, string>()
    vi.stubGlobal('localStorage', {
      getItem: vi.fn((k: string) => mem.get(k) ?? null),
      setItem: vi.fn((k: string, v: string) => { mem.set(k, v) }),
      removeItem: vi.fn((k: string) => { mem.delete(k) }),
      clear: vi.fn(() => { mem.clear() })
    })
    const sessionMem = new Map<string, string>()
    vi.stubGlobal('sessionStorage', {
      getItem: vi.fn((k: string) => sessionMem.get(k) ?? null),
      setItem: vi.fn((k: string, v: string) => { sessionMem.set(k, v) }),
      removeItem: vi.fn((k: string) => { sessionMem.delete(k) })
    })
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('数值越界 / NaN / 空理由 → 拒绝并返回 false，不持久化、不留痕', async () => {
    const store = await freshStore()
    const auditLen = store.data.audit.length

    expect(store.updateQualityThreshold('negLagPct', 101, 'x')).toBe(false)
    expect(store.updateQualityThreshold('negLagPct', -1, 'x')).toBe(false)
    expect(store.updateQualityThreshold('negLagPct', Number.NaN, 'x')).toBe(false)
    expect(store.updateQualityThreshold('negLagPct', 3, '   ')).toBe(false)

    expect(store.data.qualityThresholds).toHaveLength(0)
    expect(store.data.audit).toHaveLength(auditLen)
  })

  it('首次修改：新建项目配置，未改项回退默认值，留痕含 reason', async () => {
    const store = await freshStore()
    store.projectId = 'P-QA-1'

    expect(store.updateQualityThreshold('negLagPct', 3, '客户要求更严格')).toBe(true)

    const rows = store.data.qualityThresholds.filter((x) => x.projectId === 'P-QA-1')
    expect(rows).toHaveLength(1)
    expect(rows[0].thresholds.negLagPct).toBe(3)
    // 其余 8 项保持默认
    expect(rows[0].thresholds.posLagPct).toBe(DEFAULT_QUALITY_THRESHOLDS.posLagPct)
    expect(rows[0].thresholds.fsRatioPct).toBe(DEFAULT_QUALITY_THRESHOLDS.fsRatioPct)
    expect(store.qualityThresholdOverrides?.negLagPct).toBe(3)

    const audit = store.data.audit[store.data.audit.length - 1]
    expect(audit.action).toBe('UPDATE')
    expect(audit.objType).toBe('质量阈值')
    expect(audit.objId).toBe('P-QA-1')
    expect(audit.after).toEqual({
      key: 'negLagPct',
      before: DEFAULT_QUALITY_THRESHOLDS.negLagPct,
      after: 3,
      reason: '客户要求更严格'
    })
    expect(store.toast?.type).toBe('success')
  })

  it('二次修改：仅覆盖目标 key，before 为旧值，reason 逐次留痕', async () => {
    const store = await freshStore()
    store.projectId = 'P-QA-1'

    expect(store.updateQualityThreshold('negLagPct', 3, '首次收紧')).toBe(true)
    expect(store.updateQualityThreshold('negLagPct', 8, '评估后放宽')).toBe(true)

    const row = store.data.qualityThresholds.find((x) => x.projectId === 'P-QA-1')!
    expect(row.thresholds.negLagPct).toBe(8)
    expect(store.data.qualityThresholds.filter((x) => x.projectId === 'P-QA-1')).toHaveLength(1)

    const audits = store.data.audit.filter((a) => a.objType === '质量阈值')
    expect(audits).toHaveLength(2)
    expect(audits[1].after).toEqual({
      key: 'negLagPct',
      before: 3,
      after: 8,
      reason: '评估后放宽'
    })
  })

  it('quality 派生联动：覆盖 negLagPct=3 后阈值字符串变为 ≤3%', async () => {
    const store = await freshStore()
    store.projectId = 'P-QA-1'

    // 未覆盖时引擎默认 ≤5%
    expect(store.quality.checks.find((c) => c.no === 2)!.threshold).toBe('≤5%')

    expect(store.updateQualityThreshold('negLagPct', 3, '收紧负滞后')).toBe(true)

    expect(store.quality.checks.find((c) => c.no === 2)!.threshold).toBe('≤3%')
    // 零容忍项不受影响
    expect(store.quality.checks.find((c) => c.no === 9)!.threshold).toBe('0%')
  })
})
