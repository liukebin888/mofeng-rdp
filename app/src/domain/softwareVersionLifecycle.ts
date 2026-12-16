/**
 * 软件版本对象生命周期（VER-003 状态机之外的纯函数层）
 *
 * 本文件承载软件版本对象的：
 *  - 版本号解析与比较（纯算术，与 CLS-002 分级真值表无关）
 *  - 最新 / 有效 / 历史 三态自动归类（纯函数，可被 vitest 直调）
 *
 * 零框架依赖：不 import vue / pinia / DOM，仅依赖 stateMachine 的 SoftwareVersion 类型。
 */
import type { SoftwareVersion } from './stateMachine'

/** 版本三态归类标签 */
export type VersionKind = '最新' | '有效' | '历史'

/**
 * 解析形如 V2.3.1 / v1.0.4 / 2.10.0 的版本号：
 *  - 去掉前导 V/v；
 *  - 按 `.` 分段，逐段取前导数字；
 *  - 遇到不含前导数字的段即停止（忽略非数字尾段）。
 * 无法解析出任何数字段时返回空数组。
 */
export function parseSemver(v: string): number[] {
  if (!v) return []
  const s = v.trim().replace(/^[vV]/, '')
  const nums: number[] = []
  for (const part of s.split('.')) {
    const m = /^(\d+)/.exec(part)
    if (!m) break
    nums.push(Number(m[1]))
    // 段内出现非数字尾（如 1-beta），其后的段视为非数字尾段，忽略
    if (m[1].length < part.length) break
  }
  return nums
}

/**
 * 版本号比较：a < b 返回负数，a > b 返回正数，相等返回 0。
 * 逐段比较，段数不足补 0（V2.3 与 V2.3.0 视为相等）。
 */
export function compareSemver(a: string, b: string): number {
  const pa = parseSemver(a)
  const pb = parseSemver(b)
  const len = Math.max(pa.length, pb.length)
  for (let i = 0; i < len; i++) {
    const x = pa[i] ?? 0
    const y = pb[i] ?? 0
    if (x !== y) return x < y ? -1 : 1
  }
  return 0
}

/**
 * 单条目三态归类：
 *  - 已作废 → 历史
 *  - 已发布且是组内最高 → 最新
 *  - 其余已发布 → 有效
 *  - 草稿 / 评审中 → undefined（未发布，不入三态）
 */
export function classifyVersion(v: { status: SoftwareVersion['status']; version: string; isHighest: boolean }): VersionKind | undefined {
  if (v.status === '已作废') return '历史'
  if (v.status !== '已发布') return undefined
  return v.isHighest ? '最新' : '有效'
}

/** 取「已发布」条目中版本号最高者 */
function highestPublished(items: SoftwareVersion[]): SoftwareVersion | undefined {
  let top: SoftwareVersion | undefined
  for (const v of items) {
    if (v.status !== '已发布') continue
    if (!top || compareSemver(v.version, top.version) > 0) top = v
  }
  return top
}

/**
 * 版本列表三态归类（返回 id → kind 映射，草稿/评审中不入映射）。
 *
 * 分组：按 keyOf（默认 productId，退化为 code）分组；组内再按 code（SCI）细分版本谱系：
 *  - 组内版本号最高的「已发布」版本 → 最新；
 *  - 同一 code 谱系内、被更高「已发布」版本取代的版本 → 历史；
 *  - 其余「已发布」且未作废（即各自谱系当前版本、但非整组最高）→ 有效；
 *  - 「已作废」→ 历史；
 *  - 「草稿」「评审中」→ 不入三态。
 */
export function classifyVersionList(
  items: SoftwareVersion[],
  keyOf: (v: SoftwareVersion) => string = (v) => v.productId || v.code,
): Map<string, VersionKind> {
  const result = new Map<string, VersionKind>()

  const groups = new Map<string, SoftwareVersion[]>()
  for (const it of items) {
    const k = keyOf(it) || it.code || it.id
    const arr = groups.get(k) ?? []
    arr.push(it)
    groups.set(k, arr)
  }

  for (const group of groups.values()) {
    const published = group.filter((v) => v.status === '已发布')
    const overallTop = highestPublished(published)

    // code（SCI）谱系内的最高「已发布」版本
    const lineageTop = new Map<string, SoftwareVersion>()
    for (const v of published) {
      const cur = lineageTop.get(v.code)
      if (!cur || compareSemver(v.version, cur.version) > 0) lineageTop.set(v.code, v)
    }

    for (const v of group) {
      if (v.status === '已作废') {
        result.set(v.id, '历史')
        continue
      }
      if (v.status !== '已发布') continue // 草稿 / 评审中 不入三态
      if (overallTop && v.id === overallTop.id) {
        result.set(v.id, '最新')
        continue
      }
      const lt = lineageTop.get(v.code)
      if (lt && lt.id !== v.id) {
        result.set(v.id, '历史')
        continue
      }
      result.set(v.id, '有效')
    }
  }

  return result
}
