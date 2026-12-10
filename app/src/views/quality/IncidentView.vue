<template>
  <div>
    <PageHeader title="重大质量事故" desc="重大质量事故应急上报闭环（仅重大一级，不分级）：事故报告 → 应急响应 → 调查与根因（复用 8D 八步 D1~D8）→ 纠正预防 → 审批放行 → 已关闭" />

    <!-- 顶部 KPI：总数 / 六态计数 -->
    <div class="grid grid-7" style="margin-bottom: 12px">
      <KpiCard label="事故总数" :value="kpis.total" unit="个" />
      <KpiCard label="事故报告" :value="kpis.byStatus['事故报告']" unit="个" />
      <KpiCard label="应急响应" :value="kpis.byStatus['应急响应']" unit="个" :zone="kpis.byStatus['应急响应'] ? 'warn' : ''" />
      <KpiCard label="调查与根因" :value="kpis.byStatus['调查与根因']" unit="个" :zone="kpis.byStatus['调查与根因'] ? 'warn' : ''" />
      <KpiCard label="纠正预防" :value="kpis.byStatus['纠正预防']" unit="个" :zone="kpis.byStatus['纠正预防'] ? 'warn' : ''" />
      <KpiCard label="审批中" :value="kpis.byStatus['审批中']" unit="个" :zone="kpis.byStatus['审批中'] ? 'cond' : ''" />
      <KpiCard label="已关闭" :value="kpis.byStatus['已关闭']" unit="个" :zone="kpis.byStatus['已关闭'] ? 'ok' : ''" />
    </div>

    <div class="panel">
      <div class="panel-title between">
        <span>重大质量事故台账</span>
        <el-button type="primary" size="small" @click="openCreate">新建事故</el-button>
      </div>
      <div v-if="!rows.length" class="note">
        尚无重大质量事故。点击「新建事故」登记事故报告（标题 / 描述 / 发生时间 / 地点 / 报告人），随后按 事故报告 → 应急响应 → 调查与根因 → 纠正预防 → 审批放行 闭环推进。
      </div>
      <el-table v-else :data="rows" size="small" row-key="id">
        <el-table-column prop="code" label="编号" width="96" />
        <el-table-column prop="title" label="标题" min-width="180" show-overflow-tooltip />
        <el-table-column label="发生时间" width="108">
          <template #default="{ row }"><span :class="row.occurredAt ? '' : 'muted'">{{ row.occurredAt || '—' }}</span></template>
        </el-table-column>
        <el-table-column label="地点" min-width="110" show-overflow-tooltip>
          <template #default="{ row }"><span :class="row.location ? '' : 'muted'">{{ row.location || '—' }}</span></template>
        </el-table-column>
        <el-table-column label="报告人" width="92">
          <template #default="{ row }"><span :class="row.reporter ? '' : 'muted'">{{ row.reporter || '—' }}</span></template>
        </el-table-column>
        <el-table-column label="8D 进度" width="86">
          <template #default="{ row }"><span class="tag" :class="row.completed8DSteps.length === 8 ? 'ok' : 'cond'">{{ row.completed8DSteps.length }}/8</span></template>
        </el-table-column>
        <el-table-column label="状态" width="96">
          <template #default="{ row }"><span class="tag" :class="statusTagClass(row.status)">{{ row.status }}</span></template>
        </el-table-column>
        <el-table-column label="操作" min-width="240">
          <template #default="{ row }">
            <template v-if="isPreApproval(row)">
              <el-button link size="small" type="primary" @click="openEdit(row)">编辑</el-button>
              <el-button v-if="advanceLabel(row)" link size="small" type="success" @click="advance(row)">推进至{{ advanceLabel(row) }}</el-button>
              <el-button v-if="row.status === '纠正预防'" link size="small" type="success" @click="submit(row)">提交审批</el-button>
              <el-button v-if="row.status === '事故报告'" link size="small" type="danger" @click="remove(row)">删除</el-button>
            </template>
            <template v-else-if="row.status === '审批中'">
              <el-button link size="small" @click="openEdit(row)">详情</el-button>
              <el-button link size="small" type="success" @click="approve(row)">批准</el-button>
              <el-button link size="small" type="danger" @click="reject(row)">驳回</el-button>
            </template>
            <template v-else>
              <el-button link size="small" @click="openEdit(row)">详情</el-button>
            </template>
          </template>
        </el-table-column>
      </el-table>
    </div>

    <!-- 新建 / 编辑 / 详情共用对话框 -->
    <el-dialog v-model="dialogVisible" :title="dialogTitle" width="820px" :close-on-click-modal="false" append-to-body>
      <el-form label-width="92px" size="small">
        <el-row :gutter="12">
          <el-col :span="12">
            <el-form-item label="事故标题" required>
              <el-input v-model="form.title" :disabled="readonly" placeholder="如：组合开关总成批量短路烧蚀" />
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="关联项目">
              <el-select v-model="form.projectId" filterable allow-create default-first-option style="width: 100%" placeholder="选择或输入项目编号" :disabled="readonly">
                <el-option v-for="p in store.data.projects" :key="p.id" :label="`${p.name}（${p.code}）`" :value="p.id" />
              </el-select>
            </el-form-item>
          </el-col>
        </el-row>
        <el-row :gutter="12">
          <el-col :span="12">
            <el-form-item label="发生时间" required>
              <el-date-picker v-model="form.occurredAt" type="date" value-format="YYYY-MM-DD" placeholder="选择发生日期" style="width: 100%" :disabled="readonly" />
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="报告人" required>
              <el-input v-model="form.reporter" placeholder="报告人姓名" :disabled="readonly" />
            </el-form-item>
          </el-col>
        </el-row>
        <el-row :gutter="12">
          <el-col :span="12">
            <el-form-item label="发生地点">
              <el-input v-model="form.location" placeholder="如：SMT 车间 2 号线" :disabled="readonly" />
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="产品线">
              <el-input v-model="form.productLine" placeholder="产品线（可选）" :disabled="readonly" />
            </el-form-item>
          </el-col>
        </el-row>
        <el-row :gutter="12">
          <el-col :span="12">
            <el-form-item label="平台">
              <el-input v-model="form.platform" placeholder="平台（可选）" :disabled="readonly" />
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="重大性说明">
              <el-input v-model="form.severityNote" placeholder="重大性说明（可选）" :disabled="readonly" />
            </el-form-item>
          </el-col>
        </el-row>
        <el-form-item label="事故描述" required>
          <el-input v-model="form.description" type="textarea" :rows="2" placeholder="事故经过与影响" :disabled="readonly" />
        </el-form-item>

        <el-divider content-position="left">应急响应与 8D 根因（复用 D1~D8）</el-divider>
        <el-form-item label="应急响应">
          <el-input v-model="form.emergencyAction" type="textarea" :rows="2" placeholder="临时遏制 / 应急响应措施" :disabled="readonly" />
        </el-form-item>
        <el-form-item label="8D 八步">
          <el-checkbox-group v-model="form.completed8DSteps" :disabled="readonly">
            <el-checkbox v-for="s in EIGHT_D_STEPS" :key="s" :label="s">{{ s }}</el-checkbox>
          </el-checkbox-group>
        </el-form-item>
        <el-row :gutter="12">
          <el-col :span="16">
            <el-form-item label="根因">
              <el-input v-model="form.rootCause" type="textarea" :rows="2" placeholder="D4 根本原因（须验证方可关闭）" :disabled="readonly" />
            </el-form-item>
          </el-col>
          <el-col :span="8">
            <el-form-item label="根因验证">
              <el-switch v-model="form.rootCauseVerified" :disabled="readonly" active-text="已验证" inactive-text="未验证" />
            </el-form-item>
          </el-col>
        </el-row>
        <el-form-item label="纠正措施">
          <el-input v-model="form.correctiveAction" type="textarea" :rows="2" placeholder="D5/D6 纠正措施" :disabled="readonly" />
        </el-form-item>
        <el-form-item label="预防措施">
          <el-input v-model="form.preventiveAction" type="textarea" :rows="2" placeholder="D7 预防再发生措施" :disabled="readonly" />
        </el-form-item>
        <el-form-item label="验证人">
          <el-input v-model="form.verifiedBy" placeholder="D8 关闭前验证人" :disabled="readonly" />
        </el-form-item>
      </el-form>

      <template #footer>
        <el-button @click="dialogVisible = false">{{ readonly ? '关闭' : '取消' }}</el-button>
        <el-button v-if="!readonly" type="primary" @click="save">保存</el-button>
        <el-button v-if="!readonly && form.status === '纠正预防'" type="success" @click="submitFromDialog">提交审批</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import PageHeader from '@/components/PageHeader.vue'
import KpiCard from '@/components/KpiCard.vue'
import { useAppStore } from '@/store/app'
import { EIGHT_D_STEPS, type EightDStep } from '@/domain/defect'
import {
  PRE_APPROVAL_INCIDENT_STATUSES,
  incidentKpis,
  type QualityIncident,
  type IncidentStatus
} from '@/domain/incident'

const store = useAppStore()

const rows = computed(() => store.projectIncidents)
const kpis = computed(() => incidentKpis(rows.value))

const dialogVisible = ref(false)
const editingId = ref<string | null>(null)
const readonly = computed(() => {
  if (!editingId.value) return false
  const row = rows.value.find((i) => i.id === editingId.value)
  return !row || row.status === '审批中' || row.status === '已关闭'
})
const dialogTitle = computed(() => {
  if (!editingId.value) return '新建重大质量事故'
  return readonly.value ? '重大质量事故详情' : '编辑重大质量事故'
})

interface IncidentForm {
  projectId: string
  title: string
  description: string
  occurredAt: string
  location: string
  reporter: string
  productLine: string
  platform: string
  severityNote: string
  emergencyAction: string
  completed8DSteps: EightDStep[]
  rootCause: string
  rootCauseVerified: boolean
  correctiveAction: string
  preventiveAction: string
  verifiedBy: string
  status: IncidentStatus
}

const form = reactive<IncidentForm>({
  projectId: '',
  title: '',
  description: '',
  occurredAt: '',
  location: '',
  reporter: '',
  productLine: '',
  platform: '',
  severityNote: '',
  emergencyAction: '',
  completed8DSteps: [],
  rootCause: '',
  rootCauseVerified: false,
  correctiveAction: '',
  preventiveAction: '',
  verifiedBy: '',
  status: '事故报告'
})

function isPreApproval(row: QualityIncident): boolean {
  return (PRE_APPROVAL_INCIDENT_STATUSES as IncidentStatus[]).includes(row.status)
}

function advanceLabel(row: QualityIncident): string {
  const idx = PRE_APPROVAL_INCIDENT_STATUSES.indexOf(row.status)
  if (idx < 0 || idx >= PRE_APPROVAL_INCIDENT_STATUSES.length - 1) return ''
  return PRE_APPROVAL_INCIDENT_STATUSES[idx + 1]
}

function statusTagClass(s: IncidentStatus): string {
  if (s === '已关闭') return 'ok'
  if (s === '审批中') return 'cond'
  if (s === '事故报告') return 'cond'
  return 'warn'
}

function openCreate() {
  editingId.value = null
  form.projectId = store.projectId || ''
  form.title = ''
  form.description = ''
  form.occurredAt = ''
  form.location = ''
  form.reporter = ''
  form.productLine = ''
  form.platform = ''
  form.severityNote = ''
  form.emergencyAction = ''
  form.completed8DSteps = []
  form.rootCause = ''
  form.rootCauseVerified = false
  form.correctiveAction = ''
  form.preventiveAction = ''
  form.verifiedBy = ''
  form.status = '事故报告'
  dialogVisible.value = true
}

function openEdit(row: QualityIncident) {
  editingId.value = row.id
  form.projectId = row.projectId
  form.title = row.title
  form.description = row.description
  form.occurredAt = row.occurredAt
  form.location = row.location
  form.reporter = row.reporter
  form.productLine = row.productLine ?? ''
  form.platform = row.platform ?? ''
  form.severityNote = row.severityNote ?? ''
  form.emergencyAction = row.emergencyAction ?? ''
  form.completed8DSteps = [...(row.completed8DSteps ?? [])]
  form.rootCause = row.rootCause ?? ''
  form.rootCauseVerified = !!row.rootCauseVerified
  form.correctiveAction = row.correctiveAction ?? ''
  form.preventiveAction = row.preventiveAction ?? ''
  form.verifiedBy = row.verifiedBy ?? ''
  form.status = row.status
  dialogVisible.value = true
}

/** 落盘；返回落盘后的事故实体，失败返回 null */
function persistForm(): QualityIncident | null {
  const payload = {
    projectId: form.projectId,
    title: form.title,
    description: form.description,
    occurredAt: form.occurredAt,
    location: form.location,
    reporter: form.reporter,
    productLine: form.productLine,
    platform: form.platform,
    severityNote: form.severityNote,
    emergencyAction: form.emergencyAction,
    completed8DSteps: form.completed8DSteps,
    rootCause: form.rootCause,
    rootCauseVerified: form.rootCauseVerified,
    correctiveAction: form.correctiveAction,
    preventiveAction: form.preventiveAction,
    verifiedBy: form.verifiedBy
  }
  if (editingId.value) {
    if (!store.updateIncident(editingId.value, payload)) return null
    return rows.value.find((i) => i.id === editingId.value) ?? null
  }
  return store.addIncident(payload)
}

function save() {
  if (persistForm()) {
    dialogVisible.value = false
    editingId.value = null
  }
}

function submitFromDialog() {
  const saved = persistForm()
  if (!saved) return
  if (store.submitIncidentForApproval(saved)) {
    dialogVisible.value = false
    editingId.value = null
  }
}

function advance(row: QualityIncident) {
  store.advanceIncident(row.id)
}

function submit(row: QualityIncident) {
  store.submitIncidentForApproval(row)
}

function approve(row: QualityIncident) {
  if (!row.flowInstanceId) {
    store.notify('error', '该事故没有关联的审批流程实例，无法批准')
    return
  }
  store.approveFlow(row.flowInstanceId)
}

function reject(row: QualityIncident) {
  if (!row.flowInstanceId) {
    store.notify('error', '该事故没有关联的审批流程实例，无法驳回')
    return
  }
  store.rejectFlow(row.flowInstanceId)
}

function remove(row: QualityIncident) {
  store.removeIncident(row.id)
}
</script>

<style scoped>
.grid-7 { display: grid; grid-template-columns: repeat(7, 1fr); gap: 12px; }
.tag { display: inline-flex; align-items: center; gap: 5px; }
.tag.ok { color: #7ee2a8; border-color: #1f5c35; background: #10241a; }
.tag.warn { color: #ffd79a; border-color: #5b3c14; background: #2a1f10; }
.tag.cond { color: #9ecbff; border-color: #274a75; background: #122033; }
.muted { color: var(--text-3); }
.note { padding: 10px 12px; border: 1px solid #5b3c14; background: #2a1f10; color: #ffd79a; border-radius: 6px; font-size: 12px; line-height: 1.6; }
</style>
