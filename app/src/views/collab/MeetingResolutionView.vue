<template>
  <div>
    <PageHeader title="会议与决议" desc="会议策划（COM-005）→ 决议条目化（COM-006）→ 转任务（COM-007）→ 关闭判定（COM-008）">
      <template #actions>
        <el-button size="small" type="primary" @click="openMeeting">新建会议</el-button>
        <el-button size="small" plain @click="openResolution">新增决议</el-button>
      </template>
    </PageHeader>

    <div class="grid grid-4" style="margin-bottom: 12px">
      <KpiCard label="会议" :value="store.projectMeetings.length" unit="场" />
      <KpiCard label="决议" :value="store.projectResolutions.length" unit="条" />
      <KpiCard label="未闭环决议" :value="openCount" unit="条" :zone="openCount ? 'warn' : 'ok'" />
      <KpiCard label="逾期未闭环" :value="overdueCount" unit="条" :zone="overdueCount ? 'danger' : 'ok'" />
    </div>

    <div class="panel">
      <div class="panel-title">会议与决议台账（决议条目化，缺责任人/期限不可保存）</div>
      <div v-if="!store.projectMeetings.length" class="empty">
        <el-empty description="暂无会议记录，点击「新建会议」策划首场会议" :image-size="60" />
      </div>
      <div v-for="m in store.projectMeetings" :key="m.id" class="mrow">
        <div class="between">
          <b>{{ m.title }}</b>
          <span class="tag" :class="m.status === '已归档' ? 'ok' : 'cond'">{{ te(m.status) }}</span>
        </div>
        <div class="dim">{{ m.code }} · {{ m.date }} · 主持 {{ m.host }} · 参会 {{ m.attendees.join('、') }}</div>
        <div v-if="m.agenda" class="dim">议题：{{ m.agenda }}</div>
        <div v-if="m.resolutions.length" class="res">
          <div v-for="rid in m.resolutions" :key="rid" class="res-row">
            <ResolutionRow :resolution="resolutionById(rid)" />
          </div>
        </div>
        <div v-else class="dim" style="margin-top: 4px">— 暂无决议，点击「新增决议」并选择本会议 —</div>
      </div>
    </div>

    <!-- 新增会议 -->
    <el-dialog v-model="meetingDialog" title="新建会议（COM-005 四要素）" width="480px">
      <el-form label-position="top" size="small">
        <el-form-item label="会议标题"><el-input v-model="meetingForm.title" placeholder="如：Gate3 评审会" /></el-form-item>
        <el-form-item label="议题"><el-input v-model="meetingForm.agenda" type="textarea" :rows="2" placeholder="会议议题" /></el-form-item>
        <el-form-item label="主持人"><PersonSelect v-model="meetingForm.host" placeholder="输入姓名或首拼" /></el-form-item>
        <el-form-item label="日期"><el-input v-model="meetingForm.date" placeholder="YYYY-MM-DD" /></el-form-item>
        <el-form-item label="参会人">
          <el-select v-model="meetingForm.attendees" multiple filterable size="small" style="width: 100%" placeholder="选择参会人">
            <el-option v-for="u in store.users" :key="u.name" :value="u.name" :label="u.name" />
          </el-select>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button size="small" @click="meetingDialog = false">取消</el-button>
        <el-button size="small" type="primary" @click="submitMeeting">创建会议</el-button>
      </template>
    </el-dialog>

    <!-- 新增决议 -->
    <el-dialog v-model="resolutionDialog" title="新增决议（COM-006 条目化）" width="480px">
      <el-form label-position="top" size="small">
        <el-form-item label="所属会议">
          <el-select v-model="resolutionForm.meetingId" size="small" style="width: 100%" placeholder="选择会议">
            <el-option v-for="m in store.projectMeetings" :key="m.id" :value="m.id" :label="`${m.code} ${m.title}`" />
          </el-select>
        </el-form-item>
        <el-form-item label="决议内容"><el-input v-model="resolutionForm.content" type="textarea" :rows="2" placeholder="决议内容（必填）" /></el-form-item>
        <el-form-item label="责任人"><PersonSelect v-model="resolutionForm.owner" placeholder="输入姓名或首拼（必填）" /></el-form-item>
        <el-form-item label="期限"><el-input v-model="resolutionForm.due" placeholder="YYYY-MM-DD（必填）" /></el-form-item>
      </el-form>
      <template #footer>
        <el-button size="small" @click="resolutionDialog = false">取消</el-button>
        <el-button size="small" type="primary" @click="submitResolution">登记决议</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, defineComponent, h, reactive, ref } from 'vue'
import PageHeader from '@/components/PageHeader.vue'
import KpiCard from '@/components/KpiCard.vue'
import PersonSelect from '@/components/PersonSelect.vue'
import { useAppStore } from '@/store/app'
import { useI18n } from '@/infra/i18nPlugin'
import type { ResolutionItem } from '@/domain/types'

const store = useAppStore()
const { te } = useI18n()

const openCount = computed(() => store.projectResolutions.filter((r) => r.status !== '已闭环').length)
const overdueCount = computed(() => store.overdueResolutionsList().length)

function resolutionById(id: string): ResolutionItem | undefined {
  return store.projectResolutions.find((r) => r.id === id)
}

// —— 新增会议 ——
const meetingDialog = ref(false)
const meetingForm = reactive({ title: '', agenda: '', host: '', date: '', attendees: [] as string[] })

function openMeeting() {
  meetingForm.title = ''
  meetingForm.agenda = ''
  meetingForm.host = ''
  meetingForm.date = ''
  meetingForm.attendees = []
  meetingDialog.value = true
}

function submitMeeting() {
  if (store.addMeeting({ ...meetingForm })) meetingDialog.value = false
}

// —— 新增决议 ——
const resolutionDialog = ref(false)
const resolutionForm = reactive({ meetingId: '', content: '', owner: '', due: '' })

function openResolution() {
  resolutionForm.meetingId = store.projectMeetings[0]?.id ?? ''
  resolutionForm.content = ''
  resolutionForm.owner = ''
  resolutionForm.due = ''
  resolutionDialog.value = true
}

function submitResolution() {
  if (store.addResolution(resolutionForm.meetingId, { content: resolutionForm.content, owner: resolutionForm.owner, due: resolutionForm.due })) {
    resolutionDialog.value = false
  }
}

// 决议行组件：展示条目 + 转任务/关闭动作（COM-007/008）
const ResolutionRow = defineComponent({
  props: { resolution: { type: Object as () => ResolutionItem | undefined, required: true } },
  setup(props) {
    return () => {
      const r = props.resolution
      if (!r) return h('div', { class: 'dim' }, '决议已删除')
      return h('div', { class: 'res-line' }, [
        h('div', { class: 'between' }, [
          h('span', { class: 'mono' }, r.code),
          h('span', { class: 'tag ' + (r.status === '已闭环' ? 'ok' : r.status === '执行中' ? 'cond' : '') }, r.status)
        ]),
        h('div', { class: 'dim' }, `${r.content} · ${r.owner} · ${r.due}`),
        h('div', { class: 'res-acts' }, [
          r.status !== '已闭环' && !r.taskId
            ? h('button', { class: 'mini-btn', onClick: () => { if (store.resolutionToTask(r.id)) { window.location.hash = '#/workbench/tasks' } } }, '转任务')
            : r.taskId
              ? h('button', { class: 'mini-btn', onClick: () => { window.location.hash = '#/workbench/tasks' } }, '查看任务')
              : null,
          r.status === '执行中' || r.status === '待执行'
            ? h('button', { class: 'mini-btn', onClick: () => { const ev = window.prompt('填写关闭证据（无证据关闭被拒 COM-008）'); if (ev) store.closeResolution(r.id, ev) } }, '关闭')
            : null
        ])
      ])
    }
  }
})
</script>

<style scoped>
.empty { padding: 12px 0; }
.mrow { padding: 10px 0; border-bottom: 1px dashed var(--line); }
.mrow:last-child { border-bottom: none; }
.between { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
.dim { color: var(--text-3); font-size: 11px; margin-top: 2px; }
.res { margin-top: 6px; }
.res-row { padding: 4px 0; }
.res-line { display: grid; gap: 4px; }
.mono { font-family: var(--mono, monospace); font-size: 11px; }
.res-acts { display: flex; gap: 6px; }
.mini-btn { padding: 2px 8px; font-size: 11px; border: 1px solid var(--line); border-radius: 4px; background: var(--bg-2); color: var(--text-1); cursor: pointer; }
.mini-btn:hover { border-color: var(--brand); color: var(--brand); }
</style>
