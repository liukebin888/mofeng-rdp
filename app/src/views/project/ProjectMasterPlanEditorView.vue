<template>
  <div class="mp-new">
    <PageHeader :title="pageTitle" desc="项目主计划：基本信息（上）+ 项目主计划统一时间轴（下，九计划共用同一时间基准）。">
      <template #actions>
        <el-button size="small" @click="onClose">关闭</el-button>
        <el-button size="small" @click="onSave">保存</el-button>
        <el-button size="small" type="primary" @click="onSubmit">提交</el-button>
      </template>
    </PageHeader>

    <!-- ============ 一、基本信息（3 列 × 3 行，8 字段 + 1 空位） ============ -->
    <div class="panel">
      <div class="panel-title">基本信息</div>
      <div class="basic-grid">
        <div class="basic-cell">
          <label>项目名称</label>
          <el-input v-model="form.projectName" placeholder="请输入项目名称" />
        </div>
        <div class="basic-cell">
          <label>项目编号</label>
          <el-input v-model="form.projectCode" placeholder="请输入项目编号" />
        </div>
        <div class="basic-cell">
          <label>客户名称</label>
          <el-input v-model="form.customerName" placeholder="请输入客户名称" />
        </div>
        <div class="basic-cell">
          <label>客户图号</label>
          <el-input v-model="form.customerDrawing" placeholder="请输入客户图号" />
        </div>
        <div class="basic-cell">
          <label>项目/产品 OTS 时间</label>
          <el-date-picker v-model="form.otsTime" type="date" placeholder="选择 OTS 时间" style="width: 100%" value-format="YYYY-MM-DD" />
        </div>
        <div class="basic-cell">
          <label>项目/产品 SOP 时间</label>
          <el-date-picker v-model="form.sopTime" type="date" placeholder="选择 SOP 时间" style="width: 100%" value-format="YYYY-MM-DD" />
        </div>
        <div class="basic-cell">
          <label>产品名称</label>
          <el-input v-model="form.productName" placeholder="请输入产品名称" />
        </div>
        <div class="basic-cell">
          <label>产品型号</label>
          <el-input v-model="form.productModel" placeholder="请输入产品型号" />
        </div>
        <div class="basic-cell empty" />
      </div>
    </div>

    <!-- ============ 二、项目主计划（统一时间轴，九计划从上到下） ============ -->
    <div class="panel" style="margin-top: 16px">
      <div class="panel-title">
        项目主计划
        <span class="tpl-select">
          模板：
          <el-select v-model="tplKind" size="small" style="width: 200px" @change="onTemplateChange">
            <el-option v-for="t in templateKinds" :key="t" :label="templateOf(t)?.name ?? t" :value="t" />
          </el-select>
        </span>
      </div>

      <!-- 顶部统一时间刻度（月）+ 今天竖线标记 + 九计划泳道（100% 屏宽自适应，无需横向滚动） -->
      <div class="tl-scroll">
        <div class="tl-axis">
          <span v-for="m in months" :key="m.label" class="tl-mo" :style="{ left: m.left + '%' }">{{ m.label }}</span>
          <span class="tl-today" :style="{ left: todayLeft + '%' }">今天</span>
        </div>

        <!-- 九计划泳道（共用同一时间基准） -->
        <div ref="trackEl" class="lanes">
          <!-- 今天竖线：纵向穿过所有泳道时间轴（跟时间走） -->
          <div class="today-line" :style="{ left: todayLeft + '%' }">
            <span class="today-flag">今天</span>
          </div>

          <!-- 主计划节点基准线：以「项目主计划」泳道节点为准，贯穿所有分计划泳道 -->
          <div
            v-for="mn in masterNodes"
            :key="'base-' + mn.id"
            class="base-line"
            :style="{ left: nodeLeftOf(mn) + '%' }"
            :title="mn.name + (dueDateMap[mn.id] ? ' · ' + dueDateMap[mn.id] : '')"
          />

          <div v-for="p in lanes" :key="p.key" class="lane" :style="{ '--hue': p.hue }">
            <div class="lane-label">
              <span class="dot" :style="{ background: p.hue }" />{{ p.name }}
              <span v-if="p.key === 'mp'" class="mtag">主</span>
              <span class="lane-cnt">{{ p.nodes.length }}</span>
            </div>
            <div class="lane-track">
              <div class="lane-line" />
              <div
                v-for="n in p.nodes"
                :key="p.key + '-' + n.id"
                class="tl-node"
                :class="{ draggable: p.key === 'mp' && !isLocked(n), locked: p.key === 'mp' && isLocked(n), dragging: draggingId === n.id, anchor: isConstraintAnchor(n), predecessor: isPredecessor(n) }"
                :style="{ left: nodeLeftOf(n) + '%' }"
                @mousedown="p.key === 'mp' ? startDrag(n, $event) : undefined"
                @click="editNode(n)"
              >
                <div
                  class="tl-box"
                  :class="isAbove(n) ? 'above' : 'below'"
                  :title="`${n.name}｜负责人：${ownerOf(n)}｜完成时间：${dueOf(n)}`"
                >
                  <div class="tl-name">{{ n.name }}</div>
                </div>
                <div class="tl-dot" :class="{ todo: !dueDateMap[n.id] }" :title="`${n.name}｜负责人：${ownerOf(n)}｜完成时间：${dueOf(n)}`" />
              </div>
            </div>
          </div>
        </div>
      </div>

      <div class="legend">
        <span><i class="lg" style="background: #94a3b8" />未开始（完成时间待填）</span>
        <span><i class="lg" style="background: #10b981" />已完成（已填完成时间）</span>
        <span><i class="lg today-lg" />今天</span>
        <span><i class="lg base-lg" />主计划节点基准线</span>
        <span><i class="lg anchor-lg" />约束锚点（其前置专项须早于它）</span>
        <span class="sub">· 九个计划共用同一时间基准 · 主计划节点为各分计划时间基准 · 主计划中间节点可横向拖动（首尾锁定）· 拖动限定在前/后节点之间，次序不变 · 相邻区间内其它泳道节点按相同比例联动 · 点击节点可编辑</span>
      </div>

      <!-- 时序冲突提示 -->
      <div v-if="timingViolations.length" class="violation-bar">
        <span class="v-icon">⚠</span>
        时序冲突：共 {{ timingViolations.length }} 处，专项节点完成时间晚于其主计划锚点
        <span class="v-list">{{ timingViolations.map(v => v.reason).join('；') }}</span>
      </div>
    </div>

    <!-- ============ 三、样件需求汇总驱动小闭环（每阶段一个汇总节点） ============ -->
    <div class="panel" style="margin-top: 16px">
      <div class="panel-title">
        样件需求汇总与试制任务单（小闭环）
        <el-button size="small" type="primary" plain @click="runCollectScan">运行检查</el-button>
        <span class="flow-note">提前 {{ LEAD_DAYS }} 天提醒提报 → 到收集时间自动汇总 → 下达试制任务单 → 跟进闭环</span>
      </div>

      <div class="grid" style="grid-template-columns: 1fr 1.1fr; align-items: start; gap: 14px">
        <!-- 阶段汇总节点：设定收集时间 + 状态 -->
        <div>
          <div class="sub-title">阶段汇总节点（收集时间 = 该阶段主计划完成时间）</div>
          <el-table :data="collectNodes" size="small">
            <el-table-column prop="phase" label="阶段" width="52" />
            <el-table-column prop="phaseName" label="阶段名称" min-width="110" />
            <el-table-column label="收集时间" width="138">
              <template #default="{ row }">
                <el-date-picker
                  :model-value="collectDateOf(row.phase)"
                  @update:model-value="(v: string) => onCollectDate(row, v)"
                  type="date" value-format="YYYY-MM-DD" placeholder="设定收集日" size="small" style="width: 130px"
                />
              </template>
            </el-table-column>
            <el-table-column label="状态" width="84">
              <template #default="{ row }"><span class="tag" :class="collectBadge(row).cls">{{ collectBadge(row).text }}</span></template>
            </el-table-column>
          </el-table>
          <div class="src-note" style="margin-top: 8px">
            规则：进入本页自动检查一次；到收集日前 {{ LEAD_DAYS }} 天向项目负责人 + 研发在职成员发邮件与通知；到收集日汇总草稿样件需求并下达任务单（幂等，不重复下达）。
          </div>
          <div v-if="scanDetails.length" class="scan-log">
            <div class="sub-title">最近一次检查</div>
            <div v-for="(d, i) in scanDetails" :key="i" class="scan-line">
              <span class="tag">{{ d.phase }}</span> {{ d.action }} — {{ d.reason }}
            </div>
          </div>
        </div>

        <!-- 试制任务单跟进 + 提醒记录 -->
        <div>
          <div class="sub-title">样件试制任务单（点击状态推进）</div>
          <el-table :data="store.sampleTrialOrders" size="small">
            <el-table-column prop="code" label="任务单号" width="96" />
            <el-table-column prop="phase" label="阶段" width="52" />
            <el-table-column prop="totalQty" label="汇总件数" width="76" />
            <el-table-column label="用途汇总" min-width="120">
              <template #default="{ row }"><span class="muted">{{ purposeSummary(row) }}</span></template>
            </el-table-column>
            <el-table-column label="状态 / 跟进" width="150">
              <template #default="{ row }">
                <el-button size="small" plain :disabled="!nextEvent(row.status)" @click="advanceOrder(row)">
                  {{ row.status }}<span v-if="nextEvent(row.status)"> → {{ nextLabel(row.status) }}</span>
                </el-button>
              </template>
            </el-table-column>
          </el-table>
          <div v-if="!store.sampleTrialOrders.length" class="src-note" style="margin-top: 6px">尚无任务单：设定收集时间并到点后自动下达。</div>

          <div v-if="store.sampleReminders.length" class="reminder-log">
            <div class="sub-title">提报提醒记录（邮件 + 通知）</div>
            <div v-for="r in store.sampleReminders.slice(-5).reverse()" :key="r.id" class="scan-line">
              <span class="tag">{{ r.phase }}</span> {{ r.sentAt.slice(0, 10) }} · 收件 {{ r.recipients.length }} 人 · {{ r.notified ? '已通知' : '仅邮件' }}
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- 节点编辑对话框（负责人 + 完成时间） -->
    <el-dialog v-model="editVisible" :title="`编辑节点：${editing?.name ?? ''}`" width="420px" append-to-body>
      <div class="edit-form">
        <div class="edit-item">
          <label>负责人</label>
          <PersonSelect v-model="editOwner" placeholder="从组织架构选择负责人（输入姓名或首拼）" />
        </div>
        <div class="edit-item">
          <label>完成时间</label>
          <el-date-picker v-model="editDue" type="date" placeholder="选择完成时间" style="width: 100%" value-format="YYYY-MM-DD" />
        </div>
      </div>
      <template #footer>
        <el-button size="small" @click="editVisible = false">取消</el-button>
        <el-button size="small" type="primary" @click="confirmEdit">确定</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import PageHeader from '@/components/PageHeader.vue'
import PersonSelect from '@/components/PersonSelect.vue'
import { templateOf, templateNodesOf, type PlanTemplateKind } from '@/domain/planTemplate'
import { cutNodes, APQP_FLOW, APQP_PHASES, type ApqpNode } from '@/domain/apqpFlow'
import {
  DEFAULT_LEAD_DAYS,
  sampleCollectNodesOf,
  collectStateOf,
  type TrialOrderStatus,
  type TrialOrderEvent
} from '@/domain/sampleCollectEngine'
import { distributeToLanes, placeholderPos, sortByGlobalOrder, globalOrderOf, LANES } from '@/domain/masterPlanLanes'
import { isConstraintAnchor, isPredecessor, validateTiming, dragBoundsOf, rescaleIntervals } from '@/domain/masterPlanConstraint'
import { useAppStore } from '@/store/app'

const route = useRoute()
const router = useRouter()
const store = useAppStore()

// —— 模板类型（从路由参数读取，也可在编辑页内切换）——
const templateKinds: PlanTemplateKind[] = ['A', 'B', 'C', 'D']
const tplKind = ref<PlanTemplateKind>((() => {
  const q = String(route.query.template || '').toUpperCase()
  return q === 'A' || q === 'B' || q === 'C' || q === 'D' ? q : 'D'
})())

function onTemplateChange() {
  // 切换模板后清空已填的节点负责人/完成时间/视觉偏移（节点集合变了，旧编辑数据不再适用）
  for (const k of Object.keys(ownerMap)) delete ownerMap[k]
  for (const k of Object.keys(dueDateMap)) delete dueDateMap[k]
  for (const k of Object.keys(dragOffsetMap)) delete dragOffsetMap[k]
}

const tplMeta = computed(() => templateOf(tplKind.value))

// 该模板裁剪出的节点（ApqpNode，带 specialty），分配到 9 泳道
const lanes = computed(() => {
  const nodes = cutNodes(APQP_FLOW, tplKind.value)
  return distributeToLanes(nodes, LANES)
})

const pageTitle = computed(() => `新建项目主计划（${tplMeta.value?.name ?? ''}）`)

// —— 基本信息（8 字段）——
const form = reactive({
  projectName: '',
  projectCode: '',
  customerName: '',
  customerDrawing: '',
  otsTime: '',
  sopTime: '',
  productName: '',
  productModel: ''
})

// —— 统一时间轴（九个计划共用同一时间基准）——
const PAD = 15
const IN = 2 // 两端留白(%)：起始节点尽量靠左，末节点尽量靠右

// 今天（真实日期，供今天线/时间窗使用）
const todayStr = new Date().toISOString().slice(0, 10)

// 全部节点（扁平），用于占位位置计算：placeholderPos 按全局时序跨泳道对齐
const allNodes = computed(() => lanes.value.flatMap((l) => l.nodes))

// 「项目主计划」泳道的节点（L1 里程碑 + L2 闸门 + L3 控制活动）——各分计划的时间基准
const masterNodes = computed(() => lanes.value.find((l) => l.key === 'mp')?.nodes ?? [])

// 节点负责人：默认取模板责任角色，可编辑后覆盖
const ownerMap = reactive<Record<string, string>>({})
function ownerOf(n: ApqpNode): string {
  return ownerMap[n.id] || n.defaultOwnerRole || '负责人待定'
}

// 节点完成时间（空白模板阶段待填，可编辑）
const dueDateMap = reactive<Record<string, string>>({})
function dueOf(n: ApqpNode): string {
  return dueDateMap[n.id] || '完成时间待填'
}

// —— 节点视觉偏移（拖动，纯视觉平移，不写日期）——
// 仅「项目主计划」泳道（mp）节点可拖动；视觉偏移叠加在节点基准位置之上。
const dragOffsetMap = reactive<Record<string, number>>({}) // 节点 id -> 偏移(%)

// 「项目主计划」泳道节点按全局时序排序，首尾节点锁定不可拖
const masterSorted = computed(() => {
  const nodes = masterNodes.value
  return sortByGlobalOrder(nodes)
})

function isLocked(n: ApqpNode): boolean {
  const arr = masterSorted.value
  if (!arr.length) return true
  return n.id === arr[0].id || n.id === arr[arr.length - 1].id
}

// 拖动状态
const draggingId = ref<string | null>(null)
const dragMinLeft = ref(0) // 拖动下限(%)
const dragMaxLeft = ref(100) // 拖动上限(%)
const dragStartClientX = ref(0)
const dragStartLeft = ref(0) // 被拖主计划节点拖动开始时的位置(%)（区间比例联动的「旧位置」基准）
const suppressClick = ref(false)
const trackEl = ref<HTMLElement | null>(null)
// 拖动开始时的位置快照：所有节点的绝对位置(%)，用于区间比例联动的稳定基准
const dragSnapshot = ref<Record<string, number>>({})
// 时序校验违规（拖动后校验前置专项是否晚于锚点）
const timingViolations = ref<Array<{ anchorId: string; anchorName: string; predecessorId: string; reason: string }>>([])

// 同泳道节点防重叠最小间距(px)：节点标签紧凑化后间距同步缩小
const MIN_GAP_PX = 64

// 节点标签在时间轴上方/下方交替，避免重叠；用节点全局时序的奇偶决定
function isAbove(n: ApqpNode): boolean {
  const idx = allNodes.value.findIndex((x) => x.id === n.id)
  return idx % 2 === 0
}

const range = computed(() => {
  const all: number[] = []
  // 时间窗由：OTS/SOP 时间（若填）+ 所有已填节点完成时间 + 今天 共同决定
  if (form.otsTime) all.push(new Date(form.otsTime).getTime())
  if (form.sopTime) all.push(new Date(form.sopTime).getTime())
  for (const d of Object.values(dueDateMap)) {
    if (d) all.push(new Date(d).getTime())
  }
  // 始终纳入「今天」，保证今天线在当前窗口内可见
  all.push(new Date(todayStr).getTime())
  const dmin = new Date(Math.min(...all))
  const dmax = new Date(Math.max(...all))
  // 若无 OTS/SOP 且仅今天（空白模板），默认向后展开一年
  if (!form.otsTime && !form.sopTime && Object.keys(dueDateMap).length === 0) {
    dmax.setFullYear(dmax.getFullYear() + 1)
  }
  const pad = new Date(dmin)
  pad.setDate(pad.getDate() - PAD)
  const hi = new Date(dmax)
  hi.setDate(hi.getDate() + PAD)
  return { pad, hi }
})

function posOf(pos: number): number {
  // pos 为 0~1 的占位位置（全局时序比例），映射到时间轴 x 百分比（含两端留白）
  const p = Math.max(0, Math.min(1, pos))
  return IN + p * (100 - 2 * IN)
}

// 日期在时间窗内的比例位置（与节点占位共用一个窗口）
function datePosOf(date: string): number {
  const { pad, hi } = range.value
  const t = new Date(date).getTime()
  if (Number.isNaN(t)) return IN
  const span = hi.getTime() - pad.getTime() || 1
  const p = (t - pad.getTime()) / span
  return IN + Math.max(0, Math.min(1, p)) * (100 - 2 * IN)
}

// 节点基准位置：优先按完成时间（真实日期）定位，未填完成时间则按全局时序占位
function nodeBaseLeftOf(n: ApqpNode): number {
  const due = dueDateMap[n.id]
  if (due) return datePosOf(due)
  return posOf(placeholderPos(allNodes.value, n))
}

// 首末节点固定锚定在时间轴两端（首节点=最左端，末节点=最右端），
// 不随完成时间/拖动移动，作为整个时间轴的时间基准边界。
function lockPositionOf(n: ApqpNode): number | null {
  const arr = masterSorted.value
  if (!arr.length || !isLocked(n)) return null
  return n.id === arr[0].id ? IN : 100 - IN
}

// 节点最终 x 位置 = 基准位置 + 视觉偏移（拖动）；首末节点固定两端
function nodeLeftOf(n: ApqpNode): number {
  const locked = lockPositionOf(n)
  if (locked !== null) return locked
  const base = nodeBaseLeftOf(n)
  const off = dragOffsetMap[n.id] || 0
  return Math.max(IN, Math.min(100 - IN, base + off))
}

// —— 节点拖动（仅「项目主计划」泳道节点，纯视觉平移 + 区间比例联动）——
function startDrag(n: ApqpNode, e: MouseEvent) {
  if (isLocked(n)) return
  const el = trackEl.value
  if (!el) return
  const width = el.clientWidth || 1
  // 确定拖动边界：节点前后次序固定，只能在「紧邻前驱」与「紧邻后继」之间移动（不许越过邻居）。
  // 前驱/后继按逻辑时序（masterSorted 全局 order）确定，边界用它们的视觉位置（含偏移）计算。
  // 位置统一用「百分比刻度（0~100）」，最小间距也换算成百分比；间距在 dragBoundsOf 内自适应，
  // 保证相邻间距过小时边界仍不反转（前后两个方向都可拖）。
  const sortedIds = masterSorted.value.map((x) => x.id)
  const pctPos = (id: string) => nodeLeftOf(allNodes.value.find((x) => x.id === id)!)
  const minGapPct = (MIN_GAP_PX / width) * 100
  const bounds = dragBoundsOf(sortedIds, n.id, pctPos, { minGap: minGapPct })
  // 快照所有节点当前绝对位置，作为区间比例联动的稳定基准
  const snap: Record<string, number> = {}
  for (const x of allNodes.value) snap[x.id] = nodeLeftOf(x)
  dragSnapshot.value = snap
  draggingId.value = n.id
  dragMinLeft.value = bounds.min
  dragMaxLeft.value = bounds.max
  dragStartClientX.value = e.clientX
  dragStartLeft.value = snap[n.id]
  suppressClick.value = false
  document.addEventListener('mousemove', onDragMove)
  document.addEventListener('mouseup', onDragEnd)
  e.preventDefault()
}

function onDragMove(e: MouseEvent) {
  if (!draggingId.value) return
  const el = trackEl.value
  if (!el) return
  const width = el.clientWidth || 1
  const dxPx = e.clientX - dragStartClientX.value
  const dxPct = (dxPx / width) * 100
  let target = dragStartLeft.value + dxPct
  target = Math.max(dragMinLeft.value, Math.min(dragMaxLeft.value, target))
  // 拖动距离超过阈值则视为拖动（抑制后续 click）
  if (Math.abs(dxPx) > 4) suppressClick.value = true
  const masterId = draggingId.value
  // 被拖主计划节点：视觉偏移 = 目标位置 - 基准位置
  const masterNode = allNodes.value.find((x) => x.id === masterId)!
  const masterBase = nodeBaseLeftOf(masterNode)
  dragOffsetMap[masterId] = target - masterBase
  // 区间比例联动：拖动主计划节点时，其相邻区间（前驱↔本节点、本节点↔后继）内的
  // 其它泳道节点按相同比例缩放，保持区间内相对位置不变（各泳道时间统一调整）。
  const sortedIds = masterSorted.value.map((x) => x.id)
  const nodeIds = allNodes.value.map((x) => x.id)
  const rescale = rescaleIntervals(
    sortedIds,
    masterId,
    dragStartLeft.value,
    target,
    nodeIds,
    (id) => dragSnapshot.value[id] ?? 0,
    (id) => globalOrderOf(allNodes.value.find((x) => x.id === id)!)
  )
  for (const [id, newPos] of Object.entries(rescale)) {
    const nd = allNodes.value.find((x) => x.id === id)
    if (!nd) continue
    dragOffsetMap[id] = newPos - nodeBaseLeftOf(nd)
  }
}

function onDragEnd() {
  // 拖动结束做时序校验：若存在前置专项晚于锚点的冲突，提示用户
  const violations = validateTiming(allNodes.value, (id) => {
    const n = allNodes.value.find((x) => x.id === id)
    return n ? nodeLeftOf(n) : 0
  })
  timingViolations.value = violations
  if (violations.length) {
    const first = violations[0]
    store.notify('warning', `时序冲突：${first.reason}（共 ${violations.length} 处），请检查节点时间`)
  }
  draggingId.value = null
  dragSnapshot.value = {}
  document.removeEventListener('mousemove', onDragMove)
  document.removeEventListener('mouseup', onDragEnd)
}

onBeforeUnmount(() => {
  document.removeEventListener('mousemove', onDragMove)
  document.removeEventListener('mouseup', onDragEnd)
})

const months = computed(() => {
  const { pad, hi } = range.value
  const list: Array<{ label: string; left: number }> = []
  let m = new Date(pad.getFullYear(), pad.getMonth(), 1)
  while (m <= hi) {
    list.push({ label: `${m.getFullYear()}/${m.getMonth() + 1}`, left: datePosOf(m.toISOString().slice(0, 10)) })
    m = new Date(m.getFullYear(), m.getMonth() + 1, 1)
  }
  return list
})

// 今天竖线位置
const todayLeft = computed(() => datePosOf(todayStr))

// —— 节点编辑（负责人 + 完成时间）——
const editVisible = ref(false)
const editing = ref<ApqpNode | null>(null)
const editOwner = ref('')
const editDue = ref('')

function editNode(n: ApqpNode) {
  // 拖动后抑制 click（避免拖动误触发编辑对话框）
  if (suppressClick.value) {
    suppressClick.value = false
    return
  }
  editing.value = n
  editOwner.value = ownerOf(n)
  editDue.value = dueDateMap[n.id] || ''
  editVisible.value = true
}

function confirmEdit() {
  if (!editing.value) return
  const owner = editOwner.value.trim()
  // 负责人必须来自组织架构已有人员，禁止填写不在组织团队中的人员
  if (owner && !store.users.some((u) => u.name === owner)) {
    store.notify('error', `「${owner}」不在组织架构人员中，请从下拉候选中选择`)
    return
  }
  ownerMap[editing.value.id] = owner || editing.value.defaultOwnerRole || ''
  dueDateMap[editing.value.id] = editDue.value || ''
  editVisible.value = false
  store.notify('success', `节点「${editing.value.name}」已更新`)
}

// —— 关闭 / 保存 / 提交 ——
function onClose() {
  router.push('/project/plan')
}

// 把当前泳道节点投影为落库用 PlanNode[]（填用户填写的负责人/完成时间）
// 注意：跨泳道拆分节点（前期技术交流/需求与范围定义）会出现在多个泳道，
// allNodes 含重复同 id 节点，落库须按 id 去重，保证主计划 nodes 每节点仅存一份。
function collectPlanNodes(): Array<import('@/domain/fourLevelPlan').PlanNode> {
  const seen = new Set<string>()
  const out: Array<import('@/domain/fourLevelPlan').PlanNode> = []
  for (const n of allNodes.value) {
    if (seen.has(n.id)) continue
    seen.add(n.id)
    out.push({
      id: n.id,
      level: n.level,
      code: n.code,
      name: n.name,
      date: dueDateMap[n.id] || '',
      milestone: !!n.milestone,
      ownerName: ownerMap[n.id] || '',
      ownerRole: n.defaultOwnerRole || ''
    })
  }
  return out
}

function onSave() {
  const pid = store.projectId || ''
  if (!pid) {
    store.notify('error', '请先在项目列表选择/创建项目，主计划必须挂项目')
    return
  }
  const nodes = collectPlanNodes()
  const existing = store.masterPlanOfProject(pid)
  const project = store.spaceProjects.find((p) => p.id === pid)
  if (existing) {
    store.updateMasterPlan(existing.id, { nodes, template: tplKind.value })
  } else {
    store.createMasterPlan({
      projectId: pid,
      projectName: project?.name || form.projectName || '未命名项目',
      template: tplKind.value,
      nodes
    })
  }
  store.notify('success', '项目主计划已保存（落库为实体，子计划将自动承接主计划关键节点）')
}

function onSubmit() {
  const blockers: string[] = []
  if (!form.projectName.trim()) blockers.push('项目名称不能为空')
  if (allNodes.value.length && Object.keys(dueDateMap).length === 0) {
    store.notify('warning', '部分节点完成时间尚未填写，提交后可在计划中继续完善')
  }
  if (blockers.length) {
    store.notify('error', blockers.join('；'))
    return
  }
  onSave()
  store.notify('success', `项目主计划「${form.projectName}」已提交（待审批）`)
  router.push('/project/plan')
}

// —— 样件需求汇总驱动小闭环（每阶段一个汇总节点）——
const LEAD_DAYS = DEFAULT_LEAD_DAYS
/** 阶段汇总节点（配置由 APQP_PHASES 派生，收集时间来自用户设定） */
const collectNodes = computed(() => {
  const dates: Record<string, string> = {}
  const leads: Record<string, number> = {}
  for (const p of store.sampleCollectPlans) {
    dates[p.phase] = p.collectDate
    leads[p.phase] = p.leadDays
  }
  const nodes = sampleCollectNodesOf(APQP_PHASES, dates, LEAD_DAYS)
  return nodes.map((n) => ({ ...n, leadDays: leads[n.phase] ?? LEAD_DAYS }))
})
function collectDateOf(phase: string): string {
  return store.sampleCollectPlans.find((p) => p.phase === phase)?.collectDate || ''
}
function onCollectDate(row: { phase: string; phaseName: string }, v: string) {
  store.setSampleCollectDate(row.phase, v || '', row.phaseName)
}
const scanDetails = ref<Array<{ phase: string; action: string; reason: string }>>([])
function collectBadge(row: { phase: string; phaseName: string; collectDate: string; leadDays: number }): { text: string; cls: string } {
  const node = sampleCollectNodesOf([{ code: row.phase, name: row.phaseName || row.phase }], { [row.phase]: row.collectDate }, row.leadDays)[0]
  const v = collectStateOf(node, new Date().toISOString())
  const map: Record<string, { text: string; cls: string }> = {
    未设置: { text: '未设置', cls: '' },
    待提报: { text: '待提报', cls: 'ok' },
    提醒期: { text: '提醒中', cls: 'warn' },
    待汇总: { text: '待汇总', cls: 'fail' }
  }
  return map[v.state] || map['未设置']
}
function runCollectScan() {
  const r = store.scanSampleCollect()
  scanDetails.value = r.details
  if (r.reminded || r.issued) {
    store.notify('success', `检查完成：提醒 ${r.reminded} 阶段，下达任务单 ${r.issued} 张`)
  } else {
    store.notify('info', '检查完成：当前无需提醒或下达的阶段')
  }
}
// 进入本页自动检查一次（页面扫描，无后台定时器）
onMounted(() => runCollectScan())

// —— 试制任务单跟进 ——
const NEXT_EVENT: Partial<Record<TrialOrderStatus, { event: TrialOrderEvent; label: string }>> = {
  已下达: { event: 'start', label: '试制中' },
  试制中: { event: 'finish', label: '检验中' },
  检验中: { event: 'complete', label: '已完成' },
  已完成: { event: 'close', label: '已关闭' }
}
function nextEvent(status: TrialOrderStatus): TrialOrderEvent | null {
  return NEXT_EVENT[status]?.event ?? null
}
function nextLabel(status: TrialOrderStatus): string {
  return NEXT_EVENT[status]?.label ?? ''
}
function advanceOrder(row: { id: string; status: TrialOrderStatus }) {
  const e = nextEvent(row.status)
  if (e) store.advanceTrialOrder(row.id, e)
}
function purposeSummary(row: { byPurpose: Record<string, number> }): string {
  return Object.entries(row.byPurpose || {}).map(([k, v]) => `${k}×${v}`).join('、') || '—'
}
</script>

<style scoped>
.panel { border: 1px solid var(--line); border-radius: var(--radius); background: var(--bg-1); padding: 14px 16px; }
.panel-title { font-size: 13px; font-weight: 700; color: var(--text-1); margin-bottom: 12px; display: flex; align-items: center; gap: 8px; }
.tag { font-size: 11px; padding: 1px 8px; border-radius: 999px; border: 1px solid var(--line); }
.tpl-select { font-size: 12px; color: var(--text-2); font-weight: 400; display: inline-flex; align-items: center; gap: 6px; }

/* 基本信息 3 列网格 */
.basic-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px 16px; }
.basic-cell { display: flex; flex-direction: column; gap: 6px; }
.basic-cell label { font-size: 12px; color: var(--text-2); }
.basic-cell.empty { min-height: 1px; }

/* 统一时间轴 */
.tl-scroll { overflow-x: auto; overflow-y: hidden; padding-bottom: 4px; }
.tl-axis { position: relative; height: 22px; margin-left: 132px; font-size: 10px; color: var(--text-3); border-bottom: 1px dashed var(--line-soft); }
.tl-mo { position: absolute; transform: translateX(-50%); white-space: nowrap; }
.tl-today { position: absolute; top: 0; transform: translateX(-50%); color: #10b981; font-weight: 700; font-size: 10px; }
.lanes { position: relative; margin-left: 132px; margin-top: 10px; }
.lane { position: relative; height: 104px; border-top: 1px solid var(--line-soft); }
.lane:first-child { border-top: none; }
.lane-label { position: absolute; left: -132px; top: 50%; transform: translateY(-50%); width: 120px; font-weight: 700; font-size: 12px; padding-right: 8px; display: flex; align-items: center; gap: 6px; }
.lane:first-child .lane-label { color: #dc2626; font-weight: 800; }
.lane-label .dot { width: 9px; height: 9px; border-radius: 50%; flex: none; }
.mtag { font-size: 9px; color: #ffd79a; border: 1px solid #5b3c14; border-radius: 4px; padding: 0 3px; }
.lane-cnt { font-size: 10px; color: var(--text-3); }
.lane-track { position: absolute; left: 0; right: 0; top: 0; bottom: 0; }

/* 今天竖线（纵向穿过所有泳道，跟时间走） */
.today-line { position: absolute; top: -8px; bottom: 0; width: 0; border-left: 2px dashed #10b981; z-index: 3; pointer-events: none; }
.today-flag { position: absolute; top: -8px; left: -2px; transform: translateX(-50%); background: #10b981; color: #fff; font-size: 10px; padding: 0 5px; border-radius: 3px; white-space: nowrap; }

/* 主计划节点基准线（以项目主计划节点为准，贯穿所有分计划泳道） */
.base-line { position: absolute; top: 0; bottom: 0; width: 0; border-left: 1px dashed var(--line-soft); z-index: 1; pointer-events: none; }

.lane-line { position: absolute; left: 0; right: 0; top: 50%; height: 3px; background: var(--hue, #cbd5e1); opacity: 0.7; border-radius: 2px; transform: translateY(-50%); }

/* 时间轴节点 */
.tl-node { position: absolute; transform: translate(-50%, -50%); top: 50%; display: flex; flex-direction: column; align-items: center; cursor: pointer; }
.tl-node.draggable { cursor: ew-resize; }
.tl-node.draggable:hover .tl-dot { box-shadow: 0 0 0 4px rgba(220, 38, 38, 0.15); }
.tl-node.locked { cursor: not-allowed; }
.tl-node.locked .tl-dot { border-color: #fecaca; }
.tl-node.dragging { z-index: 10; }
.tl-node.dragging .tl-dot { box-shadow: 0 0 0 5px rgba(220, 38, 38, 0.25); transform: scale(1.15); }
/* 约束锚点（拖动联动其前置专项） */
.tl-node.anchor .tl-dot { border-color: #7c3aed; box-shadow: 0 0 0 3px rgba(124, 58, 237, 0.28); }
.tl-node.anchor .tl-name { color: #7c3aed; }
/* 前置专项节点（受锚点约束） */
.tl-node.predecessor .tl-dot { border-color: #f59e0b; }
.tl-box { position: absolute; left: 50%; transform: translateX(-50%); width: 64px; background: var(--bg-2); border: 1px solid var(--line); border-radius: 6px; padding: 3px 5px; box-shadow: 0 2px 6px rgba(0,0,0,.06); font-size: 10px; line-height: 1.3; }
.tl-box.above { bottom: 18px; }
.tl-box.below { top: 18px; }
.tl-name { font-weight: 600; color: var(--text-1); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.tl-dot { width: 12px; height: 12px; border-radius: 50%; border: 2px solid #fff; box-shadow: 0 1px 4px rgba(0,0,0,.28); cursor: pointer; }
.tl-dot.todo { background: #94a3b8; }
.tl-dot:not(.todo) { background: #10b981; }

.legend { display: flex; gap: 14px; align-items: center; flex-wrap: wrap; margin-top: 10px; margin-left: 132px; font-size: 11px; color: var(--text-2); }
.legend .sub { color: var(--text-3); }
.lg { display: inline-block; width: 8px; height: 8px; border-radius: 50%; margin-right: 4px; }
.today-lg { width: 10px; height: 0; border-top: 2px dashed #10b981; border-radius: 0; vertical-align: middle; }
.base-lg { width: 10px; height: 0; border-top: 1px dashed var(--line-soft); border-radius: 0; vertical-align: middle; }
.anchor-lg { width: 8px; height: 8px; border-radius: 50%; border: 2px solid #7c3aed; background: transparent; }

/* 时序冲突提示条 */
.violation-bar { margin-top: 10px; margin-left: 132px; padding: 8px 12px; border: 1px solid #f59e0b; background: rgba(245, 158, 11, 0.08); border-radius: 6px; font-size: 12px; color: #b45309; display: flex; align-items: flex-start; gap: 6px; flex-wrap: wrap; }
.v-icon { font-weight: 700; }
.v-list { color: #92400e; }

/* 编辑对话框 */
.edit-form { display: flex; flex-direction: column; gap: 14px; }
.edit-item { display: flex; flex-direction: column; gap: 6px; }
.edit-item label { font-size: 12px; color: var(--text-2); }

/* 样件需求汇总小闭环 */
.flow-note { font-size: 11px; color: var(--text-3); font-weight: 400; margin-left: auto; }
.sub-title { font-size: 12px; font-weight: 700; color: var(--text-2); margin-bottom: 8px; }
.tag.ok { color: #10b981; border-color: #10b981; }
.tag.warn { color: #f59e0b; border-color: #f59e0b; }
.tag.fail { color: #ef4444; border-color: #ef4444; }
.src-note { font-size: 11px; color: var(--text-3); line-height: 1.5; }
.muted { color: var(--text-2); font-size: 11px; }
.scan-log, .reminder-log { margin-top: 10px; padding: 8px 10px; border: 1px solid var(--line-soft); border-radius: 6px; background: var(--bg-2); }
.scan-line { font-size: 11px; color: var(--text-2); padding: 2px 0; }
.scan-line .tag { font-size: 10px; padding: 0 6px; margin-right: 4px; }
</style>
