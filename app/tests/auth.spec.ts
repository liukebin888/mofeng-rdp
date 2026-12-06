/**
 * 认证与用户管理领域引擎 QA 用例
 * 覆盖产品拍板口径：强密码（≥8 位 + 字母 + 数字）、失败锁定（5 次 / 10 分钟）。
 */
import { describe, expect, it } from 'vitest'
import {
  PASSWORD_MIN_LENGTH,
  MAX_FAILED_ATTEMPTS,
  LOCK_DURATION_MS,
  validatePassword,
  validateAccount,
  lockRemainingMs,
  isLocked,
  attemptsLeft,
  lockRemainingLabel
} from '@/domain/auth'

describe('auth 密码强度校验', () => {
  it('长度不足 8 位拒绝', () => {
    expect(validatePassword('a1').ok).toBe(false)
    expect(validatePassword('1234567').ok).toBe(false)
    expect(validatePassword('abcdefg').ok).toBe(false)
  })

  it('仅字母或仅数字拒绝', () => {
    expect(validatePassword('abcdefgh').ok).toBe(false)
    expect(validatePassword('12345678').ok).toBe(false)
  })

  it('同时含字母与数字且达 8 位放行', () => {
    expect(validatePassword('abcd1234').ok).toBe(true)
    expect(validatePassword('Mofeng@123').ok).toBe(true)
  })

  it('空密码拒绝', () => {
    expect(validatePassword('').ok).toBe(false)
  })

  it('最小长度常量与判据一致', () => {
    const exactly = 'a'.repeat(PASSWORD_MIN_LENGTH - 1) + '1'
    expect(exactly).toHaveLength(PASSWORD_MIN_LENGTH)
    expect(validatePassword(exactly).ok).toBe(true)
  })
})

describe('auth 账号格式校验', () => {
  it('空账号拒绝', () => {
    expect(validateAccount('').ok).toBe(false)
    expect(validateAccount('   ').ok).toBe(false)
  })

  it('长度不足或含非法字符拒绝', () => {
    expect(validateAccount('a').ok).toBe(false)
    expect(validateAccount('abc def').ok).toBe(false)
    expect(validateAccount('账号@x').ok).toBe(false)
  })

  it('合法账号放行', () => {
    expect(validateAccount('admin').ok).toBe(true)
    expect(validateAccount('user.name-01').ok).toBe(true)
  })
})

describe('auth 失败锁定策略', () => {
  const now = 1_700_000_000_000

  it('未锁定或已过期返回 0', () => {
    expect(lockRemainingMs(null, now)).toBe(0)
    expect(lockRemainingMs(undefined, now)).toBe(0)
    expect(lockRemainingMs(now - 1, now)).toBe(0)
  })

  it('锁定期内返回剩余毫秒', () => {
    const lockedUntil = now + 60_000
    expect(lockRemainingMs(lockedUntil, now)).toBe(60_000)
    expect(isLocked(lockedUntil, now)).toBe(true)
  })

  it('锁定时长恒为 10 分钟', () => {
    expect(LOCK_DURATION_MS).toBe(10 * 60 * 1000)
  })

  it('剩余可重试次数按阈值递减且不为负', () => {
    expect(MAX_FAILED_ATTEMPTS).toBe(5)
    expect(attemptsLeft(0)).toBe(5)
    expect(attemptsLeft(4)).toBe(1)
    expect(attemptsLeft(5)).toBe(0)
    expect(attemptsLeft(9)).toBe(0)
  })

  it('锁定剩余文案', () => {
    expect(lockRemainingLabel(0)).toBe('')
    expect(lockRemainingLabel(30_000)).toBe('30 秒')
    expect(lockRemainingLabel(90_000)).toBe('1 分 30 秒')
  })
})
