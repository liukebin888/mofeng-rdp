<template>
  <div>
    <PageHeader title="会议通知" desc="通知模板（固定格式 + 占位符）→ 通知单据（基于模板创建，关联已有会议自动带入会议信息）">
      <template #actions>
        <el-button size="small" plain @click="openNoticeTemplate()">新建模板</el-button>
        <el-button size="small" type="primary" @click="openNotice()">新建通知</el-button>
      </template>
    </PageHeader>

    <div class="grid grid-4" style="margin-bottom: 12px">
      <KpiCard label="通知单据" :value="kpis.total" unit="份" />
      <KpiCard label="草稿" :value="kpis.byStatus['草稿'] ?? 0" unit="份" :zone="(kpis.byStatus['草稿'] ?? 0) ? 'cond' : 'ok'" />
      <KpiCard label="已发送" :value="kpis.byStatus['已发送'] ?? 0" unit="份" zone="brand" />
      <KpiCard label="已归档" :value="kpis.byStatus['已归档'] ?? 0" unit="份" zone="ok" />
    </div>

    <el-tabs v-model="tab">
      <el-tab-pane label="通知模板" name="tpl">
        <div class="panel">
          <div class="panel-title">会议通知模板（固定格式 + 占位符：会议名称 / 时间 / 地点 / 主持人 / 参会人 / 议题 / 附件）</div>
          <el-table :data="store.meetingNoticeTemplates" size="small">
            <el-table-column prop="code" label="编号" width="110" />
            <el-table-column prop="name" label="模板名称" min-width="160" />
            <el-table-column label="内容" min-width="280">
              <template #default="{ row }"><span class="dim mono">{{ row.content }}</span></template>
            </el-table-column>
            <el-table-column label="操作" width="150">
              <template #default="{ row }">
                <el-button size="small" type="primary" plain @click="openNoticeTemplate(row)">编辑</el-button>
                <el-button size="small" type="danger" plain @click="store.removeNoticeTemplate(row.id)">删除</el-button>
              </template>
            </el-table-column>
          </el-table>
          <div v-if="!store.meetingNoticeTemplates.length" class="empty">
            <el-empty description="暂无通知模板，点击「新建模板」创建首份模板" :image-size="60" />
          </div>
        </div>
      </el-tab-pane>

      <el-tab-pane label="通知单据" name="doc">
        <div class="panel">
          <div class="panel-title">会议通知单据（基于模板创建，关联已有会议自动带入会议名称/时间/主持人/参会人/议题）</div>
          <el-table :data="store.meetingNotices" size="small">
            <el-table-column prop="code" label="编号" width="100" />
            <el-table-column prop="title" label="会议名称" min-width="180" />
            <el-table-column prop="date" label="会议时间" width="105" />
            <el-table-column prop="host" label="主持人" width="90" />
            <el-table-column label="状态" width="90">
              <template #default="{ row }"><span class="tag" :class="row.status === '已归档' ? 'ok' : row.status === '已发送' ? 'cond' : ''">{{ te(row.status) }}</span></template>
            </el-table-column>
            <el-table-column label="操作" width="220">
              <template #default="{ row }">
                <el-button size="small" type="primary" plain @click="openNotice(row)">编辑</el-button>
                <el-button v-if="row.status === '草稿'" size="small" type="success" plain @click="store.setNoticeStatus(row.id, '已发送')">发送</el-button>
                <el-button v-if="row.status === '已发送'" size="small" plain @click="store.setNoticeStatus(row.id, '已归档')">归档</el-button>
                <el-button size="small" type="danger" plain @click="store.removeMeetingNotice(row.id)">删除</el-button>
              </template>
            </el-table-column>
          </el-table>
          <div v-if="!store.meetingNotices.length" class="empty">
            <el-empty description="暂无通知单据，点击「新建通知」创建首份单据" :image-size="60" />
          </div>
        </div>
      </el-tab-pane>
    </el-tabs>

    <!-- 通知模板编辑 -->
    <el-dialog v-model="tplDialog" title="会议通知模板" width="520px">
      <el-form label-position="top" size="small">
        <el-form-item label="模板名称"><el-input v-model="tplForm.name" placeholder="如：常规会议通知" /></el-form-item>
        <el-form-item label="内容（固定格式 + 占位符）">
          <el-input v-model="tplForm.content" type="textarea" :rows="9" placeholder="会议通知&#10;&#10;会议名称：{{会议名称}}&#10;会议时间：{{时间}}&#10;会议地点：{{地点}}&#10;主持人：{{主持人}}&#10;参会人：{{参会人}}&#10;议题：{{议题}}&#10;附件：{{附件}}" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button size="small" @click="tplDialog = false">取消</el-button>
        <el-button size="small" type="primary" @click="submitTemplate">保存模板</el-button>
      </template>
    </el-dialog>

    <!-- 通知单据编辑 -->
    <el-dialog v-model="docDialog" title="会议通知单据" width="640px">
      <el-form label-position="top" size="small">
        <el-form-item label="关联会议（自动带入会议信息）">
          <el-select v-model="docForm.meetingId" size="small" style="width: 100%" placeholder="选择已有会议" @change="fillFromMeeting">
            <el-option v-for="m in store.projectMeetings" :key="m.id" :value="m.id" :label="`${m.code} ${m.title}`" />
          </el-select>
        </el-form-item>
        <el-form-item label="通知模板">
          <el-select v-model="docForm.templateId" size="small" style="width: 100%" clearable placeholder="选择模板（可选）">
            <el-option v-for="t in store.meetingNoticeTemplates" :key="t.id" :value="t.id" :label="`${t.code} ${t.name}`" />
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
        <el-form-item label="议题/议程"><el-input v-model="docForm.agenda" type="textarea" :rows="2" placeholder="议题/议程" /></el-form-item>
        <el-form-item label="附件（多附件文件名，每行一个）"><el-input v-model="docForm.attachmentsText" type="textarea" :rows="2" placeholder="每行一个附件文件名" /></el-form-item>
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
import { DEFAULT_NOTICE_TEMPLATE_CONTENT, noticeKpis, noticeTemplateValues, renderNoticeTemplate, type MeetingNotice } from '@/domain/meetingDoc'

const store = useAppStore()
const { te } = useI18n()

const tab = ref('tpl')
const kpis = computed(() => noticeKpis(store.meetingNotices))

// —— 模板 ——
const tplDialog = ref(false)
const tplForm = reactive({ id: '', name: '', content: '' })

function openNoticeTemplate(row?: { id: string; name: string; content: string }) {
  tplForm.id = row?.id ?? ''
  tplForm.name = row?.name ?? ''
  tplForm.content = row?.content ?? DEFAULT_NOTICE_TEMPLATE_CONTENT
  tplDialog.value = true
}

function submitTemplate() {
  const ok = tplForm.id ? store.updateNoticeTemplate(tplForm.id, { name: tplForm.name, content: tplForm.content }) : store.addNoticeTemplate({ name: tplForm.name, content: tplForm.content })
  if (ok) tplDialog.value = false
}

// —— 单据 ——
const docDialog = ref(false)
const docForm = reactive({ id: '', meetingId: '', templateId: '', title: '', date: '', location: '', host: '', attendees: [] as string[], agenda: '', attachmentsText: '' })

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
  docForm.attachmentsText = ''
}

function openNotice(row?: MeetingNotice) {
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
    docForm.attachmentsText = row.attachments.join('\n')
  }
  docDialog.value = true
}

function fillFromMeeting(meetingId: string) {
  const fields = store.noticeFromMeeting(meetingId)
  if (!fields) return
  docForm.title = fields.title
  docForm.date = fields.date
  docForm.location = fields.location
  docForm.host = fields.host
  docForm.attendees = [...fields.attendees]
  docForm.agenda = fields.agenda
}

function splitLines(s: string): string[] {
  return s.split('\n').map((x) => x.trim()).filter(Boolean)
}

const preview = computed(() => {
  const tpl = store.meetingNoticeTemplates.find((t) => t.id === docForm.templateId)
  return renderNoticeTemplate(tpl?.content ?? DEFAULT_NOTICE_TEMPLATE_CONTENT, noticeTemplateValues({
    title: docForm.title,
    date: docForm.date,
    location: docForm.location,
    host: docForm.host,
    attendees: docForm.attendees,
    agenda: docForm.agenda,
    attachments: splitLines(docForm.attachmentsText)
  }))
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
    attachments: splitLines(docForm.attachmentsText)
  }
  const ok = docForm.id ? store.updateMeetingNotice(docForm.id, input, docForm.templateId || undefined) : store.addMeetingNotice(input, docForm.templateId || undefined)
  if (ok) docDialog.value = false
}
</script>

<style scoped>
.empty { padding: 12px 0; }
.dim { color: var(--text-3); font-size: 11px; }
.mono { font-family: var(--mono, ui-monospace, Menlo, monospace); font-size: 11px; }
.preview { white-space: pre-wrap; word-break: break-all; background: var(--bg-2, #1c2b44); border: 1px solid var(--line); border-radius: 6px; padding: 8px 10px; font-size: 12px; color: var(--text-1); max-height: 180px; overflow: auto; }
</style>
