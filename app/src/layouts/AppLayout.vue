<template>
  <el-config-provider :locale="epLocale">
    <div class="shell" :class="'bp-' + bp">
      <!-- 移动端汉堡按钮 -->
      <button v-if="bp === 'mobile'" class="hamburger" @click="drawerOpen = true">☰</button>

      <!-- 移动端抽屉遮罩 -->
      <div v-if="bp === 'mobile' && drawerOpen" class="drawer-mask" @click="drawerOpen = false" />

      <aside class="side" :class="{ 'side-drawer': bp === 'mobile', 'side-collapse': bp === 'tablet', 'side-open': bp === 'mobile' && drawerOpen }">
        <div class="brand">
          <img class="logo" :src="logoSrc" alt="魔程化解" />
          <span class="brand-sep" />
          <div>
            <div class="b1">{{ t('app.brand') }}</div>
          </div>
        </div>

        <el-scrollbar class="menus">
          <div v-for="g in sideMenus" :key="g.key" class="group">
            <div class="ghead" :class="{ active: isGroupActive(g.key) }" @click="toggle(g.key)">
              <el-icon class="gicon"><component :is="g.icon" /></el-icon>
              <span class="gtitle">{{ t('menu.group.' + g.key) }}</span>
              <span class="caret">{{ open.includes(g.key) ? '▾' : '▸' }}</span>
            </div>
            <div v-show="open.includes(g.key)" class="items">
              <template v-for="it in g.items" :key="it.path">
                <!-- 含子菜单的父项：点击仅展开/收起，子项各自跳转 -->
                <template v-if="hasChildren(it)">
                  <div
                    class="item"
                    :class="{ on: hasActiveChild(it) }"
                    @click="toggleSub(it.path)"
                  >
                    <el-icon class="iicon"><component :is="it.icon || 'Menu'" /></el-icon>
                    <span class="t">{{ t('menu.item.' + it.path) }}</span>
                    <span class="caret">{{ openSub.includes(it.path) ? '▾' : '▸' }}</span>
                  </div>
                  <div v-show="openSub.includes(it.path)" class="sub-items">
                    <div
                      v-for="c in childrenOf(it)"
                      :key="c.path"
                      class="item sub-item"
                      :class="{ on: route.path === c.path }"
                      @click="go(c.path)"
                    >
                      <el-icon class="iicon"><component :is="c.icon || 'Menu'" /></el-icon>
                      <span class="t">{{ t('menu.item.' + c.path) }}</span>
                      <span v-if="c.batch" class="badge">{{ c.batch }}</span>
                    </div>
                  </div>
                </template>
                <!-- 叶子菜单项：直接跳转 -->
                <div
                  v-else
                  class="item"
                  :class="{ on: route.path === it.path }"
                  @click="go(it.path)"
                >
                  <el-icon class="iicon"><component :is="it.icon || 'Menu'" /></el-icon>
                  <span class="t">{{ t('menu.item.' + it.path) }}</span>
                  <span v-if="it.batch" class="badge">{{ it.batch }}</span>
                </div>
              </template>
            </div>
          </div>
        </el-scrollbar>

        <div class="foot">
          <div class="dim">SRS V1.4 · 方案 V4.0</div>
          <div class="dim">{{ menuCount }} {{ t('app.menuCount') }} / {{ cpCount }} {{ t('app.controlPoints') }}</div>
          <div class="dim" style="margin-top: 4px">
            <span class="tag" :class="store.repoMode === 'rest' ? 'ok' : ''">{{ store.repoMode === 'rest' ? t('app.restPersisted') : t('app.localStorage') }}</span>
          </div>
          <div class="dim" style="margin-top: 4px">
            <span class="tag" :class="store.cacheBadgeInfo.readonly ? 'fail' : 'cond'" :title="store.cacheStamp.cachedAt">
              {{ store.cacheBadgeInfo.label }}
            </span>
          </div>
          <div v-if="store.pendingWrites.length" class="dim" style="margin-top: 4px">
            <span class="tag cond">{{ t('app.pendingWrites') }} {{ store.pendingWrites.length }}</span>
          </div>
        </div>
      </aside>

      <main class="main">
        <div class="worktop">
          <span class="wt-label">
            <el-icon class="wt-gicon"><component :is="'Grid'" /></el-icon>
            <span>{{ t('menu.group.workbench') }}</span>
          </span>
          <div class="wt-items">
            <button
              v-for="it in workbenchItems"
              :key="it.path"
              class="wt-item"
              :class="{ on: route.path === it.path }"
              @click="go(it.path)"
            >
              <el-icon class="wt-iicon"><component :is="it.icon || 'Menu'" /></el-icon>
              <span class="wt-t">{{ t('menu.item.' + it.path) }}</span>
            </button>
          </div>
          <div class="wt-end">
            <el-dropdown v-if="auth.user" trigger="click" @command="onAuthCommand">
              <el-button size="small">
                <el-icon style="margin-right: 4px"><component :is="'UserFilled'" /></el-icon>
                {{ auth.user.name }}
                <span style="margin-left: 4px">▾</span>
              </el-button>
              <template #dropdown>
                <el-dropdown-menu>
                  <el-dropdown-item disabled>{{ auth.user.account }} · {{ authRoleName }}</el-dropdown-item>
                  <el-dropdown-item divided command="logout">退出登录</el-dropdown-item>
                </el-dropdown-menu>
              </template>
            </el-dropdown>
            <el-dropdown trigger="click" @command="onLocale">
              <el-button size="small">
                {{ store.locale === 'en-US' ? 'EN' : '中' }}
                <span style="margin-left: 4px">▾</span>
              </el-button>
              <template #dropdown>
                <el-dropdown-menu>
                  <el-dropdown-item command="zh-CN" :disabled="store.locale === 'zh-CN'">中文</el-dropdown-item>
                  <el-dropdown-item command="en-US" :disabled="store.locale === 'en-US'">English</el-dropdown-item>
                </el-dropdown-menu>
              </template>
            </el-dropdown>
            <el-dropdown trigger="click" @command="onTheme">
              <el-button size="small">
                {{ store.themeMode === 'light' ? '☀' : '☾' }}
                <span style="margin-left: 4px">▾</span>
              </el-button>
              <template #dropdown>
                <el-dropdown-menu>
                  <el-dropdown-item command="dark" :disabled="store.themeMode === 'dark'">☾ 深色</el-dropdown-item>
                  <el-dropdown-item command="light" :disabled="store.themeMode === 'light'">☀ 浅色</el-dropdown-item>
                  <el-dropdown-item divided disabled>主题色</el-dropdown-item>
                  <el-dropdown-item v-for="a in ACCENT_KEYS" :key="a" :command="'accent:' + a" :disabled="store.accent === a">
                    <span class="accent-dot" :style="{ background: ACCENT_COLORS[a] }" />{{ ACCENT_LABELS[a] }}
                  </el-dropdown-item>
                </el-dropdown-menu>
              </template>
            </el-dropdown>
          </div>
        </div>

        <div class="content">
          <router-view />
        </div>

        <transition name="fade">
          <div v-if="store.toast" class="toast" :class="store.toast.type">{{ store.toast.text }}</div>
        </transition>
      </main>
    </div>
  </el-config-provider>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import zhCn from 'element-plus/es/locale/lang/zh-cn'
import en from 'element-plus/es/locale/lang/en'
import { MENUS, type MenuItem } from '@/router'
import { useAppStore } from '@/store/app'
import { useAuthStore } from '@/store/auth'
import { roleOf } from '@/domain/rbac'
import { ACCENT_KEYS, type AccentKey } from '@/store/app'
import { useI18n } from '@/infra/i18nPlugin'
import { breakpointOf, sideModeOf, type Breakpoint } from '@/domain/mobilePortal'
import { CP_DEFINITIONS } from '@/domain/controlPoints'
import logoSrc from '@/assets/mocheng-logo.png'

/** 主题色展示元数据（颜色 + 中文名） */
const ACCENT_COLORS: Record<AccentKey, string> = {
  blue: '#3b82f6', cyan: '#06b6d4', purple: '#8b5cf6', green: '#10b981', orange: '#f97316', rose: '#f43f5e'
}
const ACCENT_LABELS: Record<AccentKey, string> = {
  blue: '蓝色', cyan: '青色', purple: '紫色', green: '绿色', orange: '橙色', rose: '玫红'
}

const store = useAppStore()
const auth = useAuthStore()
const route = useRoute()
const router = useRouter()
const { t } = useI18n()
const open = ref<string[]>(['workbench'])
/** 子菜单展开状态（key 为父项 path，如 '/dev/bom-template'） */
const openSub = ref<string[]>([])

/** 顶部横向导航：工作中心分组；侧栏渲染其余分组 */
const workbenchItems = computed(() => MENUS.find((m) => m.key === 'workbench')?.items ?? [])
const sideMenus = computed(() => MENUS.filter((m) => m.key !== 'workbench'))

/** 底部统计：菜单组数与控制点数改为动态计数，避免增删菜单/控制点后文案失配 */
const menuCount = computed(() => MENUS.length)
const cpCount = computed(() => CP_DEFINITIONS.length)

/** Element Plus 组件内部文案随语言切换 */
const epLocale = computed(() => (store.locale === 'en-US' ? en : zhCn))

// —— 响应式布局（POR-012：mobile 抽屉 / tablet 折叠 / desktop 常驻）——
const vw = ref(typeof window !== 'undefined' ? window.innerWidth : 1600)
const bp = computed<Breakpoint>(() => breakpointOf({ width: vw.value, height: 0 }))
const sideMode = computed(() => sideModeOf(bp.value))
/** 移动端抽屉显隐 */
const drawerOpen = ref(false)
function onResize() {
  vw.value = window.innerWidth
}

onMounted(() => {
  void store.syncFromBackend()
  window.addEventListener('resize', onResize)
  // 应用持久化的主题/强调色（深浅色与主题色偏好）
  store.applyTheme()
})
onUnmounted(() => {
  window.removeEventListener('resize', onResize)
})

const isGroupActive = (key: string) => {
  const g = String(route.meta.group ?? '')
  return g ? g === key : route.path.startsWith(`/${key}`)
}
watch(() => route.path, () => {
  const g = MENUS.find((m) => m.key === String(route.meta.group ?? ''))
  if (g && !open.value.includes(g.key)) open.value = [...open.value, g.key]
  // 自动展开当前路由所在的子菜单
  for (const m of MENUS) {
    for (const it of m.items) {
      if (it.children?.some((c) => c.path === route.path) && !openSub.value.includes(it.path)) {
        openSub.value = [...openSub.value, it.path]
      }
    }
  }
  // 移动端导航后自动收起抽屉
  if (bp.value === 'mobile') drawerOpen.value = false
})
function toggle(key: string) {
  open.value = open.value.includes(key) ? open.value.filter((k) => k !== key) : [...open.value, key]
}
function toggleSub(path: string) {
  openSub.value = openSub.value.includes(path) ? openSub.value.filter((p) => p !== path) : [...openSub.value, path]
}
function hasChildren(it: MenuItem): boolean {
  return (it.children?.length ?? 0) > 0
}
function childrenOf(it: MenuItem): MenuItem[] {
  return it.children ?? []
}
function hasActiveChild(it: MenuItem): boolean {
  return childrenOf(it).some((c) => route.path === c.path)
}
function go(path: string) {
  router.push(path)
  if (bp.value === 'mobile') drawerOpen.value = false
}
function onLocale(l: 'zh-CN' | 'en-US') {
  store.setLocale(l)
}
function onTheme(cmd: string) {
  if (cmd === 'dark' || cmd === 'light') {
    store.setThemeMode(cmd)
  } else if (cmd.startsWith('accent:')) {
    store.setAccent(cmd.slice(7) as AccentKey)
  }
}

/** 当前登录用户主角色名（用于顶部展示） */
const authRoleName = computed(() => {
  const code = auth.user?.roleCode
  return code ? roleOf(code)?.name ?? code : ''
})

async function onAuthCommand(cmd: string) {
  if (cmd === 'logout') {
    await auth.logout()
    router.push('/login')
  }
}
</script>

<style scoped>
.shell { display: grid; grid-template-columns: 244px 1fr; height: 100vh; overflow: hidden; }
.side { background: var(--side-bg); border-right: 1px solid var(--line); display: flex; flex-direction: column; min-height: 0; }
.brand { display: flex; gap: 10px; align-items: center; padding: 16px 14px 14px; background: var(--bg-3); border-bottom: 1px solid var(--line); }
.brand-sep { width: 1px; height: 22px; background: var(--text-3); flex: none; opacity: 0.6; }
.logo { width: 32px; height: 32px; flex: none; object-fit: cover; display: block; border-radius: 8px; }
.b1 { font-size: 16px; font-weight: 700; }
.menus { flex: 1; min-height: 0; padding: 0 8px; }
.group { margin-bottom: 2px; }
.ghead { display: flex; align-items: center; gap: 6px; padding: 6px 8px; border-radius: 7px; cursor: pointer; color: var(--text-2); }
.ghead:hover { background: var(--item-hover); }
.ghead.active { background: var(--group-active); color: var(--text-1); }
.gicon { font-size: 14px; color: var(--brand); flex: none; }
.ghead.active .gicon { color: var(--brand-2); }
.gtitle { font-size: 12px; font-weight: 600; flex: 1; }
.caret { font-size: 9px; color: var(--text-3); }
.items { padding: 2px 0 4px 20px; }
.sub-items { padding: 0 0 2px 14px; }
.sub-item { padding-left: 12px; font-size: 11px; }
.item { display: flex; align-items: center; gap: 7px; padding: 5px 8px; border-radius: 6px; cursor: pointer; color: var(--text-2); font-size: 11.5px; }
.item:hover { background: var(--item-hover); color: var(--text-1); }
.item.on { background: linear-gradient(90deg, var(--item-active-a), var(--item-active-b)); color: var(--text-1); box-shadow: inset 2px 0 0 var(--brand); }
.iicon { font-size: 13px; color: var(--text-3); flex: none; transition: color 0.15s; }
.item:hover .iicon { color: var(--text-2); }
.item.on .iicon { color: var(--brand-2); }
.t { flex: 1; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.badge { font-size: 9px; color: #ffd79a; border: 1px solid #5b3c14; border-radius: 4px; padding: 0 3px; }
.foot { padding: 8px 14px; border-top: 1px solid var(--line-soft); font-size: 10px; }
.main { display: flex; flex-direction: column; min-width: 0; min-height: 0; background: var(--bg-0); }
.worktop { display: flex; align-items: center; gap: 16px; padding: 8px 18px; background: var(--top-bg); border-bottom: 1px solid var(--line-soft); }
.wt-label { flex: none; display: flex; align-items: center; gap: 6px; font-size: 12px; font-weight: 700; color: var(--brand-2); letter-spacing: 0.5px; }
.wt-gicon { font-size: 14px; color: var(--brand-2); }
.wt-items { display: flex; flex-wrap: wrap; gap: 4px; }
.wt-item { display: flex; align-items: center; gap: 5px; border: none; background: transparent; color: var(--text-2); font-size: 12px; padding: 5px 12px; border-radius: 7px; cursor: pointer; white-space: nowrap; }
.wt-iicon { font-size: 13px; color: var(--text-3); flex: none; transition: color 0.15s; }
.wt-item:hover .wt-iicon { color: var(--text-2); }
.wt-item.on .wt-iicon { color: var(--brand-2); }
.wt-item:hover { background: var(--item-hover); color: var(--text-1); }
.wt-item.on { background: linear-gradient(90deg, var(--item-active-a), var(--item-active-b)); color: var(--text-1); box-shadow: inset 0 -2px 0 var(--brand); }
.wt-t { display: inline-block; }
.wt-end { margin-left: auto; display: flex; align-items: center; gap: 6px; }
.dim { color: var(--text-3); font-size: 11px; }
.content { flex: 1; overflow: auto; padding: 16px 18px 40px; }
.toast { position: fixed; right: 22px; bottom: 22px; padding: 10px 14px; border-radius: 8px; font-size: 12px; max-width: 520px; box-shadow: var(--shadow); z-index: 3000; border: 1px solid var(--line); background: var(--bg-2); }
.toast.success { border-color: #1d4a2e; color: #9ae6b4; }
.toast.warning { border-color: #5b3c14; color: #ffd79a; }
.toast.error { border-color: #5b2020; color: #ffb4b4; }
.toast.info { border-color: #1b3d5e; color: #a8d5ff; }
.fade-enter-active, .fade-leave-active { transition: opacity 0.25s; }
.fade-enter-from, .fade-leave-to { opacity: 0; }
.accent-dot { display: inline-block; width: 10px; height: 10px; border-radius: 50%; margin-right: 6px; vertical-align: -1px; }

/* —— 响应式（POR-012）—— */
.hamburger {
  display: none;
  position: fixed;
  top: 12px;
  left: 12px;
  z-index: 2500;
  background: var(--bg-2);
  color: var(--text-1);
  border: 1px solid var(--line);
  border-radius: 8px;
  width: 36px;
  height: 36px;
  font-size: 16px;
  cursor: pointer;
}
.drawer-mask {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.5);
  z-index: 2400;
}
.bp-mobile .shell { grid-template-columns: 1fr; }
.bp-mobile .hamburger { display: block; }
.bp-mobile .side {
  position: fixed;
  top: 0;
  left: 0;
  bottom: 0;
  width: 244px;
  z-index: 2600;
  transform: translateX(-100%);
  transition: transform 0.25s;
}
.bp-mobile .side.side-open { transform: translateX(0); }
.bp-mobile .worktop { padding-left: 56px; }
.bp-tablet .shell { grid-template-columns: 64px 1fr; }
.bp-tablet .side .brand > div:last-child,
.bp-tablet .side .brand-sep,
.bp-tablet .side .gtitle,
.bp-tablet .side .caret,
.bp-tablet .side .foot,
.bp-tablet .side .items { display: none; }
.bp-tablet .side .brand { justify-content: center; padding: 14px 0 10px; }
</style>
