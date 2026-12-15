<template>
  <div>
    <PageHeader title="图纸" desc="图纸台账 + 图文档受控审签（草稿 → 会签中 → 已发布 → 已作废）；图纸为受控文档的「图纸」专业形态，会签 / 否决 / 发布 / 升版判定复用 docEngine 单一权威">
      <template #actions>
        <el-button size="small" type="primary" @click="openNew">新建图纸</el-button>
      </template>
    </PageHeader>

    <div class="grid grid-4" style="margin-bottom: 12px">
      <KpiCard label="图纸总数" :value="kpis.total" unit="份" />
      <KpiCard label="已发布" :value="kpis.published" unit="份" zone="ok" />
      <KpiCard label="会签中" :value="kpis.inSignoff" unit="份" zone="warn" />
      <KpiCard label="草稿" :value="kpis.draft" unit="份" zone="cond" />
    </div>

    <div class="panel">
      <div class="panel-title">图纸台账</div>
      <el-table :data="drawings" size="small" empty-text="暂无图纸，点击新建">
        <el-table-column prop="drawingNo" label="图号" width="120" />
        <el-table-column prop="name" label="图名" min-width="160" />
        <el-table-column prop="format" label="格式" width="80" />
        <el-table-column prop="version" label="版本" width="70" />
        <el-table-column label="状态" width="90">
          <template #default="{ row }"><span class="tag" :class="statusClass(row.status)">{{ row.status }}</span></template>
        </el-table-column>
        <el-table-column label="关联物料" width="130">
          <template #default="{ row }"><span class="mono">{{ row.materialCode || '—' }}</span></template>
        </el-table-column>
        <el-table-column label="操作" width="230">
          <template #default="{ row }">
            <el-button v-if="row.status === '草稿'" size="small" type="primary" @click="store.submitDrawingForSignoff(row.id)">发起会签</el-button>
            <template v-if="row.status === '会签中'">
              <el-button size="small" @click="sign(row)">登记会签</el-button>
              <el-button size="small" type="success" @click="store.publishDrawing(row.id)">发布</el-button>
            </template>
            <el-button v-if="row.status === '已发布'" size="small" type="warning" @click="revisionUp(row)">升版</el-button>
            <el-button size="small" type="danger" text @click="store.deleteDrawing(row.id)">删除</el-button>
            <span v-if="row.status === '已作废'" class="dim">—</span>
          </template>
        </el-table-column>
      </el-table>
    </div>

    <el-dialog v-model="dialog" title="新建图纸" width="480px">
      <el-form label-width="100px" size="small">
        <el-form-item label="图号" required>
          <el-input :model-value="nextNo" disabled placeholder="自动生成" />
        </el-form-item>
        <el-form-item label="图名" required>
          <el-input v-model="form.name" placeholder="如：主控电路板装配图" />
        </el-form-item>
        <el-form-item label="格式" required>
          <el-select v-model="form.format" placeholder="选择图档格式" style="width: 100%">
            <el-option v-for="f in FORMATS" :key="f" :value="f" :label="f" />
          </el-select>
        </el-form-item>
        <el-form-item label="版本">
          <el-input v-model="form.version" />
        </el-form-item>
        <el-form-item label="关联物料号">
          <el-input v-model="form.materialCode" placeholder="可选，关联 E-BOM 物料" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button size="small" @click="dialog = false">取消</el-button>
        <el-button size="small" type="primary" @click="create">确定</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import PageHeader from '@/components/PageHeader.vue'
import KpiCard from '@/components/KpiCard.vue'
import { useAppStore } from '@/store/app'
import { drawingKpis, nextDrawingNo } from '@/domain/drawing'
import type { Drawing } from '@/domain/drawing'

const FORMATS = ['PDF', 'DWG', 'DXF', 'STEP', 'IGES']

const store = useAppStore()

const drawings = computed(() => store.projectDrawings)
const kpis = computed(() => drawingKpis(drawings.value))
const nextNo = computed(() => nextDrawingNo(drawings.value))

const dialog = ref(false)
const form = reactive({
  name: '',
  format: 'PDF' as string,
  version: 'A',
  materialCode: ''
})

function openNew() {
  form.name = ''
  form.format = 'PDF'
  form.version = 'A'
  form.materialCode = ''
  dialog.value = true
}

function create() {
  if (!store.createDrawing({ name: form.name, format: form.format, version: form.version, materialCode: form.materialCode })) return
  dialog.value = false
}

function sign(row: Drawing) {
  store.signDrawing(row.id, store.currentUser.roleName || '设计')
}

function revisionUp(row: Drawing) {
  store.revisionUpDrawing(row.id, bumpVersion(row.version))
}

function bumpVersion(v: string): string {
  const m = /^[A-Z]$/.test(v) ? v : 'A'
  return String.fromCharCode(m.charCodeAt(0) + 1)
}

function statusClass(s: string) {
  if (s === '已发布') return 'ok'
  if (s === '会签中') return 'warn'
  if (s === '草稿') return 'cond'
  return 'fail'
}
</script>

<style scoped>
.dim { color: var(--text-3); font-size: 11px; }
</style>
