<template>
  <div>
    <PageHeader title="用户管理" desc="认证账号的增删改、角色分配/回收、启停用与密码重置（区别于只读的 486 演示用户）">
      <template #actions>
        <el-button size="small" type="primary" @click="load">刷新</el-button>
        <el-button size="small" @click="openCreate" :disabled="!canManage">+ 新建用户</el-button>
      </template>
    </PageHeader>

    <div class="grid grid-4" style="margin-bottom: 12px">
      <KpiCard label="可登录账号" :value="users.length" unit="个" sub="admin + 新建用户" />
      <KpiCard label="启用中" :value="activeCount" unit="个" sub="状态 active" />
      <KpiCard label="锁定中" :value="lockedCount" unit="个" sub="连续 5 次失败锁定 10 分钟" />
      <KpiCard label="当前登录" :value="auth.user?.name ?? '—'" :sub="auth.user?.account ?? ''" />
    </div>

    <el-alert
      v-if="!canManage"
      title="当前登录账号无用户管理权限（需 系统管理员 / 租户管理员 角色）"
      type="warning"
      :closable="false"
      show-icon
      style="margin-bottom: 12px"
    />

    <div class="panel">
      <div class="panel-title">认证用户（后端持久化）</div>
      <el-table v-loading="loading" :data="users" size="small" height="440">
        <el-table-column prop="account" label="账号" width="170" />
        <el-table-column prop="name" label="姓名" width="120" />
        <el-table-column label="角色" min-width="220">
          <template #default="{ row }">
            <span v-for="c in row.roleCodes" :key="c" class="tag role-tag">{{ roleNameOf(c) }}<em class="mono">({{ c }})</em></span>
          </template>
        </el-table-column>
        <el-table-column label="状态" width="86">
          <template #default="{ row }">
            <span class="tag" :class="row.status === 'active' ? 'ok' : 'fail'">{{ row.status === 'active' ? '启用' : '停用' }}</span>
          </template>
        </el-table-column>
        <el-table-column label="锁定" width="150">
          <template #default="{ row }">
            <span v-if="row.locked" class="tag fail">锁定中 {{ lockLabel(row.lockedUntil) }}</span>
            <span v-else class="tag ok">正常</span>
          </template>
        </el-table-column>
        <el-table-column label="操作" width="250" fixed="right">
          <template #default="{ row }">
            <el-button link type="primary" size="small" :disabled="!canManage" @click="openEdit(row)">编辑</el-button>
            <el-button link type="primary" size="small" :disabled="!canManage" @click="openPassword(row)">改密码</el-button>
            <el-button
              link
              :type="row.status === 'active' ? 'danger' : 'success'"
              size="small"
              :disabled="!canManage || row.id === auth.user?.id"
              @click="toggleStatus(row)"
            >
              {{ row.status === 'active' ? '停用' : '启用' }}
            </el-button>
          </template>
        </el-table-column>
      </el-table>
    </div>

    <!-- 新建用户 -->
    <el-dialog v-model="createVisible" title="新建用户" width="480px">
      <el-form label-width="96px" size="small">
        <el-form-item label="账号" required>
          <el-input v-model="createForm.account" placeholder="2~32 位字母/数字/._-" />
        </el-form-item>
        <el-form-item label="姓名" required>
          <el-input v-model="createForm.name" placeholder="用户姓名" />
        </el-form-item>
        <el-form-item label="角色" required>
          <el-select v-model="createForm.roleCodes" multiple style="width: 100%" placeholder="可多选，权限取并集">
            <el-option v-for="r in roleOptions" :key="r.code" :label="`${r.name}（${r.code}）`" :value="r.code" />
          </el-select>
        </el-form-item>
        <el-form-item label="初始密码" required>
          <el-input v-model="createForm.password" type="password" show-password placeholder="至少 8 位，含字母和数字" />
          <div class="form-hint" :class="pwdHintClass">{{ pwdHint }}</div>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button size="small" @click="createVisible = false">取消</el-button>
        <el-button size="small" type="primary" :loading="saving" @click="submitCreate">创建</el-button>
      </template>
    </el-dialog>

    <!-- 编辑用户 -->
    <el-dialog v-model="editVisible" title="编辑用户" width="480px">
      <el-form label-width="96px" size="small">
        <el-form-item label="账号"><el-input :model-value="editForm.account" disabled /></el-form-item>
        <el-form-item label="姓名" required>
          <el-input v-model="editForm.name" placeholder="用户姓名" />
        </el-form-item>
        <el-form-item label="角色" required>
          <el-select v-model="editForm.roleCodes" multiple style="width: 100%">
            <el-option v-for="r in roleOptions" :key="r.code" :label="`${r.name}（${r.code}）`" :value="r.code" />
          </el-select>
        </el-form-item>
        <el-form-item label="状态">
          <el-switch v-model="editForm.active" active-text="启用" inactive-text="停用" :disabled="editForm.id === auth.user?.id" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button size="small" @click="editVisible = false">取消</el-button>
        <el-button size="small" type="primary" :loading="saving" @click="submitEdit">保存</el-button>
      </template>
    </el-dialog>

    <!-- 改密码 -->
    <el-dialog v-model="pwdVisible" title="修改密码" width="440px">
      <el-form label-width="110px" size="small">
        <el-form-item label="目标用户">
          <el-input :model-value="pwdTargetLabel" disabled />
        </el-form-item>
        <el-form-item label="新密码" required>
          <el-input v-model="pwdForm.password" type="password" show-password placeholder="至少 8 位，含字母和数字" />
          <div class="form-hint" :class="pwdHintClass">{{ pwdHint }}</div>
        </el-form-item>
        <el-form-item v-if="!isAdminChangingOther" label="当前密码" required>
          <el-input v-model="pwdForm.currentPassword" type="password" show-password placeholder="非管理员改本人密码须验证当前密码" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button size="small" @click="pwdVisible = false">取消</el-button>
        <el-button size="small" type="primary" :loading="saving" @click="submitPassword">确认修改</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { ElMessage } from 'element-plus'
import PageHeader from '@/components/PageHeader.vue'
import KpiCard from '@/components/KpiCard.vue'
import { useAuthStore } from '@/store/auth'
import { ROLES } from '@/domain/rbac'
import { validateAccount, validatePassword, lockRemainingLabel } from '@/domain/auth'
import type { ManagedUser } from '@/domain/auth'
import { listUsersApi, createUserApi, updateUserApi, changePasswordApi } from '@/infra/authApi'

const auth = useAuthStore()
const users = ref<ManagedUser[]>([])
const loading = ref(false)
const saving = ref(false)

const roleOptions = ROLES.map((r) => ({ code: r.code, name: r.name }))
const roleNameOf = (code: string) => ROLES.find((r) => r.code === code)?.name ?? code

const canManage = computed(() => {
  const roles = auth.user?.roleCodes ?? []
  return roles.includes('SYS_ADMIN') || roles.includes('TENANT_ADMIN')
})

const activeCount = computed(() => users.value.filter((u) => u.status === 'active').length)
const lockedCount = computed(() => users.value.filter((u) => u.locked).length)

async function load() {
  if (!auth.token) return
  loading.value = true
  try {
    const r = await listUsersApi(auth.token)
    if (r.ok && r.data?.users) {
      users.value = r.data.users
    } else {
      ElMessage.error(r.message)
    }
  } finally {
    loading.value = false
  }
}

function lockLabel(ts: number | null) {
  return lockRemainingLabel(ts ? ts - Date.now() : 0)
}

// —— 新建 ——
const createVisible = ref(false)
const createForm = reactive({ account: '', name: '', roleCodes: [] as string[], password: '' })

function openCreate() {
  createForm.account = ''
  createForm.name = ''
  createForm.roleCodes = []
  createForm.password = ''
  createVisible.value = true
}

const pwdHint = computed(() => {
  if (!createForm.password && !pwdForm.password) return ''
  const pwd = createVisible.value ? createForm.password : pwdForm.password
  const v = validatePassword(pwd)
  return v.ok ? '密码强度达标' : v.message
})
const pwdHintClass = computed(() => {
  if (!createForm.password && !pwdForm.password) return ''
  const pwd = createVisible.value ? createForm.password : pwdForm.password
  return validatePassword(pwd).ok ? 'ok' : 'bad'
})

async function submitCreate() {
  const acc = validateAccount(createForm.account)
  if (!acc.ok) return ElMessage.error(acc.message)
  if (!createForm.name.trim()) return ElMessage.error('姓名不能为空')
  if (!createForm.roleCodes.length) return ElMessage.error('请至少分配一个角色')
  const pwd = validatePassword(createForm.password)
  if (!pwd.ok) return ElMessage.error(pwd.message)
  saving.value = true
  try {
    const r = await createUserApi(auth.token, {
      account: createForm.account.trim(),
      name: createForm.name.trim(),
      password: createForm.password,
      roleCodes: createForm.roleCodes
    })
    if (r.ok && r.data?.user) {
      ElMessage.success(`用户 ${r.data.user.account} 创建成功`)
      createVisible.value = false
      await load()
    } else {
      ElMessage.error(r.message)
    }
  } finally {
    saving.value = false
  }
}

// —— 编辑 ——
const editVisible = ref(false)
const editForm = reactive({ id: '', account: '', name: '', roleCodes: [] as string[], active: true })

function openEdit(row: ManagedUser) {
  editForm.id = row.id
  editForm.account = row.account
  editForm.name = row.name
  editForm.roleCodes = [...row.roleCodes]
  editForm.active = row.status === 'active'
  editVisible.value = true
}

async function submitEdit() {
  if (!editForm.name.trim()) return ElMessage.error('姓名不能为空')
  if (!editForm.roleCodes.length) return ElMessage.error('请至少分配一个角色')
  saving.value = true
  try {
    const r = await updateUserApi(auth.token, editForm.id, {
      name: editForm.name.trim(),
      roleCodes: editForm.roleCodes,
      status: editForm.active ? 'active' : 'disabled'
    })
    if (r.ok && r.data?.user) {
      ElMessage.success(`用户 ${r.data.user.account} 已更新`)
      editVisible.value = false
      await load()
    } else {
      ElMessage.error(r.message)
    }
  } finally {
    saving.value = false
  }
}

async function toggleStatus(row: ManagedUser) {
  const next = row.status === 'active' ? 'disabled' : 'active'
  const r = await updateUserApi(auth.token, row.id, { status: next })
  if (r.ok) {
    ElMessage.success(`已${next === 'active' ? '启用' : '停用'} ${row.account}`)
    await load()
  } else {
    ElMessage.error(r.message)
  }
}

// —— 改密码 ——
const pwdVisible = ref(false)
const pwdForm = reactive({ id: '', account: '', password: '', currentPassword: '' })

const pwdTargetLabel = computed(() => {
  const u = users.value.find((x) => x.id === pwdForm.id)
  return u ? `${u.account}（${u.name}）` : pwdForm.account
})
/** 管理员改他人密码无需当前密码；改本人密码需验证当前密码 */
const isAdminChangingOther = computed(() => canManage.value && pwdForm.id !== auth.user?.id)

function openPassword(row: ManagedUser) {
  pwdForm.id = row.id
  pwdForm.account = row.account
  pwdForm.password = ''
  pwdForm.currentPassword = ''
  pwdVisible.value = true
}

async function submitPassword() {
  const pwd = validatePassword(pwdForm.password)
  if (!pwd.ok) return ElMessage.error(pwd.message)
  if (!isAdminChangingOther.value && !pwdForm.currentPassword) {
    return ElMessage.error('修改本人密码须提供当前密码')
  }
  saving.value = true
  try {
    const r = await changePasswordApi(auth.token, pwdForm.id, {
      password: pwdForm.password,
      currentPassword: pwdForm.currentPassword || undefined
    })
    if (r.ok) {
      ElMessage.success('密码已更新')
      pwdVisible.value = false
    } else {
      ElMessage.error(r.message)
    }
  } finally {
    saving.value = false
  }
}

onMounted(load)
</script>

<style scoped>
.role-tag {
  margin-right: 6px;
  background: rgba(59, 130, 246, 0.14);
  color: #7dd3fc;
}
.role-tag em {
  font-style: normal;
  opacity: 0.75;
  margin-left: 4px;
}
.form-hint {
  font-size: 11px;
  margin-top: 4px;
  color: var(--text-3);
}
.form-hint.ok {
  color: #4ade80;
}
.form-hint.bad {
  color: #f87171;
}
</style>
