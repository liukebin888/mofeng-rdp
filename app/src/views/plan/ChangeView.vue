<template>
  <div>
    <PageHeader title="计划变更" desc="针对开发计划发起的标准化变更申请：变更原因、影响范围、拟变更内容、升版目标；审批通过后开发计划自动升版（A1→A2→…）并存档">
      <template #actions>
        <el-button type="primary" size="small" @click="openCreate">新增变更申请</el-button>
      </template>
    </PageHeader>

    <!-- 顶部 KPI -->
    <div class="grid grid-4" style="margin-bottom: 12px">
      <KpiCard label="变更申请" :value="kpis.total" unit="项" />
      <KpiCard label="审批中" :value="kpis.pending" unit="项" :zone="kpis.pending ? 'warn' : ''" />
      <KpiCard label="已批准" :value="kpis.approved" unit="项" zone="ok" />
      <KpiCard label="草稿" :value="kpis.draft" unit="项" :zone="kpis.draft ? 'cond' : ''" />
    </div>

    <div class="panel">
      <div class="panel-title">计划变更申请单台账</div>
      <div v-if="!store.planChanges.length" class="note">
        尚无计划变更申请。点击「新增变更申请」选择关联开发计划后，填写变更原因、影响范围与拟变更内容，提交审批通过后该开发计划将自动升版。
      </div>
      <el-table v-else :data="store.planChanges" size="small" row-key="id">
        <el-table-column prop="code" label="变更编号" width="130" />
        <el-table-column prop="subPlanName" label="开发计划" min-width="160" show-overflow-tooltip />
        <el-table-column label="变更类型" width="110">
          <template #default="{ row }"><span class="tag">{{ row.changeType }}</span></template>
        </el-table-column>
        <el-table-column label="版本" width="110">
          <template #default="{ row }">
            <span class="num">{{ row.fromVersion }}</span>
            <span class="muted"> → </span>
            <span class="num">{{ row.toVersion }}</span>
          </template>
        </el-table-column>
        <el-table-column prop="reason" label="变更原因" min-width="180" show-overflow-tooltip />
        <el-table-column label="状态" width="84">
          <template #default="{ row }"><span class="tag" :class="statusTagClass(row.status)">{{ row.status }}</span></template>
        </el-table-column>
        <el-table-column label="操作" width="170">
          <template #default="{ row }">
            <el-button v-if="row.status === '草稿' || row.status === '已驳回'" link size="small" type="primary" @click="openEdit(row)">编辑</el-button>
            <el-button v-if="row.status === '草稿' || row.status === '已驳回'" link size="small" type="primary" @click="submitForApproval(row)">提交审批</el-button>
            <el-button v-if="row.status === '草稿' || row.status === '已驳回'" link size="small" type="danger" @click="remove(row)">删除</el-button>
          </template>
        </el-table-column>
      </el-table>
      <div class="src-note" style="margin-top: 8px">
        计划变更须评估对基线计划、门禁与追溯的影响（C-46 纠偏回写）；审批通过后开发计划升版生效并生成 15 年合规归档卷。
      </div>
    </div>

    <!-- 新增/编辑变更申请对话框 -->
    <el-dialog v-model="dialogVisible" :title="dialogTitle" width="820px" :close-on-click-modal="false" append-to-body>
      <el-form label-width="100px" size="small">
        <el-form-item label="关联开发计划" required>
          <el-select v-model="form.subPlanId" filterable style="width: 100%" placeholder="选择要变更的开发计划" @change="onSubPlanChange">
            <el-option v-for="s in availableSubPlans" :key="s.id" :label="`${s.name}（${s.code} · v${s.version || 'A1'}）`" :value="s.id" />
          </el-select>
        </el-form-item>
        <el-row :gutter="12">
          <el-col :span="12">
            <el-form-item label="变更类型" required>
              <el-select v-model="form.changeType" style="width: 100%">
                <el-option v-for="t in PLAN_CHANGE_TYPES" :key="t" :label="t" :value="t" />
              </el-select>
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="升版目标">
              <el-input :model-value="versionPreview" disabled />
            </el-form-item>
          </el-col>
        </el-row>
        <el-form-item label="变更原因" required>
          <el-input v-model="form.reason" type="textarea" :rows="2" placeholder="说明为什么要变更该开发计划" />
        </el-form-item>
        <el-form-item label="影响范围">
          <el-input v-model="form.impact" type="textarea" :rows="2" placeholder="变更对进度、成本、质量、下游计划、门禁等的影响" />
        </el-form-item>
        <el-form-item label="拟变更内容" required>
          <el-input v-model="form.content" type="textarea" :rows="3" placeholder="具体变更内容：如调整某节点时间、增删节点、更换负责人、调整里程碑等" />
        </el-form-item>
      </el-form>

      <template #footer>
        <el-button @click="dialogVisible = false">取消</el-button>
        <el-button type="primary" @click="save">保存草稿</el-button>
        <el-button type="primary" @click="saveAndSubmit">保存并提交审批</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import PageHeader from '@/components/PageHeader.vue'
import KpiCard from '@/components/KpiCard.vue'
import { useAppStore } from '@/store/app'
import { PLAN_CHANGE_TYPES, targetVersionOf, type PlanChangeRequest, type PlanChangeType, type PlanChangeStatus } from '@/domain/planChange'
import type { SubPlan } from '@/domain/subPlan'

const store = useAppStore()

const kpis = computed(() => store.planChangeKpis(store.planChanges))

// 可选的开发计划：排除已批准的变更对象仍在审批中的重复变更？不排除，允许对同一计划多次发起变更（版本递进）
const availableSubPlans = computed<SubPlan[]>(() => store.subPlans)

const dialogVisible = ref(false)
const editingId = ref<string | null>(null)
const dialogTitle = computed(() => (editingId.value ? '编辑变更申请' : '新增变更申请'))

interface PlanChangeForm {
  subPlanId: string
  subPlanName: string
  subPlanType: SubPlan['type']
  changeType: PlanChangeType
  reason: string
  impact: string
  content: string
}

const form = reactive<PlanChangeForm>({
  subPlanId: '',
  subPlanName: '',
  subPlanType: '结构开发计划',
  changeType: '时间调整',
  reason: '',
  impact: '',
  content: ''
})

// 当前选中开发计划的版本（升版起点）
const currentSubPlan = computed(() => store.subPlans.find((s) => s.id === form.subPlanId))
const versionPreview = computed(() => {
  const from = currentSubPlan.value?.version || 'A1'
  return `${from} → ${targetVersionOf(from)}`
})

function onSubPlanChange(id: string) {
  const sp = store.subPlans.find((s) => s.id === id)
  if (!sp) return
  form.subPlanName = sp.name
  form.subPlanType = sp.type
}

function openCreate() {
  editingId.value = null
  form.subPlanId = ''
  form.subPlanName = ''
  form.subPlanType = '结构开发计划'
  form.changeType = '时间调整'
  form.reason = ''
  form.impact = ''
  form.content = ''
  dialogVisible.value = true
}

function openEdit(row: PlanChangeRequest) {
  editingId.value = row.id
  form.subPlanId = row.subPlanId
  form.subPlanName = row.subPlanName
  form.subPlanType = row.subPlanType
  form.changeType = row.changeType
  form.reason = row.reason
  form.impact = row.impact
  form.content = row.content
  dialogVisible.value = true
}

function statusTagClass(s: PlanChangeStatus): string {
  if (s === '已批准') return 'ok'
  if (s === '审批中') return 'warn'
  if (s === '草稿') return 'cond'
  if (s === '已驳回') return 'danger'
  return ''
}

function buildPayload() {
  const sp = currentSubPlan.value
  return {
    projectId: sp?.projectId || store.projectId || '',
    projectName: sp?.projectName || '',
    subPlanId: form.subPlanId,
    subPlanName: form.subPlanName || sp?.name || '',
    subPlanType: form.subPlanType || sp?.type || '结构开发计划',
    changeType: form.changeType,
    reason: form.reason,
    impact: form.impact,
    content: form.content,
    fromVersion: sp?.version || 'A1'
  }
}

function persist(): PlanChangeRequest | null {
  const payload = buildPayload()
  if (editingId.value) {
    if (!store.updatePlanChange(editingId.value, payload)) return null
    return store.planChanges.find((r) => r.id === editingId.value) ?? null
  }
  return store.createPlanChange(payload)
}

function save() {
  if (persist()) {
    dialogVisible.value = false
    editingId.value = null
  }
}

function saveAndSubmit() {
  const saved = persist()
  if (!saved) return
  if (store.submitPlanChangeForApproval(saved)) {
    dialogVisible.value = false
    editingId.value = null
  }
}

function submitForApproval(row: PlanChangeRequest) {
  store.submitPlanChangeForApproval(row)
}

function remove(row: PlanChangeRequest) {
  store.deletePlanChange(row.id)
}
</script>

<style scoped>
.grid-4 { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; }
.tag { display: inline-flex; align-items: center; gap: 5px; }
.tag.warn { color: #ffd79a; border-color: #5b3c14; background: #2a1f10; }
.tag.danger { color: #ffb4b4; border-color: #5b2020; background: #2a1114; }
.tag.ok { color: #86efac; border-color: #14532d; background: #0d2a1a; }
.tag.cond { color: #93c5fd; border-color: #1d3a5f; background: #101c30; }
.num { font-weight: 600; }
.muted { color: var(--text-3); }
.note { padding: 10px 12px; border: 1px solid #5b3c14; background: #2a1f10; color: #ffd79a; border-radius: 6px; font-size: 12px; line-height: 1.6; }
.src-note { font-size: 12px; color: var(--text-3); line-height: 1.6; }
</style>
