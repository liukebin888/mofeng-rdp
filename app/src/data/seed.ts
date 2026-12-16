/**
 * 种子数据（首次启动写入 localStorage；可重置）
 * 对齐 SRS 附录 B 字段命名；规模：3 项目（L1/L3/L4）、32 个 WBS 节点、25 条需求、4 类断链样本
 */
import { CUSTOMER_CODES, VEHICLE_CODES } from '@/domain/productCodeData'
import { appendAudit } from '@/domain/audit'
import { buildBaseline } from '@/domain/baseline'
import { grade } from '@/domain/grading'
import { hashOf } from '@/domain/hash'
import type { QualityThresholds } from '@/domain/schedule'
import type {
  ActorContext,
  AuditRow,
  Baseline,
  BomNode,
  CalendarDef,
  CodeDict,
  CostDoc,
  CostSubject,
  DecisionRecord,
  Deliverable,
  DeviationItem,
  DocItem,
  Drawing,
  EcrItem,
  HandoffPoint,
  HourRecord,
  InboxItem,
  LessonItem,
  MeetingItem,
  MessageItem,
  FormDraft,
  PortalSectionConfig,
  Project,
  ProjectInvestment,
  Requirement,
  ResolutionItem,
  ResourcePoolMember,
  ResourceShareApply,
  RetroItem,
  RiskItem,
  SampleReq,
  StepRun,
  StepTemplate,
  SuperviseItem,
  Supplier,
  ThresholdIssue,
  TraceLink,
  UdfDef,
  WbsNode,
  WhatIfScenario,
  OrgNode,
  OrgMembership,
  Customer,
  PurchasePlan,
  Tender,
  SamplePurchase,
  ProductCategory,
  ProductLine,
  ProductKind,
  Product,
  NamingRule,
  NamingRuleHistory,
  CodeIssue,
  CodePattern,
  NamingPattern,
  AiAccountBinding,
  AiAccountState,
  BindStatus
} from '@/domain/types'
import { ROLES } from '@/domain/rbac'
import type { FlowDefinition, FlowInstance } from '@/domain/flowEngine'
import type { ComplianceItem } from '@/domain/compliance'
import type { PolarityRisk } from '@/domain/riskOpportunity'
import type { DocAnnotation } from '@/domain/docAnnotation'
import type { AiCorpusItem, AiSwitchConfig, AiCallLog } from '@/domain/aiAssist'
import type { HumanReview } from '@/domain/projectReview'
import type { InterfacePlan } from '@/domain/interfacePlan'
import type { ProjectGateDecl } from '@/domain/gateConsistency'
import type { VulnerabilityItem, Issue8D } from '@/domain/defect'
import type { Sci, CompatibilityRecord, ReleaseSignoff } from '@/domain/softwareVersion'
import type { SoftwareVersion } from '@/domain/stateMachine'
import type { Space } from '@/domain/spaceEngine'
import { buildApprovalChain, DEFAULT_APPROVAL_ROLES, type ApprovalBinding } from '@/domain/approvalBinding'
import type { DeliverableApprovalBinding } from '@/domain/deliverableApproval'
import { appendRecord, manifestHashOf, type ArchiveLayer, type ArchiveVolume } from '@/domain/archiveLayer'
import { DEFAULT_REJECTION_POLICIES, type RejectionPolicyItem } from '@/domain/rejectionPolicy'
import type { GoodsArrival } from '@/domain/goodsArrival'
import type { MaterialIssue } from '@/domain/materialIssue'
import type { SupplierPerfScore } from '@/domain/supplierPerformance'
import type { QuoteCostSheet, QuoteCostLine } from '@/domain/quoteCost'
import type { DesignArchiveTable, SampleReviewReport, DvTestReport } from '@/domain/otsApproval'
import { DEFAULT_DESIGN_ARCHIVE } from '@/domain/otsApproval'
import type { OtsApprovalRecord } from '@/domain/otsClosure'
import type { IssueLedgerItem, IssueAlertMail } from '@/domain/issueAlert'
import type { LightTask } from '@/domain/lightTask'
import type { CustomFieldDef } from '@/domain/customField'
import type { SampleCollectPlan, TrialOrder, SampleReminder } from '@/domain/sampleCollectEngine'
import type { SampleReview } from '@/domain/sampleReviewEngine'
import type { SampleReviewTemplate } from '@/domain/sampleReviewTemplate'
import type { SubPlan } from '@/domain/subPlan'
import type { MasterPlan } from '@/domain/masterPlan'
import type { Review } from '@/domain/reviewManagement'
import type { QualityIncident } from '@/domain/incident'
import type { PlanChangeRequest } from '@/domain/planChange'
import type { MeetingNotice, MeetingMinutes, MeetingNoticeTemplate, MeetingMinutesTemplate } from '@/domain/meetingDoc'
import { EBOM_TEMPLATES, type EbomTemplate } from '@/domain/ebomTemplate'
import { DEFAULT_PRODUCT_MODULES, DEFAULT_MODULE_CATEGORIES, type ProductGradingRecord } from '@/domain/productGrading'

export const SEED_VERSION = 'mofeng.rdp.v1.0.43'
const TENANT = 'T-1001'

export interface SeedUser {
  id: string
  name: string
  /** 主角色（附录 D 角色 code，用于展示与审计主身份） */
  roleCode: string
  roleName: string
  /** PRJ-013：一人多角色，权限取并集（缺省仅含主角色） */
  roleCodes?: string[]
  dept: string
  account: string
}

// ============ 组织与人员规模定义（供 buildUsers / buildOrgNodes / buildOrgMemberships 共用） ============

/** 中心定义：id / 名称 / 所属系统 / 负责人 / 部门列表 */
interface CenterSpec {
  id: string
  name: string
  system: '研发系统' | '制造系统' | '职能系统'
  leader: string
  /** 每中心至少 2 个部门；研发/制造系统部门多、职能系统部门少 */
  departments: string[]
}

/** 14 个中心：研发 5 + 制造 2 + 职能 7，每个中心 ≥2 个部门 */
const CENTER_SPECS: CenterSpec[] = [
  // —— 研发系统（人员多一点：每中心 2 部门）——
  { id: 'ELEC', name: '电子研发中心', system: '研发系统', leader: '周立群', departments: ['智能交互部', '智能控制部'] },
  { id: 'STRU', name: '结构研发中心', system: '研发系统', leader: '吴敏', departments: ['结构设计部', '结构分析部'] },
  { id: 'PROC', name: '工艺技术中心', system: '研发系统', leader: '赵启明', departments: ['工艺工程部', '工装设计部', '自动化部'] },
  { id: 'MOLD', name: '模具中心', system: '研发系统', leader: '钱伟', departments: ['模具设计部', '模具制造部'] },
  { id: 'PMO', name: '项目管理中心', system: '研发系统', leader: '孙烨', departments: ['项目管理部', '计划管理部'] },
  // —— 制造系统（人员多一点：每中心 2 部门）——
  { id: 'MFG', name: '制造中心', system: '制造系统', leader: '李文杰', departments: ['生产制造部', '设备管理部'] },
  { id: 'LOG', name: '计划物流中心', system: '制造系统', leader: '郑昊', departments: ['生产计划部', '物流仓储部'] },
  // —— 职能系统（每中心 2 部门）——
  { id: 'MKT', name: '市场中心', system: '职能系统', leader: '王琳', departments: ['市场部', '销售部'] },
  { id: 'PUR', name: '采购中心', system: '职能系统', leader: '冯磊', departments: ['采购部', '供应链部'] },
  { id: 'QA', name: '质量中心', system: '职能系统', leader: '何晓东', departments: ['质量管理部', '检验检测部'] },
  { id: 'FIN', name: '财务中心', system: '职能系统', leader: '徐宁', departments: ['财务部', '成本管理部'] },
  { id: 'HR', name: '人力资源中心', system: '职能系统', leader: '马强', departments: ['人事部', '培训发展部'] },
  { id: 'ADM', name: '企业管理中心', system: '职能系统', leader: '顾晨', departments: ['行政部', '企业管理部'] },
  { id: 'EXEC', name: '总经办', system: '职能系统', leader: '沈雅', departments: ['总经办', '战略规划部'] }
]

/** 每中心 2 部门 × 2 科室 × 2 小组，小组人数按系统差异化（研发/制造 5 人，职能 3 人） */
const TEAM_SIZE: Record<CenterSpec['system'], number> = { 研发系统: 5, 制造系统: 5, 职能系统: 3 }

/** 每个部门下的科室名（统一两科） */
const SECTION_NAMES = ['第一科室', '第二科室']
/** 每个科室下的小组名（统一两组） */
const TEAM_NAMES = ['第一小组', '第二小组']

/** 各系统的人员岗位序列与等级（用于生成普通员工挂靠） */
const SYSTEM_POSTS: Record<CenterSpec['system'], { track: OrgMembership['track']; level: string; roleCode: string; roleName: string }[]> = {
  研发系统: [
    { track: 'tech', level: '工程师', roleCode: 'SE', roleName: '系统工程师' },
    { track: 'software', level: '软件工程师', roleCode: 'SE', roleName: '系统工程师' },
    { track: 'tech', level: '高级工程师', roleCode: 'SE', roleName: '系统工程师' }
  ],
  制造系统: [
    { track: 'tech', level: '工程师', roleCode: 'PE', roleName: '工艺工程师' },
    { track: 'project', level: '项目助理工程师', roleCode: 'PE', roleName: '工艺工程师' }
  ],
  职能系统: [
    { track: 'project', level: '项目管理员', roleCode: 'QE', roleName: '质量工程师' },
    { track: 'tech', level: '助理工程师', roleCode: 'QE', roleName: '质量工程师' }
  ]
}

/** 姓名库：百家姓 + 双字名，程序化组合生成唯一姓名 */
const SURNAMES = ['王', '李', '张', '刘', '陈', '杨', '黄', '赵', '周', '吴', '徐', '孙', '马', '朱', '胡', '郭', '何', '高', '林', '罗', '郑', '梁', '谢', '宋', '唐', '许', '韩', '冯', '邓', '曹', '彭', '曾', '萧', '田', '董', '袁', '潘', '于', '蒋', '蔡', '余', '杜', '叶', '程', '苏', '魏', '吕', '丁', '任', '沈', '姚', '卢', '姜', '崔', '钟', '谭', '陆', '汪', '范', '金', '石', '廖', '贾', '夏', '韦', '傅', '方', '白', '邹', '孟', '熊', '秦', '邱', '江', '尹', '薛', '闫', '段', '雷', '侯', '龙', '史', '陶', '黎', '贺', '顾', '毛', '郝', '龚', '邵', '万', '钱', '严', '覃', '武', '戴', '莫', '孔', '向', '汤']
const GIVEN_NAMES = ['志远', '晓峰', '建华', '文博', '海涛', '永刚', '国平', '雪梅', '志明', '伟东', '永强', '海峰', '建国', '文静', '晓东', '丽华', '海燕', '文博', '国华', '志强', '晓明', '春燕', '永平', '文静', '海龙', '卫东', '文君', '国栋', '志刚', '晓华', '永昌', '海霞', '晓燕', '永红', '文军', '国梁', '志鹏', '晓龙', '永峰', '海波', '文杰', '国伟', '志军', '晓辉', '永斌', '海英', '志敏', '文强', '国斌', '晓琳', '永刚', '海玲', '志华', '文霞', '国明', '晓光', '永亮', '海琴', '志丹', '文慧', '国峰', '晓丹', '永利', '海峰', '志勇', '文婷', '国瑞', '晓兰', '永明', '海珍', '志杰', '文丽', '国军', '晓红', '永辉', '海云', '志远', '文娟', '国权', '晓静', '永胜', '海丽', '志辉', '文芳', '国雄', '晓霞', '永康', '海燕', '志斌', '文青', '国清', '晓峰', '永杰', '海涛', '志刚', '文娟', '国梁', '晓雪', '永华', '海风', '志国', '文兰', '国宁', '晓艳', '永军', '海梅']

/** 姓名生成器：按序生成唯一姓名（姓 × 名循环），返回 { name, id } */
/** 18 名基础用户姓名（各级负责人，姓名与视图/审批映射/测试硬编码保持一致） */
const BASE_USER_NAMES = [
  '陈志远', '林静', '周立群', '吴敏', '赵启明', '钱伟', '孙烨', '李文杰', '郑昊', '王琳',
  '冯磊', '何晓东', '徐宁', '马强', '顾晨', '沈雅', '许国栋', '唐峰'
]

function makeNameGenerator(): () => string {
  // 预占基础用户姓名，避免员工姓名与负责人重名
  const used = new Set<string>(BASE_USER_NAMES)
  let idx = 0
  return () => {
    let name = ''
    do {
      const s = SURNAMES[idx % SURNAMES.length]
      const g = GIVEN_NAMES[Math.floor(idx / SURNAMES.length) % GIVEN_NAMES.length]
      name = s + g
      idx++
    } while (used.has(name))
    used.add(name)
    return name
  }
}

/**
 * PRJ-013 多角色并集：部分负责人叠加第二角色，演示权限并集。
 * 键 = 基础用户序号（0 起，对应 ROLES 数组下标），值 = 附加角色 code 列表。
 */
const MULTI_ROLE_ASSIGN: Record<number, string[]> = {
  0: ['TENANT_ADMIN'], // 系统管理员 兼任 租户管理员
  2: ['QE'], // 研发项目经理 兼任 质量工程师
  6: ['SQE'], // 质量总监 兼任 SQE
  16: ['PM'] // 研发副总 兼任 研发项目经理
}

function buildUsers(): SeedUser[] {
  // —— 18 名基础用户（U001~U018）：覆盖附录 D 全部 18 种 RBAC 角色 ——
  const base = ROLES.map((r, i) => {
    const extra = MULTI_ROLE_ASSIGN[i] || []
    return {
      id: `U${String(i + 1).padStart(3, '0')}`,
      name: BASE_USER_NAMES[i] || `用户${i + 1}`,
      roleCode: r.code,
      roleName: r.name,
      roleCodes: [r.code, ...extra],
      dept: ['项目管理部', '研发中心', '质量部', '采购部', '制造部', 'IT'][i % 6],
      account: `user.${r.code.toLowerCase()}`
    }
  })

  // —— 程序化生成各中心普通员工（挂靠到小组）——
  const gen = makeNameGenerator()
  const employees: SeedUser[] = []
  let seq = ROLES.length + 1 // U019 起
  CENTER_SPECS.forEach((center) => {
    center.departments.forEach((deptName) => {
      SECTION_NAMES.forEach((secName) => {
        TEAM_NAMES.forEach((teamName) => {
          const size = TEAM_SIZE[center.system]
          const posts = SYSTEM_POSTS[center.system]
          for (let k = 0; k < size; k++) {
            const post = posts[k % posts.length]
            const idx = seq
            seq++
            employees.push({
              id: `U${String(idx).padStart(3, '0')}`,
              name: gen(),
              roleCode: post.roleCode,
              roleName: post.roleName,
              dept: `${center.name}/${deptName}`,
              account: `user.u${String(idx).padStart(3, '0')}`
            })
          }
        })
      })
    })
  })

  return [...base, ...employees]
}

/**
 * 组织架构（TEN-009 六级组织：集团→公司→中心→部门→科室→小组）
 * 数据驱动：由 CENTER_SPECS 统一生成 14 个中心的「2 部门 × 2 科室 × 2 小组」完整层级，
 * 保证每个中心都有可下钻的组织树，供调试与权限演示。
 * 节点 ID 规则：部门={centerId}-D{n}、科室={deptId}-S{n}、小组={sectionId}-T{n}。
 */
function buildOrgNodes(): OrgNode[] {
  const nodes: OrgNode[] = [
    { id: 'G', name: '集团总部', level: 'group', parentId: null, leaderTitle: '总裁', leaderName: '陈志远', system: '集团', order: 1 },
    { id: 'C', name: '研发制造公司', level: 'company', parentId: 'G', leaderTitle: '总经理', leaderName: '林静', order: 1 }
  ]

  // 各级负责人姓名生成器（部门总监 / 科高级经理 / 组经理，与员工姓名库隔离避免混淆）
  const directorNames = ['王建国', '李向阳', '张伟民', '刘志强', '陈海峰', '杨国华', '黄立军', '周文斌', '吴永刚', '郑国栋', '冯伟强', '蒋志明', '沈海峰', '韩永刚', '朱建华', '秦文博', '许国平', '何志远', '高晓峰', '罗建华', '梁文杰', '谢志强', '宋永刚', '唐海涛', '韩雪峰', '邓文博', '曹志明', '彭国华']
  const sectionManagerNames = ['郑科文', '冯科林', '蒋科海', '沈科军', '韩科峰', '杨科明', '朱科强', '秦科勇', '许科刚', '何科伟', '高科华', '罗科明', '梁科峰', '谢科海', '宋科军', '唐科峰', '韩科明', '邓科强', '曹科勇', '彭科刚']
  const teamLeadNames = ['赵子龙', '钱学森', '孙悟明', '李元霸', '周星驰', '吴刚毅', '郑成功', '王小虎', '冯远征', '陈云龙', '褚思远', '卫建国', '蒋文杰', '沈志强', '韩海峰', '杨永刚', '朱建华', '秦文博']

  let dirIdx = 0
  let smIdx = 0
  let tlIdx = 0

  CENTER_SPECS.forEach((center, ci) => {
    // 中心节点
    nodes.push({
      id: center.id,
      name: center.name,
      level: 'center',
      parentId: 'C',
      system: center.system,
      leaderTitle: '执行总监',
      leaderName: center.leader,
      order: ci + 1
    })
    // 部门 → 科室 → 小组
    center.departments.forEach((deptName, di) => {
      const deptId = `${center.id}-D${di + 1}`
      nodes.push({ id: deptId, name: deptName, level: 'department', parentId: center.id, leaderTitle: '总监', leaderName: directorNames[dirIdx++ % directorNames.length], order: di + 1 })
      SECTION_NAMES.forEach((secName, si) => {
        const sectionId = `${deptId}-S${si + 1}`
        nodes.push({ id: sectionId, name: `${deptName}·${secName}`, level: 'section', parentId: deptId, leaderTitle: '高级经理', leaderName: sectionManagerNames[smIdx++ % sectionManagerNames.length], order: si + 1 })
        TEAM_NAMES.forEach((teamName, ti) => {
          const teamId = `${sectionId}-T${ti + 1}`
          nodes.push({ id: teamId, name: teamName, level: 'team', parentId: sectionId, leaderTitle: '经理', leaderName: teamLeadNames[tlIdx++ % teamLeadNames.length], order: ti + 1 })
        })
      })
    })
  })

  return nodes
}

/** 人员挂靠（跨组织兼职 + 岗位序列）：
 *  - 18 名基础用户挂靠到集团/公司/中心（各级负责人，与 CENTER_SPECS.leader 姓名对应）；
 *  - 其余员工按「中心→部门→科室→小组」顺序挂靠，与 buildUsers 的员工生成顺序严格一致。 */
function buildOrgMemberships(users: SeedUser[]): OrgMembership[] {
  const u = (id: string) => users.find((x) => x.id === id)!
  const m = (userId: string, orgId: string, track: OrgMembership['track'], postLevel: string, primary = false): OrgMembership => ({
    userId, userName: u(userId).name, orgId, track, postLevel, primary, active: true
  })

  // —— 18 名基础用户（U001~U018）：各级负责人挂靠（含 U004 跨组织兼职演示）——
  const baseMemberships: OrgMembership[] = [
    m('U001', 'G', 'tech-mgmt', '首席总工', true),
    m('U002', 'C', 'tech-mgmt', '总工', true),
    m('U003', 'ELEC', 'tech-mgmt', '执行总监', true),
    m('U004', 'STRU', 'tech-mgmt', '执行总监', true),
    m('U004', 'MFG', 'project', '项目工程师', false), // 跨组织兼职
    m('U005', 'PROC', 'tech-mgmt', '执行总监', true),
    m('U006', 'MOLD', 'tech-mgmt', '执行总监', true),
    m('U007', 'PMO', 'tech-mgmt', '执行总监', true),
    m('U008', 'MFG', 'tech-mgmt', '执行总监', true),
    m('U009', 'LOG', 'tech-mgmt', '执行总监', true),
    m('U010', 'MKT', 'tech-mgmt', '执行总监', true),
    m('U011', 'PUR', 'tech-mgmt', '执行总监', true),
    m('U012', 'QA', 'tech-mgmt', '执行总监', true),
    m('U013', 'FIN', 'tech-mgmt', '执行总监', true),
    m('U014', 'HR', 'tech-mgmt', '执行总监', true),
    m('U015', 'ADM', 'tech-mgmt', '执行总监', true),
    m('U016', 'EXEC', 'tech-mgmt', '执行总监', true),
    m('U017', 'PMO', 'software', '架构师', true),
    m('U018', 'ELEC-D1', 'software', '网络工程师', true)
  ]

  // —— 员工挂靠（U019 起，与 buildUsers 生成顺序一致）——
  const employeeMemberships: OrgMembership[] = []
  let seq = ROLES.length + 1 // U019 起
  CENTER_SPECS.forEach((center) => {
    center.departments.forEach((deptName, di) => {
      const deptId = `${center.id}-D${di + 1}`
      SECTION_NAMES.forEach((secName, si) => {
        const sectionId = `${deptId}-S${si + 1}`
        TEAM_NAMES.forEach((teamName, ti) => {
          const teamId = `${sectionId}-T${ti + 1}`
          const size = TEAM_SIZE[center.system]
          const posts = SYSTEM_POSTS[center.system]
          for (let k = 0; k < size; k++) {
            const post = posts[k % posts.length]
            const userId = `U${String(seq).padStart(3, '0')}`
            seq++
            employeeMemberships.push(m(userId, teamId, post.track, post.level, true))
          }
        })
      })
    })
  })

  return [...baseMemberships, ...employeeMemberships]
}

/** 客户（车厂）主数据：名称 + 编号 + 车型 */
function buildCustomers(): Customer[] {
  // 客户主数据与《产品型号编制办法》(CJQW0106 B1) 完全同步：
  // 客户编号取自附表1 顾客编码（全部 77 条），车型取自附表2 车型代码（按顾客编码联动）。
  // 每个客户带出其名下前 2 款车型代码作为初始示例，其余车型仍可在客户管理中从附表2 选择。
  const hostCodeOf = (host: string): string | null => {
    const m = /\(([0-9A-Z]{2})\)\s*$/.exec(host ?? '')
    return m ? m[1] : null
  }
  return CUSTOMER_CODES.map((c, i) => {
    const models = VEHICLE_CODES.filter((v) => hostCodeOf(v.host) === c.code).slice(0, 2).map((v) => v.code)
    return {
      id: `CUST-${i + 1}`,
      code: c.code,
      name: c.name,
      shortName: c.short,
      vehicleModels: models,
    }
  })
}

/** 产品四级分类：产品类别 → 产品线 → 种类 → 产品 */
function buildProductCategories(): ProductCategory[] {
  return [
    { id: 'CAT-1', name: '智能交互', order: 1 },
    { id: 'CAT-2', name: '智能控制', order: 2 },
    { id: 'CAT-3', name: '智能座舱', order: 3 },
    { id: 'CAT-4', name: '智能驾驶', order: 4 },
    { id: 'CAT-5', name: '动力能源', order: 5 },
    { id: 'CAT-6', name: '底盘控制', order: 6 },
    { id: 'CAT-7', name: '车载电器', order: 7 }
  ]
}

function buildProductLines(): ProductLine[] {
  const mk = (id: string, categoryId: string, name: string, order: number, code?: string): ProductLine => ({ id, categoryId, name, code, order })
  return [
    // 智能交互
    mk('PL-1', 'CAT-1', '门窗控制', 1), mk('PL-2', 'CAT-1', '灯光控制', 2), mk('PL-3', 'CAT-1', '视野控制', 3),
    mk('PL-4', 'CAT-1', '方向盘开关', 4), mk('PL-5', 'CAT-1', '电子排档', 5), mk('PL-6', 'CAT-1', '组合开关', 6),
    mk('PL-7', 'CAT-1', '中控面板', 7), mk('PL-8', 'CAT-1', '开关组', 8), mk('PL-9', 'CAT-1', '座椅控制', 9),
    // 智能控制
    mk('PL-10', 'CAT-2', '空调控制器', 1, 'ECC'), mk('PL-11', 'CAT-2', '域控制器', 2),
    // 智能座舱
    mk('PL-12', 'CAT-3', '中控屏', 1), mk('PL-13', 'CAT-3', '仪表屏', 2), mk('PL-14', 'CAT-3', '扶手屏', 3), mk('PL-15', 'CAT-3', '吸顶屏', 4),
    mk('PL-25', 'CAT-3', 'HUD 抬头显示', 5),
    // 智能驾驶
    mk('PL-16', 'CAT-4', '智驾域控', 1), mk('PL-17', 'CAT-4', '雷达', 2), mk('PL-18', 'CAT-4', '摄像头', 3),
    mk('PL-26', 'CAT-4', '激光雷达', 4), mk('PL-27', 'CAT-4', '超声波雷达', 5),
    // 动力能源
    mk('PL-19', 'CAT-5', '高压电驱', 1), mk('PL-20', 'CAT-5', 'BMS 电池管理', 2),
    mk('PL-28', 'CAT-5', '车载充电机', 3), mk('PL-29', 'CAT-5', 'DC-DC 变换器', 4),
    // 底盘控制
    mk('PL-21', 'CAT-6', '转向控制', 1), mk('PL-22', 'CAT-6', '制动控制', 2),
    // 车载电器
    mk('PL-23', 'CAT-7', '车身控制器', 1, 'BCM'), mk('PL-24', 'CAT-7', '雨刮控制', 2),
    mk('PL-30', 'CAT-7', '网关控制器', 3)
  ]
}

function buildProductKinds(): ProductKind[] {
  const mk = (id: string, lineId: string, name: string, order: number, code?: string): ProductKind => ({ id, lineId, name, code, order })
  return [
    // 门窗控制
    mk('KND-1', 'PL-1', '门控模块', 1),
    // 空调控制器
    mk('KND-2', 'PL-10', '空调控制器', 1, 'ECC'),
    // 中控屏
    mk('KND-3', 'PL-12', '中控屏', 1),
    // 仪表屏
    mk('KND-4', 'PL-13', '仪表屏', 1),
    // 智驾域控
    mk('KND-5', 'PL-16', '智驾域控', 1),
    // 雷达
    mk('KND-6', 'PL-17', '毫米波雷达', 1),
    // HUD 抬头显示
    mk('KND-7', 'PL-25', 'HUD 抬头显示', 1),
    // 激光雷达
    mk('KND-8', 'PL-26', '激光雷达', 1),
    // 车载充电机
    mk('KND-9', 'PL-28', '车载充电机', 1, 'OBC'),
    // 车身控制器
    mk('KND-10', 'PL-23', '车身控制器', 1, 'BCM')
  ]
}

function buildProducts(): Product[] {
  const mk = (id: string, kindId: string, name: string, order: number, code?: string, model?: string): Product => ({ id, kindId, name, code, model, order })
  return [
    mk('PRD-1', 'KND-1', '左前门控制模块', 1, undefined, 'MFS-001'), mk('PRD-2', 'KND-1', '右前门控制模块', 2, undefined, 'MFS-002'),
    mk('PRD-3', 'KND-2', 'ECC 空调控制器', 1, 'ECC-01', 'ECC-30'), mk('PRD-4', 'KND-2', '双区自动空调', 2),
    mk('PRD-5', 'KND-3', '12.3 寸中控屏', 1, undefined, 'CSP-123'), mk('PRD-6', 'KND-4', '全液晶仪表', 1, undefined, 'IC-120'),
    mk('PRD-7', 'KND-5', '智驾域控制器', 1, undefined, 'DCU-X7'), mk('PRD-8', 'KND-6', '前向毫米波雷达', 1, undefined, 'MMR-F1'),
    mk('PRD-9', 'KND-7', 'AR-HUD 抬头显示', 1, undefined, 'HUD-AR1'), mk('PRD-10', 'KND-8', '固态激光雷达', 1, undefined, 'LID-S1'),
    mk('PRD-11', 'KND-9', '车载充电机 OBC', 1, 'OBC-01', 'OBC-6.6'), mk('PRD-12', 'KND-10', '车身控制器', 1, 'BCM-01', 'BCM-V2')
  ]
}

/** 命名与编码规则（客户/产品/文档/部门/人员 五大对象的命名规范与编码规范） */
function buildNamingRules(): NamingRule[] {
  const lit = (value: string) => ({ type: 'literal' as const, value })
  const seq = (width: number) => ({ type: 'sequence' as const, width })
  const varr = (variable: string) => ({ type: 'variable' as const, variable })
  const pat = (segments: CodePattern['segments'], separator = '-'): CodePattern => ({ segments, separator })
  const r = (
    id: string,
    object: NamingRule['object'],
    kind: NamingRule['kind'],
    name: string,
    description: string,
    example?: string,
    enabled = true,
    pattern?: CodePattern,
    namePattern?: NamingPattern
  ): NamingRule => ({ id, object, kind, name, description, example, enabled, pattern, namePattern, version: 1, updatedAt: '2026-11-01T00:00:00+08:00', updatedBy: '系统初始化' })

  return [
    // 客户
    r('NM-1', 'customer', 'naming', '客户全称规范', '客户工商注册全称，不含「有限公司」缩写以外的简称', '客户全称示例', true, undefined, { minLength: 4, maxLength: 30 }),
    r('NM-2', 'customer', 'naming', '客户简称规范', '2~4 字通用简称，用于台账与报表展示', '客户甲 / 客户乙 / 客户丙', true, undefined, { minLength: 2, maxLength: 4 }),
    r('NM-3', 'customer', 'coding', '客户编号规则', '已统一为《产品型号编制办法》(CJQW0106 B1) 附表1 顾客编码（2 位，0A~0Z 或 AA~AT，ES 为前瞻输出），不再使用 CUST- 前缀', '0A、0U、AB', false, pat([lit('CUST'), varr('abbr')])),
    r('NM-4', 'customer', 'coding', '车型编号规则', '已统一为《产品型号编制办法》(CJQW0106 B1) 附表2 车型代码（2 位数字+大写字母，O/I/J/V 除外），不再使用 MODEL- 前缀', '0A、1A', false, pat([lit('MODEL'), seq(3)])),
    // 产品
    r('NM-5', 'product', 'naming', '产品名称规范', '功能 + 型号/规格，中文优先，同类产品命名风格统一', '12.3 寸中控屏、双区自动空调', true, undefined, { maxLength: 24 }),
    r('NM-6', 'product', 'coding', '产品编码规则', '产品线代码 + 两位流水号（如 ECC-01），产品线代码 3~4 位大写字母', 'ECC-01、BCM-01', true, pat([varr('lineCode'), seq(2)])),
    r('NM-7', 'product', 'coding', '产品线编码规则', '3~4 位大写字母缩写，取自英文全称首字母组合', 'ECC（空调）、BCM（车身）', true, pat([varr('abbr'), seq(2)])),
    // 文档
    r('NM-8', 'document', 'naming', '文档命名规则', '文档类别缩写 + 专业缩写 + 三位流水号 + 版本，如 DOC-HW-011', 'DOC-SYS-001、DOC-HW-011', true, undefined, { prefix: 'DOC-' }),
    r('NM-9', 'document', 'coding', '文档编号规则', '前缀 DOC + 专业代码（SYS/HW/SW/SAF/QUA）+ 三位流水号，受控发布后编号不可变', 'DOC-SW-024、DOC-SAF-004', true, pat([lit('DOC'), varr('discipline'), seq(3)])),
    r('NM-10', 'document', 'naming', '文档版本规则', '主版本 V + 副版本，正式发布用 Vx.y，草稿可用 Vx.y-draft', 'V1.4、V2.1', true, undefined, { prefix: 'V' }),
    // 部门
    r('NM-11', 'department', 'naming', '部门命名规则', '按六级组织：集团→公司→中心→部门→科室→小组，名称唯一且层级语义清晰', '研发中心 / 电子电器部 / 车身控制科', true),
    r('NM-12', 'department', 'coding', '部门编号规则', '前缀 DEPT + 层级代码 + 两位流水号，上级编号作为下级前缀', 'DEPT-RD-01、DEPT-RD-EE-02', true, pat([lit('DEPT'), varr('sys'), seq(2)])),
    // 人员
    r('NM-13', 'person', 'naming', '人员姓名规范', '实名制，中文姓名，工号与姓名一一对应', '陈志远、赵启明', true, undefined, { minLength: 2, maxLength: 4, forbidden: '\\d' }),
    r('NM-14', 'person', 'coding', '人员工号规则', '前缀 EMP + 四位流水号，入职即定、离职保留不复用', 'EMP-0001、EMP-0002', true, pat([lit('EMP'), seq(4)])),
    r('NM-15', 'person', 'coding', '岗位编号规则', '岗位序列代码 + 等级代码，如 PM-01（项目管理岗）', 'SE-01、PM-02', true, pat([varr('trackCode'), seq(2)]))
  ]
}

/** 规则变更历史（初始空，后续变更 append-only） */
function buildNamingRuleHistory(): NamingRuleHistory[] {
  return []
}

/** 编号生成实例（编号实例审计闭环，初始为空，运行时 append） */
function buildCodeIssues(): CodeIssue[] {
  return []
}

const actor = (u: SeedUser, projectId?: string): ActorContext => ({
  userId: u.id,
  userName: u.name,
  roleCode: u.roleCode,
  roleName: u.roleName,
  tenantId: TENANT,
  projectId,
  at: '2026-10-30T09:00:00+08:00'
})

function buildProjects(users: SeedUser[]): Project[] {
  // 平台为通用研发项目管理工具，不预置任何演示项目数据。
  // 项目一律由用户通过「立项」工作流创建；发布基线中项目台账初始为空。
  void users
  return []
}

/** WBS：工作分解结构。平台为通用研发管理工具，不预置演示数据，由用户在项目下自行拆解。 */
function buildWbs(): WbsNode[] {
  return []
}

/** 跨专业交接点（界面计划管理 / Oracle Interface Plan 对标）：不预置演示数据。 */
function buildHandoffs(): HandoffPoint[] {
  return []
}

/**
 * 界面（接口）计划 seed（SCH-022 跨项目接口，四要素齐备）。
 * 与 handoffs（项目内跨专业）互补：此处为 A 项目 → B 项目的跨项目交付接口。
 * 平台为通用研发管理工具，不预置演示数据。
 */
function buildInterfacePlans(): InterfacePlan[] {
  return []
}

/**
 * 组合闸门一致性 seed（PFM-011）：各项目对 G1~G5 的判据集声明。
 * 不预置演示数据，判据集随项目立项后由用户建立。
 */
function buildGateDecls(): ProjectGateDecl[] {
  return []
}

/** 需求：平台为通用研发管理工具，不预置演示数据，由用户在项目下自行条目化。 */
function buildRequirements(): { reqs: Requirement[]; links: TraceLink[] } {
  return { reqs: [], links: [] }
}

function buildSuppliers(): Supplier[] {
  return [
    { id: 'S1', code: 'SUP-0081', name: '华阳精工电子', type: '关键件', qualified: true, qualifyExpire: '2027-06-30', nominated: true, ppapStatus: '已批准', ppapElements: 18, riskLevel: '低', sqe: '李文杰', status: '定点确认' },
    { id: 'S2', code: 'SUP-0142', name: '联创汽车电子', type: '关键件', qualified: true, qualifyExpire: '2026-08-31', nominated: true, ppapStatus: '已批准', ppapElements: 18, riskLevel: '中', sqe: '李文杰', status: '定点确认' },
    { id: 'S3', code: 'SUP-0233', name: '长鹰合金材料', type: '一般件', qualified: true, qualifyExpire: '2027-01-31', nominated: false, ppapStatus: '审核中', ppapElements: 13, riskLevel: '中', sqe: '沈雅', status: '准入通过' },
    { id: 'S4', code: 'SUP-0310', name: '金泰线束制造', type: '一般件', qualified: false, qualifyExpire: '—', nominated: false, ppapStatus: '未提交', ppapElements: 0, riskLevel: '高', sqe: '沈雅', status: '潜在' }
  ]
}

function buildBom(): BomNode[] {
  // 平台为通用研发管理工具，不预置演示 BOM，由用户在项目下自行建立。
  return []
}

/** 构造合规归档层（ARC-001：审批 + 输出物条目，保留期 15 年，复用归档引擎） */
function buildSampleArchive(): ArchiveLayer {
  // 平台为通用研发管理工具，不预置归档卷，归档卷随项目归档时产生。
  return { volumes: [] }
}

export function buildSeed() {
  const users = buildUsers()
  const projects = buildProjects(users)
  const wbs = buildWbs()
  const handoffs = buildHandoffs()
  const interfacePlans = buildInterfacePlans()
  const gateDecls = buildGateDecls()
  const { reqs, links } = buildRequirements()
  const suppliers = buildSuppliers()
  const boms = buildBom()
  const orgNodes = buildOrgNodes()
  const orgMemberships = buildOrgMemberships(users)
  const customers = buildCustomers()
  const productCategories = buildProductCategories()
  const productLines = buildProductLines()
  const productKinds = buildProductKinds()
  const products = buildProducts()
  const namingRules = buildNamingRules()
  const namingRuleHistory = buildNamingRuleHistory()
  const codeIssues = buildCodeIssues()

  const risks: RiskItem[] = []

  /** 机会型/威胁型极性风险（概率×影响量化，对标 Oracle 风险机会管理 P2） */
  const polarityRisks: PolarityRisk[] = []

  const ecrs: EcrItem[] = []

  // 文档领域层字段补齐：comments/versionChain/effectiveFlag/hash（DOC-001~007）
  function normalizeDoc(d: Omit<DocItem, 'comments' | 'versionChain' | 'effectiveFlag' | 'hash'>): DocItem {
    const published = d.status === '已发布'
    const hash = published ? hashOf({ code: d.code, version: d.version, name: d.name }) : undefined
    return {
      ...d,
      comments: [],
      versionChain: [
        {
          version: d.version,
          status: published ? '有效' : '草稿',
          hash,
          author: d.discipline + '工程师',
          remark: '初始版本'
        }
      ],
      effectiveFlag: published,
      hash
    }
  }

  const deliverables: Deliverable[] = []

  /** 成本科目（8 列归集表输入：估算/预算/控制/变更） */
  const costSubjects: CostSubject[] = [
    { code: 'C-100', name: '结构件材料', wbsCode: '3.1', estimate: 120, budget: 115, control: 115, change: 5 },
    { code: 'C-200', name: '电子物料采购', wbsCode: '3.2', estimate: 260, budget: 250, control: 250, change: -10 },
    { code: 'C-300', name: '软件外包', wbsCode: '4.1', estimate: 180, budget: 180, control: 180, change: 0 },
    { code: 'C-400', name: '试验与认证', wbsCode: '5.5', estimate: 140, budget: 135, control: 135, change: 8 },
    { code: 'C-500', name: '试制工装', wbsCode: '5.4', estimate: 90, budget: 85, control: 85, change: 0 }
  ]

  /** 四类成本单据（人工时/采购合同/服务合同/其它费用） */
  const costDocs: CostDoc[] = []

  /**
   * 报价费用明细（单一数据源）：八类费用的明细行，由「报价费用明细表单」填报，
   * 报价单自动汇总引入。平台为通用研发管理工具，不预置演示数据。
   */
  const quoteCosts: QuoteCostSheet = {
    material: [],
    manufacturing: [],
    packaging: [],
    development: [],
    tooling: [],
    equipment: [],
    testing: [],
    compliance: []
  }


  const docs: DocItem[] = []

  /** 图纸受控台账（图纸与 EBOM 拆分后的「图纸」独立台账；通用平台不预置演示数据） */
  const drawings: Drawing[] = []

  /** E-BOM 内置模板（深拷贝骨架，避免共享 EBOM_TEMPLATES 引用，防止运行时污染常量） */
  const ebomTemplates: EbomTemplate[] = EBOM_TEMPLATES.map((t) => ({
    ...t,
    nodes: t.nodes.map((n) => ({ ...n, alternate: n.alternate ? [...n.alternate] : undefined }))
  }))

  /**
   * OTS 认可三大条件附件（单一数据源）。
   * 三大条件结果只由这些附件数据自动导出（domain/otsApproval），视图不可手填。
   * 附件 A 预置三中心默认归档条目模板（DEFAULT_DESIGN_ARCHIVE：A-1 电子 10 项 / A-2 结构 2 项 / A-3 工艺 3 项），
   * 后续可自行增删条目。
   */
  const otsAttachments: {
    archiveTable: DesignArchiveTable
    sampleReview: SampleReviewReport
    dvReport: DvTestReport
  } = {
    archiveTable: { projectId: '', parts: DEFAULT_DESIGN_ARCHIVE.map((p) => ({ ...p, items: p.items.map((i) => ({ ...i })) })) },
    sampleReview: { projectId: '', sampleNo: '', reviewer: '', reviewedAt: '', items: [] },
    dvReport: { projectId: '', reportNo: '', hasMajorIssue: false, testBy: '', testedAt: '', items: [] }
  }

  /** 图文档在线批注（空间锚定，对标 Oracle 图文档批注 P2） */
  const docAnnotations: DocAnnotation[] = []

  const samples: SampleReq[] = []

  // —— 漏洞台账 + 8D（QMS-003/004/005）——
  const defects: { vulns: VulnerabilityItem[]; issues8D: Issue8D[] } = {
    vulns: [],
    issues8D: []
  }

  // —— 软件配置项 SCI + 兼容记录 + 发布双签 + 软件版本对象（VER-001/003/008/009/015）——
  const softwareVersions: {
    scis: Sci[]
    compat: CompatibilityRecord[]
    signoff: ReleaseSignoff
    versionObjs: SoftwareVersion[]
  } = {
    scis: [],
    compat: [],
    signoff: { rndSignedBy: '', qualitySignedBy: '' },
    // 软件版本对象（VER-003 状态机：草稿/评审中/已发布/已作废），软件发布审批通过后回写为「已发布」。
    // productId 关联产品 PRD（Product.id）；同产品下按 code（SCI）细分版本谱系，演示最新/有效/历史三态：
    //   - SV-1002（SCI-1000 V2.3.0 已发布）= 最新
    //   - SV-1005（SCI-1001 V1.2.0 已发布）= 有效（本谱系当前，但非整组最高）
    //   - SV-1004（SCI-1000 V2.2.0 已发布，被 V2.3.0 取代）/ SV-1003（V2.0.0 已作废）= 历史
    //   - SV-1000（V2.3.1 评审中）/ SV-1001（V1.0.4 草稿）= 未发布（不入三态）
    versionObjs: [
      { id: 'SV-1000', projectId: 'PRJ-001', productId: 'PRD-5', code: 'SCI-1000', version: 'V2.3.1', status: '评审中', signoffComplete: false },
      { id: 'SV-1001', projectId: 'PRJ-001', productId: 'PRD-5', code: 'SCI-1001', version: 'V1.0.4', status: '草稿', signoffComplete: false },
      { id: 'SV-1002', projectId: 'PRJ-001', productId: 'PRD-5', code: 'SCI-1000', version: 'V2.3.0', status: '已发布', signoffComplete: true },
      { id: 'SV-1003', projectId: 'PRJ-001', productId: 'PRD-5', code: 'SCI-1000', version: 'V2.0.0', status: '已作废', signoffComplete: true },
      { id: 'SV-1004', projectId: 'PRJ-001', productId: 'PRD-5', code: 'SCI-1000', version: 'V2.2.0', status: '已发布', signoffComplete: true },
      { id: 'SV-1005', projectId: 'PRJ-001', productId: 'PRD-5', code: 'SCI-1001', version: 'V1.2.0', status: '已发布', signoffComplete: true }
    ]
  }

  const hours: HourRecord[] = []

  const baselines: Baseline[] = []

  const audit: AuditRow[] = []

  // —— C-34 阶段复盘 / C-35 经验库 / C-46 纠偏（业务实体，控制点同源判定）——
  const retros: RetroItem[] = []

  const lessons: LessonItem[] = []

  const deviations: DeviationItem[] = []

  // —— COM 协同沟通域（会议决议 / 督办，替换视图内硬编码假数据）——
  const resolutions: ResolutionItem[] = []

  const meetings: MeetingItem[] = []

  const supervises: SuperviseItem[] = []

  // —— 会议通知 / 会议纪要（模板库 + 单据，空白模板：不预置演示数据）——
  const meetingNotices: MeetingNotice[] = []

  const meetingMinutes: MeetingMinutes[] = []

  const meetingNoticeTemplates: MeetingNoticeTemplate[] = []

  const meetingMinutesTemplates: MeetingMinutesTemplate[] = []

  // —— PFM 组合与投资域（ROI 收益计划 / 决策留痕 / What-if 场景）——
  const investments: ProjectInvestment[] = []

  const decisions: DecisionRecord[] = []

  const whatIfs: WhatIfScenario[] = []

  // 三层日历（TEN-015）：企业 → 项目 → 资源，下层继承上层，例外日覆盖继承
  const calendars: CalendarDef[] = [
    {
      id: 'CAL-ENT', level: '企业', name: '集团标准日历', workdays: [1, 2, 3, 4, 5], hoursPerDay: 8,
      exceptions: [{ id: 'CE1', date: '2026-10-01', type: '休息日', reason: '国庆节' }, { id: 'CE2', date: '2026-10-02', type: '休息日', reason: '国庆节' }]
    },
    {
      id: 'CAL-RES', level: '资源', name: '台架资源日历', parentId: 'CAL-ENT', workdays: [1, 2, 3, 4, 5, 6], hoursPerDay: 10, scopeId: 'RIG-01',
      exceptions: [{ id: 'CE4', date: '2026-11-15', type: '休息日', reason: '台架保养' }]
    }
  ]

  // 治理配置（TEN-016）：分类码 / UDF / 步骤模板
  const codeDicts: CodeDict[] = [
    { id: 'CD1', domain: '项目', name: '产品线', values: ['整车控制器', '域控制器', '传感器'], version: 'V2.1' },
    { id: 'CD2', domain: '活动', name: '专业', values: ['结构', '硬件', '软件', '工艺'], version: 'V1.3' },
    { id: 'CD3', domain: '资源', name: '技能', values: ['结构设计', 'EMC', '标定', '测试'], version: 'V1.1' }
  ]
  const udfs: UdfDef[] = [
    { id: 'UD1', target: '项目', name: '客户内部编号', type: '文本', required: false, core: false },
    { id: 'UD2', target: '项目', name: '最高 ASIL 等级', type: '枚举', required: true, enumValues: ['QM', 'A', 'B', 'C', 'D'], core: true },
    { id: 'UD3', target: '活动', name: '试验台架编号', type: '文本', required: false, core: false }
  ]
  const stepTemplates: StepTemplate[] = [
    { id: 'ST1', name: 'OTS 试制装配步骤', version: 2, steps: [{ id: 'S1', name: '来料齐套核验', required: true }, { id: 'S2', name: '装配扭矩打点', required: true }, { id: 'S3', name: '外观目检', required: true }] },
    { id: 'ST2', name: '台架试验步骤', version: 1, steps: [{ id: 'S1', name: '上电自检', required: true }, { id: 'S2', name: '功能测试', required: true }] }
  ]
  const stepRuns: StepRun[] = [
    { id: 'SR1', templateId: 'ST1', activityId: 'WBS-OTS', doneStepIds: ['S1', 'S2'], templateVersion: 2 }
  ]

  // 服务端拒绝拦截策略（SRP-001/002：16 项问题事项，三档可配置，管理员可在系统设置自定义）
  const rejectionPolicies: RejectionPolicyItem[] = DEFAULT_REJECTION_POLICIES

  // 消息与收件箱（POR-006 / POR-008）：平台为通用研发管理工具，不预置演示数据
  const messages: MessageItem[] = []
  const inboxItems: InboxItem[] = []

  // 资源池成员（PFM-016 宿主，原 PoolView 硬编码假数据收编为受控实体）
  const resourcePool: ResourcePoolMember[] = [
    { id: 'RM1', name: '周立群', role: '项目经理', skills: ['计划', '风险', '组合'], nodeId: 'NODE-1', available: true },
    { id: 'RM2', name: '吴敏', role: '系统工程师', skills: ['需求', '追溯', '功能安全'], nodeId: 'NODE-1', available: true },
    { id: 'RM3', name: '赵启明', role: '硬件工程师', skills: ['PCB', 'EMC', '仿真'], nodeId: 'NODE-2', available: false },
    { id: 'RM4', name: '冯磊', role: '测试工程师', skills: ['DV', '台架', '标定'], nodeId: 'NODE-2', available: true },
    { id: 'RM5', name: '郑昊', role: '采购', skills: ['供应商', 'PPAP'], nodeId: 'NODE-1', available: true },
    { id: 'RM6', name: '顾晨', role: '软件工程师', skills: ['固件', '刷写', '诊断'], nodeId: 'NODE-3', available: true },
    { id: 'RM7', name: '沈雅', role: 'SQE', skills: ['质量', '8D'], nodeId: 'NODE-1', available: true },
    { id: 'RM8', name: '李文杰', role: 'SQE', skills: ['供应商', '审核'], nodeId: 'NODE-3', available: false }
  ]

  // 跨节点资源共享申请（PFM-016：未审批不得占用、到期自动释放）
  const resourceShares: ResourceShareApply[] = [
    { id: 'RS1', code: 'SHARE-2026-01', fromNodeId: 'NODE-1', toNodeId: 'NODE-2', resourceId: 'RM4', resourceName: '冯磊', startAt: '2026-11-01', expireAt: '2026-11-15', status: '待审批', createdAt: '2026-10-28' },
    { id: 'RS2', code: 'SHARE-2026-02', fromNodeId: 'NODE-1', toNodeId: 'NODE-3', resourceId: 'RM2', resourceName: '吴敏', startAt: '2026-10-25', expireAt: '2026-10-31', status: '已生效', approvedBy: '周立群', approvedAt: '2026-10-24', createdAt: '2026-10-23' }
  ]

  // 门户区块可配置（POR-003：不同角色看到不同门户）
  const portalSections: PortalSectionConfig[] = [
    { key: 'overview', title: '项目概览', visibleRoles: [], order: 1, enabled: true },
    { key: 'progress', title: '进度与里程碑', visibleRoles: [], order: 2, enabled: true },
    { key: 'risk', title: '风险与问题', visibleRoles: [], order: 3, enabled: true },
    { key: 'delivery', title: '交付件与齐套', visibleRoles: ['PM', 'SE', 'QDIR', 'TRIAL'], order: 4, enabled: true },
    { key: 'announce', title: '公告', visibleRoles: [], order: 7, enabled: true }
  ]

  // 我的草稿（POR-007：跨端续写）
  const drafts: FormDraft[] = [
    { id: 'DR1', userId: 'U003', objectType: '变更单', content: '{"title":"旋变信号共因失效规避","amount":"50000"}', updatedAt: '2026-11-01T07:30:00+08:00', createdAt: '2026-10-30T09:00:00+08:00' }
  ]

  const flags: Record<string, { ok: boolean; note: string }> = {
    'C-08': { ok: true, note: '缺陷逃逸率 2.1% ≤5%，2 条逃逸缺陷已回溯漏测原因' },
    'C-09': { ok: true, note: '返工 6 项全部复验，复验记录关联原始缺陷 DEF-221~226' },
    'C-18': { ok: false, note: 'ECR-2026-0042（E1）处于 ECN 验证阶段但尚未验证通过（同源判定）' },
    'C-21': { ok: true, note: 'A 样件签收完成，签收人：客户 SQE 张工' },
    'C-23': { ok: true, note: 'PM/质量/安全/SQE 四类关键角色到位率 100%' },
    'C-27': { ok: false, note: '2026Q3 供应商绩效仅完成 2/4 家评分' },
    'C-28': { ok: true, note: 'SPI/CPI 口径与指标字典 v3 一致' },
    'C-30': { ok: true, note: '等保三级测评报告 EN-2026-0187，密码应用合规' },
    'C-31': { ok: true, note: '安全评审由功能安全经理独立签署（SOD-02 满足）' },
    'C-33': { ok: true, note: '高危漏洞 0，中危 3 项已评估接受' },
    'C-34': { ok: false, note: 'P3 阶段复盘未完成（缺偏差原因与改进项）' },
    'C-35': { ok: false, note: '经验条目尚未入库打标签' },
    'C-36': { ok: true, note: '规则库 2026Q4 已发布，变更留痕 12 条' },
    'C-41': { ok: true, note: '成本口径与挣值计量规则已登记（CST-011 签署）' },
    'C-42': { ok: true, note: '管理储备动用申请与替代方案齐备，额度内审批完成' },
    'C-43': { ok: false, note: '本次组合调序未完成组合级评审' },
    'C-46': { ok: false, note: '纠偏措施已登记但未回写计划，偏差未重算' },
    'C-47': { ok: true, note: '驾驶舱三处取值同源（事务层/分析层/报表层一致）' },
    'C-48': { ok: true, note: '控制点变更回归 68 条用例全部通过' }
  }

  /**
   * 合规测评证据链（C-30 / NFR-009/010/011 / SEC-012/013）
   * 取代 C-30 的 flag 静态登记「等保三级测评已通过」——此处为结构化证据：
   * 机构 / 报告编号 / 结论 / 符合率 / 高风险 / 整改项 / 有效期。
   * 注意：seed 为演示基线，等保三级与国密传输的「真实测评」由外部机构出具，
   * 此处登记的是「待启动/待整改」的真实状态，而非虚假的「已通过」——
   * 因此 C-30 在演示基线中应如实判 FAIL，而非 flag 兜底通过（杜绝虚假闭环）。
   */
  const complianceItems: ComplianceItem[] = [
    {
      id: 'COMP-001',
      kind: '等保三级',
      ref: 'NFR-009',
      agency: '（待定）等保测评机构',
      reportNo: '待启动',
      conclusion: '待整改',
      complianceRate: 0,
      highRiskCount: 0,
      assessedAt: '2026-10-01',
      validUntil: '2027-10-01',
      rectifications: [
        { id: 'DJ-1', issue: '等保三级测评尚未启动（D-07 第 8 周前须预约）', severity: '高', status: '开放', deadline: '2026-11-21' }
      ]
    },
    {
      id: 'COMP-002',
      kind: '商用密码(密评)',
      ref: 'NFR-010',
      agency: '（待定）密评机构',
      reportNo: '待启动',
      conclusion: '待整改',
      complianceRate: 0,
      highRiskCount: 0,
      assessedAt: '2026-10-01',
      validUntil: '2027-10-01',
      rectifications: [
        { id: 'MM-1', issue: '商用密码应用密评尚未启动', severity: '高', status: '开放', deadline: '2026-11-21' }
      ],
      cipherSubItems: [
        { dimension: '算法', pass: false },
        { dimension: '密钥管理', pass: false },
        { dimension: '传输', pass: false },
        { dimension: '存储', pass: false }
      ]
    },
    {
      id: 'COMP-003',
      kind: '国密传输',
      ref: 'SEC-012',
      agency: '平台网关',
      reportNo: 'GM-TLS-未部署',
      conclusion: '待整改',
      complianceRate: 0,
      highRiskCount: 0,
      assessedAt: '2026-10-01',
      validUntil: '2027-10-01',
      rectifications: [
        { id: 'GM-1', issue: '国密网关（SM2/SM3/SM4 套件）尚未部署，当前为明文 HTTP', severity: '高', status: '开放', deadline: '2026-12-01' }
      ]
    },
    {
      id: 'COMP-004',
      kind: '数据分类分级',
      ref: 'NFR-011',
      agency: '平台内部',
      reportNo: 'CLS-2026-001',
      conclusion: '通过',
      complianceRate: 100,
      highRiskCount: 0,
      assessedAt: '2026-09-15',
      validUntil: '2027-09-15',
      rectifications: []
    }
  ]

  /**
   * AI 智能辅助（SRS 第 24 章 / AIA-001~007，R1 批次）
   * 语料：由真实需求/风险/交付物投影出的受控对象，带租户/项目/密级归属，
   * 供「检索前置过滤」演示——跨租户/越密级对象必须在检索阶段被剔除（越权命中 0）。
   * 注意：seed 为演示基线，模型选型（D-08）待拍板，此处语料为规则型 RAG 的依据，
   * 真实 LLM 接入后同一套语料继续作为「引用可溯 + 前置过滤」的校验对象。
   */
  const aiCorpus: AiCorpusItem[] = []

  /** AI 两级开关（AIA-007）：总开关开启 + 项目级开关 + 一条已到期的临时开启（演示自动关闭） */
  const aiSwitch: AiSwitchConfig = {
    globalEnabled: true,
    projectSwitches: {},
    temporary: { enabled: false, reason: '', expireAt: '2026-10-01T00:00:00.000Z' }
  }

  /** AI 调用日志（附录 B.3 ai_call_log）：平台不预置演示数据 */
  const aiCallLogs: AiCallLog[] = []

  /** AI 账号绑定（手机号短信核验 + 用户自带 Key）：空态起步；API Key 绝不入库 */
  const aiAccount: AiAccountState = { status: 'unbound' as BindStatus, bindings: [] as AiAccountBinding[] }

  /**
   * 采购计划演示数据（采购管理域）：成本归属区分「项目专用 / 共用」。
   * 项目专用绑定项目、共用留空，供「物料领用单」成本归属自动带出演示。
   */
  const purchasePlans: PurchasePlan[] = [
    {
      id: 'PP-1',
      code: 'PLT-PUR-2026-001',
      name: '智驾域控制器芯片采购',
      projectName: '智驾域控平台项目',
      costAttribution: '项目专用',
      purchaseCategory: '产品物料',
      purchaseType: '长周期零件',
      supplier: '华阳精工电子',
      itemName: '智驾域控制器 SoC',
      materialCode: 'MAT-SOC-001',
      spec: 'ASIL-B',
      quantity: 500,
      unit: '件',
      needDate: '2026-12-01',
      planArriveDate: '2026-11-15',
      amount: 120,
      creator: '冯磊',
      status: '已批准',
      remark: '项目专用物料'
    },
    {
      id: 'PP-2',
      code: 'PLT-PUR-2026-002',
      name: '通用线束采购',
      projectName: '',
      costAttribution: '共用',
      purchaseCategory: '产品物料',
      purchaseType: '量产物料',
      supplier: '金泰线束制造',
      itemName: '线束总成',
      materialCode: 'MAT-HAR-002',
      spec: 'A 型',
      quantity: 2000,
      unit: '件',
      needDate: '2026-12-15',
      planArriveDate: '2026-12-01',
      amount: 45,
      creator: '冯磊',
      status: '已批准',
      remark: '共用物料'
    },
    {
      id: 'PP-3',
      code: 'PLT-PUR-2026-003',
      name: '试验台架工装采购',
      projectName: '',
      costAttribution: '共用',
      purchaseCategory: '研发工具',
      purchaseType: '其它',
      supplier: '长鹰合金材料',
      itemName: '试制工装支架',
      spec: '定制',
      quantity: 20,
      unit: '套',
      needDate: '2027-01-10',
      planArriveDate: '2027-01-05',
      amount: 18,
      creator: '冯磊',
      status: '草稿',
      remark: ''
    }
  ]

  /** 采购货物到货登记演示数据：已验收合格（有 acceptedQty）的到货单作为领用库存来源 */
  const goodsArrivals: GoodsArrival[] = [
    {
      id: 'AR-1',
      code: 'AR-2026-001',
      planId: 'PP-1',
      planCode: 'PLT-PUR-2026-001',
      itemName: '智驾域控制器 SoC',
      materialCode: 'MAT-SOC-001',
      supplier: '华阳精工电子',
      quantity: 500,
      unit: '件',
      arriveDate: '2026-11-14',
      planArriveDate: '2026-11-15',
      receiver: '冯磊',
      status: '验收合格',
      acceptedQty: 500,
      rejectedQty: 0,
      acceptDate: '2026-11-16',
      acceptResult: '合格',
      acceptor: '何晓东',
      createdAt: '2026-11-14T09:00:00+08:00'
    },
    {
      id: 'AR-2',
      code: 'AR-2026-002',
      planId: 'PP-2',
      planCode: 'PLT-PUR-2026-002',
      itemName: '线束总成',
      materialCode: 'MAT-HAR-002',
      supplier: '金泰线束制造',
      quantity: 2000,
      unit: '件',
      arriveDate: '2026-11-30',
      planArriveDate: '2026-12-01',
      receiver: '冯磊',
      status: '验收合格',
      acceptedQty: 2000,
      rejectedQty: 0,
      acceptDate: '2026-12-02',
      acceptResult: '合格',
      acceptor: '何晓东',
      createdAt: '2026-11-30T09:00:00+08:00'
    },
    {
      id: 'AR-3',
      code: 'AR-2026-003',
      planId: 'PP-2',
      planCode: 'PLT-PUR-2026-002',
      itemName: '线束总成',
      materialCode: 'MAT-HAR-002',
      supplier: '金泰线束制造',
      quantity: 300,
      unit: '件',
      arriveDate: '2026-12-03',
      planArriveDate: '2026-12-01',
      receiver: '冯磊',
      status: '待验收',
      createdAt: '2026-12-03T09:00:00+08:00'
    }
  ]

  /** 物料领用单演示数据（内部台账）：一条项目专用领用，成本归属自动带出 */
  const materialIssues: MaterialIssue[] = [
    {
      id: 'MI-1',
      code: 'MAT-ISS-2026-001',
      issueDate: '2026-11-18',
      requester: '周立群',
      purpose: '智驾域控平台样件装配',
      costAttribution: '项目专用',
      projectName: '智驾域控平台项目',
      status: '已领用',
      items: [
        {
          goodsArrivalId: 'AR-1',
          materialCode: 'MAT-SOC-001',
          itemName: '智驾域控制器 SoC',
          spec: 'ASIL-B',
          unit: '件',
          quantity: 100,
          costCode: 'C-200'
        }
      ]
    }
  ]

  const schemeLinked = true
  const quoteLinked = true

  return {
    version: SEED_VERSION,
    tenantId: TENANT,
    /** 当前项目所用研发阶段模板（STG-001：默认汽车零部件六阶段，可配置切换） */
    stageTemplateId: 'TPL-AUTO',
    tenant: { code: 'T-1001', name: '默认集团租户', type: '集团租户', isolation: 'SHARED' },
    /** 集团—子租户两级结构（TEN-002/TEN-003）：T-1001 集团 + T-1002/T-1003 子租户 */
    tenants: [
      { code: 'T-1001', name: '默认集团租户', type: '集团租户', isolation: 'SHARED' },
      { code: 'T-1002', name: '子租户 A', type: '子租户', isolation: 'SHARED', parentCode: 'T-1001', sharedMetrics: ['项目数', '在研项目', 'Gate 通过率'] },
      { code: 'T-1003', name: '子租户 B', type: '子租户', isolation: 'SCHEMA', parentCode: 'T-1001', sharedMetrics: ['项目数', '风险敞口'] }
    ],
    /** 空间（项目组合，SPA-001）：租户之下的聚合维度，顶部切换器切换 */
    spaces: [
      { id: 'SP-001', code: 'SP-DEFAULT', name: '默认项目组合', tenantId: 'T-1001', type: '项目组合', roleBoundary: ['PM', 'SYS_ADMIN', 'OPS'], resourcePoolIds: ['NODE-1', 'NODE-2'], costSubjectIds: ['C-100'] },
      { id: 'SP-002', code: 'SP-GENERAL', name: '通用项目组合', tenantId: 'T-1001', type: '项目组合', roleBoundary: [], resourcePoolIds: ['NODE-3'], costSubjectIds: ['C-200'] },
      { id: 'SP-003', code: 'SP-SUB-A', name: '子租户 A 项目集', tenantId: 'T-1002', type: '项目组合', roleBoundary: [], resourcePoolIds: ['NODE-1'], costSubjectIds: ['C-300'] },
      { id: 'SP-004', code: 'SP-SUB-B', name: '子租户 B 项目集', tenantId: 'T-1003', type: '项目组合', roleBoundary: [], resourcePoolIds: ['NODE-2'], costSubjectIds: ['C-400'] }
    ] as Space[],
    users,
    orgNodes,
    orgMemberships,
    customers,
    productCategories,
    productLines,
    productKinds,
    products,
    namingRules,
    namingRuleHistory,
    codeIssues,
    projects: projects.map((p) => ({ ...p, schemeLinked, quoteLinked }) as Project),
    wbs,
    handoffs,
    interfacePlans,
    gateDecls,
    reqs,
    links,
    suppliers,
    /** 采购计划（采购管理域：预置成本归属演示数据） */
    purchasePlans,
    /** 招投标项目（采购管理域，空白模板：不预置演示数据） */
    tenders: [] as Tender[],
    /** 采购货物到货登记（采购管理域：预置已验收合格到货单作为领用库存来源） */
    goodsArrivals,
    /** 物料领用单（采购管理域：采购 → 入库 → 领用闭环台账） */
    materialIssues,
    /** 供应商绩效评分（采购管理域，空白模板：不预置演示数据） */
    supplierPerfs: [] as SupplierPerfScore[],
    /** 样件采购单（采购管理域，空白模板：不预置演示数据） */
    samplePurchases: [] as SamplePurchase[],
    boms,
    risks,
    polarityRisks,
    ecrs,
    deliverables,
    costSubjects,
    costDocs,
    quoteCosts,
    docs,
    drawings,
    ebomTemplates,
    docAnnotations,
    samples,
    /** 主计划阶段样件需求汇总节点配置（空白模板：收集时间待用户设定） */
    sampleCollectPlans: [] as SampleCollectPlan[],
    /** 样件试制任务单（汇总后自动下达，空白模板） */
    sampleTrialOrders: [] as TrialOrder[],
    /** 提报提醒记录（邮件 + 站内通知，空白模板） */
    sampleReminders: [] as SampleReminder[],
    /** 样件评审流程单（评审五态闭环单一数据源，空白模板：不预置演示数据） */
    sampleReviews: [] as SampleReview[],
    /** 样件评审模板（评审 + 审批 两段式单一数据源，空白模板：不预置演示数据） */
    sampleReviewTemplates: [] as SampleReviewTemplate[],
    /** 开发计划（研发过程：6 类开发计划 + 节点骨架模板；通用平台不预置演示数据，由用户新建） */
    subPlans: [] as SubPlan[],
    /** 评审台账（质量管理：五大类评审 + 完整字段集；通用平台不预置演示数据，由用户新建） */
    reviews: [] as Review[],
    /** 重大质量事故台账（质量管理：重大一级，事故报告→应急响应→8D根因→纠正预防→审批放行；通用平台不预置演示数据，由用户新建） */
    incidents: [] as QualityIncident[],
    /** 计划变更申请单（针对开发计划的标准化变更申请，审批通过后计划升版；通用平台不预置演示数据，由用户新建） */
    planChanges: [] as PlanChangeRequest[],
    /** 项目主计划（上下级包含闭环上级实体；空白模板：由用户新建后落库，含 L1/L2/L3 关键节点 + L4 分计划专项节点） */
    masterPlans: [] as MasterPlan[],
    /** 产品等级判定单（研发过程 → 分级判定：产品信息 + 功能模块勾选 + 真值表查表定级 + 留档；空白模板：由用户新建） */
    productGradings: [] as ProductGradingRecord[],
    /** 功能模块库（电路功能块级：电源/通信/主控/采集/驱动/存储六大类，全局可增删改；预置默认清单） */
    productModules: [...DEFAULT_PRODUCT_MODULES],
    /** 功能种类库（大类可增删改，带判定属性参与推导聚合；模块 category 引用其 name；预置默认清单） */
    productModuleCategories: [...DEFAULT_MODULE_CATEGORIES],
    otsAttachments,
    /** OTS 认可台账（OTS 认可闭环单一数据源，空白模板：不预置演示数据） */
    otsApprovals: [] as OtsApprovalRecord[],
    defects,
    softwareVersions,
    hours,
    baselines,
    retros,
    lessons,
    /** 轻量任务（GEN-001 通用 PM：独立于 WBS 的简化任务模型，空白模板不预置演示数据） */
    lightTasks: [] as LightTask[],
    /** 自定义字段定义（GEN-002 通用 PM：Jira 式自定义字段，空白模板不预置演示数据） */
    customFieldDefs: [] as CustomFieldDef[],
    deviations,
    meetings,
    resolutions,
    supervises,
    /** 会议通知 / 会议纪要（模板库 + 单据，空白模板：不预置演示数据，由用户新建） */
    meetingNotices,
    meetingMinutes,
    meetingNoticeTemplates,
    meetingMinutesTemplates,
    investments,
    /** 质量阈值按项目覆盖（未配置的项目回退到引擎默认值，见 DEFAULT_QUALITY_THRESHOLDS） */
    qualityThresholds: [] as { projectId: string; thresholds: QualityThresholds }[],
    decisions,
    whatIfs,
    calendars,
    codeDicts,
    udfs,
    stepTemplates,
    stepRuns,
    rejectionPolicies,
    messages,
    inboxItems,
    thresholdIssues: [] as ThresholdIssue[],
    issueLedger: [] as IssueLedgerItem[],
    issueAlertMails: [] as IssueAlertMail[],
    resourcePool,
    resourceShares,
    portalSections,
    drafts,
    /** 文件传递协议已入账批次（FTP-001 幂等键） */
    receivedBatchIds: [] as string[],
    audit,
    /** 15 年合规归档层（ARC-001：示例归档卷，含审批+输出物条目，保留期 15 年） */
    archiveLayer: buildSampleArchive(),
    flags,
    complianceItems,
    aiCorpus,
    aiSwitch,
    aiCallLogs,
    aiAccount,
    projectReviews: [] as HumanReview[],
    flowDefinitions: [
      // ① 含「条件分支 + 超时升级」的 ECR 审批流程（FUN-017 验收样例：不发版生效）
      {
        id: 'DEF-ECR',
        code: 'FLOW-ECR',
        name: 'ECR 审批（高风险分支）',
        formFields: [
          { key: 'riskLevel', label: '风险等级' },
          { key: 'amount', label: '影响金额' }
        ],
        startNodeId: 'n1',
        nodes: [
          { id: 'n1', name: '提交', type: 'start' },
          { id: 'n2', name: '影响评估', type: 'approve', approverRole: '配置管理员', slaHours: 24, escalateToRole: '研发副总' },
          { id: 'n3', name: '风险判定', type: 'branch', branches: [{ field: 'riskLevel', op: 'eq', value: '高', toNodeId: 'n4' }], defaultNext: 'n5' },
          { id: 'n4', name: '技术评审（高风险）', type: 'sign', signMode: 'all', signRoles: ['结构工程师', '硬件工程师', '软件工程师', '功能安全经理'], slaHours: 48, escalateToRole: '质量总监', safety: true },
          { id: 'n5', name: '审批', type: 'approve', approverRole: '研发副总', slaHours: 24, escalateToRole: '总经理' },
          { id: 'n6', name: '结束', type: 'end' }
        ],
        enabled: true,
        version: 3
      },
      // ② Gate 放行（安全项超时即升级，无延展 GAT-008）
      {
        id: 'DEF-GATE',
        code: 'FLOW-GATE',
        name: 'Gate 放行',
        formFields: [{ key: 'gate', label: '闸门' }],
        startNodeId: 'g1',
        nodes: [
          { id: 'g1', name: '提交', type: 'start' },
          { id: 'g2', name: '技术评审', type: 'approve', approverRole: '研发副总', slaHours: 24, escalateToRole: '质量总监' },
          { id: 'g3', name: '安全评审', type: 'approve', approverRole: '功能安全经理', slaHours: 24, escalateToRole: '质量总监', safety: true },
          { id: 'g4', name: '结束', type: 'end' }
        ],
        enabled: true,
        version: 2
      },
      // ③ 豁免申请（安全项不可豁免 GAT-009 在业务规则层写死）
      {
        id: 'DEF-EXEMPT',
        code: 'FLOW-EXEMPT',
        name: '豁免申请',
        formFields: [{ key: 'safety', label: '是否安全项' }],
        startNodeId: 'x1',
        nodes: [
          { id: 'x1', name: '提交', type: 'start' },
          { id: 'x2', name: '质量评审', type: 'approve', approverRole: '质量总监', slaHours: 24, escalateToRole: '总经理' },
          { id: 'x3', name: '安全评审', type: 'approve', approverRole: '功能安全经理', slaHours: 24, escalateToRole: '总经理', safety: true },
          { id: 'x4', name: '结束', type: 'end' }
        ],
        enabled: true,
        version: 2
      },
      // ④ 工时审核
      {
        id: 'DEF-HOUR',
        code: 'FLOW-HOUR',
        name: '工时审核',
        formFields: [{ key: 'week', label: '周次' }],
        startNodeId: 'h1',
        nodes: [
          { id: 'h1', name: '填报', type: 'start' },
          { id: 'h2', name: '提交', type: 'approve', approverRole: '项目经理', slaHours: 48, escalateToRole: '研发副总' },
          { id: 'h3', name: '审核', type: 'approve', approverRole: '项目经理', slaHours: 48, escalateToRole: '研发副总' },
          { id: 'h4', name: '结束', type: 'end' }
        ],
        enabled: true,
        version: 1
      },
      // ⑤ 项目前期 · 前期交流申请（市场客户经理发起 → 市场总监审核 → 三中心总监会签 → 总经理批准）
      {
        id: 'DEF-PRE-1',
        code: 'FLOW-PRE-1',
        name: '前期交流申请',
        formFields: [
          { key: 'customer', label: '客户' },
          { key: 'productLine', label: '产品线' },
          { key: 'budget', label: '预估金额' }
        ],
        startNodeId: 'p1',
        nodes: [
          { id: 'p1', name: '发起', type: 'start' },
          { id: 'p2', name: '市场总监审核', type: 'approve', approverRole: '市场总监', slaHours: 24, escalateToRole: '总经理' },
          { id: 'p3', name: '三中心总监会签', type: 'sign', signMode: 'all', signRoles: ['电子研发中心总监', '结构研发中心总监', '工艺技术中心总监'], slaHours: 48, escalateToRole: '总经理' },
          { id: 'p4', name: '总经理批准', type: 'approve', approverRole: '总经理', slaHours: 24 },
          { id: 'p5', name: '结束', type: 'end' }
        ],
        enabled: true,
        version: 1
      },
      // ⑥ 项目前期 · 项目/产品报价（内部审批流程：并行填报 + 财务汇总 + 总经理批准，不经客户确认）
      {
        id: 'DEF-PRE-2',
        code: 'FLOW-PRE-2',
        name: '项目/产品报价',
        formFields: [
          { key: 'customer', label: '客户名称' },
          { key: 'projectName', label: '项目名称' },
          { key: 'productLine', label: '产品线' },
          { key: 'annualVolume', label: '年需求量(件/年)' },
          { key: 'lifecycle', label: '生命周期(年)' },
          { key: 'unitCostSubtotal', label: '单件成本小计' },
          { key: 'nreTotal', label: 'NRE 合计' },
          { key: 'fullCost', label: '完全成本' },
          { key: 'unitPriceExVat', label: '建议单价(未税)' },
          { key: 'unitPriceInVat', label: '建议单价(含税)' }
        ],
        startNodeId: 'q1',
        nodes: [
          { id: 'q1', name: '发起（市场客户经理）', type: 'start' },
          { id: 'q2', name: '四角色并行填报', type: 'sign', signMode: 'all', signRoles: ['电子研发工程师', '结构研发工程师', '工艺技术工艺师', '采购部'], slaHours: 72, escalateToRole: '市场总监' },
          { id: 'q3', name: '财务汇总核对', type: 'approve', approverRole: '财务部', slaHours: 24, escalateToRole: '总经理' },
          { id: 'q4', name: '总经理批准报价', type: 'approve', approverRole: '总经理', slaHours: 24 },
          { id: 'q5', name: '结束', type: 'end' }
        ],
        enabled: true,
        version: 1
      },
      // ⑥a 项目前期 · 技术方案（TR）（报价前置技术输入，C-02：附件提交 → 多人会签签审意见 → 技术部门总监批准）
      {
        id: 'DEF-PRE-5',
        code: 'FLOW-PRE-5',
        name: '技术方案（TR）',
        formFields: [
          { key: 'name', label: '方案名称' },
          { key: 'version', label: '方案版本' },
          { key: 'productLine', label: '产品线' },
          { key: 'summary', label: '方案说明' },
          { key: 'attachments', label: '技术方案附件' },
          { key: 'trResult', label: 'TR 评审结论' }
        ],
        startNodeId: 'tr1',
        nodes: [
          { id: 'tr1', name: '发起（技术负责人）', type: 'start' },
          { id: 'tr2', name: 'TR 技术评审会签', type: 'sign', signMode: 'all', signRoles: ['电子研发工程师', '结构研发工程师', '工艺技术工艺师', '采购部'], slaHours: 72, escalateToRole: '执行总监' },
          { id: 'tr3', name: '技术部门总监批准', type: 'approve', approverRole: '执行总监', slaHours: 24 },
          { id: 'tr4', name: '结束', type: 'end' }
        ],
        enabled: true,
        version: 2
      },
      // ⑦ 项目前期 · 立项申请（市场客户经理发起 → 市场总监审核 → 三中心总监会签 → 总经理批准，与前期交流申请同审批链）
      {
        id: 'DEF-PRE-3',
        code: 'FLOW-PRE-3',
        name: '立项申请',
        formFields: [
          { key: 'name', label: '项目名称' },
          { key: 'code', label: '项目编码' },
          { key: 'customer', label: '客户' },
          { key: 'productLine', label: '产品线' },
          { key: 'otsDate', label: 'OTS 期' },
          { key: 'sopDate', label: 'SOP 日期' },
          { key: 'annualVolume', label: '车型年产量' },
          { key: 'lifecycleYears', label: '生命周期（年）' }
        ],
        startNodeId: 'b1',
        nodes: [
          { id: 'b1', name: '发起', type: 'start' },
          { id: 'b2', name: '市场总监审核', type: 'approve', approverRole: '市场总监', slaHours: 24, escalateToRole: '总经理' },
          { id: 'b3', name: '三中心总监会签', type: 'sign', signMode: 'all', signRoles: ['电子研发中心总监', '结构研发中心总监', '工艺技术中心总监'], slaHours: 48, escalateToRole: '总经理' },
          { id: 'b4', name: '总经理批准', type: 'approve', approverRole: '总经理', slaHours: 24 },
          { id: 'b5', name: '结束', type: 'end' }
        ],
        enabled: true,
        version: 2
      },
      // ⑦a 项目前期 · 立项评审（立项申请勾选「是」时自动触发：评审人评估 → 总经理确认）
      {
        id: 'DEF-PRE-4',
        code: 'FLOW-PRE-4',
        name: '立项评审',
        formFields: [
          { key: 'name', label: '项目名称' },
          { key: 'level', label: '分级判定' },
          { key: 'reviewConclusion', label: '评审结论' }
        ],
        startNodeId: 'r1',
        nodes: [
          { id: 'r1', name: '发起', type: 'start' },
          { id: 'r2', name: '立项评审（四维度评估）', type: 'approve', approverRole: '评审委员会', slaHours: 72, escalateToRole: '总经理' },
          { id: 'r3', name: '总经理确认', type: 'approve', approverRole: '总经理', slaHours: 24 },
          { id: 'r4', name: '结束', type: 'end' }
        ],
        enabled: true,
        version: 1
      },
      {
        id: 'DEF-PRJ-TASK',
        code: 'FLOW-PRJ-TASK',
        name: '项目任务书',
        formFields: [
          { key: 'name', label: '项目名称' },
          { key: 'objective', label: '任务目标' },
          { key: 'deliverables', label: '交付物' },
          { key: 'milestones', label: '关键里程碑' }
        ],
        startNodeId: 't1',
        nodes: [
          { id: 't1', name: '发起（项目经理）', type: 'start' },
          { id: 't2', name: '研发副总审核', type: 'approve', approverRole: '研发副总', slaHours: 48, escalateToRole: '总经理' },
          { id: 't3', name: '总经理批准', type: 'approve', approverRole: '总经理', slaHours: 24 },
          { id: 't4', name: '结束', type: 'end' }
        ],
        enabled: true,
        version: 1
      },
      {
        id: 'DEF-PRJ-PLAN',
        code: 'FLOW-PRJ-PLAN',
        name: '项目主计划',
        formFields: [
          { key: 'name', label: '项目名称' },
          { key: 'startDate', label: '计划开始' },
          { key: 'endDate', label: '计划结束' },
          { key: 'milestones', label: '关键里程碑' },
          { key: 'resource', label: '资源需求' }
        ],
        startNodeId: 'pl1',
        nodes: [
          { id: 'pl1', name: '发起（项目经理）', type: 'start' },
          { id: 'pl2', name: 'PMO 审核', type: 'approve', approverRole: 'PMO', slaHours: 48, escalateToRole: '研发副总' },
          { id: 'pl3', name: '部门会签（并行）', type: 'sign', signMode: 'all', signRoles: ['电子研发中心', '结构研发中心', '工艺技术中心', '项目管理中心'], slaHours: 72, escalateToRole: '研发副总' },
          { id: 'pl4', name: '总经理批准', type: 'approve', approverRole: '总经理', slaHours: 24 },
          { id: 'pl5', name: '结束', type: 'end' }
        ],
        enabled: true,
        version: 1
      },
      {
        id: 'DEF-PRJ-OTS',
        code: 'FLOW-PRJ-OTS',
        name: 'OTS 认可',
        formFields: [
          { key: 'name', label: '项目名称' },
          { key: 'sampleNo', label: '样件编号' },
          { key: 'reportNo', label: 'OTS 报告编号' },
          { key: 'level', label: '认可等级' },
          { key: 'conclusion', label: '认可结论' },
          { key: 'dueDate', label: '临时认可到期日期' }
        ],
        startNodeId: 'o1',
        nodes: [
          { id: 'o1', name: '发起（质量工程师）', type: 'start' },
          { id: 'o2', name: '部门会签（并行）', type: 'sign', signMode: 'all', signRoles: ['质量中心', '试验中心', '制造中心'], slaHours: 72, escalateToRole: '质量总监' },
          { id: 'o3', name: '客户认可', type: 'approve', approverRole: '质量总监', slaHours: 48, escalateToRole: '总经理' },
          { id: 'o4', name: '总经理批准', type: 'approve', approverRole: '总经理', slaHours: 24 },
          { id: 'o5', name: '结束', type: 'end' }
        ],
        enabled: true,
        version: 1
      },
      {
        id: 'DEF-PRJ-PPAP',
        code: 'FLOW-PRJ-PPAP',
        name: 'PPAP 提交',
        formFields: [
          { key: 'name', label: '项目名称' },
          { key: 'level', label: 'PPAP 等级' },
          { key: 'pkgNo', label: '文件包编号' },
          { key: 'elements', label: '18 要素齐全性' }
        ],
        startNodeId: 'pp1',
        nodes: [
          { id: 'pp1', name: '发起（质量工程师）', type: 'start' },
          { id: 'pp2', name: '部门会签（并行）', type: 'sign', signMode: 'all', signRoles: ['供应链', '质量中心', '工艺技术中心'], slaHours: 72, escalateToRole: '质量总监' },
          { id: 'pp3', name: '客户批准', type: 'approve', approverRole: '质量总监', slaHours: 48, escalateToRole: '总经理' },
          { id: 'pp4', name: '结束', type: 'end' }
        ],
        enabled: true,
        version: 1
      },
      {
        id: 'DEF-PRJ-EXP',
        code: 'FLOW-PRJ-EXP',
        name: '外购外协件认可',
        formFields: [
          { key: 'name', label: '项目名称' },
          { key: 'category', label: '产品大类' },
          { key: 'productLine', label: '产品线' },
          { key: 'partName', label: '零件名称' },
          { key: 'partNo', label: '零件号' },
          { key: 'supplier', label: '供应商' },
          { key: 'result', label: '认可结论' },
          { key: 'conclusion', label: '结论说明' }
        ],
        startNodeId: 'ep1',
        nodes: [
          { id: 'ep1', name: '发起（质量工程师）', type: 'start' },
          { id: 'ep2', name: '部门会签（并行）', type: 'sign', signMode: 'all', signRoles: ['质量中心', '试验中心', '制造中心'], slaHours: 72, escalateToRole: '质量总监' },
          { id: 'ep3', name: '客户认可', type: 'approve', approverRole: '质量总监', slaHours: 48, escalateToRole: '总经理' },
          { id: 'ep4', name: '总经理批准', type: 'approve', approverRole: '总经理', slaHours: 24 },
          { id: 'ep5', name: '结束', type: 'end' }
        ],
        enabled: true,
        version: 1
      },
      {
        id: 'DEF-PRJ-SOP',
        code: 'FLOW-PRJ-SOP',
        name: 'SOP（量产启动）',
        formFields: [
          { key: 'name', label: '项目名称' },
          { key: 'sopDate', label: 'SOP 日期' },
          { key: 'capacity', label: '设计产能' },
          { key: 'rampPlan', label: '爬坡计划' }
        ],
        startNodeId: 's1',
        nodes: [
          { id: 's1', name: '发起（制造中心）', type: 'start' },
          { id: 's2', name: '部门会签（并行）', type: 'sign', signMode: 'all', signRoles: ['制造中心', '计划物流中心', '质量中心'], slaHours: 72, escalateToRole: '总经理' },
          { id: 's3', name: '总经理批准', type: 'approve', approverRole: '总经理', slaHours: 24 },
          { id: 's4', name: '结束', type: 'end' }
        ],
        enabled: true,
        version: 1
      },
      {
        id: 'DEF-PRJ-SWREL',
        code: 'FLOW-PRJ-SWREL',
        name: '软件发布',
        formFields: [
          { key: 'name', label: '项目名称' },
          { key: 'category', label: '产品大类' },
          { key: 'productLine', label: '产品线' },
          { key: 'version', label: '软件版本号' },
          { key: 'compilerNameVersion', label: '编译器名称及版本' },
          { key: 'mcuName', label: 'MCU 名称' },
          { key: 'mcuModel', label: 'MCU 型号' },
          { key: 'binarySize', label: '编译后文件容量' },
          { key: 'reportNo', label: '测试报告编号' },
          { key: 'result', label: '发布结论' },
          { key: 'conclusion', label: '结论说明' }
        ],
        startNodeId: 'sw1',
        nodes: [
          { id: 'sw1', name: '发起（软件研发中心）', type: 'start' },
          { id: 'sw2', name: '部门会签（并行）', type: 'sign', signMode: 'all', signRoles: ['软件研发中心', '质量中心'], slaHours: 72, escalateToRole: '质量总监' },
          { id: 'sw3', name: '质量总监批准', type: 'approve', approverRole: '质量总监', slaHours: 48, escalateToRole: '总经理' },
          { id: 'sw4', name: '总经理批准', type: 'approve', approverRole: '总经理', slaHours: 24 },
          { id: 'sw5', name: '结束', type: 'end' }
        ],
        enabled: true,
        version: 1
      },
      // ⑧ 研发阶段标准审批链（APR-001：发起→审核→并行会签→批准，绑定 S1~S6 阶段闸门）
      buildApprovalChain('DEF-STAGE-S1', 'FLOW-STAGE-S1', 'S1 立项与策划审批', { ...DEFAULT_APPROVAL_ROLES, signRoles: ['电子研发中心', '结构研发中心', '工艺技术中心', '项目管理中心', '质量中心'] }, [{ key: 'name', label: '项目名称' }]),
      buildApprovalChain('DEF-STAGE-S2', 'FLOW-STAGE-S2', 'S2 产品设计与开发审批', { ...DEFAULT_APPROVAL_ROLES, signRoles: ['电子研发中心', '结构研发中心', '工艺技术中心', '质量中心'] }, [{ key: 'design', label: '设计方案' }]),
      buildApprovalChain('DEF-STAGE-S3', 'FLOW-STAGE-S3', 'S3 过程设计与开发审批', { ...DEFAULT_APPROVAL_ROLES, signRoles: ['工艺技术中心', '制造中心', '质量中心'] }, [{ key: 'process', label: '过程方案' }]),
      buildApprovalChain('DEF-STAGE-S4', 'FLOW-STAGE-S4', 'S4 试制与 OTS 验证审批', { ...DEFAULT_APPROVAL_ROLES, signRoles: ['制造中心', '质量中心', '试验中心'] }, [{ key: 'ots', label: 'OTS 结果' }]),
      buildApprovalChain('DEF-STAGE-S5', 'FLOW-STAGE-S5', 'S5 量产与交付审批', { ...DEFAULT_APPROVAL_ROLES, signRoles: ['制造中心', '计划物流中心', '质量中心'] }, [{ key: 'sop', label: 'SOP 准备' }]),
      buildApprovalChain('DEF-STAGE-S6', 'FLOW-STAGE-S6', 'S6 反馈与改进审批', { ...DEFAULT_APPROVAL_ROLES, signRoles: ['质量中心', '项目管理中心'] }, [{ key: 'feedback', label: '反馈结论' }]),
      // ⑨ 交付物审批链（P3：交付物绑定审批，交付物「有效提供」= 审批完成）
      buildApprovalChain('DEF-DEL-D1', 'FLOW-DEL-1', 'DEL-001 系统需求规格书审批', { ...DEFAULT_APPROVAL_ROLES, signRoles: ['电子研发中心', '功能安全', '质量中心'] }, [{ key: 'deliverable', label: '交付物' }]),
      buildApprovalChain('DEF-DEL-D2', 'FLOW-DEL-2', 'DEL-002 系统架构设计说明审批', { ...DEFAULT_APPROVAL_ROLES, signRoles: ['电子研发中心', '结构研发中心', '质量中心'] }, [{ key: 'deliverable', label: '交付物' }]),
      buildApprovalChain('DEF-DEL-D3', 'FLOW-DEL-3', 'DEL-003 硬件原理图与 PCB 审批', { ...DEFAULT_APPROVAL_ROLES, signRoles: ['硬件', '工艺技术中心', '质量中心'] }, [{ key: 'deliverable', label: '交付物' }]),
      buildApprovalChain('DEF-DEL-D4', 'FLOW-DEL-4', 'DEL-004 安全分析报告审批', { ...DEFAULT_APPROVAL_ROLES, signRoles: ['功能安全', '信息安全', '质量中心'] }, [{ key: 'deliverable', label: '交付物' }]),
      buildApprovalChain('DEF-DEL-D5', 'FLOW-DEL-5', 'DEL-005 软件发布包审批', { ...DEFAULT_APPROVAL_ROLES, signRoles: ['软件', '测试中心', '配置管理'] }, [{ key: 'deliverable', label: '交付物' }]),
      buildApprovalChain('DEF-DEL-D6', 'FLOW-DEL-6', 'DEL-006 DV/PV 试验报告审批', { ...DEFAULT_APPROVAL_ROLES, signRoles: ['试验中心', '质量中心'] }, [{ key: 'deliverable', label: '交付物' }]),
      buildApprovalChain('DEF-DEL-D7', 'FLOW-DEL-7', 'DEL-007 OTS 样件认可报告审批', { ...DEFAULT_APPROVAL_ROLES, signRoles: ['质量中心', '试验中心', '制造中心'] }, [{ key: 'deliverable', label: '交付物' }]),
      buildApprovalChain('DEF-DEL-D8', 'FLOW-DEL-8', 'DEL-008 PPAP 文件包审批', { ...DEFAULT_APPROVAL_ROLES, signRoles: ['供应链', '质量中心', '工艺技术中心'] }, [{ key: 'deliverable', label: '交付物' }]),
      buildApprovalChain('DEF-DEL-D9', 'FLOW-DEL-9', 'DEL-009 追溯矩阵审批', { ...DEFAULT_APPROVAL_ROLES, signRoles: ['系统', '软件', '质量中心'] }, [{ key: 'deliverable', label: '交付物' }]),
      buildApprovalChain('DEF-DEL-D10', 'FLOW-DEL-10', 'DEL-010 交付清单与签收单审批', { ...DEFAULT_APPROVAL_ROLES, signRoles: ['计划物流中心', '质量中心'] }, [{ key: 'deliverable', label: '交付物' }]),
      // ⑩·开发计划审批链（SUB-PLN：提交 → 审核 → 并行会签 → 批准 → 生效存档）
      buildApprovalChain('DEF-DEV-PLAN', 'FLOW-DEV-PLAN', '开发计划审批', { ...DEFAULT_APPROVAL_ROLES, signRoles: ['电子研发中心', '结构研发中心', '工艺技术中心', '质量中心'] }, [{ key: 'subPlanId', label: '开发计划' }, { key: 'name', label: '计划名称' }, { key: 'code', label: '计划编号' }, { key: 'type', label: '类型' }]),
      // ⑩b·评审审批链（REV：提交 → 审核 → 并行会签 → 批准 → 生效存档）
      buildApprovalChain('DEF-REVIEW', 'FLOW-REVIEW', '评审审批', { ...DEFAULT_APPROVAL_ROLES, signRoles: ['电子研发中心', '结构研发中心', '工艺技术中心', '质量中心'] }, [{ key: 'reviewId', label: '评审' }, { key: 'name', label: '评审名称' }, { key: 'category', label: '评审大类' }]),
      // ⑩c·重大质量事故审批链（INC：纠正预防 → 提交 → 审核 → 并行会签 → 批准 → 审批放行关闭存档）
      buildApprovalChain('DEF-INCIDENT', 'FLOW-INCIDENT', '重大质量事故审批', { ...DEFAULT_APPROVAL_ROLES, signRoles: ['电子研发中心', '结构研发中心', '工艺技术中心', '质量中心'] }, [{ key: 'incidentId', label: '重大质量事故' }, { key: 'title', label: '事故标题' }, { key: 'code', label: '事故编号' }]),
      // ⑩d·计划变更申请单审批链（PCR：草稿 → 提交 → 审核 → 并行会签 → 批准 → 计划升版生效存档）
      buildApprovalChain('DEF-PLAN-CHANGE', 'FLOW-PLAN-CHANGE', '计划变更审批', { ...DEFAULT_APPROVAL_ROLES, signRoles: ['电子研发中心', '结构研发中心', '工艺技术中心', '质量中心'] }, [{ key: 'planChangeId', label: '变更申请单' }, { key: 'subPlanName', label: '开发计划' }, { key: 'changeType', label: '变更类型' }, { key: 'toVersion', label: '目标版本' }]),
      // ⑩e·ECR 变更审批链（ECR：影响评估 → 提交 → 审核 → 并行会签 → 批准 → ECN 执行闭环）
      buildApprovalChain('DEF-ECR-CHANGE', 'FLOW-ECR-CHANGE', 'ECR变更审批', { ...DEFAULT_APPROVAL_ROLES, signRoles: ['电子研发中心', '结构研发中心', '工艺技术中心', '质量中心'] }, [{ key: 'ecrId', label: '变更单' }, { key: 'title', label: '变更标题' }, { key: 'sourceObjType', label: '来源对象' }]),
      // ⑪ 零件号申请命名（CJQW0106 B1 附表5：发起 → 产品总监审核 → 项目号管理专员编号确认 → 标准化批准）
      {
        id: 'DEF-PN',
        code: 'FLOW-PN',
        name: '零件号申请',
        formFields: [
          { key: 'customer', label: '客户名称' },
          { key: 'vehicleModel', label: '车型' },
          { key: 'applyType', label: '发起类型' },
          { key: 'productName', label: '产品名称' },
          { key: 'generatedCode', label: '最终内部型号' }
        ],
        startNodeId: 'pn1',
        nodes: [
          { id: 'pn1', name: '发起（项目经理/分项目经理/电子/结构/工艺技术管理部）', type: 'start' },
          { id: 'pn2', name: '产品总监审核', type: 'approve', approverRole: '产品总监', slaHours: 48, escalateToRole: '总经理' },
          { id: 'pn3', name: '项目号管理专员编号确认', type: 'approve', approverRole: '项目号管理专员', slaHours: 24, escalateToRole: '产品总监' },
          { id: 'pn4', name: '标准化批准', type: 'approve', approverRole: '标准化专员', slaHours: 24, escalateToRole: '产品总监' },
          { id: 'pn5', name: '结束', type: 'end' }
        ],
        enabled: true,
        version: 1
      },
      // 采购管理 · 采购计划审批（申请人发起 → 申请人部门总监审核 → 采购审核 → 财务审核 → 总经理批准）
      {
        id: 'DEF-PURCHASE-PLAN',
        code: 'FLOW-PURCHASE-PLAN',
        name: '采购计划审批',
        formFields: [
          { key: 'code', label: '计划编号' },
          { key: 'purchaseCategory', label: '采购件类别' },
          { key: 'supplier', label: '供应商' },
          { key: 'amount', label: '计划金额（万元）' }
        ],
        startNodeId: 'pp1',
        nodes: [
          { id: 'pp1', name: '发起（申请人）', type: 'start' },
          { id: 'pp2', name: '申请人部门总监审核', type: 'approve', approverRole: '部门总监', slaHours: 48, escalateToRole: '总经理' },
          { id: 'pp3', name: '采购审核', type: 'approve', approverRole: '采购', slaHours: 48, escalateToRole: '总经理' },
          { id: 'pp4', name: '财务审核', type: 'approve', approverRole: '财务', slaHours: 48, escalateToRole: '总经理' },
          { id: 'pp5', name: '总经理批准', type: 'approve', approverRole: '总经理', slaHours: 24 },
          { id: 'pp6', name: '结束', type: 'end' }
        ],
        enabled: true,
        version: 1
      },
      // 采购管理 · 招投标审批（发起人 → 部门总监审核 → 采购审核 → 财务审核 → 总经理批准）
      {
        id: 'DEF-TENDER',
        code: 'FLOW-TENDER',
        name: '招投标审批',
        formFields: [
          { key: 'code', label: '招标编号' },
          { key: 'method', label: '招标方式' },
          { key: 'purchaseCategory', label: '采购件类别' },
          { key: 'budget', label: '预算金额（万元）' }
        ],
        startNodeId: 'td1',
        nodes: [
          { id: 'td1', name: '发起（发起人）', type: 'start' },
          { id: 'td2', name: '部门总监审核', type: 'approve', approverRole: '部门总监', slaHours: 48, escalateToRole: '总经理' },
          { id: 'td3', name: '采购审核', type: 'approve', approverRole: '采购', slaHours: 48, escalateToRole: '总经理' },
          { id: 'td4', name: '财务审核', type: 'approve', approverRole: '财务', slaHours: 48, escalateToRole: '总经理' },
          { id: 'td5', name: '总经理批准', type: 'approve', approverRole: '总经理', slaHours: 24 },
          { id: 'td6', name: '结束', type: 'end' }
        ],
        enabled: true,
        version: 1
      },
      // 样件试制 · 样件评审流程（两段式：阶段一 评审结论守卫 → 阶段二 提交审批 → 结束）
      // id / code / name 保持不变；节点顺序保证「先评审结论、后提交审批」（审批不得先于结论）。
      // 评审结论守卫 sr2 为 branch：verdict 非空才命中 sr3；无 defaultNext → fail-closed 直接终止。
      {
        id: 'DEF-TRIAL-REVIEW',
        code: 'FLOW-TRIAL-REVIEW',
        name: '样件评审流程',
        formFields: [
          { key: 'sampleCode', label: '样件编号' },
          { key: 'projectName', label: '项目' },
          { key: 'itemCompletion', label: '评审项完成度' },
          { key: 'verdict', label: '阶段一评审结论' },
          { key: 'signoff', label: '评审小组会签' }
        ],
        startNodeId: 'sr1',
        nodes: [
          { id: 'sr1', name: '发起 · 阶段一评审成果提交（质量工程师）', type: 'start' },
          { id: 'sr2', name: '阶段一 · 评审结论守卫', type: 'branch', branches: [{ field: 'verdict', op: 'neq', value: '', toNodeId: 'sr3' }] },
          { id: 'sr3', name: '阶段二 · 提交审批（批准/驳回）', type: 'approve', approverRole: '研发副总', slaHours: 24, escalateToRole: '总经理' },
          { id: 'sr4', name: '结束 · 归档', type: 'end' }
        ],
        enabled: true,
        version: 2
      }
    ] as FlowDefinition[],
    /** 审批链—阶段绑定（APR-002：每个阶段走一条标准四步审批链，作为闸门放行的审批证据） */
    approvalBindings: [
      { stageCode: 'S1', defId: 'DEF-STAGE-S1', label: '立项与策划审批' },
      { stageCode: 'S2', defId: 'DEF-STAGE-S2', label: '产品设计与开发审批' },
      { stageCode: 'S3', defId: 'DEF-STAGE-S3', label: '过程设计与开发审批' },
      { stageCode: 'S4', defId: 'DEF-STAGE-S4', label: '试制与 OTS 验证审批' },
      { stageCode: 'S5', defId: 'DEF-STAGE-S5', label: '量产与交付审批' },
      { stageCode: 'S6', defId: 'DEF-STAGE-S6', label: '反馈与改进审批' }
    ] as ApprovalBinding[],
    /** 交付物—审批链绑定（P3：必交交付物走审批链，审批完成才算「有效提供」） */
    deliverableApprovalBindings: [
      { deliverableId: 'D1', defId: 'DEF-DEL-D1', label: '系统需求规格书审批' },
      { deliverableId: 'D2', defId: 'DEF-DEL-D2', label: '系统架构设计说明审批' },
      { deliverableId: 'D3', defId: 'DEF-DEL-D3', label: '硬件原理图与 PCB 审批' },
      { deliverableId: 'D4', defId: 'DEF-DEL-D4', label: '安全分析报告审批' },
      { deliverableId: 'D5', defId: 'DEF-DEL-D5', label: '软件发布包审批' },
      { deliverableId: 'D6', defId: 'DEF-DEL-D6', label: 'DV/PV 试验报告审批' },
      { deliverableId: 'D7', defId: 'DEF-DEL-D7', label: 'OTS 样件认可报告审批' },
      { deliverableId: 'D8', defId: 'DEF-DEL-D8', label: 'PPAP 文件包审批' },
      { deliverableId: 'D9', defId: 'DEF-DEL-D9', label: '追溯矩阵审批' },
      { deliverableId: 'D10', defId: 'DEF-DEL-D10', label: '交付清单与签收单审批' }
    ] as DeliverableApprovalBinding[],
    flowInstances: [
      {
        id: 'F1', defId: 'DEF-GATE', defCode: 'FLOW-GATE', title: 'PRJ-2026-018 Gate3 设计闸门放行', submitter: '周立群',
        form: { gate: 'G3' }, currentNodeId: 'g2', status: '运行中', passedNodeIds: ['g1'], history: [],
        nodeEnteredAt: '2026-10-29T09:00:00+08:00', escalated: false, addedSigners: [], createdAt: '2026-10-29T09:00:00+08:00'
      },
      {
        id: 'F2', defId: 'DEF-ECR', defCode: 'FLOW-ECR', title: 'ECR-2026-0042 旋变芯片替换（高风险）', submitter: '周立群',
        form: { riskLevel: '高', amount: 120000 }, currentNodeId: 'n2', status: '运行中', passedNodeIds: ['n1'], history: [],
        nodeEnteredAt: '2026-10-31T18:00:00+08:00', escalated: false, addedSigners: [], createdAt: '2026-10-31T18:00:00+08:00'
      },
      {
        id: 'F3', defId: 'DEF-EXEMPT', defCode: 'FLOW-EXEMPT', title: 'DEL-004 安全分析报告延期提交', submitter: '吴敏',
        form: { safety: '是' }, currentNodeId: 'x2', status: '运行中', passedNodeIds: ['x1'], history: [],
        nodeEnteredAt: '2026-11-01T01:00:00+08:00', escalated: false, addedSigners: [], createdAt: '2026-11-01T01:00:00+08:00'
      },
      {
        id: 'F4', defId: 'DEF-HOUR', defCode: 'FLOW-HOUR', title: '2026-W43 工时单审核（8 人）', submitter: '何晓东',
        form: { week: 'W43' }, currentNodeId: 'h2', status: '运行中', passedNodeIds: ['h1'], history: [],
        nodeEnteredAt: '2026-11-01T09:00:00+08:00', escalated: false, addedSigners: [], createdAt: '2026-11-01T09:00:00+08:00'
      },
      // 交付物审批实例（P3：交付物绑定审批，体现「已批准」与「进行中」两态）
      {
        id: 'FD-001', defId: 'DEF-DEL-D1', defCode: 'FLOW-DEL-1', title: 'DEL-001 系统需求规格书审批', submitter: '郑昊',
        form: { deliverable: 'DEL-001' }, currentNodeId: 'en', status: '已完成', passedNodeIds: ['st', 'rv', 'sg', 'ap'], history: [],
        nodeEnteredAt: '2026-10-20T09:00:00+08:00', escalated: false, addedSigners: [], createdAt: '2026-10-20T09:00:00+08:00', finishedAt: '2026-10-23T18:00:00+08:00'
      },
      {
        id: 'FD-002', defId: 'DEF-DEL-D2', defCode: 'FLOW-DEL-2', title: 'DEL-002 系统架构设计说明审批', submitter: '郑昊',
        form: { deliverable: 'DEL-002' }, currentNodeId: 'en', status: '已完成', passedNodeIds: ['st', 'rv', 'sg', 'ap'], history: [],
        nodeEnteredAt: '2026-10-22T09:00:00+08:00', escalated: false, addedSigners: [], createdAt: '2026-10-22T09:00:00+08:00', finishedAt: '2026-10-25T17:00:00+08:00'
      },
      {
        id: 'FD-004', defId: 'DEF-DEL-D4', defCode: 'FLOW-DEL-4', title: 'DEL-004 安全分析报告（HARA/TARA/FMEDA）审批', submitter: '吴敏',
        form: { deliverable: 'DEL-004' }, currentNodeId: 'rv', status: '运行中', passedNodeIds: ['st'], history: [],
        nodeEnteredAt: '2026-11-02T10:00:00+08:00', escalated: false, addedSigners: [], createdAt: '2026-11-02T10:00:00+08:00'
      },
      {
        id: 'FD-007', defId: 'DEF-DEL-D7', defCode: 'FLOW-DEL-7', title: 'DEL-007 OTS 样件认可报告审批', submitter: '质量工程师 顾晨',
        form: { deliverable: 'DEL-007' }, currentNodeId: 'rv', status: '运行中', passedNodeIds: ['st'], history: [],
        nodeEnteredAt: '2026-11-01T09:00:00+08:00', escalated: false, addedSigners: [], createdAt: '2026-11-01T09:00:00+08:00'
      }
    ] as FlowInstance[],
    gateRuns: []
  }
}

export type SeedData = ReturnType<typeof buildSeed>

/** 种子自检摘要（供 QA 与「规则体检」页展示） */
export function seedChecks(data: SeedData) {
  return {
    projects: data.projects.length,
    wbs: data.wbs.length,
    reqs: data.reqs.length,
    links: data.links.length,
    baselines: data.baselines.length,
    audit: data.audit.length,
    hash: hashOf({ v: data.version, p: data.projects.map((p) => p.code) })
  }
}
