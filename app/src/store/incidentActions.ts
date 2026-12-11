/**
 * 重大质量事故域 · store 编排组合函数（P1 god object 收敛 · 首个按域抽取样板）
 *
 * 定位：从主 store（app.ts 7715 行 god object）抽出的第一个独立域模块，作为「按域拆分」
 * 的范式样板。本模块只承载「重大质量事故」的实体持久化 + 审批编排 + 审计留痕，
 * 分层铁律不变：
 *   - 校验/状态机/8D 门禁单一权威在 domain/incident.ts（validateIncident / canTransition /
 *     canCloseIncident 复用 defect.ts 的 canClose8D）；
 *   - 本模块只做「实体持久化 + 审批编排 + 复用 flowEngine/approvalBinding/archiveLayer + 审计留痕」。
 *
 * 设计约束（ARC-001 同源精神）：
 *   - 通过 ctx 显式注入主 store 闭包变量（data / projectId / log / notify / persist /
 *     launchFlow / currentUser / archiveVolumes），不隐式捕获，保证可测、可独立演进；
 *   - archiveLayer 纯函数（appendRecord / archiveFromAudit / DEFAULT_RETENTION_YEARS）直接 import，
 *     不注入（它们是领域纯函数，无 store 状态）；
 *   - 双向耦合处理：approveFlow / rejectFlow（主 store）需要调用本模块的
 *     finalizeIncidentApproval / updateIncident，通过主 store 在装配处持有本模块返回对象
 *     的引用，避免循环 import。
 */
import type { Ref, ComputedRef } from 'vue'
import type { SeedData } from '@/data/seed'
import type { FlowInstance } from '@/domain/flowEngine'
import type { ArchiveVolume } from '@/domain/archiveLayer'
import { appendRecord, archiveFromAudit, DEFAULT_RETENTION_YEARS } from '@/domain/archiveLayer'
import {
  validateIncident,
  canTransition,
  canCloseIncident,
  incidentApprovalReady,
  nextIncidentCode,
  PRE_APPROVAL_INCIDENT_STATUSES,
  type QualityIncident
} from '@/domain/incident'
import type { CustomApproverAddition } from '@/domain/flowEngine'

/** 主 store 闭包上下文（组合函数依赖的最小注入面） */
export interface IncidentActionsCtx {
  data: Ref<SeedData>
  projectId: Ref<string>
  log: (action: string, objType: string, objId: string, after?: unknown, before?: unknown, result?: 'OK' | 'DENY') => void
  notify: (type: 'success' | 'warning' | 'error' | 'info', text: string) => void
  persist: () => void
  launchFlow: (
    defId: string,
    title: string,
    form?: Record<string, string | number | boolean>,
    customNodes?: CustomApproverAddition[],
    projectId?: string
  ) => string | undefined
  currentUser: ComputedRef<{ name: string }>
  archiveVolumes: ComputedRef<ArchiveVolume[]>
}

export interface IncidentActions {
  addIncident: (input: {
    projectId: string
    title: string
    description: string
    occurredAt: string
    location: string
    reporter: string
    productLine?: string
    platform?: string
    severityNote?: string
  }) => QualityIncident | null
  updateIncident: (id: string, patch: Partial<QualityIncident>) => boolean
  removeIncident: (id: string) => boolean
  advanceIncident: (id: string) => boolean
  submitIncidentForApproval: (incident: QualityIncident) => boolean
  finalizeIncidentApproval: (inst: FlowInstance) => void
}

export function useIncidentActions(ctx: IncidentActionsCtx): IncidentActions {
  const { data, projectId, log, notify, persist, launchFlow, currentUser, archiveVolumes } = ctx

  /**
   * 新建重大质量事故：校验 → 生成 id + 编号 → 落 data.incidents → 审计。
   * fail-closed：校验不通过不落表，返回 null。
   */
  function addIncident(input: {
    projectId: string
    title: string
    description: string
    occurredAt: string
    location: string
    reporter: string
    productLine?: string
    platform?: string
    severityNote?: string
  }): QualityIncident | null {
    const now = new Date().toISOString()
    const list = data.value.incidents ?? []
    const pid = (input.projectId || '').trim()
    const candidate: QualityIncident = {
      id: `QI-${Date.now().toString(36)}-${String(list.length + 1).padStart(2, '0')}`,
      projectId: pid,
      code: nextIncidentCode(list, pid),
      title: (input.title ?? '').trim(),
      description: (input.description ?? '').trim(),
      occurredAt: input.occurredAt ?? '',
      location: (input.location ?? '').trim(),
      productLine: input.productLine?.trim() || undefined,
      platform: input.platform?.trim() || undefined,
      reporter: (input.reporter ?? '').trim(),
      severityNote: input.severityNote?.trim() || undefined,
      emergencyAction: '',
      status: '事故报告',
      completed8DSteps: [],
      createdAt: now
    }
    const v = validateIncident(candidate)
    if (!v.ok) {
      notify('error', v.errors[0] ?? '重大质量事故校验失败')
      log('CREATE', '重大质量事故', candidate.id, { ok: false, errors: v.errors }, undefined, 'DENY')
      return null
    }
    data.value.incidents = [...list, candidate]
    log('CREATE', '重大质量事故', candidate.id, candidate)
    persist()
    notify('success', `重大质量事故「${candidate.title}」已登记`)
    return candidate
  }

  /** 更新重大质量事故：整体校验通过后落表，fail-closed */
  function updateIncident(id: string, patch: Partial<QualityIncident>): boolean {
    const list = data.value.incidents ?? []
    const idx = list.findIndex((i) => i.id === id)
    if (idx < 0) {
      notify('error', '重大质量事故不存在')
      return false
    }
    const before = list[idx]
    const candidate: QualityIncident = { ...before, ...patch, id: before.id }
    const v = validateIncident(candidate)
    if (!v.ok) {
      notify('error', v.errors[0] ?? '重大质量事故校验失败')
      log('UPDATE', '重大质量事故', id, { ok: false, errors: v.errors }, before, 'DENY')
      return false
    }
    const next = [...list]
    next[idx] = candidate
    data.value.incidents = next
    log('UPDATE', '重大质量事故', id, candidate, before)
    persist()
    notify('success', `重大质量事故「${candidate.title}」已更新`)
    return true
  }

  /** 删除重大质量事故：仅「事故报告」态可删除，fail-closed */
  function removeIncident(id: string): boolean {
    const list = data.value.incidents ?? []
    const idx = list.findIndex((i) => i.id === id)
    if (idx < 0) {
      notify('error', '重大质量事故不存在')
      return false
    }
    const target = list[idx]
    if (target.status !== '事故报告') {
      notify('error', '仅「事故报告」状态的事故可删除')
      log('DELETE', '重大质量事故', id, { ok: false, reason: '仅事故报告可删除' }, target, 'DENY')
      return false
    }
    data.value.incidents = list.filter((i) => i.id !== id)
    log('DELETE', '重大质量事故', id, target)
    persist()
    notify('success', `重大质量事故「${target.title}」已删除`)
    return true
  }

  /**
   * 顺序推进事故状态（事故报告→应急响应→调查与根因→纠正预防）。
   * 进入「审批中」必须走 submitIncidentForApproval（提交审批），此处不越权。
   * 复用 incident.ts 的 canTransition（单一权威）。
   */
  function advanceIncident(id: string): boolean {
    const list = data.value.incidents ?? []
    const idx = list.findIndex((i) => i.id === id)
    if (idx < 0) {
      notify('error', '重大质量事故不存在')
      return false
    }
    const target = list[idx]
    const curIdx = PRE_APPROVAL_INCIDENT_STATUSES.indexOf(target.status)
    if (curIdx < 0) {
      notify('error', '当前状态不可手动推进，请提交审批或等待审批')
      return false
    }
    const to = PRE_APPROVAL_INCIDENT_STATUSES[curIdx + 1]
    if (!to) {
      notify('error', '「纠正预防」完成后请提交审批')
      return false
    }
    const check = canTransition(target.status, to)
    if (!check.ok) {
      notify('error', check.reason ?? '状态不可推进')
      log('UPDATE', '重大质量事故', id, { ok: false, reason: check.reason, from: target.status, to }, target, 'DENY')
      return false
    }
    return updateIncident(id, { status: to })
  }

  /**
   * 提交重大质量事故审批（INC）：仅「纠正预防」态可提交，fail-closed。
   * 提交前须满足 8D 八步齐备 + 根因验证 + 纠正/预防措施齐备（复用 canClose8D）。
   * 复用标准四步审批链 DEF-INCIDENT（发起 → 审核 → 并行会签 → 批准）。
   */
  function submitIncidentForApproval(incident: QualityIncident): boolean {
    if (incident.status !== '纠正预防') {
      notify('error', `仅「纠正预防」状态的事故可提交审批（当前：${incident.status}）`)
      log('SUBMIT', '重大质量事故审批', incident.id, { ok: false, reason: 'bad_status', from: incident.status }, undefined, 'DENY')
      return false
    }
    const ready = incidentApprovalReady(incident)
    if (!ready.ok) {
      notify('error', `提交审批前须满足门禁：${ready.blockers.join('；')}`)
      log('SUBMIT', '重大质量事故审批', incident.id, { ok: false, reason: 'gate_blocked', blockers: ready.blockers }, undefined, 'DENY')
      return false
    }
    const instId = launchFlow(
      'DEF-INCIDENT',
      `重大质量事故审批：${incident.title}`,
      {
        incidentId: incident.id,
        title: incident.title,
        code: incident.code,
        projectId: incident.projectId
      },
      undefined,
      incident.projectId
    )
    if (!instId) {
      notify('error', '重大质量事故审批流程模板不存在，无法提交')
      log('SUBMIT', '重大质量事故审批', incident.id, { ok: false, reason: 'no_flow_def' }, undefined, 'DENY')
      return false
    }
    const ok = updateIncident(incident.id, { status: '审批中', flowInstanceId: instId })
    if (!ok) return false
    log('SUBMIT', '重大质量事故审批', incident.id, { to: '审批中', flowInstanceId: instId })
    notify('success', `重大质量事故「${incident.title}」已提交审批`)
    return true
  }

  /**
   * 重大质量事故审批通过 → 回写「已关闭」并存档（ARC-001，15 年卷）。
   * 关闭前复验 8D 门禁（canCloseIncident + approved=true），不满足 fail-closed 拒绝关闭。
   * 归档采用精确关联：按流程实例 id / 事故 id 过滤该事故的审批审计记录，
   * 复用 archiveLayer 纯函数（appendRecord / archiveFromAudit）生成合规卷。
   */
  function finalizeIncidentApproval(inst: FlowInstance) {
    const incidentId = String(inst.form?.incidentId ?? '')
    const list = data.value.incidents ?? []
    const before = list.find((i) => i.id === incidentId)
    if (!before) {
      log('UPDATE', '重大质量事故', incidentId, { note: '审批完成但未找到事故' }, undefined, 'DENY')
      notify('warning', '重大质量事故审批已走完，但未找到对应事故，未回写状态')
      return
    }
    if (before.status === '已关闭') {
      log('UPDATE', '重大质量事故', incidentId, { note: '已关闭，跳过重复回写' })
      return
    }
    const closeCheck = canCloseIncident(before, true)
    if (!closeCheck.ok) {
      log('UPDATE', '重大质量事故', incidentId, { note: '关闭门禁未满足', blockers: closeCheck.blockers }, before, 'DENY')
      notify('warning', `审批已走完，但事故未满足关闭门禁：${closeCheck.blockers.join('；')}`)
      return
    }
    const ok = updateIncident(incidentId, { status: '已关闭', closedAt: new Date().toISOString() })
    if (!ok) return
    const now = new Date().toISOString()
    const volumeId = `AV-${before.id}-${now.slice(0, 7)}`
    let volume: ArchiveVolume = {
      id: volumeId,
      name: `${before.title} 重大质量事故合规归档卷`,
      projectId: before.projectId,
      createdAt: now,
      createdBy: currentUser.value.name,
      retentionYears: DEFAULT_RETENTION_YEARS,
      records: [],
      manifestHash: ''
    }
    const approvalRows = data.value.audit.filter((r) => r.objId === inst.id || r.objId === before.id)
    for (const row of approvalRows) {
      volume = appendRecord(volume, archiveFromAudit(volumeId, row, '审批', undefined, currentUser.value.name, now))
    }
    const nextVolumes = [...archiveVolumes.value, volume]
    data.value.archiveLayer = { volumes: nextVolumes }
    log('ARCHIVE', '归档', volumeId, { incidentId: before.id, flowInstanceId: inst.id, records: volume.records.length })
    persist()
    log('UPDATE', '重大质量事故', incidentId, { to: '已关闭', flowInstanceId: inst.id })
    notify('success', `重大质量事故「${before.title}」已审批放行并关闭存档`)
  }

  return {
    addIncident,
    updateIncident,
    removeIncident,
    advanceIncident,
    submitIncidentForApproval,
    finalizeIncidentApproval
  }
}
