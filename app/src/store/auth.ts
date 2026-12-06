/**
 * 认证会话 store（Pinia）
 *
 * 职责：登录 / 退出 / 会话恢复（/api/auth/me），持有 token 与当前登录用户。
 * 约束：
 *   - token 仅存 sessionStorage（不落 localStorage，不放密码）；
 *   - 业务数据与 RBAC 权限判定仍以 store/app.ts 的 data/users 为准，本 store 不重复实现权限；
 *   - 退出登录清除会话并回到登录页。
 */
import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import {
  loginApi,
  logoutApi,
  meApi,
  type LoginResponse
} from '@/infra/authApi'
import type { AuthUser } from '@/domain/auth'

const TOKEN_KEY = 'mofeng.auth.token'

function readStoredToken(): string {
  try {
    return sessionStorage.getItem(TOKEN_KEY) ?? ''
  } catch {
    return ''
  }
}

export const useAuthStore = defineStore('auth', () => {
  const token = ref<string>(readStoredToken())
  const user = ref<AuthUser | null>(null)
  const loading = ref(false)
  const error = ref('')
  /** 标记是否已尝试过 restore，避免每次导航都重复调 /api/auth/me */
  const restored = ref(false)

  const isAuthenticated = computed(() => token.value.length > 0)

  function setSession(t: string, u: AuthUser) {
    token.value = t
    user.value = u
    error.value = ''
    restored.value = true
    try {
      sessionStorage.setItem(TOKEN_KEY, t)
    } catch {
      /* sessionStorage 不可用则仅保留内存态 */
    }
  }

  function clearSession() {
    token.value = ''
    user.value = null
    restored.value = false
    try {
      sessionStorage.removeItem(TOKEN_KEY)
    } catch {
      /* ignore */
    }
  }

  /** 登录：成功写入会话，失败返回错误信息（含锁定/剩余次数由后端 message 承载） */
  async function login(account: string, password: string): Promise<{ ok: boolean; message: string }> {
    loading.value = true
    error.value = ''
    try {
      const r = await loginApi(account.trim(), password)
      if (r.ok && r.data?.ok && r.data.token && r.data.user) {
        setSession(r.data.token, r.data.user)
        return { ok: true, message: '登录成功' }
      }
      const msg = extractLoginMessage(r)
      error.value = msg
      return { ok: false, message: msg }
    } finally {
      loading.value = false
    }
  }

  /** 退出：先清本地会话，再尽力通知后端失效 token（不阻塞跳转） */
  async function logout() {
    const t = token.value
    clearSession()
    if (t) {
      try {
        await logoutApi(t)
      } catch {
        /* 后端不可达时本地会话已清除，忽略 */
      }
    }
  }

  /** 凭 token 恢复会话；401 清会话，网络失败保留 token 供重试 */
  async function restore(): Promise<boolean> {
    if (!token.value) return false
    if (user.value) return true
    const r = await meApi(token.value)
    if (r.ok && r.data?.user) {
      user.value = r.data.user
      restored.value = true
      return true
    }
    if (r.status === 401) clearSession()
    return false
  }

  return { token, user, loading, error, isAuthenticated, login, logout, restore }
})

function extractLoginMessage(r: { data?: LoginResponse | null; message: string; status: number }): string {
  const d = r.data
  if (!d) return r.message
  // 后端已针对账号不存在 / 停用 / 锁定 / 密码错误给出精准文案
  if (typeof d.message === 'string' && d.message) return d.message
  if (d.code === 'ACCOUNT_LOCKED') return '账号已锁定，请稍后再试'
  if (d.code === 'BAD_CREDENTIALS') return '密码错误'
  if (d.code === 'ACCOUNT_NOT_FOUND') return '账号不存在'
  if (d.code === 'ACCOUNT_DISABLED') return '账号已停用'
  return r.message
}
