/**
 * 项目结项（PRJ-014 归档事件）store 层回归用例（QA）
 *
 * 覆盖 closeProject 编排：
 *   - 进行中 + planFrozen=true → 可结项，status=已归档、archivedAt 写入、留 UPDATE 审计；
 *   - planFrozen=false → 拒绝；
 *   - 已归档 → 拒绝（不重复结项）；
 *   - 策划中 → 拒绝；
 *   - 项目不存在 → 拒绝并留 DENY 审计。
 *
 * 只构造内存样本，绝不读写 server/data/*.json，不发真实网络请求（repoMode 保持 'local'）。
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import type { Project } from '@/domain/types'
import type { useAppStore as UseAppStore } from '@/store/app'

type AppStore = ReturnType<typeof UseAppStore>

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
    planFrozen: true,
    ...over
  }
}

async function freshStore(): Promise<AppStore> {
  const { createPinia, setActivePinia } = await import('pinia')
  const { useAppStore } = await import('@/store/app')
  setActivePinia(createPinia())
  return useAppStore()
}

describe('项目结项 store 编排（closeProject）', () => {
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

  it('进行中 + planFrozen=true 可结项：status=已归档、archivedAt 写入、留 UPDATE 审计', async () => {
    const store = await freshStore()
    const p = proj({ status: '进行中', planFrozen: true })
    store.data.projects = [...store.data.projects, p]

    expect(store.closeProject(p.id)).toBe(true)

    const saved = store.data.projects.find((x) => x.id === p.id)!
    expect(saved.status).toBe('已归档')
    expect(saved.archivedAt).toBeTruthy()
    expect(saved.archivedAt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/)

    const audit = store.data.audit[store.data.audit.length - 1]
    expect(audit.action).toBe('UPDATE')
    expect(audit.objType).toBe('项目')
    expect(audit.objId).toBe(p.id)
    expect(audit.after).toMatchObject({ status: '已归档', archivedAt: saved.archivedAt })
    expect(store.toast?.type).toBe('success')
  })

  it('planFrozen=false 拒绝结项，状态不变且不写 archivedAt，留 reason=plan_not_frozen DENY 审计', async () => {
    const store = await freshStore()
    const p = proj({ status: '进行中', planFrozen: false })
    store.data.projects = [...store.data.projects, p]

    expect(store.closeProject(p.id)).toBe(false)

    const saved = store.data.projects.find((x) => x.id === p.id)!
    expect(saved.status).toBe('进行中')
    expect(saved.archivedAt).toBeUndefined()

    const audit = store.data.audit[store.data.audit.length - 1]
    expect(audit.action).toBe('UPDATE')
    expect(audit.objType).toBe('项目')
    expect(audit.result).toBe('DENY')
    expect(audit.after).toMatchObject({ reason: 'plan_not_frozen' })
  })

  it('已归档项目拒绝重复结项，留 reason=bad_status DENY 审计', async () => {
    const store = await freshStore()
    const p = proj({ status: '已归档', planFrozen: true, archivedAt: '2026-01-01T00:00:00.000Z' })
    store.data.projects = [...store.data.projects, p]

    expect(store.closeProject(p.id)).toBe(false)
    expect(store.data.projects.find((x) => x.id === p.id)!.status).toBe('已归档')

    const audit = store.data.audit[store.data.audit.length - 1]
    expect(audit.result).toBe('DENY')
    expect(audit.after).toMatchObject({ reason: 'bad_status', from: '已归档' })
  })

  it('策划中项目拒绝结项，留 reason=bad_status DENY 审计', async () => {
    const store = await freshStore()
    const p = proj({ status: '策划中', planFrozen: true })
    store.data.projects = [...store.data.projects, p]

    expect(store.closeProject(p.id)).toBe(false)
    expect(store.data.projects.find((x) => x.id === p.id)!.status).toBe('策划中')

    const audit = store.data.audit[store.data.audit.length - 1]
    expect(audit.result).toBe('DENY')
    expect(audit.after).toMatchObject({ reason: 'bad_status', from: '策划中' })
  })

  it('项目不存在拒绝结项并留 reason=not_found DENY 审计', async () => {
    const store = await freshStore()
    const before = store.data.audit.length

    expect(store.closeProject('NOPE')).toBe(false)

    const audit = store.data.audit[store.data.audit.length - 1]
    expect(store.data.audit.length).toBeGreaterThan(before)
    expect(audit.result).toBe('DENY')
    expect(audit.after).toMatchObject({ reason: 'not_found' })
  })
})
