<template>
  <div>
    <PageHeader title="ECR / ECN" desc="四维影响评估（软件/硬件/安全/供应链）→ 闭包逐项确认 → ECN 执行验证；任一未确认 ECR 不得关闭（C-16~C-18）">
      <template #actions>
        <el-button size="small" type="primary" @click="openCreateDialog">新建变更</el-button>
        <el-button size="small" type="primary" :disabled="!ecr" @click="advance">推进流转</el-button>
      </template>
    </PageHeader>

    <div class="grid" style="grid-template-columns: 300px 1fr; align-items: start">
      <div class="panel">
        <div class="panel-title">变更单</div>
        <div v-for="e in store.projectEcrs" :key="e.id" class="ecard" :class="{ on: ecr?.id === e.id }" @click="ecr = e">
          <div class="between">
            <b class="mono">{{ e.code }}</b>
            <span class="tag" :class="e.stage === '已关闭' ? 'ok' : 'cond'">{{ te(e.stage) }}</span>
          </div>
          <div class="t">{{ e.title }}</div>
          <div class="dim">闭包 {{ e.closure.filter((c) => c.decision).length }}/{{ e.closure.length }} 已确认<span v-if="e.highRisk" class="tag fail" style="margin-left: 6px">高风险</span></div>
        </div>
      </div>

      <div class="grid" style="gap: 12px">
        <div class="panel">
          <div class="panel-title">变更单信息</div>
          <div v-if="!ecr" class="dim">请先在左侧选择或新建变更单</div>
          <template v-else>
            <div class="crow"><span class="mono" style="min-width: 72px">变更类别</span><span>{{ ecr.category || '—' }}</span><span v-if="ecr.count" class="tag" style="margin-left: auto">处数 {{ ecr.count }}</span></div>
            <div class="crow"><span class="mono" style="min-width: 72px">变更内容</span><span style="white-space: pre-wrap">{{ ecr.content || '—' }}</span></div>
            <div class="crow"><span class="mono" style="min-width: 72px">变更原因</span><span>{{ ecr.reason || '—' }}</span></div>
            <div class="crow"><span class="mono" style="min-width: 72px">期望完成</span><span>{{ ecr.expectedDate || '—' }}</span></div>
          </template>
        </div>

        <div class="panel">
          <div class="panel-title">四维影响评估（未评估不得进入审批）</div>
          <div v-if="ecr && (ecr.stage === '影响评估' || ecr.stage === '已驳回')" class="row" style="margin-bottom: 8px">
            <el-button size="small" type="primary" @click="ecr && store.submitEcrForApproval(ecr)">提交审批</el-button>
            <span class="dim">提交前须完成四维影响评估，提交后进入 ECR 审批链</span>
          </div>
          <div class="grid grid-4">
            <div v-for="i in ecr?.impacts || []" :key="i.dim" class="imp">
              <div class="between"><b>{{ i.dim }}</b><span class="tag" :class="i.assessed ? 'ok' : 'fail'">{{ i.assessed ? '已评估' : '未评估' }}</span></div>
              <div class="dim">{{ i.note || '—' }}</div>
              <div v-if="ecr && (ecr.stage === '影响评估' || ecr.stage === '已驳回')" class="row" style="margin-top: 6px; gap: 4px">
                <el-button size="small" :type="i.assessed ? 'info' : 'primary'" @click="assess(i.dim, !i.assessed)">{{ i.assessed ? '取消评估' : '标记评估' }}</el-button>
                <el-input :model-value="i.note" size="small" placeholder="评估说明" @change="(v: string) => assess(i.dim, true, v)" />
              </div>
            </div>
          </div>
          <div v-if="ecr?.highRisk" class="src-note" style="margin-top: 8px">
            高风险变更（改安全架构 / 换供应商）自动增补审批：{{ requiredApprovers(ecr).join(' → ') }}（CHG-003）
          </div>
        </div>

        <div class="panel">
          <div class="panel-title">
            影响闭包逐项确认（每项须给出结论：修改 / 确认无影响 / 废弃）
            <span class="tag" :class="closure.canClose ? 'ok' : 'fail'">{{ closure.canClose ? '可关闭' : `${closure.unconfirmed.length} 项未确认` }}</span>
          </div>
          <div v-for="c in ecr?.closure || []" :key="c.objId" class="crow">
            <span class="mono">{{ c.objCode }}</span>
            <span class="dim">{{ c.objType }}</span>
            <el-select :model-value="c.decision" aria-label="影响确认结论" size="small" style="width: 130px" placeholder="选择结论" @change="(v: string) => choose(c.objId, v)">
              <el-option value="修改" label="修改" />
              <el-option value="确认无影响" label="确认无影响" />
              <el-option value="废弃" label="废弃" />
            </el-select>
            <el-input :model-value="c.note" aria-label="确认理由" size="small" placeholder="理由（必填）" style="flex: 1" @change="(v: string) => choose(c.objId, c.decision, v)" />
            <span class="tag" :class="c.decision ? 'ok' : 'fail'">{{ c.decision || '未确认' }}</span>
          </div>
        </div>

        <div class="panel">
          <div class="panel-title">
            ECN 执行验证（C-18：已执行但未验证不得标记完成）
            <span class="tag" :class="ecr?.ecnVerification?.verified ? 'ok' : 'fail'">{{ ecr?.ecnVerification?.verified ? '验证通过' : ecr?.ecnVerification ? '验证不通过' : '未验证' }}</span>
          </div>
          <div class="row">
            <el-input v-model="verifyNote" aria-label="验证结论说明" size="small" placeholder="验证结论说明（必填）" style="flex: 1" />
            <el-button size="small" type="success" :disabled="!verifyNote" @click="verifyEcn(true)">标记验证通过</el-button>
            <el-button size="small" type="warning" :disabled="!verifyNote" @click="verifyEcn(false)">标记验证不通过</el-button>
          </div>
          <div class="hr" />
          <div class="row">
            <el-button size="small" @click="tryClose">尝试关闭 ECR</el-button>
            <span class="dim">{{ closeMsg }}</span>
          </div>
        </div>
      </div>
    </div>

    <el-dialog v-model="showCreateDialog" title="新建变更" width="680px">
      <template v-if="createStep === 'template'">
        <div class="grid" style="grid-template-columns: 1fr 1fr; gap: 8px">
          <div v-for="t in templates" :key="t.id" class="ecard" @click="pickTemplate(t)">
            <div class="between">
              <b>{{ t.name }}</b>
              <span class="tag" :class="t.highRisk ? 'fail' : 'ok'">{{ t.tag }}</span>
            </div>
            <div class="dim">{{ t.standard }}</div>
            <div class="dim">来源对象：{{ t.sourceObjType }}</div>
            <div class="dim">影响维度：{{ t.impactDims.join(' / ') }}</div>
          </div>
        </div>
      </template>
      <template v-else>
        <div class="dim" style="margin-bottom: 6px">来源对象：{{ selectedTemplate?.sourceObjType }} · 影响维度：{{ selectedTemplate?.impactDims.join(' / ') }}</div>
        <el-form label-width="88px" size="small">
          <el-form-item label="变更标题" required>
            <el-input v-model="createTitle" placeholder="变更标题" />
          </el-form-item>
          <el-form-item label="变更类别">
            <el-input v-model="createCategory" placeholder="如：硬件 / 软件 / 安全 / 供应链" />
          </el-form-item>
          <el-form-item label="变更内容" required>
            <el-input v-model="createContent" type="textarea" :rows="4" placeholder="请描述具体变更内容（如：将 R1 电阻由 10KΩ 改为 22KΩ）" />
          </el-form-item>
          <el-row :gutter="12">
            <el-col :span="12">
              <el-form-item label="变更处数">
                <el-input-number v-model="createCount" :min="1" :max="999" style="width: 100%" placeholder="处数" />
              </el-form-item>
            </el-col>
            <el-col :span="12">
              <el-form-item label="期望完成">
                <el-date-picker v-model="createExpectedDate" type="date" value-format="YYYY-MM-DD" placeholder="选择日期" style="width: 100%" />
              </el-form-item>
            </el-col>
          </el-row>
          <el-form-item label="变更原因">
            <el-input v-model="createReason" type="textarea" :rows="2" placeholder="变更原因（可选）" />
          </el-form-item>
        </el-form>
        <div class="row" style="margin-top: 8px; justify-content: flex-end; gap: 8px">
          <el-button size="small" @click="createStep = 'template'">上一步</el-button>
          <el-button size="small" type="primary" @click="createDraft">创建草稿</el-button>
        </div>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import PageHeader from '@/components/PageHeader.vue'
import { useAppStore } from '@/store/app'
import { useI18n } from '@/infra/i18nPlugin'
import { closureStatus, impactComplete, requiredApprovers, closeEcr } from '@/domain/change'
import { changeTemplateMetas, type ChangeTemplateMeta } from '@/domain/changeTemplate'
import type { EcrItem } from '@/domain/types'

const store = useAppStore()
const { te } = useI18n()
const ecr = ref<EcrItem | null>(store.projectEcrs[0] || null)
const closeMsg = ref('')
const verifyNote = ref('')
const closure = computed(() => (ecr.value ? closureStatus(ecr.value) : { total: 0, unconfirmed: [], modified: 0, noImpact: 0, dropped: 0, canClose: false }))
const impacts = computed(() => (ecr.value ? impactComplete(ecr.value) : { ok: true, missing: [] }))

// —— 新建变更（模板 → 填写完整表单 → 创建草稿）——
const showCreateDialog = ref(false)
const createStep = ref<'template' | 'form'>('template')
const selectedTemplate = ref<ChangeTemplateMeta | null>(null)
const createTitle = ref('')
const createContent = ref('')
const createCount = ref<number | undefined>(undefined)
const createReason = ref('')
const createCategory = ref('')
const createExpectedDate = ref('')
const templates = changeTemplateMetas()

function openCreateDialog() {
  showCreateDialog.value = true
  createStep.value = 'template'
  selectedTemplate.value = null
  createTitle.value = ''
  createContent.value = ''
  createCount.value = undefined
  createReason.value = ''
  createCategory.value = ''
  createExpectedDate.value = ''
}
function pickTemplate(t: ChangeTemplateMeta) {
  selectedTemplate.value = t
  createTitle.value = t.titlePrefix
  createCategory.value = t.tag
  createStep.value = 'form'
}
function createDraft() {
  if (!selectedTemplate.value) return
  if (!createContent.value.trim()) {
    store.notify('error', '请先填写变更内容与处数')
    return
  }
  const draft = store.instantiateChangeFromTemplate(selectedTemplate.value.id, undefined, {
    title: createTitle.value.trim() || selectedTemplate.value.titlePrefix,
    content: createContent.value.trim(),
    count: createCount.value,
    reason: createReason.value.trim(),
    category: createCategory.value.trim(),
    expectedDate: createExpectedDate.value
  })
  if (draft) {
    ecr.value = draft
    showCreateDialog.value = false
    createStep.value = 'template'
    selectedTemplate.value = null
  }
}

function choose(objId: string, decision: string, note?: string) {
  if (!ecr.value) return
  store.confirmClosure(ecr.value.id, objId, (decision || '') as '' | '修改' | '确认无影响' | '废弃', note || '')
}
function assess(dim: string, assessed: boolean, note?: string) {
  if (!ecr.value) return
  store.assessImpact(ecr.value.id, dim, assessed, note || '')
}
function advance() {
  if (!ecr.value) return
  if (!impacts.value.ok) {
    store.notify('error', `C-16：影响评估未完成（缺 ${impacts.value.missing.join('、')}），不得进入审批`)
    return
  }
  store.advanceEcr(ecr.value.id)
}
function verifyEcn(verified: boolean) {
  if (!ecr.value) return
  store.verifyEcn(ecr.value.id, verified, verifyNote.value)
  verifyNote.value = ''
}
function tryClose() {
  if (!ecr.value) return
  const r = closeEcr(ecr.value)
  closeMsg.value = r.message
  if (r.ok) store.advanceEcr(ecr.value.id)
  else {
    store.notify('error', `${r.code}：${r.message}`)
    store.log('UPDATE', 'ECR', ecr.value.id, undefined, undefined, 'DENY')
  }
  return r
}
</script>

<style scoped>
.ecard { border: 1px solid var(--line); border-radius: 8px; padding: 8px 10px; margin-bottom: 8px; cursor: pointer; }
.ecard.on { border-color: var(--brand); background: #10203a; }
.t { font-size: 11.5px; color: var(--text-2); margin: 3px 0; line-height: 1.5; }
.dim { color: var(--text-3); font-size: 10.5px; }
.imp { background: var(--bg-2); border: 1px solid var(--line); border-radius: 8px; padding: 8px; font-size: 11px; }
.crow { display: flex; gap: 8px; align-items: center; padding: 6px 0; border-bottom: 1px dashed #16233a; font-size: 11.5px; }
</style>
