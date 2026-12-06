<template>
  <div>
    <PageHeader title="物料领用单" desc="采购→入库→领用闭环：从已验收合格入库的物料领用，成本归属（项目专用/共用）自动带出">
      <template #actions>
        <el-button size="small" type="primary" @click="openAdd">新增领用单</el-button>
      </template>
    </PageHeader>

    <div class="grid grid-4" style="margin-bottom: 12px">
      <KpiCard label="领用单总数" :value="issues.length" unit="单" />
      <KpiCard label="项目专用" :value="projectSpecificCount" unit="单" :zone="projectSpecificCount ? 'ok' : 'ok'" />
      <KpiCard label="共用" :value="sharedCount" unit="单" :zone="sharedCount ? 'cond' : 'ok'" />
      <KpiCard label="本月领用" :value="monthCount" unit="单" sub="按领用日期统计" />
    </div>

    <div class="panel">
      <div class="panel-title">物料领用单清单</div>
      <el-table :data="issues" size="small" empty-text="暂无领用单，点击右上角「新增领用单」创建">
        <el-table-column type="expand">
          <template #default="{ row }">
            <div class="expand-wrap">
              <div class="divider-hint">领用明细（{{ row.items.length }} 条）</div>
              <el-table :data="row.items" size="small" border>
                <el-table-column prop="materialCode" label="物料编码" width="140">
                  <template #default="{ row: it }"><span class="mono">{{ it.materialCode || '—' }}</span></template>
                </el-table-column>
                <el-table-column prop="itemName" label="物料/零件" min-width="150" />
                <el-table-column prop="spec" label="规格型号" width="120">
                  <template #default="{ row: it }">{{ it.spec || '—' }}</template>
                </el-table-column>
                <el-table-column label="领用数量" width="100" align="right">
                  <template #default="{ row: it }">{{ it.quantity }} {{ it.unit }}</template>
                </el-table-column>
                <el-table-column prop="costCode" label="成本科目" width="120">
                  <template #default="{ row: it }"><span class="mono">{{ it.costCode || '—' }}</span></template>
                </el-table-column>
              </el-table>
            </div>
          </template>
        </el-table-column>
        <el-table-column prop="code" label="领用单号" width="150">
          <template #default="{ row }"><span class="mono">{{ row.code }}</span></template>
        </el-table-column>
        <el-table-column prop="requester" label="领用人" width="100" />
        <el-table-column label="成本归属" width="96">
          <template #default="{ row }">
            <span class="tag" :class="row.costAttribution === '项目专用' ? 'brand' : 'cond'">{{ row.costAttribution }}</span>
          </template>
        </el-table-column>
        <el-table-column prop="projectName" label="关联项目" min-width="140">
          <template #default="{ row }">{{ row.projectName || '—' }}</template>
        </el-table-column>
        <el-table-column prop="issueDate" label="领用日期" width="105" />
        <el-table-column prop="purpose" label="用途" min-width="160" show-overflow-tooltip />
        <el-table-column label="明细数" width="76" align="right">
          <template #default="{ row }">{{ row.items.length }}</template>
        </el-table-column>
        <el-table-column label="状态" width="88">
          <template #default="{ row }">
            <span class="tag ok">{{ row.status }}</span>
          </template>
        </el-table-column>
      </el-table>
    </div>

    <!-- 新增领用单对话框 -->
    <el-dialog v-model="dlgVisible" title="新增物料领用单" width="760px" :close-on-click-modal="false">
      <el-form :model="form" label-width="92px" size="small">
        <el-row :gutter="16">
          <el-col :span="12">
            <el-form-item label="领用人" required>
              <el-input v-model="form.requester" placeholder="默认当前用户" />
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="领用日期" required>
              <el-date-picker v-model="form.issueDate" type="date" value-format="YYYY-MM-DD" style="width: 100%" />
            </el-form-item>
          </el-col>
        </el-row>

        <el-form-item label="用途" required>
          <el-input v-model="form.purpose" placeholder="领用用途（如 样件装配 / 试制台架搭建）" />
        </el-form-item>

        <el-row :gutter="16">
          <el-col :span="12">
            <el-form-item label="成本归属">
              <span class="tag brand">{{ derivedMeta.costAttribution || '—' }}</span>
              <span class="dim" style="margin-left: 8px">自动从来源物料带出</span>
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="关联项目" :required="derivedMeta.costAttribution === '项目专用'">
              <el-select
                v-model="form.projectName"
                :disabled="derivedMeta.costAttribution !== '项目专用'"
                :placeholder="derivedMeta.costAttribution === '项目专用' ? '项目专用须选择项目' : '共用物料不关联项目'"
                filterable
                allow-create
                style="width: 100%"
              >
                <el-option v-for="p in projectOptions" :key="p" :value="p" :label="p" />
              </el-select>
            </el-form-item>
          </el-col>
        </el-row>

        <div class="divider-hint">领用明细（从已验收合格且剩余可领用量 &gt; 0 的到货单中选择）</div>
        <div v-if="!form.items.length" class="flow-empty">尚未添加领用明细，点击下方「添加明细」</div>
        <div v-for="(item, idx) in form.items" :key="idx" class="issue-item">
          <el-row :gutter="10" align="middle">
            <el-col :span="10">
              <el-select v-model="item.goodsArrivalId" filterable placeholder="选择来源到货单" style="width: 100%" @change="onArrivalChange(item, $event)">
                <el-option v-for="a in issueableArrivals" :key="a.id" :value="a.id" :label="`${a.code} · ${a.itemName}（余 ${remainingOf(a.id)} ${a.unit}）`" />
              </el-select>
            </el-col>
            <el-col :span="4">
              <el-input-number v-model="item.quantity" :min="1" :max="item.goodsArrivalId ? remainingOf(item.goodsArrivalId) : 1" :step="1" style="width: 100%" />
            </el-col>
            <el-col :span="6">
              <span class="dim">{{ item.unit }} · 余 {{ item.goodsArrivalId ? remainingOf(item.goodsArrivalId) : '—' }}</span>
            </el-col>
            <el-col :span="4" style="text-align: right">
              <el-button size="small" type="danger" plain @click="removeItem(idx)">移除</el-button>
            </el-col>
          </el-row>
          <div class="dim" style="margin-top: 2px">
            {{ item.itemName || '未选择物料' }}<template v-if="item.spec"> · {{ item.spec }}</template>
            <template v-if="item.materialCode"> · <span class="mono">{{ item.materialCode }}</span></template>
          </div>
        </div>
        <el-button size="small" plain style="margin-top: 8px" @click="addItem">添加明细</el-button>

        <div class="flow-hint">领用数量不得超出该到货单剩余可领用量；领用单为内部台账，创建后即记为「已领用」。</div>
      </el-form>
      <template #footer>
        <el-button size="small" @click="dlgVisible = false">取消</el-button>
        <el-button size="small" type="primary" @click="submit">创建领用单</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import PageHeader from '@/components/PageHeader.vue'
import KpiCard from '@/components/KpiCard.vue'
import { useAppStore } from '@/store/app'
import { COST_ATTRIBUTIONS, type MaterialIssue, type MaterialIssueItem } from '@/domain/materialIssue'
import type { GoodsArrival } from '@/domain/goodsArrival'

const store = useAppStore()

const issues = computed(() => store.materialIssues)
const arrivals = computed(() => store.goodsArrivals)
const plans = computed(() => store.purchasePlans)

const projectSpecificCount = computed(() => issues.value.filter((i) => i.costAttribution === '项目专用').length)
const sharedCount = computed(() => issues.value.filter((i) => i.costAttribution === '共用').length)
const thisMonth = new Date().toISOString().slice(0, 7)
const monthCount = computed(() => issues.value.filter((i) => i.issueDate && i.issueDate.slice(0, 7) === thisMonth).length)

const projectOptions = computed(() => store.data.projects.map((p) => p.name))

/** 可领用来源：已验收合格（有合格入库量）且剩余可领用量 > 0 */
const issueableArrivals = computed<GoodsArrival[]>(() =>
  arrivals.value.filter((a) => (a.acceptedQty ?? 0) > 0 && store.remainingStockOf(a.id) > 0)
)

const dlgVisible = ref(false)
const form = reactive({
  issueDate: new Date().toISOString().slice(0, 10),
  requester: '',
  purpose: '',
  projectName: '',
  items: [] as MaterialIssueItem[]
})

/** 成本归属与关联项目：自动从首条明细的来源采购计划带出 */
const derivedMeta = computed(() => {
  const first = form.items[0]
  if (!first || !first.goodsArrivalId) return { costAttribution: '', projectName: '' }
  const arrival = arrivals.value.find((a) => a.id === first.goodsArrivalId)
  const plan = arrival ? plans.value.find((p) => p.id === arrival.planId) : undefined
  return {
    costAttribution: plan?.costAttribution ?? '',
    projectName: plan?.projectName ?? ''
  }
})

// 首条明细来源变化时，自动同步关联项目（项目专用）或清空（共用）
watch(() => derivedMeta.value.projectName, (v) => {
  if (derivedMeta.value.costAttribution === '项目专用') {
    form.projectName = v
  } else {
    form.projectName = ''
  }
})

function remainingOf(arrivalId: string): number {
  return store.remainingStockOf(arrivalId)
}

function newItem(): MaterialIssueItem {
  return { goodsArrivalId: '', itemName: '', unit: '件', quantity: 1 }
}

function addItem() {
  form.items.push(newItem())
}

function removeItem(idx: number) {
  form.items.splice(idx, 1)
}

function onArrivalChange(item: MaterialIssueItem, arrivalId: string) {
  item.goodsArrivalId = arrivalId
  const arrival = arrivals.value.find((a) => a.id === arrivalId)
  if (!arrival) return
  const plan = plans.value.find((p) => p.id === arrival.planId)
  item.materialCode = arrival.materialCode ?? plan?.materialCode
  item.itemName = arrival.itemName
  item.spec = plan?.spec ?? ''
  item.unit = arrival.unit
}

function openAdd() {
  form.issueDate = new Date().toISOString().slice(0, 10)
  form.requester = store.currentUser?.name ?? ''
  form.purpose = ''
  form.projectName = ''
  form.items = []
  addItem()
  dlgVisible.value = true
}

function validateForm(): boolean {
  if (!form.requester.trim()) { store.notify('warning', '请填写领用人'); return false }
  if (!form.issueDate) { store.notify('warning', '请选择领用日期'); return false }
  if (!form.purpose.trim()) { store.notify('warning', '请填写用途'); return false }
  if (!form.items.length) { store.notify('warning', '请至少添加一条领用明细'); return false }
  const attribution = derivedMeta.value.costAttribution
  if (!(COST_ATTRIBUTIONS as readonly string[]).includes(attribution)) {
    store.notify('warning', '无法确定成本归属，请检查来源到货单关联的采购计划'); return false
  }
  if (attribution === '项目专用' && !form.projectName.trim()) {
    store.notify('warning', '项目专用物料须关联项目'); return false
  }
  // 每条明细数量校验 + 同一到货单合并后不超剩余
  const byArrival = new Map<string, number>()
  for (const it of form.items) {
    if (!it.goodsArrivalId) { store.notify('warning', '请为每条领用明细选择来源到货单'); return false }
    if (!(it.quantity >= 1)) { store.notify('warning', `「${it.itemName || it.goodsArrivalId}」领用数量须 ≥ 1`); return false }
    byArrival.set(it.goodsArrivalId, (byArrival.get(it.goodsArrivalId) ?? 0) + it.quantity)
  }
  for (const [aid, qty] of byArrival) {
    const remaining = store.remainingStockOf(aid)
    if (qty > remaining) {
      const arrival = arrivals.value.find((a) => a.id === aid)
      store.notify('warning', `「${arrival?.itemName ?? aid}」领用合计 ${qty} 超出剩余可领用量 ${remaining}`)
      return false
    }
  }
  // 来源归属一致性：同一领用单不得混用项目专用与共用
  const attributions = new Set<string>()
  for (const it of form.items) {
    const arrival = arrivals.value.find((a) => a.id === it.goodsArrivalId)
    const plan = arrival ? plans.value.find((p) => p.id === arrival.planId) : undefined
    if (plan?.costAttribution) attributions.add(plan.costAttribution)
  }
  if (attributions.size > 1) {
    store.notify('warning', '同一领用单不得混用「项目专用」与「共用」来源物料'); return false
  }
  return true
}

function submit() {
  if (!validateForm()) return
  const attribution = derivedMeta.value.costAttribution as '项目专用' | '共用'
  const ok = store.createMaterialIssue({
    issueDate: form.issueDate,
    requester: form.requester.trim(),
    purpose: form.purpose.trim(),
    costAttribution: attribution,
    projectName: attribution === '项目专用' ? form.projectName.trim() : '',
    items: form.items.map((it) => ({
      goodsArrivalId: it.goodsArrivalId,
      materialCode: it.materialCode || undefined,
      itemName: it.itemName,
      spec: it.spec || undefined,
      unit: it.unit,
      quantity: it.quantity
    }))
  })
  if (ok) dlgVisible.value = false
}
</script>

<style scoped>
.mono { font-family: var(--font-mono, monospace); font-weight: 600; }
.dim { color: var(--text-3); font-size: 11px; }
.tag.brand { color: var(--brand, #409eff); }
.tag.cond { color: var(--text-2); }
.tag.ok { color: #67c23a; }
.flow-hint {
  margin-top: 8px;
  padding: 8px 12px;
  border-radius: 6px;
  background: var(--bg-3);
  border: 1px dashed var(--line);
  color: var(--text-3);
  font-size: 11.5px;
}
.flow-empty {
  padding: 10px 16px;
  color: var(--text-3);
  font-size: 12px;
}
.divider-hint {
  margin: 4px 0 12px;
  padding: 4px 10px;
  border-left: 3px solid var(--brand, #409eff);
  background: var(--bg-3);
  color: var(--text-2);
  font-size: 12px;
  font-weight: 600;
}
.expand-wrap { padding: 8px 16px 12px; }
.issue-item {
  padding: 8px;
  margin-bottom: 8px;
  border: 1px dashed var(--line);
  border-radius: 6px;
  background: var(--bg-2);
}
</style>
