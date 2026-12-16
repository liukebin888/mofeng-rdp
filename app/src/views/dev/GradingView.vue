<template>
  <div>
    <PageHeader title="分级判定" desc="13 行真值表逐行匹配（附录 C），命中即返回；12 组已知组合回归验证一致率必须 100%（CLS-002）">
      <template #actions>
        <el-button size="small" @click="runRegression">运行 12 组回归验证</el-button>
        <el-button size="small" @click="openModuleLib">功能模块库</el-button>
        <el-button size="small" @click="openCategoryLib">功能种类</el-button>
        <el-button size="small" type="primary" @click="openDialog">新建产品等级判定</el-button>
      </template>
    </PageHeader>

    <div class="grid grid-4" style="margin-bottom: 12px">
      <KpiCard label="当前项目等级" :value="store.currentProject.level || '未定级'" :zone="'brand'" :sub="`命中第 ${store.currentProject.grading?.result.hitRowNo || '—'} 行`" />
      <KpiCard label="判定表版本" :value="'APX-C-2026.10'" :sub="'与 SRS 附录 C 同源'" />
      <KpiCard label="回归一致率" :value="regression.rate" unit="%" :zone="regression.rate === 100 ? 'ok' : 'danger'" :sub="`${regression.pass}/${regression.total} 组一致`" />
      <KpiCard label="判定单数" :value="String(store.projectGradings.length)" :zone="'brand'" :sub="'本产品等级判定留档'" />
    </div>

    <div class="grid" style="grid-template-columns: 1.15fr 1fr; align-items: start">
      <div class="panel">
        <div class="panel-title">13 行真值表（唯一依据，代码不得另写表达式）</div>
        <el-table :data="GRADING_ROWS" size="small" height="470" :row-class-name="rowClass">
          <el-table-column prop="no" label="#" width="42" />
          <el-table-column prop="text" label="组合条件 → 判定" min-width="330" show-overflow-tooltip />
          <el-table-column label="等级" width="64">
            <template #default="{ row }"><span class="tag" :class="'l' + row.level.slice(1)">{{ te(row.level) }}</span></template>
          </el-table-column>
          <el-table-column prop="control" label="管控要点" min-width="180" show-overflow-tooltip />
        </el-table>
      </div>

      <div class="grid" style="gap: 12px">
        <div class="panel">
          <div class="panel-title">回归验证明细（12 组已知组合）</div>
          <div v-for="c in regression.cases" :key="c.no" class="case">
            <span class="mono dim">#{{ c.no }}</span>
            <span class="cond">{{ c.desc }}</span>
            <b>{{ c.expected }}</b>
            <span class="arrow">→</span>
            <b :class="c.actual === c.expected ? 'ok' : 'bad'">{{ c.actual }}</b>
            <span class="tag" :class="c.actual === c.expected ? 'ok' : 'fail'">{{ c.actual === c.expected ? '一致' : '不一致' }}</span>
          </div>
        </div>

        <div class="panel">
          <div class="panel-title">判定留痕（CLS-007）</div>
          <div class="kv"><span>项目</span><em>{{ store.currentProject.code }} · {{ store.currentProject.name }}</em></div>
          <div class="kv"><span>五项输入</span><em class="mono">{{ JSON.stringify(store.currentProject.grading?.input) }}</em></div>
          <div class="kv"><span>命中行</span><em>第 {{ store.currentProject.grading?.result.hitRowNo }} 行</em></div>
          <div class="kv"><span>判定依据</span><em>{{ store.currentProject.grading?.result.basis }}</em></div>
          <div class="kv"><span>判定人/时间</span><em>{{ store.currentProject.grading?.result.trace.decidedBy }} · {{ store.currentProject.grading?.result.trace.decidedAt.slice(0, 19).replace('T', ' ') }}</em></div>
          <div class="kv"><span>快照哈希</span><em class="mono">{{ store.currentProject.grading?.result.trace.snapshotHash }}</em></div>
          <div class="src-note" style="margin-top: 10px">
            判定结果写入项目基线（CLS-004）；缺任一项输入即「未定级」并阻断 Gate1，禁止默认 L3/L4。
          </div>
        </div>
      </div>
    </div>

    <div class="panel" style="margin-top: 12px">
      <div class="panel-title">判定单列表（产品信息 + 勾选模块 + 五项输入 + 命中行 + 等级 + 判定人/时间）</div>
      <el-table :data="store.projectGradings" size="small" height="320" @row-click="showDetail" style="cursor: pointer">
        <el-table-column prop="id" label="编号" width="180" />
        <el-table-column prop="productName" label="产品名称" min-width="150" show-overflow-tooltip />
        <el-table-column label="产品线" min-width="120" show-overflow-tooltip>
          <template #default="{ row }">{{ productLineName(row.productLineId) }}</template>
        </el-table-column>
        <el-table-column label="模块数" width="72" align="center">
          <template #default="{ row }">{{ row.moduleIds.length }}</template>
        </el-table-column>
        <el-table-column label="等级" width="72" align="center">
          <template #default="{ row }"><span class="tag" :class="levelTag(row.result.level)">{{ row.result.level || '未定级' }}</span></template>
        </el-table-column>
        <el-table-column label="命中行" width="72" align="center">
          <template #default="{ row }">第 {{ row.result.hitRowNo }} 行</template>
        </el-table-column>
        <el-table-column prop="decidedBy" label="判定人" width="110" show-overflow-tooltip />
        <el-table-column label="时间" width="160">
          <template #default="{ row }">{{ fmtTime(row.decidedAt) }}</template>
        </el-table-column>
      </el-table>
      <div v-if="!store.projectGradings.length" class="src-note" style="margin-top: 8px">暂无判定单，点击右上角「新建产品等级判定」创建。</div>
    </div>

    <el-dialog v-model="dialogVisible" title="新建产品等级判定" width="760px" :close-on-click-modal="false" append-to-body>
      <el-form label-width="88px">
        <el-divider content-position="left">产品信息</el-divider>
        <el-row :gutter="12">
          <el-col :span="12">
            <el-form-item label="产品名称" required>
              <el-input v-model="form.productName" placeholder="产品名称（必填）" />
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="产品线">
              <el-select v-model="form.productLineId" placeholder="产品线（可选）" clearable style="width: 100%">
                <el-option v-for="l in store.productLines" :key="l.id" :label="l.name" :value="l.id" />
              </el-select>
            </el-form-item>
          </el-col>
        </el-row>
        <el-row :gutter="12">
          <el-col :span="12">
            <el-form-item label="型号">
              <el-input v-model="form.model" placeholder="型号（可选）" />
            </el-form-item>
          </el-col>
        </el-row>

        <el-divider content-position="left">功能模块（勾选该产品具备的模块）</el-divider>
        <el-form-item label="功能模块" required>
          <el-checkbox-group v-model="form.moduleIds" style="width: 100%">
            <div v-for="g in modulesByCategory" :key="g.category" class="mod-group">
              <div class="mod-cat">{{ g.category }}</div>
              <el-checkbox v-for="m in g.modules" :key="m.id" :label="m.id" class="mod-check">{{ m.name }}</el-checkbox>
            </div>
          </el-checkbox-group>
        </el-form-item>
        <div class="src-note">
          提交后系统自动聚合模块属性推导五项输入，调用 13 行真值表查表定级（CLS-002）；判定等级仅由查表结果决定。
        </div>
      </el-form>

      <template #footer>
        <el-button @click="dialogVisible = false">取消</el-button>
        <el-button type="primary" @click="submit">提交判定</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="moduleLibVisible" title="功能模块库（电路功能块级）" width="860px" :close-on-click-modal="false" append-to-body>
      <el-form label-width="88px" style="margin-bottom: 12px">
        <el-row :gutter="12">
          <el-col :span="6">
            <el-form-item label="模块名称" required>
              <el-input v-model="moduleForm.name" placeholder="如：CAN 收发电路" />
            </el-form-item>
          </el-col>
          <el-col :span="6">
            <el-form-item label="模块大类" required>
              <el-select v-model="moduleForm.category" placeholder="选择大类" style="width: 100%">
                <el-option v-for="c in store.productModuleCategories" :key="c.id" :label="c.name" :value="c.name" />
              </el-select>
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="判定属性">
              <el-checkbox v-model="moduleForm.hasSoftware">含自研软件</el-checkbox>
              <el-checkbox v-model="moduleForm.safetyRelated">安全相关</el-checkbox>
              <el-checkbox v-model="moduleForm.calContribute">对外通信</el-checkbox>
            </el-form-item>
          </el-col>
        </el-row>
        <el-row>
          <el-col :span="24" style="text-align: right">
            <el-button size="small" @click="resetModuleForm">重置</el-button>
            <el-button size="small" type="primary" @click="saveModule">{{ editingModuleId ? '保存修改' : '新增模块' }}</el-button>
          </el-col>
        </el-row>
      </el-form>

      <el-table :data="store.productModules" size="small" height="380">
        <el-table-column prop="name" label="模块名称" min-width="150" show-overflow-tooltip />
        <el-table-column prop="category" label="大类" width="80" align="center">
          <template #default="{ row }"><span class="tag">{{ row.category }}</span></template>
        </el-table-column>
        <el-table-column label="含自研软件" width="92" align="center">
          <template #default="{ row }">{{ row.hasSoftware ? '是' : '否' }}</template>
        </el-table-column>
        <el-table-column label="安全相关" width="82" align="center">
          <template #default="{ row }">{{ row.safetyRelated ? '是' : '否' }}</template>
        </el-table-column>
        <el-table-column label="对外通信" width="82" align="center">
          <template #default="{ row }">{{ row.calContribute ? '是' : '否' }}</template>
        </el-table-column>
        <el-table-column label="操作" width="130" align="center">
          <template #default="{ row }">
            <el-button size="small" text type="primary" @click="startEdit(row)">编辑</el-button>
            <el-button size="small" text type="danger" @click="removeModule(row)">删除</el-button>
          </template>
        </el-table-column>
      </el-table>
      <div class="src-note" style="margin-top: 8px">模块库为全局维护：新增/编辑实时生效于新建判定勾选；已被判定单引用的模块不可删除（保留历史可追溯）。</div>

      <template #footer>
        <el-button @click="moduleLibVisible = false">关闭</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="categoryLibVisible" title="功能种类（大类，可增删改）" width="720px" :close-on-click-modal="false" append-to-body>
      <el-form label-width="88px" style="margin-bottom: 12px">
        <el-row :gutter="12">
          <el-col :span="8">
            <el-form-item label="种类名称" required>
              <el-input v-model="categoryForm.name" placeholder="如：射频" />
            </el-form-item>
          </el-col>
          <el-col :span="16">
            <el-form-item label="判定属性">
              <el-checkbox v-model="categoryForm.hasSoftware">含自研软件</el-checkbox>
              <el-checkbox v-model="categoryForm.safetyRelated">安全相关</el-checkbox>
              <el-checkbox v-model="categoryForm.calContribute">对外通信</el-checkbox>
              <el-checkbox v-model="categoryForm.isNewArch">新架构</el-checkbox>
            </el-form-item>
          </el-col>
        </el-row>
        <el-row>
          <el-col :span="24" style="text-align: right">
            <el-button size="small" @click="resetCategoryForm">重置</el-button>
            <el-button size="small" type="primary" @click="saveCategory">{{ editingCategoryId ? '保存修改' : '新增种类' }}</el-button>
          </el-col>
        </el-row>
      </el-form>

      <el-table :data="store.productModuleCategories" size="small" height="360">
        <el-table-column prop="name" label="种类名称" min-width="120" show-overflow-tooltip />
        <el-table-column label="判定属性" min-width="260">
          <template #default="{ row }">
            <span v-if="row.hasSoftware" class="tag">含软件</span>
            <span v-if="row.safetyRelated" class="tag">安全相关</span>
            <span v-if="row.calContribute" class="tag">对外通信</span>
            <span v-if="row.isNewArch" class="tag">新架构</span>
            <span v-if="!row.hasSoftware && !row.safetyRelated && !row.calContribute && !row.isNewArch" class="dim">纯硬件</span>
          </template>
        </el-table-column>
        <el-table-column label="操作" width="130" align="center">
          <template #default="{ row }">
            <el-button size="small" text type="primary" @click="startEditCategory(row)">编辑</el-button>
            <el-button size="small" text type="danger" @click="removeCategory(row)">删除</el-button>
          </template>
        </el-table-column>
      </el-table>
      <div class="src-note" style="margin-top: 8px">功能种类带判定属性：推导等级时按「种类属性 + 模块属性」聚合（任一为 true 即抬升）；仍被模块引用的种类不可删除。</div>

      <template #footer>
        <el-button @click="categoryLibVisible = false">关闭</el-button>
      </template>
    </el-dialog>

    <el-drawer v-model="detailVisible" :title="selected ? `判定单 ${selected.id}` : '判定单详情'" size="560px">
      <template v-if="selected">
        <div class="panel">
          <div class="panel-title">产品信息</div>
          <div class="kv"><span>产品名称</span><em>{{ selected.productName }}</em></div>
          <div class="kv"><span>产品线</span><em>{{ productLineName(selected.productLineId) }}</em></div>
          <div class="kv"><span>型号</span><em>{{ selected.model || '—' }}</em></div>
          <div class="kv"><span>勾选模块</span><em>{{ moduleNames(selected.moduleIds).join('、') }}</em></div>
        </div>
        <div class="panel" style="margin-top: 12px">
          <div class="panel-title">五项输入（推导）</div>
          <div class="kv"><span>ASIL</span><em>{{ selected.input.asil }}</em></div>
          <div class="kv"><span>CAL</span><em>{{ selected.input.cal }}</em></div>
          <div class="kv"><span>自研软件</span><em>{{ selected.input.selfDev }}</em></div>
          <div class="kv"><span>新架构</span><em>{{ selected.input.newArch ? '是' : '否' }}</em></div>
          <div class="kv"><span>客户强制</span><em>{{ selected.input.customerSafety ? '是' : '否' }}</em></div>
        </div>
        <div class="panel" style="margin-top: 12px">
          <div class="panel-title">判定结果</div>
          <div class="kv"><span>等级</span><em><span class="tag" :class="levelTag(selected.result.level)">{{ selected.result.level || '未定级' }}</span></em></div>
          <div class="kv"><span>命中行</span><em>第 {{ selected.result.hitRowNo }} 行</em></div>
          <div class="kv"><span>命中行文本</span><em>{{ selected.result.trace.hitRowText }}</em></div>
          <div class="kv"><span>判定依据</span><em>{{ selected.result.basis }}</em></div>
          <div class="kv"><span>管控要点</span><em>{{ selected.result.controlPoints }}</em></div>
          <div class="kv"><span>判定人/时间</span><em>{{ selected.decidedBy }} · {{ fmtTime(selected.decidedAt) }}</em></div>
          <div class="kv"><span>快照哈希</span><em class="mono">{{ selected.result.trace.snapshotHash }}</em></div>
        </div>
      </template>
    </el-drawer>
  </div>
</template>

<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import PageHeader from '@/components/PageHeader.vue'
import KpiCard from '@/components/KpiCard.vue'
import { useAppStore } from '@/store/app'
import { useI18n } from '@/infra/i18nPlugin'
import { GRADING_ROWS, grade } from '@/domain/grading'
import { type ProductModule, type ProductGradingRecord, type ProductModuleCategory } from '@/domain/productGrading'
import type { GradingInput, Level } from '@/domain/types'

const store = useAppStore()
const { te } = useI18n()

interface Case { no: number; desc: string; input: GradingInput; expected: Level }
const CASES: Case[] = [
  { no: 1, desc: 'ASIL B / CAL2 / 自研 / 新架构', input: { asil: 'B', cal: 2, selfDev: 'FULL', newArch: true, customerSafety: false }, expected: 'L1' },
  { no: 2, desc: 'ASIL A / CAL3 / 自研', input: { asil: 'A', cal: 3, selfDev: 'FULL', newArch: false, customerSafety: false }, expected: 'L1' },
  { no: 3, desc: 'QM / CAL4 / 自研', input: { asil: 'QM', cal: 4, selfDev: 'FULL', newArch: false, customerSafety: false }, expected: 'L1' },
  { no: 4, desc: 'ASIL A / CAL2 / 自研', input: { asil: 'A', cal: 2, selfDev: 'FULL', newArch: false, customerSafety: false }, expected: 'L2' },
  { no: 5, desc: 'QM / CAL1 / 自研', input: { asil: 'QM', cal: 1, selfDev: 'FULL', newArch: false, customerSafety: false }, expected: 'L2' },
  { no: 6, desc: 'ASIL A / CAL0 / 自研', input: { asil: 'A', cal: 0, selfDev: 'FULL', newArch: false, customerSafety: false }, expected: 'L2' },
  { no: 7, desc: 'QM / CAL0 / 自研 / 新架构', input: { asil: 'QM', cal: 0, selfDev: 'FULL', newArch: true, customerSafety: false }, expected: 'L2' },
  { no: 8, desc: 'QM / CAL0 / 仅参数 / 无客户要求', input: { asil: 'QM', cal: 0, selfDev: 'PARAM_ONLY', newArch: false, customerSafety: false }, expected: 'L3' },
  { no: 9, desc: 'QM / CAL0 / 仅参数 / 客户强制', input: { asil: 'QM', cal: 0, selfDev: 'PARAM_ONLY', newArch: false, customerSafety: true }, expected: 'L2' },
  { no: 10, desc: 'QM / CAL0 / 纯硬件', input: { asil: 'QM', cal: 0, selfDev: 'NONE_HW', newArch: false, customerSafety: false }, expected: 'L4' },
  { no: 11, desc: 'QM / CAL0 / 纯文档变更', input: { asil: 'QM', cal: 0, selfDev: 'NONE_DOC', newArch: false, customerSafety: false }, expected: 'L4' },
  { no: 12, desc: 'ASIL A / CAL0 / 纯硬件 / 客户安全强制', input: { asil: 'A', cal: 0, selfDev: 'NONE_HW', newArch: false, customerSafety: true }, expected: 'L1' }
]

function compute() {
  const cases = CASES.map((c) => {
    const r = grade(c.input, store.actor)
    return { ...c, actual: (r.level || '未定级') as Level | string }
  })
  const pass = cases.filter((c) => c.actual === c.expected).length
  return { cases, pass, total: cases.length, rate: Math.round((pass / cases.length) * 1000) / 10 }
}
const regression = ref(compute())
function runRegression() {
  regression.value = compute()
  store.notify(regression.value.rate === 100 ? 'success' : 'error', `12 组回归完成：一致率 ${regression.value.rate}%（${regression.value.pass}/12）`)
}
function rowClass({ row }: { row: { no: number } }) {
  return row.no === store.currentProject.grading?.result.hitRowNo ? 'hit-row' : ''
}

// —— 新建产品等级判定 ——
const dialogVisible = ref(false)
const detailVisible = ref(false)
const selected = ref<ProductGradingRecord | null>(null)

const form = reactive({
  productName: '',
  productLineId: '',
  model: '',
  moduleIds: [] as string[]
})

const modulesByCategory = computed(() =>
  store.productModuleCategories.map((c) => ({
    category: c.name,
    modules: store.productModules.filter((m) => m.category === c.name)
  }))
)

function openDialog() {
  form.productName = ''
  form.productLineId = ''
  form.model = ''
  form.moduleIds = []
  dialogVisible.value = true
}

function submit() {
  const rec = store.createProductGrading({
    productName: form.productName,
    productLineId: form.productLineId || undefined,
    model: form.model || undefined,
    moduleIds: [...form.moduleIds]
  })
  if (rec) dialogVisible.value = false
}

function productLineName(id?: string) {
  if (!id) return '—'
  return store.productLines.find((l) => l.id === id)?.name ?? id
}

function moduleNames(ids: string[]) {
  return ids.map((id) => store.productModules.find((m) => m.id === id)?.name ?? id)
}

function levelTag(level: string | null | undefined) {
  return level ? 'l' + level.slice(1) : 'l0'
}

function fmtTime(iso: string) {
  return (iso || '').slice(0, 19).replace('T', ' ')
}

function showDetail(row: ProductGradingRecord) {
  selected.value = row
  detailVisible.value = true
}

// —— 功能模块库维护（电路功能块级，全局增删改）——
const moduleLibVisible = ref(false)
const editingModuleId = ref<string | null>(null)
const moduleForm = reactive({
  name: '',
  category: '',
  hasSoftware: false,
  safetyRelated: false,
  calContribute: false
})

function resetModuleForm() {
  moduleForm.name = ''
  moduleForm.category = ''
  moduleForm.hasSoftware = false
  moduleForm.safetyRelated = false
  moduleForm.calContribute = false
  editingModuleId.value = null
}

function openModuleLib() {
  resetModuleForm()
  moduleLibVisible.value = true
}

function startEdit(m: ProductModule) {
  editingModuleId.value = m.id
  moduleForm.name = m.name
  moduleForm.category = m.category
  moduleForm.hasSoftware = m.hasSoftware
  moduleForm.safetyRelated = m.safetyRelated
  moduleForm.calContribute = m.calContribute
}

function saveModule() {
  if (editingModuleId.value) {
    store.updateProductModule(editingModuleId.value, {
      name: moduleForm.name,
      category: moduleForm.category,
      hasSoftware: moduleForm.hasSoftware,
      safetyRelated: moduleForm.safetyRelated,
      calContribute: moduleForm.calContribute
    })
  } else {
    store.addProductModule({
      name: moduleForm.name,
      category: moduleForm.category,
      hasSoftware: moduleForm.hasSoftware,
      safetyRelated: moduleForm.safetyRelated,
      calContribute: moduleForm.calContribute
    })
  }
  resetModuleForm()
}

function removeModule(m: ProductModule) {
  store.removeProductModule(m.id)
}

// —— 功能种类维护（大类可增删改，带四判定属性参与推导聚合）——
const categoryLibVisible = ref(false)
const editingCategoryId = ref<string | null>(null)
const categoryForm = reactive({
  name: '',
  hasSoftware: false,
  safetyRelated: false,
  calContribute: false,
  isNewArch: false
})

function resetCategoryForm() {
  categoryForm.name = ''
  categoryForm.hasSoftware = false
  categoryForm.safetyRelated = false
  categoryForm.calContribute = false
  categoryForm.isNewArch = false
  editingCategoryId.value = null
}

function openCategoryLib() {
  resetCategoryForm()
  categoryLibVisible.value = true
}

function startEditCategory(c: ProductModuleCategory) {
  editingCategoryId.value = c.id
  categoryForm.name = c.name
  categoryForm.hasSoftware = c.hasSoftware
  categoryForm.safetyRelated = c.safetyRelated
  categoryForm.calContribute = c.calContribute
  categoryForm.isNewArch = c.isNewArch
}

function saveCategory() {
  if (editingCategoryId.value) {
    store.updateModuleCategory(editingCategoryId.value, {
      name: categoryForm.name,
      hasSoftware: categoryForm.hasSoftware,
      safetyRelated: categoryForm.safetyRelated,
      calContribute: categoryForm.calContribute,
      isNewArch: categoryForm.isNewArch
    })
  } else {
    store.addModuleCategory({
      name: categoryForm.name,
      hasSoftware: categoryForm.hasSoftware,
      safetyRelated: categoryForm.safetyRelated,
      calContribute: categoryForm.calContribute,
      isNewArch: categoryForm.isNewArch
    })
  }
  resetCategoryForm()
}

function removeCategory(c: ProductModuleCategory) {
  store.removeModuleCategory(c.id)
}
</script>

<style scoped>
.case { display: grid; grid-template-columns: 34px 1fr 40px 16px 40px 52px; gap: 6px; align-items: center; padding: 4px 0; border-bottom: 1px dashed #16233a; font-size: 11.5px; }
.cond { color: var(--text-2); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.arrow { color: var(--text-3); }
.ok { color: #4ade80; } .bad { color: #f87171; }
.dim { color: var(--text-3); }
.kv { display: grid; grid-template-columns: 88px 1fr; gap: 8px; padding: 5px 0; border-bottom: 1px dashed #16233a; font-size: 11.5px; }
.kv span { color: var(--text-3); }
.kv em { font-style: normal; word-break: break-all; }
.mod-group { padding: 8px 0 4px; border-bottom: 1px dashed #16233a; }
.mod-cat { font-size: 12px; color: var(--text-2); font-weight: 600; margin-bottom: 6px; }
.mod-check { margin-right: 14px; }
:deep(.hit-row) { background: #10233c !important; }
</style>
