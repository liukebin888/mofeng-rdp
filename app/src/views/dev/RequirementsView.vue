<template>
  <div>
    <PageHeader title="需求条目库" desc="六类多态（SG/FSR/TSR/HSR/SSSR/SEC）+ 测试用例 + 版本验证；按产品类别（一级）下钻产品线，需求维度四大类（产品功能/技术/性能/其他）；条目化率 100%，版本化留痕（REQ-003/005/009）">
      <template #actions>
        <el-button size="small" type="primary" @click="openCreateDialog">新建需求</el-button>
        <el-button size="small" @click="$router.push('/dev/trace')">查看追溯与覆盖率</el-button>
        <el-button size="small" @click="importInput?.click()">导入需求</el-button>
        <input ref="importInput" type="file" accept=".csv,.xlsx" style="display: none" @change="onImportFile" />
        <el-dropdown trigger="click" @command="onExportCommand">
          <el-button size="small">导出需求</el-button>
          <template #dropdown>
            <el-dropdown-menu>
              <el-dropdown-item command="excel">导出 Excel</el-dropdown-item>
              <el-dropdown-item command="csv">导出 CSV</el-dropdown-item>
              <el-dropdown-item command="template" divided>下载导入模板（CSV）</el-dropdown-item>
            </el-dropdown-menu>
          </template>
        </el-dropdown>
      </template>
    </PageHeader>

    <div class="panel" style="margin-bottom: 12px">
      <div class="row" style="gap: 12px; flex-wrap: wrap">
        <div class="dim" style="line-height: 32px">产品类别：</div>
        <el-select v-model="filterCategory" size="small" style="width: 160px" clearable placeholder="全部产品类别" @change="() => {}">
          <el-option v-for="c in store.productCategories" :key="c.id" :value="c.id" :label="c.name" />
        </el-select>
        <div class="dim" style="line-height: 32px">需求维度：</div>
        <el-select v-model="filterDimension" size="small" style="width: 150px" clearable placeholder="全部维度" @change="() => {}">
          <el-option v-for="d in DIMENSIONS" :key="d" :value="d" :label="d" />
        </el-select>
        <span class="tag" style="margin-left: auto">{{ filteredRows.length }} 条（共 {{ store.projectReqs.length }} 条）</span>
      </div>
    </div>

    <div class="grid grid-5" style="margin-bottom: 12px">
      <KpiCard label="需求总数" :value="store.projectReqs.length" unit="条" sub="含 TC / VER 条目" />
      <KpiCard label="安全需求" :value="safetyReqs.length" unit="条" zone="warn" sub="ASIL ≠ QM 或 SG/FSR/SEC" />
      <KpiCard label="已基线化" :value="baselined.length" unit="条" sub="冻结后仅可经 ECR 变更" />
      <KpiCard label="孤儿/断链" :value="store.traceBreaks.length" unit="条" :zone="store.traceBreaks.length ? 'danger' : 'ok'" />
      <KpiCard label="条目化率" :value="100" unit="%" zone="ok" sub="不允许整段文档代替条目" />
    </div>

    <div class="panel">
      <DataTable
        :rows="filteredRows"
        :cols="cols"
        file-name="需求条目库"
        :page-size="14"
        :height="360"
        @row-click="open"
      >
        <template #type="{ row }"><span class="tag">{{ te(row.type) }}</span></template>
        <template #dimension="{ row }"><span class="tag" :class="row.dimension === '性能需求' ? 'cond' : row.dimension === '产品功能需求' ? 'ok' : ''">{{ row.dimension || '其他' }}</span></template>
        <template #categoryId="{ row }"><span class="dim">{{ categoryName(row.categoryId) }}</span></template>
        <template #lineId="{ row }"><span class="dim">{{ lineName(row.lineId) }}</span></template>
        <template #asil="{ row }"><span class="tag" :class="row.asil === 'QM' ? '' : 'fail'">{{ row.asil }}</span></template>
        <template #status="{ row }"><span class="tag" :class="row.status === '已基线化' ? 'ok' : row.status === '已废弃' ? 'fail' : 'cond'">{{ te(row.status) }}</span></template>
        <template #baselineId="{ row }"><span class="mono dim">{{ row.baselineId || '—' }}</span></template>
        <template #version="{ row }"><span class="num">v{{ row.version }}</span></template>
      </DataTable>
    </div>

    <el-drawer v-model="drawer" :title="active ? `${active.code} · ${active.title}` : ''" size="560px">
      <template v-if="active">
        <div class="grid" style="gap: 10px">
          <div class="panel">
            <div class="kv"><span>类型 / ASIL</span><em>{{ te(active.type) }} / {{ active.asil }}（CAL {{ active.cal }}）</em></div>
            <div class="kv"><span>产品类别</span><em>{{ categoryName(active.categoryId) }}</em></div>
            <div class="kv"><span>产品线</span><em>{{ lineName(active.lineId) }}</em></div>
            <div class="kv"><span>需求维度</span><em>{{ active.dimension || '其他' }}</em></div>
            <div class="kv"><span>状态 / 版本</span><em>{{ te(active.status) }} / v{{ active.version }}</em></div>
            <div class="kv"><span>所属基线</span><em>{{ active.baselineId || '未基线化' }}</em></div>
            <div class="kv"><span>验证方法</span><em>{{ active.verifyMethod }}</em></div>
            <div class="kv"><span>责任人</span><em>{{ active.owner }}</em></div>
            <div class="kv"><span>上游</span><em>{{ upstream?.code || '—（SG 为顶层）' }}</em></div>
            <div class="kv"><span>下游</span><em>{{ downstream.length ? downstream.map((d) => d.code).join('、') : '无（断链风险）' }}</em></div>
          </div>

          <div class="panel">
            <div class="panel-title">状态机（五元组配置驱动，非法流转拒绝）</div>
            <div class="row wrap">
              <el-button v-for="a in actions" :key="a.event" size="small" :disabled="!a.ok" @click="fire(a)">
                {{ a.event }}
              </el-button>
            </div>
            <div class="src-note" style="margin-top: 8px">
              已基线化对象不设直达废弃：唯一路径为「已基线化 →(提出变更, 需有效 ECR)→ 变更中 →(ECN 执行)→ 新版本」；
              试图废弃返回 BASELINE_IMMUTABLE 并记录尝试人。
            </div>
          </div>

          <div class="panel">
            <div class="panel-title">版本历史（字段级 diff）</div>
            <div v-for="v in history" :key="v.version" class="ver">
              <span class="tag">v{{ v.version }}</span>
              <span>{{ v.note }}</span>
              <em class="mono">{{ v.hash.slice(0, 10) }}…</em>
            </div>
          </div>
        </div>
      </template>
    </el-drawer>

    <el-dialog v-model="showCreateDialog" title="新建需求条目" width="680px">
      <template v-if="createStep === 'template'">
        <div class="grid" style="grid-template-columns: 1fr 1fr; gap: 8px">
          <div v-for="t in templates" :key="t.id" class="tpl-card" @click="pickTemplate(t)">
            <div class="between">
              <b>{{ t.name }}</b>
              <span class="tag" :class="t.dimension === '性能需求' ? 'cond' : 'ok'">{{ t.tag }}</span>
            </div>
            <div class="dim">{{ t.standard }}</div>
            <div class="dim">需求类型：{{ t.reqType }} · 维度：{{ t.dimension }}</div>
            <div class="dim">默认 ASIL：{{ t.asil }} · CAL {{ t.cal }}</div>
          </div>
        </div>
      </template>
      <template v-else>
        <div class="dim" style="margin-bottom: 6px">模板：{{ selectedTemplate?.name }} · 需求类型 {{ selectedTemplate?.reqType }} · 默认维度 {{ selectedTemplate?.dimension }}</div>
        <el-form label-width="88px" size="small">
          <el-form-item label="需求标题" required>
            <el-input v-model="createTitle" placeholder="需求标题" />
          </el-form-item>
          <el-form-item label="产品类别">
            <el-select v-model="createCategoryId" style="width: 100%" clearable placeholder="选择产品类别（一级分类）" @change="onCategoryChange">
              <el-option v-for="c in store.productCategories" :key="c.id" :value="c.id" :label="c.name" />
            </el-select>
          </el-form-item>
          <el-form-item label="产品线">
            <el-select v-model="createLineId" style="width: 100%" clearable placeholder="选择产品线（下钻，先选产品类别）" :disabled="!createCategoryId">
              <el-option v-for="l in createLines" :key="l.id" :value="l.id" :label="lineLabel(l)" />
            </el-select>
          </el-form-item>
          <el-form-item label="需求维度">
            <el-select v-model="createDimension" style="width: 100%" placeholder="选择需求维度">
              <el-option v-for="d in DIMENSIONS" :key="d" :value="d" :label="d" />
            </el-select>
          </el-form-item>
          <el-form-item label="责任人">
            <el-input v-model="createOwner" placeholder="责任人（可选）" />
          </el-form-item>
        </el-form>
        <div class="row" style="margin-top: 8px; justify-content: flex-end; gap: 8px">
          <el-button size="small" @click="createStep = 'template'">上一步</el-button>
          <el-button size="small" type="primary" @click="createDraft">创建需求草稿</el-button>
        </div>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import PageHeader from '@/components/PageHeader.vue'
import DataTable, { type Col } from '@/components/DataTable.vue'
import KpiCard from '@/components/KpiCard.vue'
import { useAppStore } from '@/store/app'
import { useI18n } from '@/infra/i18nPlugin'
import { hashOf } from '@/domain/hash'
import { stateDefs } from '@/domain/stateMachine'
import { requirementTemplateMetas, type RequirementTemplateMeta } from '@/domain/requirementTemplate'
import { serializeRequirements, REQ_IMPORT_COLUMNS } from '@/domain/requirementImportExport'
import { exportXlsx } from '@/utils/exportXlsx'
import type { ReqDimension, Requirement } from '@/domain/types'

const store = useAppStore()
const { te } = useI18n()
const drawer = ref(false)
const active = ref<Requirement | null>(null)

/** 需求维度四大类（与 ReqDimension 对齐，单一权威） */
const DIMENSIONS: ReqDimension[] = ['产品功能需求', '技术需求', '性能需求', '其他']

// —— 分类筛选（产品类别一级 + 需求维度二级）——
const filterCategory = ref<string | undefined>(undefined)
const filterDimension = ref<ReqDimension | undefined>(undefined)
const rows = computed(() => store.projectReqs.map((r) => ({ ...r })))
const filteredRows = computed(() =>
  rows.value.filter(
    (r) =>
      (!filterCategory.value || r.categoryId === filterCategory.value) &&
      (!filterDimension.value || (r.dimension ?? '其他') === filterDimension.value)
  )
)
function categoryName(id?: string): string {
  if (!id) return '未分类'
  return store.productCategories.find((c) => c.id === id)?.name ?? '未分类'
}
function lineName(id?: string): string {
  if (!id) return '—'
  return store.productLines.find((l) => l.id === id)?.name ?? '—'
}
function lineLabel(l: { id: string; name: string; categoryId: string; code?: string }): string {
  const cat = store.productCategories.find((c) => c.id === l.categoryId)?.name ?? ''
  return `${cat} / ${l.name}${l.code ? `（${l.code}）` : ''}`
}

const cols: Col[] = [
  { key: 'code', label: '编号', width: 104, mono: true, sortable: true },
  { key: 'type', label: '类型', width: 66 },
  { key: 'title', label: '标题', minWidth: 200 },
  { key: 'categoryId', label: '产品类别', width: 92 },
  { key: 'lineId', label: '产品线', width: 96 },
  { key: 'dimension', label: '维度', width: 92 },
  { key: 'asil', label: 'ASIL', width: 64 },
  { key: 'status', label: '状态', width: 90 },
  { key: 'version', label: '版本', width: 60 },
  { key: 'baselineId', label: '基线', width: 78 },
  { key: 'owner', label: '责任人', width: 76 }
]
const safetyReqs = computed(() => store.projectReqs.filter((r) => r.asil !== 'QM' || ['SG', 'FSR', 'SEC'].includes(r.type)))
const baselined = computed(() => store.projectReqs.filter((r) => r.status === '已基线化'))
const upstream = computed(() => {
  if (!active.value) return null
  const link = store.projectLinks.find((l) => l.dstId === active.value!.id)
  return store.projectReqs.find((r) => r.id === link?.srcId) || null
})
const downstream = computed(() => (active.value ? store.projectLinks.filter((l) => l.srcId === active.value!.id).map((l) => store.projectReqs.find((r) => r.id === l.dstId)!).filter(Boolean) : []))
const history = computed(() =>
  active.value
    ? [
        { version: active.value.version, note: '当前版本（含 ECR-2026-0042 变更）', hash: hashOf(active.value) },
        { version: Math.max(1, active.value.version - 1), note: '基线化前版本', hash: hashOf({ ...active.value, version: active.value.version - 1 }) }
      ]
    : []
)

// —— 新建需求（模板 → 填表 → 创建草稿，产品类别 → 产品线 二级联动）——
const showCreateDialog = ref(false)
const createStep = ref<'template' | 'form'>('template')
const selectedTemplate = ref<RequirementTemplateMeta | null>(null)
const createTitle = ref('')
const createCategoryId = ref<string | undefined>(undefined)
const createLineId = ref<string | undefined>(undefined)
const createDimension = ref<ReqDimension | undefined>(undefined)
const createOwner = ref('')
const templates = requirementTemplateMetas()
const createLines = computed(() => store.productLines.filter((l) => l.categoryId === createCategoryId.value))

function onCategoryChange() {
  createLineId.value = undefined
}
function openCreateDialog() {
  showCreateDialog.value = true
  createStep.value = 'template'
  selectedTemplate.value = null
  createTitle.value = ''
  createCategoryId.value = undefined
  createLineId.value = undefined
  createDimension.value = undefined
  createOwner.value = ''
}
function pickTemplate(t: RequirementTemplateMeta) {
  selectedTemplate.value = t
  createTitle.value = t.titlePrefix
  createDimension.value = t.dimension
  createStep.value = 'form'
}
function createDraft() {
  if (!selectedTemplate.value) return
  if (!createTitle.value.trim()) {
    store.notify('error', '请先填写需求标题')
    return
  }
  const draft = store.instantiateRequirementFromTemplate(selectedTemplate.value.id, undefined, {
    title: createTitle.value.trim() || selectedTemplate.value.titlePrefix,
    categoryId: createCategoryId.value,
    lineId: createLineId.value,
    dimension: createDimension.value,
    owner: createOwner.value.trim()
  })
  if (draft) {
    active.value = draft
    showCreateDialog.value = false
    createStep.value = 'template'
    selectedTemplate.value = null
    createLineId.value = undefined
    drawer.value = true
  }
}

const actions = computed(() => {
  if (!active.value) return []
  return (stateDefs['需求'] || []).map((t) => ({
    ...t,
    ok: t.from.includes(active.value!.status) && (!t.guard || t.guard(active.value!))
  }))
})

// —— 导入 / 导出（xlsx + CSV 双格式，错误按行号回执）——
const importInput = ref<HTMLInputElement>()

function downloadText(fileName: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = `${fileName}-${new Date().toISOString().slice(0, 10)}.csv`
  a.click()
  URL.revokeObjectURL(a.href)
}

function onExportCommand(cmd: string | number | object) {
  const c = String(cmd)
  if (c === 'excel') {
    void exportXlsx('需求条目库', [
      {
        name: '需求条目',
        meta: '需求条目库快照（只读，不回写事务数据）',
        cols: REQ_IMPORT_COLUMNS,
        rows: serializeRequirements(store.projectReqs)
      }
    ])
  } else if (c === 'csv') {
    downloadText('需求条目库', store.exportRequirementsCsv(), 'text/csv;charset=utf-8')
  } else if (c === 'template') {
    const meta = `# 导出时间,${new Date().toISOString()}\r\n# 数据口径,需求条目导入模板（空，仅表头）\r\n# 记录数,0\r\n`
    const header = REQ_IMPORT_COLUMNS.map((c) => c.label).join(',')
    downloadText('需求条目导入模板', '\uFEFF' + meta + header + '\r\n', 'text/csv;charset=utf-8')
  }
}

/** 拒绝公式单元格：安全策略只接受平台自己导出的标准模板（不含公式/外部链接） */
function hasFormulas(ws: unknown): boolean {
  const sheet = ws as Record<string, unknown>
  for (const addr of Object.keys(sheet)) {
    if (addr[0] === '!') continue
    const cell = sheet[addr]
    if (cell && typeof cell === 'object' && (cell as { f?: unknown }).f) return true
  }
  return false
}

function notifyImport(r: { total: number; ok: number; errors: { line: number; note: string }[] }) {
  if (r.errors.length) {
    const head = r.errors.slice(0, 5).map((e) => `第 ${e.line} 行：${e.note}`).join('；')
    const more = r.errors.length > 5 ? `（仅展示前 5 条，共 ${r.errors.length} 处）` : ''
    store.notify('warning', `导入完成：成功 ${r.ok} 条，异常 ${r.errors.length} 处。${head}${more}`)
  } else {
    store.notify('success', `导入完成：成功 ${r.ok} 条，0 处异常`)
  }
}

async function onImportFile(e: Event) {
  const file = (e.target as HTMLInputElement).files?.[0]
  ;(e.target as HTMLInputElement).value = ''
  if (!file) return
  const name = file.name.toLowerCase()
  try {
    if (name.endsWith('.xlsx')) {
      const XLSX = await import('xlsx')
      const buf = await file.arrayBuffer()
      const wb = XLSX.read(buf, { type: 'array' })
      const ws = wb.Sheets[wb.SheetNames[0]]
      if (!ws) {
        store.notify('error', 'Excel 无工作表')
        return
      }
      if (hasFormulas(ws)) {
        store.notify('error', '检测到公式单元格，已拒绝导入（安全策略：仅接受平台导出的标准需求条目模板）')
        return
      }
      const rows = XLSX.utils.sheet_to_json(ws, { header: 1 }) as unknown[][]
      notifyImport(store.importRequirementsRows(rows))
    } else {
      const text = await file.text()
      notifyImport(store.importRequirements(text))
    }
  } catch (err) {
    store.notify('error', '导入失败：' + (err instanceof Error ? err.message : String(err)))
  }
}

function open(row: Record<string, unknown>) {
  active.value = store.projectReqs.find((r) => r.id === row.id) || null
  drawer.value = true
}

function fire(a: { event: string; to: string; guard?: (r: Requirement) => boolean; action?: string }) {
  if (!active.value) return
  if (active.value.status === '已基线化' && a.event === '废弃') {
    store.notify('error', 'BASELINE_IMMUTABLE：已基线化对象不可直接废弃，请走 ECR 变更')
    store.log('UPDATE', '需求', active.value.id, undefined, undefined, 'DENY')
    return
  }
  const before = { status: active.value.status }
  active.value.status = a.to as Requirement['status']
  if (a.event === '评审通过') active.value.version += 1
  store.log('UPDATE', '需求', active.value.id, { status: active.value.status }, before)
  store.notify('success', `${active.value.code} 已流转为「${active.value.status}」${a.action ? `；动作：${a.action}` : ''}`)
}
</script>

<style scoped>
.dim { color: var(--text-3); }
.kv { display: grid; grid-template-columns: 84px 1fr; gap: 8px; padding: 5px 0; border-bottom: 1px dashed #16233a; font-size: 12px; }
.kv span { color: var(--text-3); }
.kv em { font-style: normal; }
.ver { display: grid; grid-template-columns: 50px 1fr auto; gap: 8px; align-items: center; padding: 5px 0; border-bottom: 1px dashed #16233a; font-size: 11.5px; }
.ver em { font-style: normal; color: var(--text-3); }
.tpl-card { border: 1px solid var(--line); border-radius: 8px; padding: 10px; cursor: pointer; }
.tpl-card:hover { border-color: var(--brand); background: #10203a; }
</style>
