<template>
  <div>
    <PageHeader :title="header.title" :desc="header.desc" />

    <div class="grid grid-2" style="align-items: start; gap: 12px">
      <div v-for="meta in metas" :key="meta.id" class="tpl-card" :class="{ on: selectedId === meta.id }" @click="selectedId = meta.id">
        <div class="between">
          <b>{{ meta.name }}</b>
          <span class="tag ok">{{ meta.standard }}</span>
        </div>
        <div class="dim" style="margin: 6px 0">
          <span class="tag cond" style="margin-right: 6px">{{ meta.tag }}</span>
          <span>节点 {{ meta.nodeCount }} · 版本 v{{ meta.version }}</span>
        </div>
        <div class="row" style="margin-top: 8px">
          <el-button size="small" type="primary" @click.stop="instantiate(meta.id)">实例化到当前项目</el-button>
        </div>
      </div>
    </div>

    <div v-if="selected" class="panel" style="margin-top: 12px">
      <div class="panel-title">节点骨架（{{ selected.name }}）</div>
      <el-table :data="selected.nodes" size="small">
        <el-table-column prop="materialCode" label="料号" width="130" />
        <el-table-column prop="name" label="名称" min-width="130" />
        <el-table-column label="型号" width="150"><template #default="{ row }"><span class="mono">{{ row.model || '—' }}</span></template></el-table-column>
        <el-table-column label="规格" min-width="150"><template #default="{ row }">{{ row.spec || '—' }}</template></el-table-column>
        <el-table-column label="品牌" width="140"><template #default="{ row }">{{ row.brand || '—' }}</template></el-table-column>
        <el-table-column v-if="category === 'EBOM'" label="位号" width="80"><template #default="{ row }"><span class="mono">{{ row.refDes || '—' }}</span></template></el-table-column>
        <el-table-column v-if="category === 'EBOM'" label="封装" width="110"><template #default="{ row }">{{ row.package || '—' }}</template></el-table-column>
        <el-table-column v-if="category === 'PBOM'" label="供应商" min-width="150"><template #default="{ row }">{{ row.supplier || '—' }}</template></el-table-column>
        <el-table-column v-if="category === 'PBOM'" label="含税单价" width="90"><template #default="{ row }">{{ row.price != null ? '¥' + row.price : '—' }}</template></el-table-column>
        <el-table-column v-if="category === 'PBOM'" label="交期" width="90"><template #default="{ row }">{{ row.leadTime || '—' }}</template></el-table-column>
        <el-table-column v-if="category === 'PBOM'" label="MOQ" width="90"><template #default="{ row }">{{ row.moq != null ? row.moq : '—' }}</template></el-table-column>
        <el-table-column v-if="category === 'PBOM'" label="最小包装" width="90"><template #default="{ row }">{{ row.minPackQty != null ? row.minPackQty : '—' }}</template></el-table-column>
        <el-table-column v-if="category === 'MBOM'" label="工位" width="110"><template #default="{ row }">{{ row.station || '—' }}</template></el-table-column>
        <el-table-column v-if="category === 'MBOM'" label="损耗率" width="90"><template #default="{ row }">{{ row.lossRate != null ? (row.lossRate * 100).toFixed(2) + '%' : '—' }}</template></el-table-column>
        <el-table-column v-if="category === 'MBOM'" label="工序" min-width="150"><template #default="{ row }">{{ row.process || '—' }}</template></el-table-column>
        <el-table-column v-if="category === 'MBOM'" label="存放仓库" width="100"><template #default="{ row }">{{ row.warehouse || '—' }}</template></el-table-column>
        <el-table-column label="替代料" min-width="110"><template #default="{ row }">{{ (row.alternate || []).join(', ') || '—' }}</template></el-table-column>
        <el-table-column prop="level" label="层级" width="60" />
        <el-table-column prop="qty" label="用量" width="60" />
        <el-table-column prop="makeBuy" label="制造分类" width="90" />
        <el-table-column label="备注" min-width="140"><template #default="{ row }">{{ row.remark || '—' }}</template></el-table-column>
      </el-table>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import PageHeader from '@/components/PageHeader.vue'
import { useAppStore } from '@/store/app'
import { EBOM_TEMPLATES, ebomTemplateMetas, type EbomCategory } from '@/domain/ebomTemplate'

const props = withDefaults(defineProps<{ category?: EbomCategory }>(), { category: 'EBOM' })
const category = props.category

const store = useAppStore()
const router = useRouter()

const HEADERS: Record<EbomCategory, { title: string; desc: string }> = {
  EBOM: {
    title: 'E-BOM 模板',
    desc: '按 IPC-2581 电子装配数据交换标准组织的 E-BOM 标准模板：PartNumber（料号）/ 型号 / 规格 / 品牌 / 备注 / Reference Designator（位号）/ Package（封装）/ Alternate Part（替代料）/ Make-Buy（制造分类）；模板骨架可一键实例化到当前项目'
  },
  PBOM: {
    title: '采购 BOM 模板',
    desc: '按采购视角组织的采购 BOM 标准模板（IATF 16949 / 采购 BOM 口径）：料号 / 名称 / 规格 / 品牌 / 供应商 / 含税单价 / 交期 / 最小起订量 MOQ / 最小包装数量 / 替代料 / 制造分类；模板骨架可一键实例化到当前项目'
  },
  MBOM: {
    title: '制造 BOM 模板',
    desc: '按制造视角组织的制造 BOM 标准模板（工艺路线口径）：料号 / 名称 / 规格 / 工位 / 工序 / 用量 / 损耗率 / 存放仓库 / 半成品 / 外协 / 替代料 / 制造分类；模板骨架可一键实例化到当前项目'
  }
}
const header = computed(() => HEADERS[props.category])

const metas = computed(() => ebomTemplateMetas(props.category))
const selectedId = ref<string>(metas.value[0]?.id || '')
const selected = computed(() => EBOM_TEMPLATES.find((t) => t.id === selectedId.value))

function instantiate(templateId: string) {
  const added = store.instantiateEbomTemplate(templateId)
  if (added > 0) router.push('/dev/ebom')
}
</script>

<style scoped>
.tpl-card { border: 1px solid var(--line); border-radius: 8px; padding: 12px 14px; cursor: pointer; background: var(--bg-1); }
.tpl-card.on { border-color: var(--brand); background: #10203a; }
.dim { color: var(--text-3); font-size: 11px; }
</style>
