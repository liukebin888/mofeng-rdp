<template>
  <div>
    <PageHeader title="开发计划" desc="六大开发计划（结构/电子/过程/模具/测试验证/外购外协件）+ 节点骨架模板：新建开发计划自动加载节点骨架，用户仅填时间/负责人，挂项目并关联项目主计划">
      <template #actions>
        <el-button type="primary" size="small" @click="openCreate">新增开发计划</el-button>
      </template>
    </PageHeader>

    <!-- 顶部 KPI：总数 / 已生效 / 审批中 / 草稿 / 类型覆盖 -->
    <div class="grid grid-5" style="margin-bottom: 12px">
      <KpiCard label="开发计划总数" :value="kpis.total" unit="个" />
      <KpiCard label="已生效" :value="kpis.published" unit="个" :zone="kpis.published ? 'ok' : ''" />
      <KpiCard label="审批中" :value="kpis.pending" unit="个" :zone="kpis.pending ? 'warn' : ''" />
      <KpiCard label="草稿" :value="kpis.draft" unit="个" :zone="kpis.draft ? 'cond' : ''" />
      <KpiCard label="类型覆盖" :value="`${coveredTypes}/6`" sub="6 类开发计划" :zone="coveredTypes === 6 ? 'ok' : ''" />
    </div>

    <!-- 按类型计数 -->
    <div class="panel" style="margin-bottom: 12px">
      <div class="panel-title">按类型分布</div>
      <div class="type-strip">
        <span v-for="m in typeMeta" :key="m.type" class="type-chip">
          <i class="dot" :style="{ background: m.hue }" />
          <span>{{ m.type }}</span>
          <b>{{ kpis.byType[m.type] ?? 0 }}</b>
        </span>
      </div>
    </div>

    <div class="panel">
      <div class="panel-title">开发计划列表</div>
      <div v-if="!store.subPlans.length" class="note">
        尚无开发计划。点击「新增开发计划」选择类型后，系统将自动加载该类型的节点骨架模板，您只需填写时间与负责人。
      </div>
      <el-table v-else :data="store.subPlans" size="small" row-key="id">
        <el-table-column type="expand">
          <template #default="{ row }">
            <div class="expand">
              <div class="expand-title">节点列表（{{ row.nodes.length }} 个节点 · 含 {{ countAnchors(row) }} 个主计划锚点）</div>
              <el-table :data="row.nodes" size="small">
                <el-table-column label="类型" width="90">
                  <template #default="{ row: n }">
                    <span v-if="nodeKind(n, row.type) === 'anchor'" class="tag anchor-tag">🔒 锚点</span>
                    <span v-else-if="nodeKind(n, row.type) === 'skeleton'" class="muted">骨架</span>
                    <span v-else class="tag info">自定义</span>
                  </template>
                </el-table-column>
                <el-table-column prop="code" label="编码" width="130" />
                <el-table-column prop="name" label="节点" min-width="200" show-overflow-tooltip />
                <el-table-column label="计划日期" width="120">
                  <template #default="{ row: n }"><span :class="n.date ? '' : 'muted'">{{ n.date || '未填' }}</span></template>
                </el-table-column>
                <el-table-column label="负责人" width="110">
                  <template #default="{ row: n }"><span :class="n.ownerName ? '' : 'muted'">{{ n.ownerName || '未填' }}</span></template>
                </el-table-column>
                <el-table-column prop="ownerRole" label="责任角色" width="110" />
                <el-table-column label="里程碑" width="90">
                  <template #default="{ row: n }">
                    <span v-if="n.milestone" class="tag ok">里程碑</span>
                    <span v-else class="muted">—</span>
                  </template>
                </el-table-column>
              </el-table>
            </div>
          </template>
        </el-table-column>
        <el-table-column prop="code" label="编号" width="140" />
        <el-table-column prop="name" label="名称" min-width="170" show-overflow-tooltip />
        <el-table-column label="类型" width="150">
          <template #default="{ row }">
            <span class="tag"><i class="dot" :style="{ background: typeHue(row.type) }" />{{ row.type }}</span>
          </template>
        </el-table-column>
        <el-table-column label="关联项目" min-width="150" show-overflow-tooltip>
          <template #default="{ row }"><span>{{ row.projectName || row.projectId || '—' }}</span></template>
        </el-table-column>
        <el-table-column label="负责人" width="100">
          <template #default="{ row }"><span :class="row.ownerName ? '' : 'muted'">{{ row.ownerName || row.ownerRole || '—' }}</span></template>
        </el-table-column>
        <el-table-column label="状态" width="84">
          <template #default="{ row }"><span class="tag" :class="statusTagClass(row.status)">{{ row.status }}</span></template>
        </el-table-column>
        <el-table-column label="节点数" width="80" align="center">
          <template #default="{ row }"><span class="num">{{ row.nodes.length }}</span></template>
        </el-table-column>
        <el-table-column label="操作" width="120">
          <template #default="{ row }">
            <el-button link size="small" type="primary" @click="openEdit(row)">编辑</el-button>
            <el-button v-if="row.status === '草稿' || row.status === '已驳回'" link size="small" type="danger" @click="remove(row)">删除</el-button>
          </template>
        </el-table-column>
      </el-table>
    </div>

    <!-- 新增/编辑开发计划共用对话框 -->
    <el-dialog v-model="dialogVisible" :title="dialogTitle" width="860px" :close-on-click-modal="false" append-to-body>
      <el-form label-width="96px" size="small">
        <el-row :gutter="12">
          <el-col :span="12">
            <el-form-item label="开发计划类型" required>
              <el-select v-model="form.type" style="width: 100%" @change="onTypeChange">
                <el-option v-for="t in SUB_PLAN_TYPES" :key="t" :label="t" :value="t" />
              </el-select>
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="关联项目" required>
              <el-select v-model="form.projectId" filterable allow-create default-first-option style="width: 100%" placeholder="选择或输入项目编号">
                <el-option v-for="p in store.data.projects" :key="p.id" :label="`${p.name}（${p.code}）`" :value="p.id" />
              </el-select>
            </el-form-item>
          </el-col>
        </el-row>
        <el-row :gutter="12">
          <el-col :span="12">
            <el-form-item label="开发计划名称" required>
              <el-input v-model="form.name" placeholder="如：组合开关结构开发计划" />
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="开发计划编号" required>
              <el-input v-model="form.code" placeholder="如：SUB-STR-2026-001" />
            </el-form-item>
          </el-col>
        </el-row>
        <el-row :gutter="12">
          <el-col :span="12">
            <el-form-item label="负责人">
              <el-input v-model="form.ownerName" placeholder="开发计划负责人姓名" />
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="责任角色">
              <el-input :model-value="currentMeta?.ownerRole ?? ''" disabled />
            </el-form-item>
          </el-col>
        </el-row>
      </el-form>

      <div class="node-head">
        <span>节点列表（{{ form.nodes.length }} 个 · 含 {{ anchorNodes.length }} 个主计划锚点）</span>
        <span class="node-head-actions">
          <span class="muted">锚点🔒可删；新增节点可填名称/编码/日期/负责人/角色/里程碑</span>
          <el-button link size="small" type="primary" @click="addNode">+ 新增节点</el-button>
        </span>
      </div>
      <el-table :data="form.nodes" size="small" max-height="360">
        <el-table-column label="类型" width="90">
          <template #default="{ row }">
            <span v-if="isAnchor(row)" class="tag anchor-tag">🔒 锚点</span>
            <span v-else-if="nodeKind(row) === 'skeleton'" class="muted">骨架</span>
            <span v-else class="tag info">自定义</span>
          </template>
        </el-table-column>
        <el-table-column label="编码" width="140">
          <template #default="{ row }">
            <el-input v-if="!isAnchor(row)" v-model="row.code" placeholder="如 PLT-STR-01" />
            <span v-else class="anchor-code">{{ row.code }}</span>
          </template>
        </el-table-column>
        <el-table-column label="节点" min-width="170" show-overflow-tooltip>
          <template #default="{ row }">
            <el-input v-if="!isAnchor(row)" v-model="row.name" placeholder="节点名称" />
            <span v-else class="anchor-name">{{ row.name }}</span>
          </template>
        </el-table-column>
        <el-table-column label="计划日期" width="160">
          <template #default="{ row }">
            <el-date-picker v-if="!isAnchor(row)" v-model="row.date" type="date" value-format="YYYY-MM-DD" placeholder="计划完成日" style="width: 100%" />
            <span v-else class="anchor-date">{{ row.date || '未填' }}</span>
          </template>
        </el-table-column>
        <el-table-column label="负责人" width="130">
          <template #default="{ row }">
            <el-input v-if="!isAnchor(row)" v-model="row.ownerName" placeholder="节点负责人" />
            <span v-else class="muted">{{ row.ownerName || '主计划' }}</span>
          </template>
        </el-table-column>
        <el-table-column label="责任角色" width="130">
          <template #default="{ row }">
            <el-input v-if="!isAnchor(row)" v-model="row.ownerRole" placeholder="责任角色" />
            <span v-else class="muted">{{ row.ownerRole || '—' }}</span>
          </template>
        </el-table-column>
        <el-table-column label="里程碑" width="80">
          <template #default="{ row }">
            <el-checkbox v-if="!isAnchor(row)" :model-value="row.milestone === true" @change="setMilestone(row, $event)" />
            <span v-else-if="row.milestone" class="tag ok">里程碑</span>
            <span v-else class="muted">—</span>
          </template>
        </el-table-column>
        <el-table-column label="操作" width="70">
          <template #default="{ $index }">
            <el-button link size="small" type="danger" @click="removeNode($index)">删除</el-button>
          </template>
        </el-table-column>
      </el-table>

      <template #footer>
        <el-button @click="dialogVisible = false">取消</el-button>
        <el-button v-if="isDraftLike" @click="save('草稿')">保存草稿</el-button>
        <el-button v-if="isDraftLike" type="primary" @click="submitForApproval">提交审批</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import PageHeader from '@/components/PageHeader.vue'
import KpiCard from '@/components/KpiCard.vue'
import { useAppStore } from '@/store/app'
import { SUB_PLAN_TYPES, SUB_PLAN_TYPE_META, subPlanMetaOf, createSubPlanNodes, subPlanKpis, type SubPlan, type SubPlanStatus, type SubPlanType } from '@/domain/subPlan'
import { isAnchorNode } from '@/domain/masterPlan'
import type { PlanNode } from '@/domain/fourLevelPlan'

const store = useAppStore()

const kpis = computed(() => subPlanKpis(store.subPlans))
const coveredTypes = computed(() => SUB_PLAN_TYPES.filter((t) => (kpis.value.byType[t] ?? 0) > 0).length)
const typeMeta = computed(() => SUB_PLAN_TYPE_META)

const dialogVisible = ref(false)
const editingId = ref<string | null>(null)
const dialogTitle = computed(() => (editingId.value ? '编辑开发计划' : '新增开发计划'))

interface SubPlanForm {
  type: SubPlanType
  name: string
  code: string
  projectId: string
  ownerName: string
  status: SubPlanStatus
  nodes: PlanNode[]
}

const form = reactive<SubPlanForm>({
  type: '结构开发计划',
  name: '',
  code: '',
  projectId: '',
  ownerName: '',
  status: '草稿',
  nodes: []
})

const currentMeta = computed(() => subPlanMetaOf(form.type))

// 锚点判定（复用领域引擎单一权威）
function isAnchor(n: PlanNode): boolean {
  return isAnchorNode(n)
}
// 当前表单中的锚点节点
const anchorNodes = computed(() => form.nodes.filter((n) => isAnchor(n)))
function countAnchors(row: SubPlan): number {
  return row.nodes.filter((n) => isAnchor(n)).length
}

// 节点类型辨识：锚点（MPA- 前缀）/ 骨架（该类型模板前缀）/ 自定义
function nodeKind(n: PlanNode, type: SubPlanType = form.type): 'anchor' | 'skeleton' | 'custom' {
  if (isAnchor(n)) return 'anchor'
  const meta = subPlanMetaOf(type)
  if (meta && (n.code || '').startsWith(meta.templatePrefix)) return 'skeleton'
  return 'custom'
}

// 状态 tag 配色：已批准/已发布=ok，审批中=warn，草稿=cond，已驳回=danger
function statusTagClass(s: SubPlanStatus): string {
  if (s === '已批准' || s === '已发布') return 'ok'
  if (s === '审批中') return 'warn'
  if (s === '草稿') return 'cond'
  if (s === '已驳回') return 'danger'
  return ''
}

// 仅草稿/已驳回处于「可编辑草案」态：可保存草稿 + 可提交审批；审批中只读、已生效只读
const isDraftLike = computed(() => form.status === '草稿' || form.status === '已驳回')

// 新增一行空节点（L4，可填名称/编码/日期/负责人/角色/里程碑）
function addNode() {
  form.nodes.push({
    id: `SP-N-${Date.now()}-${String(form.nodes.length + 1).padStart(2, '0')}`,
    level: 'L4',
    code: '',
    name: '',
    date: '',
    milestone: false,
    ownerName: '',
    ownerRole: currentMeta.value?.ownerRole ?? ''
  })
}

// 删除指定行节点（含锚点，用户拍板全部节点可增删）
function removeNode(index: number) {
  form.nodes.splice(index, 1)
}

// 里程碑勾选回写（el-checkbox 的 change 值转 boolean）
function setMilestone(row: PlanNode, v: boolean | string | number) {
  row.milestone = Boolean(v)
}

function openCreate() {
  editingId.value = null
  form.type = '结构开发计划'
  form.name = ''
  form.code = ''
  form.projectId = store.projectId || ''
  form.ownerName = ''
  form.status = '草稿'
  form.nodes = createSubPlanNodes(form.type)
  dialogVisible.value = true
}

function openEdit(row: SubPlan) {
  editingId.value = row.id
  form.type = row.type
  form.name = row.name
  form.code = row.code
  form.projectId = row.projectId
  form.ownerName = row.ownerName
  form.status = row.status
  form.nodes = row.nodes.map((n) => ({ ...n }))
  dialogVisible.value = true
}

function onTypeChange() {
  // 切换类型时仅重载骨架节点；若已有锚点（编辑态）则保留锚点在前、骨架在后
  const anchors = form.nodes.filter((n) => isAnchor(n))
  form.nodes = [...anchors, ...createSubPlanNodes(form.type)]
}

function typeHue(type: SubPlanType): string {
  return subPlanMetaOf(type)?.hue ?? '#94a3b8'
}

/** 落盘（草稿/已驳回回写）；返回落盘后的子计划实体（含主计划锚点注入），失败返回 null */
function persistForm(status: SubPlanStatus): SubPlan | null {
  const project = store.data.projects.find((p) => p.id === form.projectId)
  let projectName = project?.name ?? ''
  if (!project && editingId.value) {
    const original = store.subPlans.find((s) => s.id === editingId.value)
    if (original && original.projectId === form.projectId) projectName = original.projectName
  }
  const payload = {
    type: form.type,
    name: form.name,
    code: form.code,
    projectId: form.projectId,
    projectName,
    ownerName: form.ownerName,
    ownerRole: currentMeta.value?.ownerRole ?? '',
    status,
    nodes: form.nodes
  }
  if (editingId.value) {
    if (!store.updateSubPlan(editingId.value, payload)) return null
    return store.subPlans.find((s) => s.id === editingId.value) ?? null
  }
  return store.createSubPlan(payload)
}

function save(status: SubPlanStatus) {
  if (persistForm(status)) {
    dialogVisible.value = false
    editingId.value = null
  }
}

function submitForApproval() {
  const saved = persistForm('草稿')
  if (!saved) return
  if (store.submitSubPlanForApproval(saved)) {
    dialogVisible.value = false
    editingId.value = null
  }
}

function remove(row: SubPlan) {
  store.deleteSubPlan(row.id)
}
</script>

<style scoped>
.grid-4 { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; }
.grid-5 { display: grid; grid-template-columns: repeat(5, 1fr); gap: 12px; }
.type-strip { display: flex; flex-wrap: wrap; gap: 8px; }
.type-chip { display: inline-flex; align-items: center; gap: 6px; padding: 4px 10px; border: 1px solid var(--line); border-radius: 999px; font-size: 12px; color: var(--text-2); }
.type-chip b { color: var(--text-1); }
.dot { width: 8px; height: 8px; border-radius: 50%; display: inline-block; }
.tag { display: inline-flex; align-items: center; gap: 5px; }
.tag.warn { color: #ffd79a; border-color: #5b3c14; background: #2a1f10; }
.tag.danger { color: #ffb4b4; border-color: #5b2020; background: #2a1114; }
.tag.info { color: #93c5fd; border-color: #1d3a5f; background: #101c30; }
.expand { padding: 10px 12px 12px 40px; background: var(--bg-1); }
.expand-title { font-size: 12px; color: var(--text-2); margin-bottom: 8px; }
.node-head { display: flex; align-items: center; justify-content: space-between; margin: 8px 0 6px; font-size: 12.5px; color: var(--text-2); }
.node-head-actions { display: inline-flex; align-items: center; gap: 8px; }
.muted { color: var(--text-3); }
.anchor-tag { background: #7c3aed; color: #fff; padding: 1px 6px; border-radius: 4px; font-size: 11px; }
.anchor-name { color: #7c3aed; font-weight: 600; }
.anchor-date { color: #7c3aed; font-size: 12px; }
.anchor-code { color: #7c3aed; font-size: 12px; }
.num { font-weight: 600; }
.note { padding: 10px 12px; border: 1px solid #5b3c14; background: #2a1f10; color: #ffd79a; border-radius: 6px; font-size: 12px; line-height: 1.6; }
</style>
