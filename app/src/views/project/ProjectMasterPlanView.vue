<template>
  <div class="mp-view">
    <PageHeader title="项目主计划" desc="上下级包含闭环：主计划（上级）各泳道显示开发计划（下级）关键节点；开发计划自动承接主计划关键节点作为约束锚点。">
      <template #actions>
        <el-button size="small" @click="$router.push('/plan/wbs')">查看 WBS 与任务</el-button>
        <el-button size="small" type="primary" @click="onNew">新建</el-button>
        <el-button v-if="masterPlan" size="small" @click="onEdit">编辑</el-button>
      </template>
    </PageHeader>

    <!-- 模板选择对话框（A/B/C/D） -->
    <el-dialog v-model="tplDialog" title="选择主计划模板" width="720px" append-to-body>
      <div class="tpl-grid">
        <div
          v-for="t in metas"
          :key="t.kind"
          class="tpl-card"
          :class="`tpl-${t.kind.toLowerCase()}`"
          @click="pickTemplate(t.kind)"
        >
          <div class="tpl-title">{{ t.name }}</div>
          <div class="tpl-desc">{{ t.desc }}</div>
          <div class="tpl-count">{{ t.nodeCount }} 节点</div>
        </div>
      </div>
    </el-dialog>

    <!-- 无主计划：空态引导 -->
    <div v-if="!masterPlan" class="empty-box">
      <div class="empty-title">尚未创建项目主计划</div>
      <div class="empty-desc">
        项目主计划是魔程化解的「上级」计划，承载 L1 里程碑、L2 闸门、L3 控制活动；
        6 类开发计划（结构/电子/过程/模具/测试验证/外购外协件）作为「下级」自动承接主计划关键节点。
        请先选择模板新建主计划。
      </div>
      <el-button type="primary" @click="onNew">新建项目主计划</el-button>
    </div>

    <!-- 有主计划：集成视图 -->
    <template v-else>
      <!-- 主计划信息 + KPI -->
      <div class="panel">
        <div class="panel-title">主计划概要</div>
        <div class="kpi-row">
          <div class="kpi"><div class="kpi-num">{{ kpis.keyNodes }}</div><div class="kpi-label">关键节点（L1+L2+L3）</div></div>
          <div class="kpi"><div class="kpi-num">{{ kpis.milestones }}</div><div class="kpi-label">里程碑（L1）</div></div>
          <div class="kpi"><div class="kpi-num">{{ kpis.milestonesDone }}/{{ kpis.milestones }}</div><div class="kpi-label">里程碑已达成</div></div>
          <div class="kpi"><div class="kpi-num">{{ kpis.subPlansSynced }}/{{ kpis.subPlansTotal }}</div><div class="kpi-label">开发计划已承接</div></div>
        </div>
        <div class="mp-meta">
          <span>项目：{{ masterPlan.projectName }}</span>
          <span>模板：{{ tplName }}</span>
          <span>节点总数：{{ masterPlan.nodes.length }}</span>
        </div>
      </div>

      <!-- 上下级包含闭环：7 泳道统一时间轴 -->
      <div class="panel" style="margin-top: 16px">
        <div class="panel-title">
          上下级包含闭环（7 泳道）
          <span class="hint">主计划泳道显示各开发计划关键节点；开发计划自动承接主计划关键节点作为锚点</span>
        </div>

        <div class="lane-list">
          <!-- 泳道 1：主计划关键节点（L1/L2/L3） -->
          <div class="lane-row master-lane">
            <div class="lane-name">
              <span class="dot" :style="{ background: '#dc2626' }" />
              <span class="nm">项目主计划</span>
              <span class="tag">上级</span>
              <span class="cnt">{{ keyNodes.length }}</span>
            </div>
            <div class="lane-nodes">
              <span v-for="n in keyNodes" :key="n.id" class="node-chip" :title="`${n.name}（${n.date || '未填日期'}）`">
                <i :class="n.level === 'L1' ? 'ml' : ''">{{ n.level }}</i>{{ n.name }}
                <em v-if="n.date">{{ n.date }}</em>
              </span>
            </div>
          </div>

          <!-- 泳道 2~7：6 类开发计划泳道（显示已创建开发计划真实节点） -->
          <div v-for="lane in laneProjection" :key="lane.key" class="lane-row" :style="{ '--hue': lane.hue }">
            <div class="lane-name">
              <span class="dot" :style="{ background: lane.hue }" />
              <span class="nm">{{ lane.name }}</span>
              <span class="tag sub">下级</span>
              <span class="cnt">{{ lane.nodes.length }}</span>
            </div>
            <div class="lane-nodes">
              <template v-if="lane.nodes.length">
                <span v-for="n in lane.nodes" :key="n.id" class="node-chip sub-chip" :title="`${n.name}（${n.date || '未填日期'}）`">
                  {{ n.name }}<em v-if="n.date">{{ n.date }}</em>
                </span>
              </template>
              <span v-else class="lane-empty">
                未创建「{{ lane.name }}」开发计划
                <a @click="goCreateSubPlan">去创建 →</a>
              </span>
            </div>
          </div>
        </div>
      </div>

      <!-- 开发计划台账 -->
      <div class="panel" style="margin-top: 16px">
        <div class="panel-title">开发计划台账（下级，自动承接主计划锚点）</div>
        <el-table :data="projectSubPlans" size="small" style="width: 100%">
          <el-table-column label="类型" min-width="140"><template #default="{ row }">{{ row.type }}</template></el-table-column>
          <el-table-column label="名称" min-width="180"><template #default="{ row }">{{ row.name }}</template></el-table-column>
          <el-table-column label="状态" width="90"><template #default="{ row }"><el-tag size="small" :type="row.status === '已发布' ? 'success' : 'info'">{{ row.status }}</el-tag></template></el-table-column>
          <el-table-column label="节点数" width="90"><template #default="{ row }">{{ row.nodes.length }}</template></el-table-column>
          <el-table-column label="含主计划锚点" width="120"><template #default="{ row }">{{ anchorCount(row) }} 个</template></el-table-column>
        </el-table>
        <div v-if="!projectSubPlans.length" class="empty-desc" style="padding: 12px 0">暂无开发计划，请到「研发过程 → 开发计划」新建（新建时自动注入主计划关键节点锚点）。</div>
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import PageHeader from '@/components/PageHeader.vue'
import { templateMetas, templateOf, type PlanTemplateKind } from '@/domain/planTemplate'
import { masterPlanLaneProjection, masterKeyNodes, isAnchorNode, type MasterPlan } from '@/domain/masterPlan'
import type { SubPlan } from '@/domain/subPlan'
import { useAppStore } from '@/store/app'

const router = useRouter()
const store = useAppStore()
const tplDialog = ref(false)
const metas = computed(() => templateMetas())

// 当前项目的主计划（上下级闭环的上级实体）
const masterPlan = computed<MasterPlan | null>(() => store.masterPlanOfProject(store.projectId || ''))

// 该项目下已创建的子计划（下级）
const projectSubPlans = computed<SubPlan[]>(() =>
  store.subPlans.filter((s) => s.projectId === (store.projectId || ''))
)

// 主计划关键节点（L1 里程碑 + L2 闸门 + L3 控制活动）
const keyNodes = computed(() => (masterPlan.value ? masterKeyNodes(masterPlan.value.nodes) : []))

// KPI
const kpis = computed(() => {
  const mp = masterPlan.value
  if (!mp) return { keyNodes: 0, milestones: 0, milestonesDone: 0, subPlansSynced: 0, subPlansTotal: 6 }
  return store.masterPlanKpisOf(mp)
})

// 6 类开发计划泳道投影（下→上：显示已创建开发计划真实节点）
const laneProjection = computed(() => masterPlanLaneProjection(projectSubPlans.value))

const tplName = computed(() => (masterPlan.value ? templateOf(masterPlan.value.template)?.name ?? masterPlan.value.template : ''))

function anchorCount(row: SubPlan): number {
  return row.nodes.filter((n) => isAnchorNode(n)).length
}

function onNew() {
  tplDialog.value = true
}

function pickTemplate(kind: PlanTemplateKind) {
  tplDialog.value = false
  router.push(`/project/master-plan-editor?template=${kind}`)
}

function onEdit() {
  router.push(`/project/master-plan-editor?template=${masterPlan.value?.template ?? 'D'}`)
}

function goCreateSubPlan() {
  router.push('/dev/development-plan')
}
</script>

<style scoped>
.tpl-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
.tpl-card { border: 1px solid var(--line); border-left: 4px solid var(--line); border-radius: 8px; padding: 14px; cursor: pointer; background: var(--bg-1); transition: all 0.15s; }
.tpl-card:hover { border-color: var(--brand); box-shadow: 0 2px 10px rgba(0,0,0,.1); }
.tpl-a { border-left-color: #64748b; }
.tpl-b { border-left-color: #3b82f6; }
.tpl-c { border-left-color: #8b5cf6; }
.tpl-d { border-left-color: #10b981; }
.tpl-title { font-size: 14px; font-weight: 700; color: var(--text-1); }
.tpl-desc { font-size: 12px; color: var(--text-2); margin-top: 6px; line-height: 1.5; }
.tpl-count { font-size: 11px; color: var(--brand); margin-top: 8px; font-weight: 600; }

.empty-box { border: 1px dashed var(--line); border-radius: 12px; padding: 48px 24px; text-align: center; }
.empty-title { font-size: 18px; font-weight: 700; color: var(--text-1); }
.empty-desc { font-size: 13px; color: var(--text-2); margin: 12px auto 20px; max-width: 560px; line-height: 1.7; }

.panel { border: 1px solid var(--line); border-radius: 10px; padding: 16px; background: var(--bg-1); }
.panel-title { font-size: 14px; font-weight: 700; color: var(--text-1); margin-bottom: 12px; display: flex; align-items: center; gap: 10px; }
.panel-title .hint { font-size: 12px; font-weight: 400; color: var(--text-3); }

.kpi-row { display: flex; gap: 16px; flex-wrap: wrap; }
.kpi { flex: 1; min-width: 140px; border: 1px solid var(--line); border-radius: 8px; padding: 12px; background: var(--bg-2); }
.kpi-num { font-size: 22px; font-weight: 800; color: var(--brand); }
.kpi-label { font-size: 12px; color: var(--text-2); margin-top: 4px; }
.mp-meta { margin-top: 12px; font-size: 12px; color: var(--text-2); display: flex; gap: 18px; flex-wrap: wrap; }

.lane-list { display: flex; flex-direction: column; gap: 10px; }
.lane-row { display: flex; border: 1px solid var(--line); border-radius: 8px; overflow: hidden; }
.lane-row.master-lane { border-color: #fecaca; background: #fff5f5; }
.lane-name { flex: 0 0 200px; padding: 10px 12px; display: flex; align-items: center; gap: 8px; border-right: 1px solid var(--line); background: var(--bg-2); font-size: 13px; }
.lane-name .dot { width: 10px; height: 10px; border-radius: 50%; flex: none; }
.lane-name .nm { font-weight: 700; color: var(--text-1); flex: 1; }
.lane-name .tag { font-size: 10px; padding: 1px 6px; border-radius: 4px; background: #dc2626; color: #fff; }
.lane-name .tag.sub { background: #6366f1; }
.lane-name .cnt { font-size: 11px; color: var(--text-3); }
.lane-nodes { flex: 1; padding: 10px 12px; display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.node-chip { font-size: 12px; padding: 4px 8px; border-radius: 6px; background: #fff; border: 1px solid var(--line); color: var(--text-1); display: inline-flex; align-items: center; gap: 4px; }
.node-chip i { font-style: normal; font-size: 10px; padding: 0 4px; border-radius: 3px; background: #e2e8f0; color: #475569; }
.node-chip i.ml { background: #dc2626; color: #fff; }
.node-chip em { font-style: normal; font-size: 10px; color: var(--text-3); }
.node-chip.sub-chip { border-left: 3px solid var(--hue, #6366f1); }
.lane-empty { font-size: 12px; color: var(--text-3); }
.lane-empty a { color: var(--brand); cursor: pointer; text-decoration: none; margin-left: 6px; }
</style>
