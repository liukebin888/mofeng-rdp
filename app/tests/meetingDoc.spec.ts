/**
 * 会议通知 + 会议纪要引擎独立 QA 用例（协同沟通域扩展）
 * 覆盖：模板校验 fail-closed / 单据校验 fail-closed / 占位符渲染 /
 *      会议信息自动带入 / 纪要正文渲染 / 状态与 KPI / 编码生成
 */
import { describe, expect, it } from 'vitest'
import {
  DEFAULT_MINUTES_SECTIONS,
  DEFAULT_NOTICE_TEMPLATE_CONTENT,
  minutesFieldsFromMeeting,
  minutesKpis,
  nextMinutesCode,
  nextNoticeCode,
  nextNoticeTemplateCode,
  noticeFieldsFromMeeting,
  noticeKpis,
  noticeTemplateValues,
  renderMinutesContent,
  renderNoticeTemplate,
  validateMeetingMinutes,
  validateMeetingNotice,
  validateMinutesTemplate,
  validateNoticeTemplate,
  type MeetingNotice,
  type MeetingNoticeInput,
  type MeetingMinutes,
  type MeetingMinutesInput,
  type MeetingNoticeTemplate
} from '../src/domain/meetingDoc'
import type { MeetingItem } from '../src/domain/types'

function mkMeeting(overrides: Partial<MeetingItem> = {}): MeetingItem {
  return {
    id: 'M1',
    projectId: 'P-001',
    code: 'MTG-001',
    title: 'Gate3 评审会',
    date: '2026-11-03',
    stage: 'P3',
    host: '陈志远',
    attendees: ['林静', '冯磊'],
    agenda: '评审 Gate3 交付物',
    minutes: '',
    resolutions: ['RS1'],
    status: '策划中',
    ...overrides
  }
}

function mkNoticeInput(overrides: Partial<MeetingNoticeInput> = {}): MeetingNoticeInput {
  return {
    meetingId: 'M1',
    title: 'Gate3 评审会',
    date: '2026-11-03',
    location: '2# 会议室',
    host: '陈志远',
    attendees: ['林静'],
    agenda: '评审 Gate3 交付物',
    attachments: ['评审报告.pdf'],
    ...overrides
  }
}

function mkMinutesInput(overrides: Partial<MeetingMinutesInput> = {}): MeetingMinutesInput {
  return {
    meetingId: 'M1',
    title: 'Gate3 评审会',
    date: '2026-11-03',
    location: '2# 会议室',
    host: '陈志远',
    attendees: ['林静'],
    agenda: '评审 Gate3 交付物',
    resolutions: ['通过样件评审'],
    todos: ['补齐 DV 试验报告'],
    nextMeeting: '2026-11-15',
    ...overrides
  }
}

describe('模板校验 fail-closed', () => {
  it('通知模板缺名称/内容即拒', () => {
    expect(validateNoticeTemplate({ name: '', content: 'x' })).toContain('模板名称不能为空')
    expect(validateNoticeTemplate({ name: '常规', content: '' })).toContain('模板内容不能为空')
    expect(validateNoticeTemplate({ name: '常规', content: '会议通知' })).toEqual([])
  })
  it('纪要模板缺名称/分节结构即拒', () => {
    expect(validateMinutesTemplate({ name: '', sections: '一、' })).toContain('模板名称不能为空')
    expect(validateMinutesTemplate({ name: '常规', sections: '' })).toContain('模板分节结构不能为空')
    expect(validateMinutesTemplate({ name: '常规', sections: '一、会议基本信息' })).toEqual([])
  })
})

describe('单据校验 fail-closed', () => {
  it('会议通知缺关联会议/名称/时间/主持人/参会人即拒', () => {
    expect(validateMeetingNotice(mkNoticeInput({ meetingId: '' }))).toContain('关联会议不能为空')
    expect(validateMeetingNotice(mkNoticeInput({ title: '' }))).toContain('会议名称不能为空')
    expect(validateMeetingNotice(mkNoticeInput({ date: '' }))).toContain('会议时间不能为空')
    expect(validateMeetingNotice(mkNoticeInput({ host: '' }))).toContain('主持人不能为空')
    expect(validateMeetingNotice(mkNoticeInput({ attendees: [] }))).toContain('参会人不能为空')
    expect(validateMeetingNotice(mkNoticeInput())).toEqual([])
  })
  it('会议纪要缺关联会议/名称/时间/主持人/参会人即拒', () => {
    expect(validateMeetingMinutes(mkMinutesInput({ meetingId: '' }))).toContain('关联会议不能为空')
    expect(validateMeetingMinutes(mkMinutesInput({ title: '' }))).toContain('会议名称不能为空')
    expect(validateMeetingMinutes(mkMinutesInput({ date: '' }))).toContain('会议时间不能为空')
    expect(validateMeetingMinutes(mkMinutesInput({ host: '' }))).toContain('主持人不能为空')
    expect(validateMeetingMinutes(mkMinutesInput({ attendees: [] }))).toContain('参会人不能为空')
    expect(validateMeetingMinutes(mkMinutesInput())).toEqual([])
  })
})

describe('占位符渲染', () => {
  it('{{会议名称}}/{{时间}}/{{地点}} 等占位符替换为实际值', () => {
    const tpl = '会议名称：{{会议名称}}，时间：{{时间}}，地点：{{地点}}'
    const values = { 会议名称: '评审会', 时间: '2026-11-03', 地点: '2# 会议室' }
    expect(renderNoticeTemplate(tpl, values)).toBe('会议名称：评审会，时间：2026-11-03，地点：2# 会议室')
  })
  it('占位符两侧空白容错', () => {
    expect(renderNoticeTemplate('{{ 会议名称 }}', { 会议名称: 'A' })).toBe('A')
  })
  it('未命中占位符原样保留', () => {
    expect(renderNoticeTemplate('{{不存在}}', { 会议名称: 'A' })).toBe('{{不存在}}')
  })
  it('noticeTemplateValues 映射参会人/附件为顿号连接', () => {
    const v = noticeTemplateValues({ title: 't', date: 'd', location: 'l', host: 'h', attendees: ['a', 'b'], agenda: 'ag', attachments: ['f1', 'f2'] })
    expect(v['参会人']).toBe('a、b')
    expect(v['附件']).toBe('f1、f2')
    expect(v['会议名称']).toBe('t')
  })
})

describe('关联会议自动带入', () => {
  it('通知字段从会议带入（名称/时间/主持人/参会人/议题；地点无源留空）', () => {
    const f = noticeFieldsFromMeeting(mkMeeting())
    expect(f.title).toBe('Gate3 评审会')
    expect(f.date).toBe('2026-11-03')
    expect(f.location).toBe('')
    expect(f.host).toBe('陈志远')
    expect(f.attendees).toEqual(['林静', '冯磊'])
    expect(f.agenda).toBe('评审 Gate3 交付物')
  })
  it('纪要字段从会议带入，决议事项为传入的可读文本（非条目 id）', () => {
    const f = minutesFieldsFromMeeting(mkMeeting(), ['通过样件评审', '补齐 DV 报告'])
    expect(f.resolutions).toEqual(['通过样件评审', '补齐 DV 报告'])
    expect(f.title).toBe('Gate3 评审会')
    expect(f.location).toBe('')
  })
  it('纪要未传入决议文本时决议为空数组', () => {
    const f = minutesFieldsFromMeeting(mkMeeting())
    expect(f.resolutions).toEqual([])
  })
})

describe('纪要正文渲染', () => {
  it('使用模板分节结构 + 实际值拼接', () => {
    const content = renderMinutesContent(mkMinutesInput(), '一、会议基本信息\n二、决议事项\n三、待办事项\n四、下次会议安排')
    expect(content).toContain('一、会议基本信息')
    expect(content).toContain('会议名称：Gate3 评审会')
    expect(content).toContain('决议事项：· 通过样件评审')
    expect(content).toContain('待办事项：· 补齐 DV 试验报告')
    expect(content).toContain('下次会议安排：2026-11-15')
  })
  it('无模板时回退默认分节骨架', () => {
    const content = renderMinutesContent(mkMinutesInput({ resolutions: [], todos: [] }))
    expect(content).toContain(DEFAULT_MINUTES_SECTIONS.split('\n')[0])
    expect(content).toContain('决议事项：（无）')
  })
  it('默认通知模板骨架含全部占位符', () => {
    expect(DEFAULT_NOTICE_TEMPLATE_CONTENT).toContain('{{会议名称}}')
    expect(DEFAULT_NOTICE_TEMPLATE_CONTENT).toContain('{{附件}}')
  })
})

describe('KPI（总数/按状态/按模板）', () => {
  it('noticeKpis 按状态与模板计数', () => {
    const notices: MeetingNotice[] = [
      { id: 'a', projectId: 'P', code: 'N1', meetingId: 'M', title: 't', date: 'd', location: '', host: 'h', attendees: [], agenda: '', attachments: [], content: '', status: '草稿', createdAt: 'x' },
      { id: 'b', projectId: 'P', code: 'N2', meetingId: 'M', title: 't', date: 'd', location: '', host: 'h', attendees: [], agenda: '', attachments: [], content: '', status: '草稿', createdAt: 'x', templateId: 'T1' },
      { id: 'c', projectId: 'P', code: 'N3', meetingId: 'M', title: 't', date: 'd', location: '', host: 'h', attendees: [], agenda: '', attachments: [], content: '', status: '已发送', createdAt: 'x', templateId: 'T1' }
    ]
    const k = noticeKpis(notices)
    expect(k.total).toBe(3)
    expect(k.byStatus['草稿']).toBe(2)
    expect(k.byStatus['已发送']).toBe(1)
    expect(k.byTemplate['T1']).toBe(2)
    expect(k.byTemplate['（无模板）']).toBe(1)
  })
  it('minutesKpis 空数组返回全零', () => {
    const k = minutesKpis([])
    expect(k.total).toBe(0)
    expect(k.byStatus).toEqual({})
  })
})

describe('编码生成（项目内递增）', () => {
  it('通知/纪要/模板编码项目内递增', () => {
    expect(nextNoticeCode([{ id: 'x', projectId: 'P', code: 'NOTC-001' } as MeetingNotice], 'P')).toBe('NOTC-002')
    expect(nextMinutesCode([{ id: 'x', projectId: 'P', code: 'MINS-001' } as MeetingMinutes], 'P')).toBe('MINS-002')
    expect(nextNoticeTemplateCode([{ id: 'x', projectId: 'P', code: 'NTPL-001' } as MeetingNoticeTemplate], 'P')).toBe('NTPL-002')
  })
})
