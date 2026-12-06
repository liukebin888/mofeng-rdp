<template>
  <div class="login-wrap">
    <div class="login-card">
      <div class="brand">
        <img class="logo" src="@/assets/mocheng-logo.png" alt="魔程化解" />
        <div class="brand-text">
          <div class="title">魔程化解</div>
          <div class="sub">研发项目管理工具 · 内测/演示版（未达正式生产发布门槛）</div>
        </div>
      </div>

      <el-form label-position="top" size="default" @submit.prevent="onSubmit">
        <el-form-item label="账号">
          <el-input
            v-model="account"
            placeholder="请输入账号"
            autocomplete="username"
            clearable
            :disabled="loading"
            @keyup.enter="onSubmit"
          />
        </el-form-item>
        <el-form-item label="密码">
          <el-input
            v-model="password"
            type="password"
            placeholder="请输入密码"
            autocomplete="current-password"
            show-password
            :disabled="loading"
            @keyup.enter="onSubmit"
          />
        </el-form-item>

        <el-alert
          v-if="error"
          :title="error"
          type="error"
          :closable="false"
          show-icon
          style="margin-bottom: 12px"
        />

        <el-button
          type="primary"
          size="large"
          style="width: 100%"
          :loading="loading"
          @click="onSubmit"
        >
          {{ loading ? '登录中…' : '登 录' }}
        </el-button>
      </el-form>

      <div class="hint">
        <div>预置管理员：<code>admin</code> · 初始密码 <code>Mofeng@123</code>（首次登录后建议改密）</div>
        <div class="dim">密码至少 8 位、须同时含字母和数字；连续失败 5 次锁定 10 分钟。</div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAuthStore } from '@/store/auth'

const auth = useAuthStore()
const route = useRoute()
const router = useRouter()

const account = ref('')
const password = ref('')
const loading = ref(false)
const error = ref('')

onMounted(() => {
  // 已登录用户访问登录页由路由守卫放行到主界面，此处仅兜底
  if (auth.isAuthenticated) {
    router.replace('/workbench/today')
  }
})

async function onSubmit() {
  if (loading.value) return
  error.value = ''
  if (!account.value.trim()) {
    error.value = '请输入账号'
    return
  }
  if (!password.value) {
    error.value = '请输入密码'
    return
  }
  loading.value = true
  try {
    const r = await auth.login(account.value, password.value)
    if (r.ok) {
      const redirect = typeof route.query.redirect === 'string' ? route.query.redirect : '/workbench/today'
      router.replace(redirect)
    } else {
      error.value = r.message
    }
  } finally {
    loading.value = false
  }
}
</script>

<style scoped>
.login-wrap {
  min-height: 100vh;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  background:
    radial-gradient(1200px 600px at 20% 10%, rgba(59, 130, 246, 0.16), transparent 60%),
    radial-gradient(1000px 500px at 85% 90%, rgba(139, 92, 246, 0.14), transparent 60%),
    var(--bg-0);
}
.login-card {
  width: 400px;
  max-width: 100%;
  background: var(--bg-2);
  border: 1px solid var(--line);
  border-radius: 14px;
  padding: 28px 30px 22px;
  box-shadow: var(--shadow);
}
.brand {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 22px;
}
.logo {
  width: 44px;
  height: 44px;
  border-radius: 10px;
  flex: none;
  object-fit: cover;
}
.brand-text .title {
  font-size: 20px;
  font-weight: 700;
  letter-spacing: 0.5px;
}
.brand-text .sub {
  font-size: 11px;
  color: var(--text-3);
  margin-top: 2px;
}
.hint {
  margin-top: 18px;
  padding-top: 14px;
  border-top: 1px dashed var(--line-soft);
  font-size: 11.5px;
  color: var(--text-2);
  line-height: 1.7;
}
.hint code {
  font-family: var(--mono, ui-monospace, monospace);
  color: #7dd3fc;
  background: rgba(59, 130, 246, 0.12);
  padding: 1px 5px;
  border-radius: 4px;
}
.hint .dim {
  color: var(--text-3);
}
</style>
