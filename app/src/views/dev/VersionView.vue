<template>
  <div>
    <PageHeader title="软件版本" desc="SCI（软件配置项）与刷写台账：版本、哈希、签名校验（SEC-002 禁止未签名固件启动）、刷写记录可追溯">
      <template #actions>
        <el-button size="small" type="primary" @click="openCreate">发布新版本</el-button>
      </template>
    </PageHeader>

    <div class="grid grid-4" style="margin-bottom: 12px">
      <KpiCard label="软件配置项" :value="sci.length" unit="项" />
      <KpiCard label="当前量产版本" :value="latestVersion" zone="brand" sub="SCI-1000 主控固件" />
      <KpiCard label="发布双签" :value="signoff.complete ? '已齐' : '缺签'" :zone="signoff.complete ? 'ok' : 'danger'" sub="VER-009：研发 + 质量" />
      <KpiCard label="兼容与回滚" :value="compatCheck.allowed ? '可刷写' : '阻断'" :zone="compatCheck.allowed ? 'ok' : 'danger'" sub="VER-008：兼容记录 + 回滚方案" />
    </div>

    <div class="grid" style="grid-template-columns: 1.2fr 1fr; align-items: start">
      <div class="panel">
        <div class="panel-title">软件配置项（SCI）版本台账</div>
        <el-table :data="sci" size="small">
          <el-table-column prop="code" label="SCI" width="100" />
          <el-table-column prop="name" label="名称" min-width="140" />
          <el-table-column prop="version" label="版本" width="76" />
          <el-table-column prop="hash" label="哈希（前 8 位）" width="110"><template #default="{ row }"><span class="mono">{{ row.hash }}</span></template></el-table-column>
          <el-table-column label="签名" width="70"><template #default="{ row }"><span class="tag" :class="row.signed ? 'ok' : 'fail'">{{ row.signed ? '已签名' : '未签名' }}</span></template></el-table-column>
          <el-table-column label="完整性" width="80"><template #default="{ row }"><span class="tag" :class="row.complete ? 'ok' : 'danger'">{{ row.complete ? '齐全' : '缺字段' }}</span></template></el-table-column>
          <el-table-column prop="baseline" label="基线" width="70" />
        </el-table>
        <div class="src-note" style="margin-top: 8px">
          软件版本须纳入受控基线（C-20）；刷写包签名校验用 SM2，哈希用 SM3（国密 TLS 迁移要求）。
          SCI 完整性按 VER-001 校验（须关联架构与安全需求各 ≥1）；发布双签 VER-009、兼容回滚 VER-008 由领域引擎实时判据。
        </div>

        <div class="panel-title" style="margin-top: 16px">软件版本对象（VER-003 状态机，增删改 + 最新/有效/历史三态归类）</div>
        <el-table :data="versionObjs" size="small">
          <el-table-column prop="code" label="SCI" width="96" />
          <el-table-column prop="version" label="版本" width="84" />
          <el-table-column label="产品" min-width="130"><template #default="{ row }">{{ productNameOf(row.productId) }}</template></el-table-column>
          <el-table-column label="状态" width="84">
            <template #default="{ row }">
              <span class="tag" :class="row.status === '已发布' ? 'ok' : row.status === '评审中' ? 'cond' : row.status === '已作废' ? 'fail' : ''">{{ row.status }}</span>
            </template>
          </el-table-column>
          <el-table-column label="三态" width="76">
            <template #default="{ row }"><span class="tag" :class="kindClass(kindOf(row.id))">{{ kindOf(row.id) }}</span></template>
          </el-table-column>
          <el-table-column label="发布双签" width="84">
            <template #default="{ row }"><span class="tag" :class="row.signoffComplete ? 'ok' : 'fail'">{{ row.signoffComplete ? '已齐' : '缺签' }}</span></template>
          </el-table-column>
          <el-table-column label="发布日期" width="150"><template #default="{ row }">{{ formatDate(row.releaseDate) }}</template></el-table-column>
          <el-table-column label="操作" width="250">
            <template #default="{ row }">
              <div class="row-actions">
                <el-button v-if="eventsOf(row).includes('提交评审')" link size="small" type="primary" @click="store.submitSoftwareVersionReview(row.id)">提交评审</el-button>
                <el-button v-if="eventsOf(row).includes('评审通过')" link size="small" type="primary" @click="approveOrSign(row)">评审通过</el-button>
                <el-button v-if="eventsOf(row).includes('作废')" link size="small" type="warning" @click="store.voidSoftwareVersion(row.id)">作废</el-button>
                <el-button link size="small" type="primary" @click="openEdit(row)">编辑</el-button>
                <el-button v-if="row.status === '草稿'" link size="small" type="danger" @click="store.deleteSoftwareVersion(row.id)">删除</el-button>
              </div>
            </template>
          </el-table-column>
        </el-table>
        <div class="src-note" style="margin-top: 8px">
          软件发布流程（DEF-PRJ-SWREL）审批通过后，自动将对应软件版本状态推进为「已发布」（草稿 → 评审中 → 已发布），并写审计（VER-003）。
          仅「草稿」可删除、仅「草稿/评审中」可编辑版本号，「已发布/已作废」受控锁定（保护历史）。
        </div>

        <div class="panel-title" style="margin-top: 16px">版本三态分组（最新 / 有效 / 历史）</div>
        <el-tabs v-model="kindTab">
          <el-tab-pane label="最新版本" name="最新" />
          <el-tab-pane label="有效版本" name="有效" />
          <el-tab-pane label="历史版本" name="历史" />
        </el-tabs>
        <el-table :data="byKind(kindTab)" size="small">
          <el-table-column prop="code" label="SCI" width="96" />
          <el-table-column prop="version" label="版本" width="84" />
          <el-table-column label="产品" min-width="130"><template #default="{ row }">{{ productNameOf(row.productId) }}</template></el-table-column>
          <el-table-column label="状态" width="84"><template #default="{ row }"><span class="tag" :class="row.status === '已发布' ? 'ok' : row.status === '已作废' ? 'fail' : ''">{{ row.status }}</span></template></el-table-column>
          <el-table-column label="发布日期" width="150"><template #default="{ row }">{{ formatDate(row.releaseDate) }}</template></el-table-column>
        </el-table>
      </div>

      <div class="panel">
        <div class="panel-title">刷写记录（近 5 条）</div>
        <el-table :data="flashRecords" size="small">
          <el-table-column prop="time" label="时间" width="120" />
          <el-table-column prop="sn" label="序列号" width="100" />
          <el-table-column prop="version" label="刷写版本" width="88" />
          <el-table-column label="结果" width="70"><template #default="{ row }"><span class="tag" :class="row.ok ? 'ok' : 'fail'">{{ row.ok ? '成功' : '失败' }}</span></template></el-table-column>
        </el-table>
      </div>
    </div>

    <el-dialog v-model="showForm" :title="editingId ? '编辑软件版本' : '发布新版本'" width="480px">
      <el-form label-width="96px" size="small">
        <el-form-item label="产品 PRD" required>
          <el-select v-model="form.productId" placeholder="选择产品（类别/产品线/种类/产品）" style="width: 100%">
            <el-option v-for="p in productOptions" :key="p.id" :value="p.id" :label="p.label" />
          </el-select>
        </el-form-item>
        <el-form-item label="SCI code" required>
          <el-input v-model="form.code" placeholder="如：SCI-1000" />
        </el-form-item>
        <el-form-item label="版本号" required>
          <el-input v-model="form.version" :disabled="versionLocked" placeholder="如：V2.3.1" />
          <div v-if="versionLocked" class="src-note">已发布/已作废版本号受控锁定，不可修改。</div>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button size="small" @click="showForm = false">取消</el-button>
        <el-button size="small" type="primary" @click="submitForm">保存</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="showSignoff" title="发布双签（VER-009：研发 + 质量）" width="420px">
      <el-form label-width="96px" size="small">
        <el-form-item label="研发签署人" required><el-input v-model="signoffForm.rnd" placeholder="研发签署人姓名" /></el-form-item>
        <el-form-item label="质量签署人" required><el-input v-model="signoffForm.quality" placeholder="质量签署人姓名" /></el-form-item>
      </el-form>
      <template #footer>
        <el-button size="small" @click="showSignoff = false">取消</el-button>
        <el-button size="small" type="primary" @click="submitSignoff">签署并发布</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import PageHeader from '@/components/PageHeader.vue'
import KpiCard from '@/components/KpiCard.vue'
import { useAppStore } from '@/store/app'
import { useI18n } from '@/infra/i18nPlugin'
import { shortHash, hashOf } from '@/domain/hash'
import { sciCompleteness, releaseSignoffComplete, flashingAllowed } from '@/domain/softwareVersion'
import { SOFTWARE_VERSION_TRANSITIONS, type SoftwareVersion } from '@/domain/stateMachine'
import type { VersionKind } from '@/domain/softwareVersionLifecycle'
import type { Product } from '@/domain/types'

const store = useAppStore()
const { te } = useI18n()

// SCI 台账从 seed 驱动，并叠加机制层判据（VER-001/008/009）
const sci = computed(() =>
  store.data.softwareVersions.scis.map((s) => {
    const check = sciCompleteness(s)
    return {
      ...s,
      version: s.code === 'SCI-1000' ? 'V2.3.1' : s.code === 'SCI-1001' ? 'V1.0.4' : 'V3.0.0',
      hash: shortHash(hashOf({ name: s.name, v: s.code, nonce: s.id.length })),
      signed: s.securityReqIds.length > 0,
      baseline: 'BL-SW-03',
      complete: check.complete,
      missing: check.missing
    }
  })
)
const latestVersion = computed(() => sci.value.find((s) => s.code === 'SCI-1000')?.version || '—')

// 软件版本对象（VER-003 状态机：草稿/评审中/已发布/已作废）
const versionObjs = computed(() => store.softwareVersionObjs)

// VER-009 发布双签（研发 + 质量）判据
const signoff = computed(() => releaseSignoffComplete(store.data.softwareVersions.signoff))
// VER-008 兼容与回滚：无兼容记录/缺回滚方案刷写被拒
const compatCheck = computed(() => flashingAllowed(store.data.softwareVersions.compat[0]))

const flashRecords = ref([
  { time: '2026-10-26 14:32', sn: 'VIN-08821', version: 'V2.3.1', ok: true },
  { time: '2026-10-26 14:31', sn: 'VIN-08820', version: 'V2.3.1', ok: true },
  { time: '2026-10-26 14:30', sn: 'VIN-08819', version: 'V2.3.0', ok: false },
  { time: '2026-10-26 14:28', sn: 'VIN-08818', version: 'V2.3.0', ok: true },
  { time: '2026-10-26 14:27', sn: 'VIN-08817', version: 'V2.3.0', ok: true }
])

// —— 三态归类 ——
function kindOf(id: string): VersionKind | '未发布' {
  return store.softwareVersionKinds.get(id) ?? '未发布'
}
function kindClass(kind: string) {
  if (kind === '最新') return 'l2'
  if (kind === '有效') return 'ok'
  if (kind === '历史') return 'fail'
  return 'cond'
}
const kindTab = ref<'最新' | '有效' | '历史'>('最新')
function byKind(kind: '最新' | '有效' | '历史') {
  return versionObjs.value.filter((v) => kindOf(v.id) === kind)
}

// —— 产品路径 ——
function productPathLabel(p: Product): string {
  const kind = store.productKinds.find((k) => k.id === p.kindId)
  const line = store.productLines.find((l) => l.id === kind?.lineId)
  const cat = store.productCategories.find((c) => c.id === line?.categoryId)
  const productName = p.model ? `${p.name}（${p.model}）` : p.name
  return [cat?.name, line?.name, kind?.name, productName, p.code].filter(Boolean).join(' / ')
}
const productOptions = computed(() => store.products.map((p) => ({ id: p.id, label: productPathLabel(p) })))
function productNameOf(productId: string): string {
  const p = store.products.find((x) => x.id === productId)
  if (!p) return productId || '—'
  const base = p.code ? `${p.name}（${p.code}）` : p.name
  return p.model ? `${base} 型号 ${p.model}` : base
}
function formatDate(iso?: string): string {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '—'
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

// —— 动作可见性（按 VER-003 from 状态，忽略 guard 以便先双签再评审通过）——
function eventsOf(row: SoftwareVersion): string[] {
  return SOFTWARE_VERSION_TRANSITIONS.filter((t) => t.from.includes(row.status)).map((t) => t.event)
}

// —— 新增 / 编辑弹窗 ——
const showForm = ref(false)
const editingId = ref<string | null>(null)
const form = reactive({ productId: '', code: '', version: '' })
const editingObj = computed(() => versionObjs.value.find((v) => v.id === editingId.value))
const versionLocked = computed(() => !!editingObj.value && (editingObj.value.status === '已发布' || editingObj.value.status === '已作废'))

function openCreate() {
  editingId.value = null
  form.productId = ''
  form.code = ''
  form.version = ''
  showForm.value = true
}
function openEdit(row: SoftwareVersion) {
  editingId.value = row.id
  form.productId = row.productId
  form.code = row.code
  form.version = row.version
  showForm.value = true
}
function submitForm() {
  if (editingId.value) {
    if (store.updateSoftwareVersion(editingId.value, { productId: form.productId, code: form.code, version: form.version })) showForm.value = false
  } else {
    if (store.createSoftwareVersion({ productId: form.productId, code: form.code, version: form.version })) showForm.value = false
  }
}

// —— 发布双签 ——
const showSignoff = ref(false)
const signoffTarget = ref<SoftwareVersion | null>(null)
const signoffForm = reactive({ rnd: '', quality: '' })
function openSignoff(row: SoftwareVersion) {
  signoffTarget.value = row
  signoffForm.rnd = ''
  signoffForm.quality = ''
  showSignoff.value = true
}
function submitSignoff() {
  const t = signoffTarget.value
  if (!t) return
  const ok = store.setSoftwareVersionSignoff(t.id, signoffForm.rnd, signoffForm.quality)
  if (ok) {
    showSignoff.value = false
    store.approveSoftwareVersion(t.id)
  }
}
function approveOrSign(row: SoftwareVersion) {
  if (row.signoffComplete) store.approveSoftwareVersion(row.id)
  else openSignoff(row)
}
</script>

<style scoped>
.row-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 2px;
}
</style>
