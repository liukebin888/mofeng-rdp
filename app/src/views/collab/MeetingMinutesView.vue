<template>
  <div>
    <PageHeader title="会议纪要" desc="纪要模板（分节结构）→ 纪要单据（基于模板创建，关联已有会议自动带入会议信息；决议/待办/下次安排）">
      <template #actions>
        <el-button size="small" plain @click="openMinutesTemplate()">新建模板</el-button>
        <el-button size="small" type="primary" @click="openMinutes()">新建纪要</el-button>
      </template>
    </PageHeader>

    <div class="grid grid-4" style="margin-bottom: 12px">
      <KpiCard label="纪要单据" :value="kpis.total" unit="份" />
      <KpiCard label="草稿" :value="kpis.byStatus['草稿'] ?? 0" unit="份" :zone="(kpis.byStatus['草稿'] ?? 0) ? 'cond' : 'ok'" />
      <KpiCard label="已确认" :value="kpis.byStatus['已确认'] ?? 0" unit="份" zone="brand" />
      <KpiCard label="已归档" :value="kpis.byStatus['已归档'] ?? 0" unit="份" zone="ok" />
    </div>

    <el-tabs v-model="tab">
      <el-tab-pane label="纪要模板" name="tpl">
        <div class="panel">
          <div class="panel-title">会议纪要模板（分节结构：如「一、会议基本信息」「二、决议事项」「三、待办事项」「四、下次会议安排」）</div>
          <el-table :data="store.meetingMinutesTemplates" size="small">
            <el-table-column prop="code" label="编号" width="110" />
            <el-table-column prop="name" label="模板名称" min-width="160" />
            <el-table-column label="分节结构" min-width="280">
              <template #default="{ row }"><span class="dim mono">{{ row.sections }}</span></template>
            </el-table-column>
            <el-table-column label="操作" width="150">
              <template #default="{ row }">
                <el-button size="small" type="primary" plain @click="openMinutesTemplate(row)">编辑</el-button>
                <el-button size="small" type="danger" plain @click="store.removeMinutesTemplate(row.id)">删除</el-button>
              </template>
            </el-table-column>
          </el-table>
          <div v-if="!store.meetingMinutesTemplates.length" class="empty">
            <el-empty description="暂无纪要模板，点击「新建模板」创建首份模板" :image-size="60" />
          </div>
        </div>
      </el-tab-pane>

      <el-tab-pane label="纪要单据" name="doc">
        <div class="panel">
          <div class="panel-title">会议纪要单据（基于模板创建，关联已有会议自动带入会议信息；决议事项/待办事项/下次会议安排逐条展示）</div>
          <el-table :data="store.meetingMinutes" size="small">
            <el-table-column prop="code" label="编号" width="100" />
            <el-table-column prop="title" label="会议名称" min-width="180" />
            <el-table-column prop="date" label="会议时间" width="105" />
            <el-table-column prop="host" label="主持人" width="90" />
            <el-table-column label="状态" width="90">
              <template #default="{ row }"><span class="tag" :class="row.status === '已归档' ? 'ok' : row.status === '已确认' ? 'cond' : ''">{{ te(row.status) }}</span></template>
            </el-table-column>
            <el-table-column label="操作" width="220">
              <template #default="{ row }">
                <el-button size="small" type="primary" plain @click="openMinutes(row)">编辑</el-button>
                <el-button v-if="row.status === '草稿'" size="small" type="success" plain @click="store.setMinutesStatus(row.id, '已确认')">确认</el-button>
                <el-button v-if="row.status === '已确认'" size="small" plain @click="store.setMinutesStatus(row.id, '已归档')">归档</el-button>
                <el-button size="small" type="danger" plain @click="store.removeMeetingMinutes(row.id)">删除</el-button>
              </template>
            </el-table-column>
          </el-table>
          <div v-if="!store.meetingMinutes.length" class="empty">
            <el-empty description="暂无纪要单据，点击「新建纪要」创建首份单据" :image-size="60" />
          </div>
        </div>
      </el-tab-pane>
    </el-tabs>

    <!-- 纪要模板编辑 -->
    <el-dialog v-model="tplDialog" title="会议纪要模板" width="520px">
      <el-form label-position="top" size="small">
        <el-form-item label="模板名称"><el-input v-model="tplForm.name" placeholder="如：常规会议纪要" /></el-form-item>
        <el-form-item label="分节结构">
          <el-input v-model="tplForm.sections" type="textarea" :rows="9" placeholder="一、会议基本信息&#10;二、决议事项&#10;三、待办事项&#10;四、下次会议安排" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button size="small" @click="tplDialog = false">取消</el-button>
        <el-button size="small" type="primary" @click="submitTemplate">保存模板</el-button>
      </template>
    </el-dialog>

    <!-- 纪要单据编辑 -->
    <el-dialog v-model="docDialog" title="会议纪要单据" width="680px">
      <el-form label-position="top" size="small">
        <el-form-item label="关联会议（自动带入会议信息）">
          <el-select v-model="docForm.meetingId" size="small" style="width: 100%" placeholder="选择已有会议" @change="fillFromMeeting">
            <el-option v-for="m in store.projectMeetings" :key="m.id" :value="m.id" :label="`${m.code} ${m.title}`" />
          </el-select>
        </el-form-item>
        <el-form-item label="纪要模板">
          <el-select v-model="docForm.templateId" size="small" style="width: 100%" clearable placeholder="选择模板（可选）">
            <el-option v-for="t in store.meetingMinutesTemplates" :key="t.id" :value="t.id" :label="`${t.code} ${t.name}`" />
          </el-select>
        </el-form-item>
        <el-form-item label="会议名称"><el-input v-model="docForm.title" placeholder="会议名称（必填）" /></el-form-item>
        <el-form-item label="会议时间"><el-input v-model="docForm.date" placeholder="YYYY-MM-DD（必填）" /></el-form-item>
        <el-form-item label="会议地点"><el-input v-model="docForm.location" placeholder="会议地点" /></el-form-item>
        <el-form-item label="主持人"><PersonSelect v-model="docForm.host" placeholder="输入姓名或首拼（必填）" /></el-form-item>
        <el-form-item label="参会人">
          <el-select v-model="docForm.attendees" multiple filterable size="small" style="width: 100%" placeholder="选择参会人">
            <el-option v-for="u in store.users" :key="u.name" :value="u.name" :label="u.name" />
          </el-select>
        </el-form-item>
        <el-form-item label="议题"><el-input v-model="docForm.agenda" type="textarea" :rows="2" placeholder="议题" /></el-form-item>
        <el-form-item label="决议事项（每行一条）"><el-input v-model="docForm.resolutionsText" type="textarea" :rows="3" placeholder="每行一条决议事项" /></el-form-item>
        <el-form-item label="待办事项（每行一条）"><el-input v-model="docForm.todosText" type="textarea" :rows="3" placeholder="每行一条待办事项" /></el-form-item>
        <el-form-item label="下次会议安排"><el-input v-model="docForm.nextMeeting" placeholder="如：2026-11-15 于 2# 会议室召开" /></el-form-item>
        <el-form-item label="渲染预览"><div class="preview mono">{{ preview }}</div></el-form-item>
      </el-form>
      <template #footer>
        <el-button size="small" @click="docDialog = false">取消</el-button>
        <el-button size="small" type="primary" @click="submitDoc">保存单据</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import PageHeader from '@/components/PageHeader.vue'
import KpiCard from '@/components/KpiCard.vue'
import PersonSelect from '@/components/PersonSelect.vue'
import { useAppStore } from '@/store/app'
import { useI18n } from '@/infra/i18nPlugin'
import { DEFAULT_MINUTES_SECTIONS, minutesKpis, renderMinutesContent, type MeetingMinutes } from '@/domain/meetingDoc'

const store = useAppStore()
const { te } = useI18n()

const tab = ref('tpl')
const kpis = computed(() => minutesKpis(store.meetingMinutes))

// —— 模板 ——
const tplDialog = ref(false)
const tplForm = reactive({ id: '', name: '', sections: '' })

function openMinutesTemplate(row?: { id: string; name: string; sections: string }) {
  tplForm.id = row?.id ?? ''
  tplForm.name = row?.name ?? ''
  tplForm.sections = row?.sections ?? DEFAULT_MINUTES_SECTIONS
  tplDialog.value = true
}

function submitTemplate() {
  const ok = tplForm.id ? store.updateMinutesTemplate(tplForm.id, { name: tplForm.name, sections: tplForm.sections }) : store.addMinutesTemplate({ name: tplForm.name, sections: tplForm.sections })
  if (ok) tplDialog.value = false
}

// —— 单据 ——
const docDialog = ref(false)
const docForm = reactive({ id: '', meetingId: '', templateId: '', title: '', date: '', location: '', host: '', attendees: [] as string[], agenda: '', resolutionsText: '', todosText: '', nextMeeting: '' })

function resetDoc() {
  docForm.id = ''
  docForm.meetingId = ''
  docForm.templateId = ''
  docForm.title = ''
  docForm.date = ''
  docForm.location = ''
  docForm.host = ''
  docForm.attendees = []
  docForm.agenda = ''
  docForm.resolutionsText = ''
  docForm.todosText = ''
  docForm.nextMeeting = ''
}

function openMinutes(row?: MeetingMinutes) {
  resetDoc()
  if (row) {
    docForm.id = row.id
    docForm.meetingId = row.meetingId
    docForm.templateId = row.templateId ?? ''
    docForm.title = row.title
    docForm.date = row.date
    docForm.location = row.location
    docForm.host = row.host
    docForm.attendees = [...row.attendees]
    docForm.agenda = row.agenda
    docForm.resolutionsText = row.resolutions.join('\n')
    docForm.todosText = row.todos.join('\n')
    docForm.nextMeeting = row.nextMeeting
  }
  docDialog.value = true
}

function fillFromMeeting(meetingId: string) {
  const fields = store.minutesFromMeeting(meetingId)
  if (!fields) return
  docForm.title = fields.title
  docForm.date = fields.date
  docForm.location = fields.location
  docForm.host = fields.host
  docForm.attendees = [...fields.attendees]
  docForm.agenda = fields.agenda
  docForm.resolutionsText = fields.resolutions.join('\n')
}

function splitLines(s: string): string[] {
  return s.split('\n').map((x) => x.trim()).filter(Boolean)
}

const preview = computed(() => {
  const tpl = store.meetingMinutesTemplates.find((t) => t.id === docForm.templateId)
  return renderMinutesContent({
    meetingId: docForm.meetingId,
    title: docForm.title,
    date: docForm.date,
    location: docForm.location,
    host: docForm.host,
    attendees: docForm.attendees,
    agenda: docForm.agenda,
    resolutions: splitLines(docForm.resolutionsText),
    todos: splitLines(docForm.todosText),
    nextMeeting: docForm.nextMeeting
  }, tpl?.sections)
})

function submitDoc() {
  const input = {
    meetingId: docForm.meetingId,
    title: docForm.title,
    date: docForm.date,
    location: docForm.location,
    host: docForm.host,
    attendees: [...docForm.attendees],
    agenda: docForm.agenda,
    resolutions: splitLines(docForm.resolutionsText),
    todos: splitLines(docForm.todosText),
    nextMeeting: docForm.nextMeeting
  }
  const ok = docForm.id ? store.updateMeetingMinutes(docForm.id, input, docForm.templateId || undefined) : store.addMeetingMinutes(input, docForm.templateId || undefined)
  if (ok) docDialog.value = false
}
</script>

<style scoped>
.empty { padding: 12px 0; }
.dim { color: var(--text-3); font-size: 11px; }
.mono { font-family: var(--mono, ui-monospace, Menlo, monospace); font-size: 11px; }
.preview { white-space: pre-wrap; word-break: break-all; background: var(--bg-2, #1c2b44); border: 1px solid var(--line); border-radius: 6px; padding: 8px 10px; font-size: 12px; color: var(--text-1); max-height: 220px; overflow: auto; }
</style>
