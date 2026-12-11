<template>
  <div>
    <PageHeader title="会议与通知" desc="会议策划→决议条目化→转任务（COM-005~008）｜通知模板（标题/正文/落款三段）→ 通知单据（发件要素）">
      <template #actions>
        <template v-if="mainTab === 'resolution'">
          <el-button size="small" type="primary" @click="openMeeting">新建会议</el-button>
          <el-button size="small" plain @click="openNoticeFromResolution">新增通知</el-button>
        </template>
        <template v-else>
          <el-button size="small" plain @click="openNoticeTemplate()">新建模板</el-button>
          <el-button size="small" type="primary" @click="openNotice()">新建通知</el-button>
        </template>
      </template>
    </PageHeader>

    <el-tabs v-model="mainTab">
      <!-- 会议与决议 -->
      <el-tab-pane label="会议与决议" name="resolution">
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
            <div v-else class="dim" style="margin-top: 4px">— 暂无决议 —</div>
          </div>
        </div>
      </el-tab-pane>

      <!-- 通知 -->
      <el-tab-pane label="通知" name="notice">
        <div class="grid grid-4" style="margin-bottom: 12px">
          <KpiCard label="通知单据" :value="noticeKpi.total" unit="份" />
          <KpiCard label="草稿" :value="noticeKpi.byStatus['草稿'] ?? 0" unit="份" :zone="(noticeKpi.byStatus['草稿'] ?? 0) ? 'cond' : 'ok'" />
          <KpiCard label="已发送" :value="noticeKpi.byStatus['已发送'] ?? 0" unit="份" zone="brand" />
          <KpiCard label="已归档" :value="noticeKpi.byStatus['已归档'] ?? 0" unit="份" zone="ok" />
        </div>

        <el-tabs v-model="noticeTab">
          <el-tab-pane label="通知模板" name="tpl">
            <div class="panel">
              <div class="panel-title" v-pre>会议通知模板（结构化三段：标题 / 正文 / 落款；正文可引用 {{会议名称}}/{{时间}}/{{地点}}/{{主持人}}/{{参会人}}/{{议题}}/{{附件}}，落款可引用 {{发出单位}}/{{联系人}}/{{联系电话}}/{{日期}}）</div>
              <el-table :data="store.meetingNoticeTemplates" size="small">
                <el-table-column prop="code" label="编号" width="100" />
                <el-table-column prop="name" label="模板名称" min-width="140" />
                <el-table-column prop="title" label="标题" min-width="180" show-overflow-tooltip />
                <el-table-column prop="body" label="正文" min-width="240" show-overflow-tooltip />
                <el-table-column prop="closing" label="落款" min-width="180" show-overflow-tooltip />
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
              <div class="panel-title">会议通知单据（基于模板创建，关联已有会议自动带入会议名称/时间/主持人/参会人/议题；发件要素可从模板落款继承默认值）</div>
              <el-table :data="store.meetingNotices" size="small">
                <el-table-column prop="code" label="编号" width="100" />
                <el-table-column prop="noticeNo" label="通知编号" min-width="140" show-overflow-tooltip />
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
      </el-tab-pane>
    </el-tabs>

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

    <!-- 通知模板编辑 -->
    <el-dialog v-model="tplDialog" title="会议通知模板" width="560px">
      <el-form label-position="top" size="small">
        <el-form-item label="模板名称"><el-input v-model="tplForm.name" placeholder="如：常规会议通知" /></el-form-item>
        <el-form-item label="标题（可引用 {{会议名称}}）">
          <el-input v-model="tplForm.title" type="textarea" :rows="2" placeholder="关于召开{{会议名称}}的通知" />
        </el-form-item>
        <el-form-item label="正文（可引用 {{会议名称}}/{{时间}}/{{地点}}/{{主持人}}/{{参会人}}/{{议题}}/{{附件}}）">
          <el-input v-model="tplForm.body" type="textarea" :rows="6" placeholder="会议名称：{{会议名称}}&#10;会议时间：{{时间}}&#10;会议地点：{{地点}}&#10;主持人：{{主持人}}&#10;参会人：{{参会人}}&#10;议题：{{议题}}&#10;附件：{{附件}}" />
        </el-form-item>
        <el-form-item label="落款（可引用 {{发出单位}}/{{联系人}}/{{联系电话}}/{{日期}}；具体文本可作发件要素默认值）">
          <el-input v-model="tplForm.closing" type="textarea" :rows="4" placeholder="发出单位：{{发出单位}}&#10;联系人：{{联系人}}&#10;联系电话：{{联系电话}}&#10;日期：{{日期}}" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button size="small" @click="tplDialog = false">取消</el-button>
        <el-button size="small" type="primary" @click="submitTemplate">保存模板</el-button>
      </template>
    </el-dialog>

    <!-- 通知单据编辑 -->
    <el-dialog v-model="docDialog" title="会议通知单据" width="680px">
      <el-form label-position="top" size="small">
        <el-form-item label="关联会议（自动带入会议信息）">
          <el-select v-model="docForm.meetingId" size="small" style="width: 100%" placeholder="选择已有会议" @change="fillFromMeeting">
            <el-option v-for="m in store.projectMeetings" :key="m.id" :value="m.id" :label="`${m.code} ${m.title}`" />
          </el-select>
        </el-form-item>
        <el-form-item label="通知模板">
          <el-select v-model="docForm.templateId" size="small" style="width: 100%" clearable placeholder="选择模板（可选，发件要素自动带入落款默认值）" @change="applyTemplateDefaults">
            <el-option v-for="t in store.meetingNoticeTemplates" :key="t.id" :value="t.id" :label="`${t.code} ${t.name}`" />
          </el-select>
        </el-form-item>

        <el-divider content-position="left">发件要素（可从模板落款继承默认值，可再编辑）</el-divider>
        <el-form-item label="通知编号"><el-input v-model="docForm.noticeNo" placeholder="如：研发〔2026〕3号" /></el-form-item>
        <el-form-item label="发出单位"><el-input v-model="docForm.sender" placeholder="发出单位" /></el-form-item>
        <el-form-item label="联系人"><el-input v-model="docForm.contact" placeholder="联系人" /></el-form-item>
        <el-form-item label="联系电话"><el-input v-model="docForm.phone" placeholder="联系电话" /></el-form-item>

        <el-divider content-position="left">会议要素</el-divider>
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
import { computed, defineComponent, h, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import PageHeader from '@/components/PageHeader.vue'
import KpiCard from '@/components/KpiCard.vue'
import PersonSelect from '@/components/PersonSelect.vue'
import { useAppStore } from '@/store/app'
import { useI18n } from '@/infra/i18nPlugin'
import {
  noticeKpis,
  noticeTemplateParts,
  noticeTemplateValues,
  renderNoticeContent,
  senderDefaultsFromClosing,
  type MeetingNotice,
  type MeetingNoticeTemplate
} from '@/domain/meetingDoc'
import type { ResolutionItem } from '@/domain/types'

const store = useAppStore()
const { te } = useI18n()

const mainTab = ref('resolution')

// ===================== 会议与决议 =====================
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

/** 「会议与决议」tab 的「新增通知」：切到通知 tab 并弹出新建通知单据（决议台账/功能保留在会议 tab） */
function openNoticeFromResolution() {
  mainTab.value = 'notice'
  noticeTab.value = 'doc'
  openNotice()
}

// 决议行组件：展示条目 + 转任务/关闭动作（COM-007/008）
const ResolutionRow = defineComponent({
  props: { resolution: { type: Object as () => ResolutionItem | undefined, required: true } },
  setup(props) {
    const router = useRouter()
    const goTasks = () => router.push('/workbench/tasks')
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
            ? h('button', { class: 'mini-btn', onClick: () => { if (store.resolutionToTask(r.id)) { goTasks() } } }, '转任务')
            : r.taskId
              ? h('button', { class: 'mini-btn', onClick: goTasks }, '查看任务')
              : null,
          r.status === '执行中' || r.status === '待执行'
            ? h('button', { class: 'mini-btn', onClick: () => { const ev = window.prompt('填写关闭证据（无证据关闭被拒 COM-008）'); if (ev) store.closeResolution(r.id, ev) } }, '关闭')
            : null
        ])
      ])
    }
  }
})

// ===================== 通知 =====================
const noticeTab = ref('tpl')
const noticeKpi = computed(() => noticeKpis(store.meetingNotices))

// —— 模板 ——
const tplDialog = ref(false)
const tplForm = reactive({ id: '', name: '', title: '', body: '', closing: '' })

function openNoticeTemplate(row?: MeetingNoticeTemplate) {
  tplForm.id = row?.id ?? ''
  tplForm.name = row?.name ?? ''
  const parts = noticeTemplateParts(row)
  tplForm.title = parts.title
  tplForm.body = parts.body
  tplForm.closing = parts.closing
  tplDialog.value = true
}

function submitTemplate() {
  const input = { name: tplForm.name, title: tplForm.title, body: tplForm.body, closing: tplForm.closing }
  const ok = tplForm.id ? store.updateNoticeTemplate(tplForm.id, input) : store.addNoticeTemplate(input)
  if (ok) tplDialog.value = false
}

// —— 单据 ——
const docDialog = ref(false)
const docForm = reactive({ id: '', meetingId: '', templateId: '', noticeNo: '', sender: '', contact: '', phone: '', title: '', date: '', location: '', host: '', attendees: [] as string[], agenda: '', attachmentsText: '' })

function resetDoc() {
  docForm.id = ''
  docForm.meetingId = ''
  docForm.templateId = ''
  docForm.noticeNo = ''
  docForm.sender = ''
  docForm.contact = ''
  docForm.phone = ''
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
    docForm.noticeNo = row.noticeNo ?? ''
    docForm.sender = row.sender ?? ''
    docForm.contact = row.contact ?? ''
    docForm.phone = row.phone ?? ''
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

/** 选模板后自动带入落款发件要素默认值（仅填空白字段，可再编辑） */
function applyTemplateDefaults(templateId: string) {
  const tpl = store.meetingNoticeTemplates.find((t) => t.id === templateId)
  if (!tpl) return
  const d = senderDefaultsFromClosing(tpl.closing)
  if (!docForm.noticeNo && d.noticeNo) docForm.noticeNo = d.noticeNo
  if (!docForm.sender && d.sender) docForm.sender = d.sender
  if (!docForm.contact && d.contact) docForm.contact = d.contact
  if (!docForm.phone && d.phone) docForm.phone = d.phone
}

function splitLines(s: string): string[] {
  return s.split('\n').map((x) => x.trim()).filter(Boolean)
}

const preview = computed(() => {
  const tpl = store.meetingNoticeTemplates.find((t) => t.id === docForm.templateId)
  return renderNoticeContent(noticeTemplateParts(tpl), noticeTemplateValues({
    title: docForm.title,
    date: docForm.date,
    location: docForm.location,
    host: docForm.host,
    attendees: docForm.attendees,
    agenda: docForm.agenda,
    attachments: splitLines(docForm.attachmentsText),
    noticeNo: docForm.noticeNo,
    sender: docForm.sender,
    contact: docForm.contact,
    phone: docForm.phone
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
    attachments: splitLines(docForm.attachmentsText),
    noticeNo: docForm.noticeNo,
    sender: docForm.sender,
    contact: docForm.contact,
    phone: docForm.phone
  }
  const ok = docForm.id ? store.updateMeetingNotice(docForm.id, input, docForm.templateId || undefined) : store.addMeetingNotice(input, docForm.templateId || undefined)
  if (ok) docDialog.value = false
}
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
.mono { font-family: var(--mono, ui-monospace, Menlo, monospace); font-size: 11px; }
.res-acts { display: flex; gap: 6px; }
.mini-btn { padding: 2px 8px; font-size: 11px; border: 1px solid var(--line); border-radius: 4px; background: var(--bg-2); color: var(--text-1); cursor: pointer; }
.mini-btn:hover { border-color: var(--brand); color: var(--brand); }
.preview { white-space: pre-wrap; word-break: break-all; background: var(--bg-2, #1c2b44); border: 1px solid var(--line); border-radius: 6px; padding: 8px 10px; font-size: 12px; color: var(--text-1); max-height: 180px; overflow: auto; }
</style>
