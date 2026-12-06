/**
 * 认证与用户管理领域引擎（纯函数，零 DOM / vue / pinia，可 vitest 直调）
 *
 * 口径与后端 server/index.js 完全一致（后端因零依赖约束以 CommonJS 独立实现等价逻辑）：
 *   - 强密码：至少 8 位，且须同时包含字母与数字（产品拍板口径，非「三类字符」）。
 *   - 失败锁定：连续失败 5 次锁定 10 分钟。
 *   - 会话：服务端内存 Map 存储，token 为随机字节，带过期时间（后端维护）。
 *
 * 本模块仅承载「展示 / 前端预校验 / 测试权威口径」，不触碰 localStorage、fetch、DOM。
 */

/** 密码最小长度 */
export const PASSWORD_MIN_LENGTH = 8
/** 连续失败锁定阈值 */
export const MAX_FAILED_ATTEMPTS = 5
/** 锁定时长（毫秒）：10 分钟 */
export const LOCK_DURATION_MS = 10 * 60 * 1000
/** 会话 token 随机字节数（后端使用） */
export const SESSION_TOKEN_BYTES = 32

/** 用户状态：启用 / 停用 */
export type UserStatus = 'active' | 'disabled'

/** 认证成功后的当前登录用户（脱敏：不含密码哈希 / 锁定明细） */
export interface AuthUser {
  id: string
  account: string
  name: string
  /** 主角色 code */
  roleCode: string
  /** 全部角色（主角色 + 兼任），权限取并集 */
  roleCodes: string[]
  status: UserStatus
}

/** 用户管理列表条目（后端 /api/users 返回） */
export interface ManagedUser extends AuthUser {
  /** 是否处于锁定期 */
  locked: boolean
  /** 锁定截止时间戳（毫秒，未锁定为 null） */
  lockedUntil: number | null
  /** 连续失败次数（锁定后归零） */
  failedCount: number
  createdAt?: string
  updatedAt?: string
}

/** 统一校验结果 */
export interface ValidationResult {
  ok: boolean
  message: string
}

/** 账号格式：2~32 位字母 / 数字 / . _ - */
export const ACCOUNT_RE = /^[A-Za-z0-9._-]{2,32}$/

/**
 * 强密码校验：至少 8 位，且须同时包含字母与数字。
 * 与后端 isStrongPassword 保持同一判据。
 */
export function validatePassword(password: string): ValidationResult {
  if (!password) return { ok: false, message: '密码不能为空' }
  if (password.length < PASSWORD_MIN_LENGTH) {
    return { ok: false, message: `密码至少 ${PASSWORD_MIN_LENGTH} 位` }
  }
  const hasLetter = /[A-Za-z]/.test(password)
  const hasDigit = /[0-9]/.test(password)
  if (!hasLetter || !hasDigit) {
    return { ok: false, message: '密码须同时包含字母和数字' }
  }
  return { ok: true, message: '密码强度达标' }
}

/** 账号格式校验 */
export function validateAccount(account: string): ValidationResult {
  const a = typeof account === 'string' ? account.trim() : ''
  if (!a) return { ok: false, message: '账号不能为空' }
  if (!ACCOUNT_RE.test(a)) {
    return { ok: false, message: '账号须为 2~32 位字母 / 数字 / . _ -' }
  }
  return { ok: true, message: '账号格式合法' }
}

/** 锁定剩余毫秒（未锁定 / 已过期返回 0） */
export function lockRemainingMs(lockedUntil: number | null | undefined, now: number = Date.now()): number {
  if (typeof lockedUntil !== 'number' || !Number.isFinite(lockedUntil)) return 0
  return Math.max(0, lockedUntil - now)
}

/** 是否处于锁定期 */
export function isLocked(lockedUntil: number | null | undefined, now: number = Date.now()): boolean {
  return lockRemainingMs(lockedUntil, now) > 0
}

/** 剩余可重试次数（未锁定时） */
export function attemptsLeft(failedCount: number): number {
  return Math.max(0, MAX_FAILED_ATTEMPTS - (Number.isFinite(failedCount) ? failedCount : 0))
}

/** 把锁定剩余毫秒转成可读文案（用于前端提示与倒计时展示） */
export function lockRemainingLabel(ms: number): string {
  if (ms <= 0) return ''
  const totalSec = Math.ceil(ms / 1000)
  const min = Math.floor(totalSec / 60)
  const sec = totalSec % 60
  if (min > 0) return `${min} 分 ${sec} 秒`
  return `${sec} 秒`
}
