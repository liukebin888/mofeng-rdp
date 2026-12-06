/**
 * 基础设施层：认证与用户管理 REST 通道
 *
 * 说明：
 *   - 会话 token 通过自定义请求头 `x-mofeng-session` 传递，避免与生产模式网关注入的
 *     `Authorization: Bearer <MOFENG_API_TOKEN>` 冲突（两者可同时存在）。
 *   - 租户上下文统一显式注入 `x-tenant-id`（TEN-004，业务代码禁止从入参裸取）。
 *   - 本模块只做网络与序列化，不含业务规则；规则权威在 domain/auth.ts 与后端。
 */
import { repoBase } from './repo'
import type { AuthUser, ManagedUser } from '@/domain/auth'

/** 会话 token 请求头（与后端 server/index.js 保持一致） */
export const SESSION_HEADER = 'x-mofeng-session'
/** 当前演示租户（与 seed / 后端 DEFAULT_TENANT 一致） */
export const AUTH_TENANT = 'T-1001'

export interface AuthApiResult<T = unknown> {
  ok: boolean
  /** HTTP 状态码；网络失败为 0 */
  status: number
  data?: T
  message: string
}

interface RequestOptions {
  method: 'GET' | 'POST' | 'PATCH'
  path: string
  token?: string
  body?: unknown
}

async function request<T = Record<string, unknown>>(opts: RequestOptions): Promise<AuthApiResult<T>> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'x-tenant-id': AUTH_TENANT
  }
  if (opts.token) headers[SESSION_HEADER] = opts.token
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), 8000)
  try {
    const res = await fetch(`${repoBase}${opts.path}`, {
      method: opts.method,
      headers,
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
      signal: ctrl.signal
    })
    clearTimeout(timer)
    const json = (await res.json().catch(() => null)) as Record<string, unknown> | null
    const message =
      (typeof json?.message === 'string' && json.message) ||
      (res.ok ? '操作成功' : `请求失败（${res.status}）`)
    return { ok: res.ok, status: res.status, data: json as T, message }
  } catch {
    clearTimeout(timer)
    return { ok: false, status: 0, message: '后端不可用，请确认服务已启动（127.0.0.1:8787）' }
  }
}

export interface LoginPayload {
  account: string
  password: string
}

export interface LoginResponse {
  ok: boolean
  token?: string
  user?: AuthUser
  code?: string
  message?: string
  attemptsLeft?: number
  lockedRemainingMs?: number
}

/** POST /api/auth/login */
export function loginApi(account: string, password: string): Promise<AuthApiResult<LoginResponse>> {
  return request<LoginResponse>({
    method: 'POST',
    path: '/api/auth/login',
    body: { account, password, tenantId: AUTH_TENANT }
  })
}

/** POST /api/auth/logout */
export function logoutApi(token: string): Promise<AuthApiResult<{ ok: boolean }>> {
  return request<{ ok: boolean }>({ method: 'POST', path: '/api/auth/logout', token })
}

export interface MeResponse {
  ok: boolean
  user?: AuthUser
}

/** GET /api/auth/me */
export function meApi(token: string): Promise<AuthApiResult<MeResponse>> {
  return request<MeResponse>({ method: 'GET', path: '/api/auth/me', token })
}

export interface UsersResponse {
  ok: boolean
  users?: ManagedUser[]
}

/** GET /api/users */
export function listUsersApi(token: string): Promise<AuthApiResult<UsersResponse>> {
  return request<UsersResponse>({ method: 'GET', path: '/api/users', token })
}

export interface CreateUserInput {
  account: string
  name: string
  password: string
  roleCode?: string
  roleCodes?: string[]
}

export interface CreateUserResponse {
  ok: boolean
  user?: ManagedUser
}

/** POST /api/users */
export function createUserApi(token: string, input: CreateUserInput): Promise<AuthApiResult<CreateUserResponse>> {
  return request<CreateUserResponse>({ method: 'POST', path: '/api/users', token, body: input })
}

export interface UpdateUserInput {
  name?: string
  roleCode?: string
  roleCodes?: string[]
  status?: 'active' | 'disabled'
}

export interface UpdateUserResponse {
  ok: boolean
  user?: ManagedUser
}

/** PATCH /api/users/:id */
export function updateUserApi(token: string, id: string, patch: UpdateUserInput): Promise<AuthApiResult<UpdateUserResponse>> {
  return request<UpdateUserResponse>({ method: 'PATCH', path: `/api/users/${id}`, token, body: patch })
}

export interface ChangePasswordInput {
  password: string
  currentPassword?: string
}

export interface ChangePasswordResponse {
  ok: boolean
}

/** POST /api/users/:id/password */
export function changePasswordApi(token: string, id: string, payload: ChangePasswordInput): Promise<AuthApiResult<ChangePasswordResponse>> {
  return request<ChangePasswordResponse>({ method: 'POST', path: `/api/users/${id}/password`, token, body: payload })
}
