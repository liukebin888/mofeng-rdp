<template>
  <div>
    <PageHeader
      title="变更单模板"
      desc="四套内置变更单标准模板（硬件/软件/安全/供应链变更），套用后投影生成 ECR 变更单草稿并落入 ECR/ECN 台账，复用四维影响评估（软件/硬件/安全/供应链）"
    />

    <el-alert
      v-if="lastDraft"
      type="success"
      :closable="false"
      style="margin-bottom: 12px"
    >
      <template #title>已生成 ECR 草稿 <span class="mono">{{ lastDraft.code }}</span>（阶段：{{ lastDraft.stage }}）</template>
      <div class="row" style="margin-top: 4px">
        <el-button size="small" type="primary" @click="router.push('/dev/ecr/ledger')">前往 ECR/ECN 台账</el-button>
      </div>
    </el-alert>

    <div class="grid grid-2" style="align-items: start; gap: 12px">
      <div v-for="meta in metas" :key="meta.id" class="tpl-card" :class="{ on: selectedId === meta.id }" @click="selectedId = meta.id">
        <div class="between">
          <b>{{ meta.name }}</b>
          <span class="tag ok">{{ meta.tag }}</span>
        </div>
        <div class="dim" style="margin: 6px 0">
          <span class="tag cond" style="margin-right: 6px">{{ meta.standard }}</span>
          <span v-if="meta.highRisk" class="tag fail" style="margin-right: 6px">高风险</span>
          <span>版本 v{{ meta.version }}</span>
        </div>
        <div class="dim" style="line-height: 1.6">
          标题前缀：<span class="mono">{{ meta.titlePrefix }}</span><br />
          来源对象：{{ meta.sourceObjType }} · 影响维度：{{ meta.impactDims.join(' / ') }}
        </div>
        <div class="row" style="margin-top: 8px">
          <el-button size="small" type="primary" @click.stop="apply(meta.id)">套用并生成 ECR</el-button>
        </div>
      </div>
    </div>

    <div v-if="selected" class="panel" style="margin-top: 12px">
      <div class="panel-title">字段骨架（{{ selected.name }}）</div>
      <div class="grid grid-2" style="gap: 12px">
        <div>
          <div class="dim" style="margin-bottom: 6px">默认影响维度（实例化 impacts，初始未评估）</div>
          <el-table :data="selected.impactDims.map((d) => ({ dim: d }))" size="small">
            <el-table-column prop="dim" label="影响维度" />
            <el-table-column label="初始状态" width="100"><template #default><span class="tag fail">未评估</span></template></el-table-column>
          </el-table>
        </div>
        <div>
          <div class="dim" style="margin-bottom: 6px">影响闭包预设对象类型（实例化 closure 为空，台账逐项建立）</div>
          <el-table :data="selected.closureObjTypes.map((t) => ({ objType: t }))" size="small">
            <el-table-column prop="objType" label="对象类型" />
          </el-table>
        </div>
      </div>
      <div class="dim" style="margin-top: 8px">{{ selected.description }}</div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import PageHeader from '@/components/PageHeader.vue'
import { useAppStore } from '@/store/app'
import { CHANGE_TEMPLATES, changeTemplateMetas, type ChangeTemplateMeta } from '@/domain/changeTemplate'
import type { EcrItem } from '@/domain/types'

const store = useAppStore()
const router = useRouter()

const metas = computed(() => changeTemplateMetas())
const selectedId = ref<string>(metas.value[0]?.id || '')
const selected = computed(() => CHANGE_TEMPLATES.find((t) => t.id === selectedId.value))
const lastDraft = ref<EcrItem | null>(null)

function apply(templateId: string) {
  const draft = store.instantiateChangeFromTemplate(templateId)
  if (draft) lastDraft.value = draft
}
</script>

<style scoped>
.tpl-card { border: 1px solid var(--line); border-radius: 8px; padding: 12px 14px; cursor: pointer; background: var(--bg-1); }
.tpl-card.on { border-color: var(--brand); background: #10203a; }
.dim { color: var(--text-3); font-size: 11px; }
</style>
