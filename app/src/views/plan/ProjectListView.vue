<template>
  <div>
    <PageHeader title="项目清单" desc="项目来自「项目前期 → 立项申请」批准后自动纳入，按立项日期每月存档；本页只读，不可增删项目（增删请走立项申请流程）" />

    <div class="grid grid-4" style="margin-bottom: 12px">
      <KpiCard label="在册项目" :value="store.data.projects.length" unit="个" />
      <KpiCard label="当前项目加权完成率" :value="store.completion.weightedPercent" unit="%" :target="100" zone="brand" />
      <KpiCard label="SPI / CPI" :value="`${store.evm.spi} / ${store.evm.cpi}`" :zone="store.evm.spiZone === 'green' && store.evm.cpiZone === 'green' ? 'ok' : 'warn'" :sub="`EAC ${store.evm.eac} 万元`" />
      <KpiCard label="L4 阻断项" :value="blockers.length" unit="项" :zone="blockers.length ? 'danger' : 'ok'" :sub="`48 控制点中不合格 ${store.cpResults.filter((c) => c.verdict === 'FAIL').length} 项`" />
    </div>

    <!-- 项目看板：立项/进行中/结项按月分析 + 产品线×平台对比（只读，无写入） -->
    <div class="panel" style="margin-bottom: 12px">
      <div class="panel-title">项目看板（立项 / 进行中 / 结项 · 连续 5 年 × 12 个月）</div>
      <div class="grid grid-4" style="margin-bottom: 12px">
        <KpiCard label="累计立项数" :value="kpis.initiated" unit="个" />
        <KpiCard label="当前进行中数" :value="kpis.ongoing" unit="个" zone="brand" />
        <KpiCard label="累计结项数" :value="kpis.closed" unit="个" />
        <KpiCard label="产品线数量" :value="kpis.productLines" unit="条" />
      </div>

      <div class="panel-title" style="margin-bottom: 6px">5 年 × 12 月趋势（立项 / 进行中 / 结项）</div>
      <ProjectTrendChart :by-month="byMonth" />
      <div class="legend">
        <span class="lg"><i style="background:#60a5fa"></i>立项</span>
        <span class="lg"><i style="background:#34d399"></i>进行中</span>
        <span class="lg"><i style="background:#f87171"></i>结项</span>
      </div>

      <div class="panel-title" style="margin: 12px 0 6px">产品线 × 平台对比（全时段项目数）</div>
      <el-table :data="byProductLine" size="small" row-key="productLine">
        <el-table-column prop="productLine" label="产品线" min-width="160" />
        <el-table-column label="项目总数" width="110" align="right">
          <template #default="{ row }"><span class="num">{{ row.total }}</span></template>
        </el-table-column>
        <el-table-column label="平台细分" min-width="260">
          <template #default="{ row }">
            <span v-for="pf in row.platforms" :key="pf.platform" class="pf-chip">
              {{ pf.platform }} <b class="num">{{ pf.total }}</b>
            </span>
          </template>
        </el-table-column>
      </el-table>
      <div v-if="!byProductLine.length" class="src-note" style="margin-top: 8px">暂无项目数据：立项审批通过后，项目将自动汇入本看板。</div>
    </div>

    <div class="panel">
      <div class="panel-title">项目清单（按立项日期存档 · 每月一组 · 只读）</div>
      <div v-if="!grouped.length" class="src-note">暂无项目。请前往「项目前期 → 立项申请」发起立项，批准后项目将自动纳入本清单。</div>
      <div v-for="grp in grouped" :key="grp.month" class="group-block">
        <div class="group-head">
          <span class="mono">{{ grp.month }}</span>
          <span class="muted">{{ grp.items.length }} 个项目</span>
        </div>
        <el-table :data="grp.items" size="small">
          <el-table-column prop="code" label="编码" width="130" />
          <el-table-column prop="name" label="项目名称" min-width="180" />
          <el-table-column prop="customer" label="客户" width="130" />
          <el-table-column label="立项日期" width="110">
            <template #default="{ row }"><span class="num">{{ row.start || '—' }}</span></template>
          </el-table-column>
          <el-table-column label="等级" width="70">
            <template #default="{ row }"><span class="tag" :class="'l' + (row.level || '4').slice(1)">{{ te(row.level || '未定级') }}</span></template>
          </el-table-column>
          <el-table-column label="健康" width="66">
            <template #default="{ row }"><span class="tag" :class="row.health === '绿' ? 'ok' : row.health === '红' ? 'fail' : 'cond'">{{ te(row.health) }}</span></template>
          </el-table-column>
          <el-table-column prop="status" label="状态" width="80">
            <template #default="{ row }"><span class="tag">{{ te(row.status) }}</span></template>
          </el-table-column>
          <el-table-column label="预算/已发生" width="130" align="right">
            <template #default="{ row }"><span class="num">{{ row.budget }} / {{ row.spent }}</span></template>
          </el-table-column>
          <el-table-column label="操作" width="200">
            <template #default="{ row }">
              <el-button link size="small" @click="store.setProject(row.id)">切换上下文</el-button>
              <el-button v-if="row.status === '进行中'" link type="primary" size="small" @click="store.closeProject(row.id)">结项</el-button>
              <span v-else-if="row.status === '已归档'" class="muted">已结项</span>
            </template>
          </el-table-column>
        </el-table>
      </div>
      <el-pagination
        v-if="store.data.projects.length"
        v-model:current-page="currentPage"
        v-model:page-size="pageSize"
        :page-sizes="[20, 30, 50]"
        :total="store.data.projects.length"
        layout="total, sizes, prev, pager, next"
        small
        background
        style="margin-top: 12px; justify-content: flex-end"
      />
    </div>

    <div class="grid" style="grid-template-columns: 1fr 1fr; margin-top: 12px">
      <div class="panel">
        <div class="panel-title">Gate 达成情况（当前项目）</div>
        <div v-for="(g, code) in store.gateResults" :key="code" class="gate">
          <span class="tag" :class="g.passed ? 'ok' : 'fail'">{{ code }}</span>
          <b>{{ GATE_TEMPLATES.find((t) => t.code === code)?.name }}</b>
          <span class="muted">阻断 {{ g.missing.length }} 项</span>
          <span class="tag" :class="g.safetyBlocked ? 'fail' : 'ok'">{{ g.safetyBlocked ? '安全未通过' : '安全 OK' }}</span>
          <el-button link size="small" style="margin-left: auto" @click="$router.push('/dev/gate')">查看</el-button>
        </div>
      </div>
      <div class="panel">
        <div class="panel-title">控制点不合格清单（按强度）</div>
        <div v-for="r in fails.slice(0, 10)" :key="r.code" class="failrow">
          <span class="tag" :class="r.strength.toLowerCase()">{{ r.strength }}</span>
          <b class="mono">{{ r.code }}</b>
          <span class="nm">{{ r.object }}</span>
          <em>{{ r.measured }}</em>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, defineComponent, h, ref, watch } from 'vue'
import PageHeader from '@/components/PageHeader.vue'
import KpiCard from '@/components/KpiCard.vue'
import { useAppStore } from '@/store/app'
import { useI18n } from '@/infra/i18nPlugin'
import { GATE_TEMPLATES } from '@/domain/gate'
import { computeProjectDashboard, type MonthlyPoint } from '@/domain/projectDashboard'
import type { Project } from '@/domain/types'

const store = useAppStore()
const { te } = useI18n()
const blockers = computed(() => store.cpResults.filter((c) => c.verdict === 'FAIL' && c.strength === 'L4'))
const fails = computed(() => store.cpResults.filter((c) => c.verdict !== 'PASS').sort((a, b) => b.strength.localeCompare(a.strength)))

/** 项目清单分页：每页条数可选 20/30/50，默认 20 */
const pageSize = ref(20)
const currentPage = ref(1)

/** 按立项日期 start 倒序（YYYY-MM-DD 字典序即时间序），空 start 排最后 */
function byStartDesc(list: Project[]): Project[] {
  return [...list].sort((a, b) => {
    const sa = String(a.start ?? '')
    const sb = String(b.start ?? '')
    if (!sa && !sb) return 0
    if (!sa) return 1
    if (!sb) return -1
    return sb.localeCompare(sa)
  })
}

/** 全部项目按立项时间倒序（全局有序列表，作为分页切片的数据源） */
const sortedProjects = computed(() => byStartDesc(store.data.projects))

/** 当前页项目切片（跨月份组，先全局倒序再切片） */
const pagedProjects = computed(() => {
  const from = (currentPage.value - 1) * pageSize.value
  return sortedProjects.value.slice(from, from + pageSize.value)
})

/** 每页条数变化时回到第 1 页，避免 currentPage 越界 */
watch(pageSize, () => {
  currentPage.value = 1
})

/** 当前页项目按立项日期（start）按月分组，每月一组，月份倒序（最近立项在前）；组内按 start 倒序 */
const grouped = computed(() => {
  const map = new Map<string, Project[]>()
  for (const p of pagedProjects.value) {
    // 立项日期 = start（YYYY-MM-DD），取 YYYY-MM 作为月份键；缺省归入「未标注月份」
    const key = p.start ? String(p.start).slice(0, 7) : '未标注月份'
    if (!map.has(key)) map.set(key, [])
    map.get(key)!.push(p)
  }
  return Array.from(map.entries())
    .map(([month, items]) => ({ month, items: byStartDesc(items) }))
    .sort((a, b) => (a.month === '未标注月份' ? 1 : b.month === '未标注月份' ? -1 : b.month.localeCompare(a.month)))
})

/** 项目看板基准年 = 当前年（窗口 = 当年 + 前 4 年） */
const baseYear = computed(() => new Date().getFullYear())

/** 项目看板聚合（立项 / 进行中 / 结项按月 + 产品线 × 平台对比），纯读、无写入 */
const dashboard = computed(() => computeProjectDashboard(store.data.projects, baseYear.value))
const byMonth = computed(() => dashboard.value.byMonth)
const byProductLine = computed(() => dashboard.value.byProductLine)

/** 看板 KPI（全时段口径：累计立项 = 台账项目数；累计结项 = 状态为已归档的项目数） */
const kpis = computed(() => ({
  initiated: store.data.projects.length,
  ongoing: store.data.projects.filter((p) => p.status === '进行中').length,
  closed: store.data.projects.filter((p) => p.status === '已归档').length,
  productLines: byProductLine.value.length
}))

/** 内联 SVG 趋势图组件（零第三方图表库，自绘立项/进行中/结项三条折线，60 个月） */
const ProjectTrendChart = defineComponent({
  name: 'ProjectTrendChart',
  props: { byMonth: { type: Array as () => MonthlyPoint[], required: true } },
  setup(props) {
    const W = 680
    const H = 240
    const PAD_L = 46
    const PAD_R = 16
    const PAD_T = 20
    const PAD_B = 34
    const innerW = W - PAD_L - PAD_R
    const innerH = H - PAD_T - PAD_B
    const n = props.byMonth.length
    const series: Array<{ key: 'initiated' | 'ongoing' | 'closed'; label: string; color: string }> = [
      { key: 'initiated', label: '立项', color: '#60a5fa' },
      { key: 'ongoing', label: '进行中', color: '#34d399' },
      { key: 'closed', label: '结项', color: '#f87171' }
    ]
    const maxVal = Math.max(1, ...props.byMonth.flatMap((m) => [m.initiated, m.ongoing, m.closed]))
    const x = (i: number) => PAD_L + (n <= 1 ? innerW / 2 : (i / (n - 1)) * innerW)
    const y = (v: number) => PAD_T + innerH - (v / maxVal) * innerH
    const lines = series.map((s) => {
      const pts = props.byMonth.map((m, i) => ({ x: x(i), y: y(m[s.key]) }))
      return { ...s, pts }
    })
    const gridYs = [0, 0.25, 0.5, 0.75, 1].map((r) => ({ r, yy: PAD_T + innerH - r * innerH, label: Math.round(maxVal * r) }))
    // X 轴标签：每年 1 月标注一次年份，避免 60 个标签拥挤
    const xTicks = props.byMonth.map((m, i) => ({ i, ...m })).filter((m) => m.month === 1)

    return () =>
      h('svg', { viewBox: `0 0 ${W} ${H}`, width: '100%', style: 'display:block', role: 'img', 'aria-label': '项目看板 5 年 60 个月趋势图' }, [
        ...gridYs.map((g) =>
          h('g', { key: 'gy' + g.r }, [
            h('line', { x1: PAD_L, y1: g.yy, x2: W - PAD_R, y2: g.yy, stroke: 'var(--line)', 'stroke-width': 1 }),
            h('text', { x: PAD_L - 6, y: g.yy + 4, 'text-anchor': 'end', 'font-size': 10, fill: 'var(--text-3)' }, String(g.label))
          ])
        ),
        ...lines.map((l) =>
          h('polyline', { key: 'line' + l.key, points: l.pts.map((p) => `${p.x},${p.y}`).join(' '), fill: 'none', stroke: l.color, 'stroke-width': 2 })
        ),
        ...lines.flatMap((l) =>
          l.pts.map((p, i) => h('circle', { key: `dot${l.key}${i}`, cx: p.x, cy: p.y, r: 2.5, fill: l.color }))
        ),
        ...xTicks.map((m) =>
          h('text', { key: 'x' + m.year, x: x(m.i), y: H - PAD_B + 16, 'text-anchor': 'middle', 'font-size': 11, fill: 'var(--text-2)' }, String(m.year))
        )
      ])
  }
})
</script>

<style scoped>
.gate { display: flex; align-items: center; gap: 8px; padding: 7px 0; border-bottom: 1px dashed #16233a; font-size: 12px; }
.failrow { display: grid; grid-template-columns: 46px 56px 60px 1fr; gap: 8px; align-items: center; padding: 5px 0; border-bottom: 1px dashed #16233a; font-size: 11.5px; }
.failrow em { font-style: normal; color: var(--text-3); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.nm { color: var(--text-2); }
.group-block { margin-bottom: 16px; }
.group-block:last-child { margin-bottom: 0; }
.group-head { display: flex; align-items: center; gap: 10px; padding: 6px 10px; margin-bottom: 6px; border-radius: 8px; background: var(--panel-bg, #0d1b31); border: 1px solid var(--line); font-size: 13px; }
.group-head .mono { font-weight: 600; color: #7dd3fc; }
.group-head .muted { font-size: 12px; }
.muted { color: var(--text-3); font-size: 12px; }
.legend { display: flex; gap: 16px; margin-top: 8px; font-size: 12px; }
.lg { display: inline-flex; align-items: center; gap: 6px; color: var(--text-2); }
.lg i { width: 10px; height: 10px; border-radius: 2px; display: inline-block; }
.pf-chip { display: inline-block; padding: 1px 8px; margin: 2px 6px 2px 0; border-radius: 999px; background: var(--panel-bg, #0d1b31); border: 1px solid var(--line); font-size: 11.5px; color: var(--text-2); }
.pf-chip b { color: var(--text-1); font-weight: 600; }
</style>
