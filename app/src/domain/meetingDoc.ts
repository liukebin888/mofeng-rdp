/**
 * 会议通知 + 会议纪要引擎（协同沟通域扩展）
 *
 * 解决「会议通知 / 会议纪要」两张单据的模板库 + 单据列表双态闭环：
 *   1. 模板：会议通知模板（结构化三段：标题/正文/落款 + 占位符）、会议纪要模板（分节结构）。
 *   2. 单据：基于模板创建，关联已有会议自动带入会议信息（名称/时间/主持人/参会人/议题）。
 *   3. 占位符渲染：{{会议名称}}/{{时间}}/{{地点}} 等会议要素，及 {{发出单位}}/{{联系人}}/{{联系电话}}/{{通知编号}}/{{日期}} 等发件要素。
 *   4. 单据状态：通知 草稿→已发送→已归档；纪要 草稿→已确认→已归档（不接审批流）。
 *
 * 纯函数、零 DOM，供 vitest 直接调用；store 与视图仅编排不承载判定逻辑。
 */

import type { MeetingItem } from './types'

// —— 单据状态（产品合理性裁定：通知发送后归档；纪要确认后归档，均不接审批流）——
export type NoticeStatus = '草稿' | '已发送' | '已归档'
export type MinutesStatus = '草稿' | '已确认' | '已归档'

export const NOTICE_STATUSES: NoticeStatus[] = ['草稿', '已发送', '已归档']
export const MINUTES_STATUSES: MinutesStatus[] = ['草稿', '已确认', '已归档']

// —— 模板 ——

export interface MeetingNoticeTemplate {
  id: string
  projectId: string
  code: string
  name: string
  /** 标题（如「关于召开{{会议名称}}的通知」） */
  title: string
  /** 正文（会议要素占位符 {{会议名称}}/{{时间}}/{{地点}}/{{主持人}}/{{参会人}}/{{议题}}/{{附件}}） */
  body: string
  /** 落款（发件要素占位符 {{发出单位}}/{{联系人}}/{{联系电话}}/{{日期}}） */
  closing: string
  createdAt: string
}

export interface MeetingMinutesTemplate {
  id: string
  projectId: string
  code: string
  name: string
  /** 分节结构（如「一、会议基本信息」「二、决议事项」「三、待办事项」「四、下次会议安排」） */
  sections: string
  createdAt: string
}

// —— 单据 ——

export interface MeetingNotice {
  id: string
  projectId: string
  code: string
  templateId?: string
  meetingId: string // 关联已有会议（自动带入会议信息）
  noticeNo: string // 通知编号（发件要素，从模板落款继承默认值，可再编辑）
  sender: string // 发出单位（发件要素）
  contact: string // 联系人（发件要素）
  phone: string // 联系电话（发件要素）
  title: string // 会议名称
  date: string // 会议时间
  location: string // 会议地点
  host: string // 主持人
  attendees: string[] // 参会人
  agenda: string // 议题/议程
  attachments: string[] // 附件（多附件文件名）
  content: string // 占位符渲染后的正文
  status: NoticeStatus
  createdAt: string
}

export interface MeetingMinutes {
  id: string
  projectId: string
  code: string
  templateId?: string
  meetingId: string // 关联已有会议
  title: string // 会议名称
  date: string // 会议时间
  location: string // 会议地点
  host: string // 主持人
  attendees: string[] // 参会人
  agenda: string // 议题
  resolutions: string[] // 决议事项
  todos: string[] // 待办事项
  nextMeeting: string // 下次会议安排
  content: string // 分节结构 + 实际值渲染后的正文
  status: MinutesStatus
  createdAt: string
}

// —— 校验（fail-closed：必填字段缺失即拒）——

export interface NoticeTemplateInput {
  name: string
  title: string
  body: string
  closing: string
}

export interface MinutesTemplateInput {
  name: string
  sections: string
}

export interface MeetingNoticeInput {
  meetingId: string
  title: string
  date: string
  location: string
  host: string
  attendees: string[]
  agenda: string
  attachments: string[]
  noticeNo: string
  sender: string
  contact: string
  phone: string
}

export interface MeetingMinutesInput {
  meetingId: string
  title: string
  date: string
  location: string
  host: string
  attendees: string[]
  agenda: string
  resolutions: string[]
  todos: string[]
  nextMeeting: string
}

export function validateNoticeTemplate(input: NoticeTemplateInput): string[] {
  const errors: string[] = []
  if (!input.name?.trim()) errors.push('模板名称不能为空')
  if (!input.title?.trim()) errors.push('模板标题不能为空')
  if (!input.body?.trim()) errors.push('模板正文不能为空')
  return errors
}

export function validateMinutesTemplate(input: MinutesTemplateInput): string[] {
  const errors: string[] = []
  if (!input.name?.trim()) errors.push('模板名称不能为空')
  if (!input.sections?.trim()) errors.push('模板分节结构不能为空')
  return errors
}

export function validateMeetingNotice(input: MeetingNoticeInput): string[] {
  const errors: string[] = []
  if (!input.meetingId?.trim()) errors.push('关联会议不能为空')
  if (!input.title?.trim()) errors.push('会议名称不能为空')
  if (!input.date?.trim()) errors.push('会议时间不能为空')
  if (!input.host?.trim()) errors.push('主持人不能为空')
  if (!input.attendees?.length) errors.push('参会人不能为空')
  return errors
}

export function validateMeetingMinutes(input: MeetingMinutesInput): string[] {
  const errors: string[] = []
  if (!input.meetingId?.trim()) errors.push('关联会议不能为空')
  if (!input.title?.trim()) errors.push('会议名称不能为空')
  if (!input.date?.trim()) errors.push('会议时间不能为空')
  if (!input.host?.trim()) errors.push('主持人不能为空')
  if (!input.attendees?.length) errors.push('参会人不能为空')
  return errors
}

// —— 占位符渲染 ——

/** 通知模板默认三段骨架（未选择模板时的兜底） */
export const DEFAULT_NOTICE_TITLE = '关于召开{{会议名称}}的通知'
export const DEFAULT_NOTICE_BODY = '会议名称：{{会议名称}}\n会议时间：{{时间}}\n会议地点：{{地点}}\n主持人：{{主持人}}\n参会人：{{参会人}}\n议题：{{议题}}\n附件：{{附件}}'
export const DEFAULT_NOTICE_CLOSING = '发出单位：{{发出单位}}\n联系人：{{联系人}}\n联系电话：{{联系电话}}\n日期：{{日期}}'
export const DEFAULT_NOTICE_TEMPLATE: { title: string; body: string; closing: string } = {
  title: DEFAULT_NOTICE_TITLE,
  body: DEFAULT_NOTICE_BODY,
  closing: DEFAULT_NOTICE_CLOSING
}

/** 纪要默认分节结构（未选择模板时的兜底骨架） */
export const DEFAULT_MINUTES_SECTIONS = '一、会议基本信息\n二、决议事项\n三、待办事项\n四、下次会议安排'

/** 通知模板占位符取值映射（会议要素 7 项 + 发件要素 5 项：发出单位/联系人/联系电话/通知编号/日期） */
export function noticeTemplateValues(input: {
  title: string
  date: string
  location: string
  host: string
  attendees: string[]
  agenda: string
  attachments: string[]
  noticeNo: string
  sender: string
  contact: string
  phone: string
}): Record<string, string> {
  return {
    会议名称: input.title ?? '',
    时间: input.date ?? '',
    地点: input.location ?? '',
    主持人: input.host ?? '',
    参会人: (input.attendees ?? []).join('、'),
    议题: input.agenda ?? '',
    附件: (input.attachments ?? []).join('、'),
    通知编号: input.noticeNo ?? '',
    发出单位: input.sender ?? '',
    联系人: input.contact ?? '',
    联系电话: input.phone ?? '',
    日期: input.date ?? ''
  }
}

/** 占位符替换（{{key}}，key 两侧空白容错；未命中占位符原样保留，纯函数可测） */
export function renderNoticeTemplate(tpl: string, values: Record<string, string>): string {
  return String(tpl ?? '').replace(/\{\{\s*([^{}]+?)\s*\}\}/g, (raw, key: string) => {
    const k = key.trim()
    return Object.prototype.hasOwnProperty.call(values, k) ? (values[k] ?? '') : raw
  })
}

/** 三段式通知正文渲染：标题 + 正文 + 落款 逐段占位符替换后拼接（空段跳过） */
export function renderNoticeContent(
  tpl: { title: string; body: string; closing: string },
  values: Record<string, string>
): string {
  const parts = [tpl.title, tpl.body, tpl.closing]
    .map((s) => renderNoticeTemplate(s, values))
    .map((s) => s.trim())
    .filter(Boolean)
  return parts.join('\n\n')
}

/** 归一化模板三段（兼容旧版单 content 字段：整体并入正文，标题/落款用默认兜底）。
 *  供 store 渲染与视图预览使用，避免旧 localStorage 模板丢内容。 */
export function noticeTemplateParts(
  tpl?: { title?: string; body?: string; closing?: string; content?: string }
): { title: string; body: string; closing: string } {
  if (!tpl) return { ...DEFAULT_NOTICE_TEMPLATE }
  const hasStructured = Boolean(tpl.title ?? tpl.body ?? tpl.closing)
  if (hasStructured) {
    return { title: tpl.title ?? '', body: tpl.body ?? '', closing: tpl.closing ?? '' }
  }
  return {
    title: DEFAULT_NOTICE_TITLE,
    body: tpl.content ?? DEFAULT_NOTICE_BODY,
    closing: DEFAULT_NOTICE_CLOSING
  }
}

/** 从模板落款提取发件要素默认值（供「选模板后自动带入，可再编辑」）。
 *  仅提取「标签：具体文本」行的值；值为占位符 {{...}} 或缺失时置空。 */
export function senderDefaultsFromClosing(closing: string): {
  noticeNo: string
  sender: string
  contact: string
  phone: string
} {
  const lines = String(closing ?? '').split(/\r?\n/)
  const pick = (label: string): string => {
    for (const line of lines) {
      const m = line.match(new RegExp(`^\\s*${label}\\s*[:：]\\s*(.+)$`))
      if (m) {
        const v = m[1].trim()
        return v && !/^\{\{.*\}\}$/.test(v) ? v : ''
      }
    }
    return ''
  }
  return {
    noticeNo: pick('通知编号'),
    sender: pick('发出单位'),
    contact: pick('联系人'),
    phone: pick('联系电话')
  }
}

/** 会议信息自动带入通知字段（关联已有会议）。
 *  注意：MeetingItem 无「地点」字段，地点由用户填写（留空）；「阶段」不是「地点」，不得误填。 */
export function noticeFieldsFromMeeting(m: MeetingItem): Omit<MeetingNoticeInput, 'meetingId'> {
  return {
    title: m.title,
    date: m.date,
    location: '',
    host: m.host,
    attendees: [...m.attendees],
    agenda: m.agenda,
    attachments: [],
    noticeNo: '',
    sender: '',
    contact: '',
    phone: ''
  }
}

/** 会议信息自动带入纪要字段（关联已有会议）。
 *  注意：m.resolutions 存的是决议条目 id（非可读文本），可读内容须由 store 层按 id 查 ResolutionItem.content 后传入。 */
export function minutesFieldsFromMeeting(
  m: MeetingItem,
  resolutionTexts?: string[]
): Omit<MeetingMinutesInput, 'meetingId'> {
  return {
    title: m.title,
    date: m.date,
    location: '',
    host: m.host,
    attendees: [...m.attendees],
    agenda: m.agenda,
    resolutions: resolutionTexts ?? [],
    todos: [],
    nextMeeting: ''
  }
}

/** 纪要正文渲染：分节结构（模板 sections 或默认骨架）+ 实际值逐条拼接（决议/待办/下次安排） */
export function renderMinutesContent(input: MeetingMinutesInput, sections?: string): string {
  const base: Record<string, string> = {
    会议名称: input.title ?? '',
    时间: input.date ?? '',
    地点: input.location ?? '',
    主持人: input.host ?? '',
    参会人: (input.attendees ?? []).join('、'),
    议题: input.agenda ?? ''
  }
  const resolutions = (input.resolutions ?? []).filter((x) => x.trim()).map((x) => `· ${x.trim()}`).join('\n')
  const todos = (input.todos ?? []).filter((x) => x.trim()).map((x) => `· ${x.trim()}`).join('\n')
  const details = [
    `会议名称：${base['会议名称']}`,
    `会议时间：${base['时间']}`,
    `会议地点：${base['地点']}`,
    `主持人：${base['主持人']}`,
    `参会人：${base['参会人']}`,
    `议题：${base['议题']}`,
    `决议事项：${resolutions || '（无）'}`,
    `待办事项：${todos || '（无）'}`,
    `下次会议安排：${input.nextMeeting?.trim() || '（待定）'}`
  ].join('\n')
  const head = sections?.trim() || DEFAULT_MINUTES_SECTIONS
  return `${head}\n\n${details}`
}

// —— 编码生成（同一项目内递增，全局不复用）——

export function nextNoticeTemplateCode(items: MeetingNoticeTemplate[], projectId: string): string {
  const mine = items.filter((i) => i.projectId === projectId)
  return `NTPL-${String(mine.length + 1).padStart(3, '0')}`
}

export function nextMinutesTemplateCode(items: MeetingMinutesTemplate[], projectId: string): string {
  const mine = items.filter((i) => i.projectId === projectId)
  return `MTPL-${String(mine.length + 1).padStart(3, '0')}`
}

export function nextNoticeCode(items: MeetingNotice[], projectId: string): string {
  const mine = items.filter((i) => i.projectId === projectId)
  return `NOTC-${String(mine.length + 1).padStart(3, '0')}`
}

export function nextMinutesCode(items: MeetingMinutes[], projectId: string): string {
  const mine = items.filter((i) => i.projectId === projectId)
  return `MINS-${String(mine.length + 1).padStart(3, '0')}`
}

// —— KPI（总数 / 按状态 / 按模板计数）——

export interface DocKpis {
  total: number
  byStatus: Record<string, number>
  byTemplate: Record<string, number>
}

function buildKpis<T extends { status: string; templateId?: string }>(items: T[]): DocKpis {
  const byStatus: Record<string, number> = {}
  const byTemplate: Record<string, number> = {}
  for (const it of items) {
    byStatus[it.status] = (byStatus[it.status] ?? 0) + 1
    const tpl = it.templateId?.trim() || '（无模板）'
    byTemplate[tpl] = (byTemplate[tpl] ?? 0) + 1
  }
  return { total: items.length, byStatus, byTemplate }
}

export function noticeKpis(notices: MeetingNotice[]): DocKpis {
  return buildKpis(notices)
}

export function minutesKpis(minutes: MeetingMinutes[]): DocKpis {
  return buildKpis(minutes)
}
