import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import {
  parseSemver,
  compareSemver,
  classifyVersion,
  classifyVersionList,
} from '../src/domain/softwareVersionLifecycle'
import type { SoftwareVersion } from '../src/domain/stateMachine'
import type { useAppStore as UseAppStore } from '@/store/app'

type AppStore = ReturnType<typeof UseAppStore>

/** 构造最小合法 SoftwareVersion，任意字段可覆盖 */
function sv(over: Partial<SoftwareVersion> = {}): SoftwareVersion {
  return {
    id: 'SV-T',
    projectId: 'PRJ-001',
    productId: 'PRD-5',
    code: 'SCI-1000',
    version: 'V1.0.0',
    status: '草稿',
    signoffComplete: false,
    ...over,
  }
}

describe('parseSemver 版本号解析', () => {
  it('解析 V2.3.1', () => {
    expect(parseSemver('V2.3.1')).toEqual([2, 3, 1])
  })
  it('解析小写 v1.0.4', () => {
    expect(parseSemver('v1.0.4')).toEqual([1, 0, 4])
  })
  it('两位段号不丢位（V2.10.0）', () => {
    expect(parseSemver('2.10.0')).toEqual([2, 10, 0])
  })
  it('忽略非数字尾段', () => {
    expect(parseSemver('V2.3.1-beta.2')).toEqual([2, 3, 1])
  })
  it('无法解析返回空数组', () => {
    expect(parseSemver('abc')).toEqual([])
    expect(parseSemver('')).toEqual([])
  })
})

describe('compareSemver 版本号比较（纯算术）', () => {
  it('V2.3.1 < V2.10.0（逐段比较而非字符串比较）', () => {
    expect(compareSemver('V2.3.1', 'V2.10.0')).toBeLessThan(0)
    expect(compareSemver('V2.10.0', 'V2.3.1')).toBeGreaterThan(0)
  })
  it('相同版本相等', () => {
    expect(compareSemver('V2.3.1', 'V2.3.1')).toBe(0)
  })
  it('段数不足补 0（V2.3 与 V2.3.0 相等）', () => {
    expect(compareSemver('V2.3', 'V2.3.0')).toBe(0)
    expect(compareSemver('V2.3.1', 'V2.3.1.0')).toBe(0)
  })
})

describe('classifyVersion 单条目三态', () => {
  it('已作废 → 历史', () => {
    expect(classifyVersion({ status: '已作废', version: 'V1.0.0', isHighest: false })).toBe('历史')
  })
  it('已发布且最高 → 最新', () => {
    expect(classifyVersion({ status: '已发布', version: 'V2.0.0', isHighest: true })).toBe('最新')
  })
  it('已发布非最高 → 有效', () => {
    expect(classifyVersion({ status: '已发布', version: 'V2.0.0', isHighest: false })).toBe('有效')
  })
  it('草稿/评审中不入三态', () => {
    expect(classifyVersion({ status: '草稿', version: 'V1.0.0', isHighest: false })).toBeUndefined()
    expect(classifyVersion({ status: '评审中', version: 'V1.0.0', isHighest: false })).toBeUndefined()
  })
})

describe('classifyVersionList 列表三态归类', () => {
  it('同产品下按 code 谱系归类：最新 / 有效 / 历史 / 未发布', () => {
    const items: SoftwareVersion[] = [
      sv({ id: 'SV-A', code: 'SCI-1000', version: 'V2.3.1', status: '评审中' }), // 未发布
      sv({ id: 'SV-B', code: 'SCI-1001', version: 'V1.0.4', status: '草稿' }), // 未发布
      sv({ id: 'SV-C', code: 'SCI-1000', version: 'V2.3.0', status: '已发布', signoffComplete: true }), // 最新
      sv({ id: 'SV-D', code: 'SCI-1000', version: 'V2.0.0', status: '已作废', signoffComplete: true }), // 历史（作废）
      sv({ id: 'SV-E', code: 'SCI-1000', version: 'V2.2.0', status: '已发布', signoffComplete: true }), // 历史（被 V2.3.0 取代）
      sv({ id: 'SV-F', code: 'SCI-1001', version: 'V1.2.0', status: '已发布', signoffComplete: true }), // 有效
    ]

    const kinds = classifyVersionList(items)

    expect(kinds.get('SV-C')).toBe('最新')
    expect(kinds.get('SV-F')).toBe('有效')
    expect(kinds.get('SV-D')).toBe('历史')
    expect(kinds.get('SV-E')).toBe('历史')
    expect(kinds.has('SV-A')).toBe(false)
    expect(kinds.has('SV-B')).toBe(false)
  })

  it('跨产品分组互不影响（默认按 productId 分组）', () => {
    const items: SoftwareVersion[] = [
      sv({ id: 'A1', productId: 'PRD-1', code: 'SCI-1000', version: 'V1.0.0', status: '已发布', signoffComplete: true }),
      sv({ id: 'B1', productId: 'PRD-2', code: 'SCI-1000', version: 'V2.0.0', status: '已发布', signoffComplete: true }),
    ]
    const kinds = classifyVersionList(items)
    expect(kinds.get('A1')).toBe('最新')
    expect(kinds.get('B1')).toBe('最新')
  })
})

describe('deleteSoftwareVersion 保护语义（store 层）', () => {
  async function freshStore(): Promise<AppStore> {
    const { createPinia, setActivePinia } = await import('pinia')
    const { useAppStore } = await import('@/store/app')
    setActivePinia(createPinia())
    return useAppStore()
  }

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

  it('草稿版本可删除', async () => {
    const store = await freshStore()
    const draft = sv({ id: 'SV-TEST-D', code: 'SCI-999', status: '草稿' })
    store.data.softwareVersions.versionObjs = [...store.data.softwareVersions.versionObjs, draft]

    expect(store.deleteSoftwareVersion('SV-TEST-D')).toBe(true)
    expect(store.data.softwareVersions.versionObjs.some((o) => o.id === 'SV-TEST-D')).toBe(false)
  })

  it('已发布版本拒绝删除，留 DENY 审计', async () => {
    const store = await freshStore()
    const pub = sv({ id: 'SV-TEST-P', code: 'SCI-999', status: '已发布', signoffComplete: true })
    store.data.softwareVersions.versionObjs = [...store.data.softwareVersions.versionObjs, pub]

    expect(store.deleteSoftwareVersion('SV-TEST-P')).toBe(false)
    expect(store.data.softwareVersions.versionObjs.some((o) => o.id === 'SV-TEST-P')).toBe(true)

    const audit = store.data.audit[store.data.audit.length - 1]
    expect(audit.action).toBe('DELETE')
    expect(audit.result).toBe('DENY')
  })

  it('已作废版本拒绝删除（保护历史）', async () => {
    const store = await freshStore()
    const voided = sv({ id: 'SV-TEST-V', code: 'SCI-999', status: '已作废', signoffComplete: true })
    store.data.softwareVersions.versionObjs = [...store.data.softwareVersions.versionObjs, voided]

    expect(store.deleteSoftwareVersion('SV-TEST-V')).toBe(false)
    expect(store.data.softwareVersions.versionObjs.some((o) => o.id === 'SV-TEST-V')).toBe(true)
  })

  it('评审中版本拒绝删除', async () => {
    const store = await freshStore()
    const reviewing = sv({ id: 'SV-TEST-R', code: 'SCI-999', status: '评审中' })
    store.data.softwareVersions.versionObjs = [...store.data.softwareVersions.versionObjs, reviewing]

    expect(store.deleteSoftwareVersion('SV-TEST-R')).toBe(false)
    expect(store.data.softwareVersions.versionObjs.some((o) => o.id === 'SV-TEST-R')).toBe(true)
  })
})

describe('VER-003 流转（store 层）', () => {
  async function freshStore(): Promise<AppStore> {
    const { createPinia, setActivePinia } = await import('pinia')
    const { useAppStore } = await import('@/store/app')
    setActivePinia(createPinia())
    return useAppStore()
  }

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

  it('草稿 → 评审中 → 双签 → 已发布 全链路', async () => {
    const store = await freshStore()
    const draft = sv({ id: 'SV-TEST-F', code: 'SCI-999', version: 'V0.0.1', status: '草稿' })
    store.data.softwareVersions.versionObjs = [...store.data.softwareVersions.versionObjs, draft]

    expect(store.submitSoftwareVersionReview('SV-TEST-F')).toBe(true)
    let obj = store.data.softwareVersions.versionObjs.find((o) => o.id === 'SV-TEST-F')!
    expect(obj.status).toBe('评审中')
    // 评审阶段尚未记录发布日期（仅发布动作那一刻写入）
    expect(obj.releaseDate).toBeUndefined()

    // 未双签不能发布
    expect(store.approveSoftwareVersion('SV-TEST-F')).toBe(false)
    obj = store.data.softwareVersions.versionObjs.find((o) => o.id === 'SV-TEST-F')!
    expect(obj.status).toBe('评审中')

    // 双签后发布
    expect(store.setSoftwareVersionSignoff('SV-TEST-F', '张三', '李四')).toBe(true)
    expect(store.approveSoftwareVersion('SV-TEST-F')).toBe(true)
    obj = store.data.softwareVersions.versionObjs.find((o) => o.id === 'SV-TEST-F')!
    expect(obj.status).toBe('已发布')
    // 发布后自动记录发布日期（非空 ISO 字符串）
    expect(typeof obj.releaseDate).toBe('string')
    expect(obj.releaseDate).toBeTruthy()
    expect(Number.isNaN(Date.parse(obj.releaseDate as string))).toBe(false)
  })
})
