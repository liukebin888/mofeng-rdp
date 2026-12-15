<template>
  <div>
    <PageHeader title="E-BOM 模板" desc="按 IPC-2581 电子装配数据交换标准组织的 E-BOM 标准模板：PartNumber（料号）/ 型号 / 规格 / 品牌 / 备注 / Reference Designator（位号）/ Package（封装）/ Alternate Part（替代料）/ Make-Buy（制造分类）；模板骨架可一键实例化到当前项目" />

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
        <el-table-column label="备注" min-width="140"><template #default="{ row }">{{ row.remark || '—' }}</template></el-table-column>
        <el-table-column label="位号" width="80"><template #default="{ row }"><span class="mono">{{ row.refDes || '—' }}</span></template></el-table-column>
        <el-table-column label="封装" width="110"><template #default="{ row }">{{ row.package || '—' }}</template></el-table-column>
        <el-table-column label="替代料" min-width="110"><template #default="{ row }">{{ (row.alternate || []).join(', ') || '—' }}</template></el-table-column>
        <el-table-column prop="level" label="层级" width="60" />
        <el-table-column prop="qty" label="用量" width="60" />
        <el-table-column prop="makeBuy" label="制造分类" width="90" />
      </el-table>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import PageHeader from '@/components/PageHeader.vue'
import { useAppStore } from '@/store/app'
import { EBOM_TEMPLATES, ebomTemplateMetas } from '@/domain/ebomTemplate'

const store = useAppStore()
const router = useRouter()

const metas = ebomTemplateMetas()
const selectedId = ref<string>(metas[0]?.id || '')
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
