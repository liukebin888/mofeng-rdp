<template>
  <div>
    <PageHeader title="评审管理" desc="评审管理 + 闸门进入/退出准则：新增评审（五大类：技术/风险/进度/资源/自定义），提交后走标准四步审批链（发起→审核→并行会签→批准），批准后生效并存档；闸门判据（G1~G5）原样保留" />

    <el-tabs v-model="activeTab">
      <!-- Tab1：评审管理 -->
      <el-tab-pane label="评审管理" name="review">
        <!-- 顶部 KPI：总数 / 审批中 / 已批准 / 草稿 / 类型覆盖 -->
        <div class="grid grid-5" style="margin-bottom: 12px">
          <KpiCard label="评审总数" :value="kpis.total" unit="个" />
          <KpiCard label="审批中" :value="kpis.pending" unit="个" :zone="kpis.pending ? 'warn' : ''" />
          <KpiCard label="已批准" :value="kpis.approved" unit="个" :zone="kpis.approved ? 'ok' : ''" />
          <KpiCard label="草稿" :value="kpis.draft" unit="个" :zone="kpis.draft ? 'cond' : ''" />
          <KpiCard label="类型覆盖" :value="`${coveredCategories}/5`" sub="五大评审大类" :zone="coveredCategories === 5 ? 'ok' : ''" />
        </div>

        <!-- 按大类计数 -->
        <div class="panel" style="margin-bottom: 12px">
          <div class="panel-title">按大类分布</div>
          <div class="type-strip">
            <span v-for="c in REVIEW_CATEGORIES" :key="c" class="type-chip">
              <span>{{ c }}</span>
              <b>{{ kpis.byCategory[c] ?? 0 }}</b>
            </span>
          </div>
        </div>

        <div class="panel">
          <div class="panel-title between">
            <span>评审列表</span>
            <el-button type="primary" size="small" @click="openCreate">新增评审</el-button>
          </div>
          <div v-if="!store.reviews.length" class="note">
            尚无评审。点击「新增评审」填写名称、大类、关联项目、评审人等信息后保存草稿或直接提交审批。
          </div>
          <el-table v-else :data="store.reviews" size="small" row-key="id">
            <el-table-column prop="name" label="名称" min-width="170" show-overflow-tooltip />
            <el-table-column label="大类" width="110">
              <template #default="{ row }"><span class="tag">{{ row.category }}</span></template>
            </el-table-column>
            <el-table-column label="关联项目" min-width="140" show-overflow-tooltip>
              <template #default="{ row }"><span>{{ row.projectName || row.projectId || '—' }}</span></template>
            </el-table-column>
            <el-table-column label="评审人" width="100">
              <template #default="{ row }"><span :class="row.reviewerName ? '' : 'muted'">{{ row.reviewerName || '—' }}</span></template>
            </el-table-column>
            <el-table-column label="评审组" width="110">
              <template #default="{ row }"><span :class="row.reviewGroup ? '' : 'muted'">{{ row.reviewGroup || '—' }}</span></template>
            </el-table-column>
            <el-table-column label="评审时间" width="110">
              <template #default="{ row }"><span :class="row.reviewDate ? '' : 'muted'">{{ row.reviewDate || '未定' }}</span></template>
            </el-table-column>
            <el-table-column label="结论" width="110">
              <template #default="{ row }"><span class="tag" :class="conclusionTagClass(row.conclusion)">{{ row.conclusion }}</span></template>
            </el-table-column>
            <el-table-column label="状态" width="84">
              <template #default="{ row }"><span class="tag" :class="statusTagClass(row.status)">{{ row.status }}</span></template>
            </el-table-column>
            <el-table-column label="操作" width="210">
              <template #default="{ row }">
                <template v-if="isDraftLike(row)">
                  <el-button link size="small" type="primary" @click="openEdit(row)">编辑</el-button>
                  <el-button link size="small" type="success" @click="submit(row)">提交审批</el-button>
                  <el-button link size="small" type="danger" @click="remove(row)">删除</el-button>
                </template>
                <span v-else class="muted">只读</span>
              </template>
            </el-table-column>
          </el-table>
        </div>
      </el-tab-pane>

      <!-- Tab2：闸门判据（原评审条件定义展示逻辑原样保留） -->
      <el-tab-pane label="闸门判据" name="gate">
        <div class="grid" style="grid-template-columns: 220px 1fr; align-items: start">
          <div class="panel">
            <div class="panel-title">闸门</div>
            <div v-for="t in GATE_TEMPLATES" :key="t.code" class="gitem" :class="{ on: gate === t.code }" @click="gate = t.code">
              <div class="between"><b>{{ t.code }}</b><span class="tag">{{ t.items.length }} 项</span></div>
              <div class="dim">{{ t.name }}</div>
            </div>
          </div>

          <div class="grid" style="gap: 12px">
            <div class="panel">
              <div class="panel-title">
                {{ current.code }} · {{ current.name }} 准入判据（{{ te(current.stage) }}，时限 {{ current.slaHours }} 小时）
                <span class="tag" :class="run.passed ? 'ok' : 'fail'">{{ run.passed ? '当前可放行' : `${run.missing.length} 项不满足` }}</span>
              </div>
              <el-table :data="rows" size="small">
                <el-table-column prop="code" label="条目" width="76" />
                <el-table-column prop="name" label="判据（可机器校验）" min-width="250" />
                <el-table-column label="必须" width="62"><template #default="{ row }"><span class="tag" :class="row.required ? 'cond' : ''">{{ row.required ? '必须' : '可选' }}</span></template></el-table-column>
                <el-table-column label="安全项" width="70"><template #default="{ row }"><span v-if="row.safety" class="tag fail">安全</span><span v-else class="dim">—</span></template></el-table-column>
                <el-table-column prop="cp" label="控制点" width="72" />
                <el-table-column label="实测" min-width="220" show-overflow-tooltip>
                  <template #default="{ row }"><span :style="{ color: row.ok ? 'var(--text-2)' : '#ffb4b4' }">{{ row.note }}</span></template>
                </el-table-column>
                <el-table-column label="结论" width="76">
                  <template #default="{ row }"><span class="tag" :class="row.ok ? 'ok' : 'fail'">{{ row.ok ? '满足' : '缺项' }}</span></template>
                </el-table-column>
              </el-table>
            </div>

            <div class="panel">
              <div class="panel-title">异常出口（不通过时怎么办）</div>
              <div class="grid grid-3">
                <div class="exit"><b>阻断下钻</b><span>缺项逐条可下钻至对象与责任人</span></div>
                <div class="exit"><b>整改派单</b><span>生成整改台账条目并设期限，逾期自动升级</span></div>
                <div class="exit"><b>豁免申请</b><span>非安全项可申请；安全项一律拒绝（GAT-009）</span></div>
              </div>
              <div class="src-note" style="margin-top: 10px">
                五要素缺一不得启用：输入物清单、可机器校验判据、放行人与评审人分离、时限、驳回与豁免流程（GAT-001~009）。
              </div>
            </div>
          </div>
        </div>
      </el-tab-pane>
    </el-tabs>

    <!-- 新增/编辑评审共用对话框 -->
    <el-dialog v-model="dialogVisible" :title="dialogTitle" width="760px" :close-on-click-modal="false" append-to-body>
      <el-form label-width="92px" size="small">
        <el-row :gutter="12">
          <el-col :span="12">
            <el-form-item label="评审名称" required>
              <el-input v-model="form.name" placeholder="如：组合开关电子设计评审" />
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="评审大类" required>
              <el-select v-model="form.category" style="width: 100%">
                <el-option v-for="c in REVIEW_CATEGORIES" :key="c" :label="c" :value="c" />
              </el-select>
            </el-form-item>
          </el-col>
        </el-row>
        <el-row :gutter="12">
          <el-col :span="12">
            <el-form-item label="关联项目" required>
              <el-select v-model="form.projectId" filterable allow-create default-first-option style="width: 100%" placeholder="选择或输入项目编号">
                <el-option v-for="p in store.data.projects" :key="p.id" :label="`${p.name}（${p.code}）`" :value="p.id" />
              </el-select>
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="评审时间">
              <el-date-picker v-model="form.reviewDate" type="date" value-format="YYYY-MM-DD" placeholder="选择评审日期" style="width: 100%" />
            </el-form-item>
          </el-col>
        </el-row>
        <el-row :gutter="12">
          <el-col :span="12">
            <el-form-item label="评审人" required>
              <el-input v-model="form.reviewerName" placeholder="评审人姓名" />
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="评审组">
              <el-input v-model="form.reviewGroup" placeholder="评审组（可选）" />
            </el-form-item>
          </el-col>
        </el-row>
        <el-form-item label="评审结论" required>
          <el-select v-model="form.conclusion" style="width: 100%">
            <el-option v-for="c in REVIEW_CONCLUSIONS" :key="c" :label="c" :value="c" />
          </el-select>
        </el-form-item>
        <el-form-item label="附件">
          <el-input v-model="form.attachmentsText" type="textarea" :rows="2" placeholder="每行一个附件（文件名 / 链接）" />
        </el-form-item>
        <el-form-item label="备注">
          <el-input v-model="form.remark" type="textarea" :rows="2" placeholder="评审补充说明" />
        </el-form-item>
      </el-form>

      <template #footer>
        <el-button @click="dialogVisible = false">取消</el-button>
        <el-button v-if="isFormDraftLike" @click="save('草稿')">保存草稿</el-button>
        <el-button v-if="isFormDraftLike" type="primary" @click="submitForApproval">提交审批</el-button>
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
import { GATE_TEMPLATES } from '@/domain/gate'
import { REVIEW_CATEGORIES, REVIEW_CONCLUSIONS, reviewKpis, type Review, type ReviewCategory, type ReviewConclusion, type ReviewStatus } from '@/domain/reviewManagement'

const store = useAppStore()
const { te } = useI18n()

const activeTab = ref('review')

// —— 评审管理（Tab1）——
const kpis = computed(() => reviewKpis(store.reviews))
const coveredCategories = computed(() => REVIEW_CATEGORIES.filter((c) => (kpis.value.byCategory[c] ?? 0) > 0).length)

const dialogVisible = ref(false)
const editingId = ref<string | null>(null)
const dialogTitle = computed(() => (editingId.value ? '编辑评审' : '新增评审'))

interface ReviewForm {
  category: ReviewCategory
  name: string
  projectId: string
  reviewerName: string
  reviewGroup: string
  reviewDate: string
  conclusion: ReviewConclusion
  attachmentsText: string
  remark: string
  status: ReviewStatus
}

const form = reactive<ReviewForm>({
  category: '技术评审',
  name: '',
  projectId: '',
  reviewerName: '',
  reviewGroup: '',
  reviewDate: '',
  conclusion: '待评审',
  attachmentsText: '',
  remark: '',
  status: '草稿'
})

// 仅草稿/已驳回处于「可编辑草案」态：可保存草稿 + 可提交审批；审批中/已批准只读
function isDraftLike(row: Review): boolean {
  return row.status === '草稿' || row.status === '已驳回'
}
const isFormDraftLike = computed(() => form.status === '草稿' || form.status === '已驳回')

// 状态 tag 配色：已批准=ok，审批中=warn（进行中），草稿=cond，已驳回=danger
function statusTagClass(s: ReviewStatus): string {
  if (s === '已批准') return 'ok'
  if (s === '审批中') return 'warn'
  if (s === '草稿') return 'cond'
  if (s === '已驳回') return 'danger'
  return ''
}

// 结论 tag 配色：通过/有条件通过=ok，不通过=danger，待评审=cond
function conclusionTagClass(c: ReviewConclusion): string {
  if (c === '通过' || c === '有条件通过') return 'ok'
  if (c === '不通过') return 'danger'
  return 'cond'
}

function openCreate() {
  editingId.value = null
  form.category = '技术评审'
  form.name = ''
  form.projectId = store.projectId || ''
  form.reviewerName = ''
  form.reviewGroup = ''
  form.reviewDate = ''
  form.conclusion = '待评审'
  form.attachmentsText = ''
  form.remark = ''
  form.status = '草稿'
  dialogVisible.value = true
}

function openEdit(row: Review) {
  editingId.value = row.id
  form.category = row.category
  form.name = row.name
  form.projectId = row.projectId
  form.reviewerName = row.reviewerName
  form.reviewGroup = row.reviewGroup
  form.reviewDate = row.reviewDate
  form.conclusion = row.conclusion
  form.attachmentsText = (row.attachments ?? []).join('\n')
  form.remark = row.remark
  form.status = row.status
  dialogVisible.value = true
}

/** 落盘（草稿/已驳回回写）；返回落盘后的评审实体，失败返回 null */
function persistForm(status: ReviewStatus): Review | null {
  const project = store.data.projects.find((p) => p.id === form.projectId)
  let projectName = project?.name ?? ''
  if (!project && editingId.value) {
    const original = store.reviews.find((r) => r.id === editingId.value)
    if (original && original.projectId === form.projectId) projectName = original.projectName
  }
  const attachments = form.attachmentsText.split('\n').map((s) => s.trim()).filter(Boolean)
  const payload = {
    category: form.category,
    name: form.name,
    projectId: form.projectId,
    projectName,
    reviewerName: form.reviewerName,
    reviewGroup: form.reviewGroup,
    reviewDate: form.reviewDate,
    conclusion: form.conclusion,
    attachments,
    remark: form.remark,
    status
  }
  if (editingId.value) {
    if (!store.updateReview(editingId.value, payload)) return null
    return store.reviews.find((r) => r.id === editingId.value) ?? null
  }
  return store.createReview(payload)
}

function save(status: ReviewStatus) {
  if (persistForm(status)) {
    dialogVisible.value = false
    editingId.value = null
  }
}

function submitForApproval() {
  const saved = persistForm('草稿')
  if (!saved) return
  if (store.submitReviewForApproval(saved)) {
    dialogVisible.value = false
    editingId.value = null
  }
}

function submit(row: Review) {
  store.submitReviewForApproval(row)
}

function remove(row: Review) {
  store.deleteReview(row.id)
}

// —— 闸门判据（Tab2，原展示逻辑原样保留）——
const gate = ref('G1')
const current = computed(() => GATE_TEMPLATES.find((g) => g.code === gate.value)!)
const run = computed(() => store.gateResults[gate.value])
const rows = computed(() => run.value.results.map((r) => ({ ...r, required: current.value.items.find((i) => i.code === r.code)?.required, safety: current.value.items.find((i) => i.code === r.code)?.safety, cp: r.cp })))
</script>

<style scoped>
.grid-5 { display: grid; grid-template-columns: repeat(5, 1fr); gap: 12px; }
.type-strip { display: flex; flex-wrap: wrap; gap: 8px; }
.type-chip { display: inline-flex; align-items: center; gap: 6px; padding: 4px 10px; border: 1px solid var(--line); border-radius: 999px; font-size: 12px; color: var(--text-2); }
.type-chip b { color: var(--text-1); }
.tag { display: inline-flex; align-items: center; gap: 5px; }
.tag.warn { color: #ffd79a; border-color: #5b3c14; background: #2a1f10; }
.tag.danger { color: #ffb4b4; border-color: #5b2020; background: #2a1114; }
.muted { color: var(--text-3); }
.note { padding: 10px 12px; border: 1px solid #5b3c14; background: #2a1f10; color: #ffd79a; border-radius: 6px; font-size: 12px; line-height: 1.6; }
.gitem { border: 1px solid var(--line); border-radius: 8px; padding: 8px 10px; margin-bottom: 8px; cursor: pointer; font-size: 11.5px; }
.gitem.on { border-color: var(--brand); background: #10203a; }
.dim { color: var(--text-3); font-size: 10.5px; }
.exit { background: var(--bg-2); border: 1px solid var(--line); border-radius: 8px; padding: 10px; display: grid; gap: 4px; font-size: 11.5px; }
.exit span { color: var(--text-3); font-size: 10.5px; line-height: 1.6; }
</style>
