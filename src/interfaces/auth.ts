/** Identity, roles and permissions. */

import type { Locale } from "@/i18n/config";
import type { CompanyType } from "@/interfaces/company";
import type { PlatformContact, PlatformMaintenance } from "@/lib/platform-status";

/** REMOVED: a phone account deleted from its project; its number is free (JB109). */
export type UserStatus = "INVITED" | "ACTIVE" | "SUSPENDED" | "REMOVED";
export type AccountType = "PLATFORM" | "TENANT" | "CONSULTANT";

/**
 * Wording for a mailed link, resolved through i18n and handed to the backend.
 *
 * The backend owns the token and the sending; the frontend owns the words,
 * because the message catalogue lives here. Same split as the weigh ticket and
 * the spreadsheet exports. The body carries no link placeholder — the backend
 * appends the one-time link it alone can build.
 */
export interface EmailCopy {
  subject: string;
  body: string;
  /**
   * The body's language (JB242): an invitation's ``{valid_for}`` - how long
   * its link lasts - is written in it by the server.
   */
  language?: string;
}

/** 邀请用户 in one page (JB242): what the page offers. */
export interface InviteOptions {
  /** 常用权限: 公司管理员 and the company's own roles (never the phone's). */
  roles: Role[];
  /** What the inviter does not hold himself: never switched on by him. */
  locked_on: string[];
  available_projects: { id: string; code: string; name: string }[];
  /** How long the invitation link lasts (Lucas 11-26: 168 = 7 days). */
  link_valid_hours: number;
  remaining_user_seats: number | null;
}

/** 邀请用户 (JB242): the account, where they work, projects and switches at once. */
export interface InvitePayload {
  full_name: string;
  email: string;
  phone?: string;
  language?: string;
  timezone?: string;
  workplace: "head_office" | "project";
  /** 常用权限 to start from; ``null``: the system's default. */
  role: string | null;
  off: string[];
  projects: { all: true } | { all: false; chosen: string[] };
}

/**
 * Which slice of the permission catalogue a user can hold.
 *
 * Mirrors the backend registry. Platform staff sit outside the tenant
 * boundary; the other two are the tenant company types.
 */
export type Audience = "PLATFORM" | CompanyType;

/** The branded application entrance an account is allowed to use. */
export type Portal = "MSE_ADMIN" | "MSE_TRACE" | "MSE_SCRAP";

/** Project capacity is meaningful only for contractor companies. */
export interface ProjectQuota {
  limit: number | null;
  used: number;
  remaining: number | null;
}

export interface Branding {
  name: string;
  short_name: string;
  company_id: string | null;
  company_name: string | null;
  company_logo_url: string | null;
  /** 公司资料's background image (C12); none set means no picture. */
  company_background_url?: string | null;
  platform_icon_url: string | null;
  icon_url: string | null;
  revision: string | null;
  uses_platform_default: boolean;
  /** JB211: the 维护 notice, live (older cached copies have none). */
  maintenance?: PlatformMaintenance;
  /** JB211: MSE's 联络资料 (11.2.1); blank fields are not shown. */
  contact?: PlatformContact;
}

export interface TokenPair {
  access: string;
  refresh: string;
}

/** The three phones (JB104, 客户 11-05 事项 9). */
/** `all_pages`: MSE Trace's own test phones, every page of all three (JB108). */
export type PhoneRole = "site_staff" | "equipment_operator" | "gate_guard" | "all_pages";

/**
 * The signed-in user.
 *
 * Carries the resolved permission list and the company type so the shell can
 * render its sidebar and guard its routes without a second request.
 */
export interface CurrentUser {
  id: string;
  email: string;
  full_name: string;
  phone: string;
  avatar: string | null;
  language: Locale;
  timezone: string;
  status: UserStatus;
  account_type: AccountType;
  mobile_access_only: boolean;
  is_field_staff: boolean;
  /**
   * Which phone this account gets (JB104): the full one, the operator's
   * 设备操作 + 沟通, or the guard's 拍照 + 沟通. `null` off the phone;
   * absent from a server before JB104, which is the full phone.
   */
  phone_role?: PhoneRole | null;
  /**
   * JB151: this phone person's app is on the Home Screen (signed in there and
   * used in the last 30 days), so a browser tab stops offering 「加到主屏幕」.
   * Absent from a server before JB151.
   */
  has_home_screen_app?: boolean;
  /**
   * JB342 B2 (客户 12-03 事项 20): the open projects this phone account is on
   * now. `[]` = none - the phone stays signed in and shows the waiting
   * screen until the office puts the person on a project again. `null` for
   * office and consultant accounts; absent from a server before JB342.
   */
  field_projects?: { id: string; code: string; name: string }[] | null;
  /**
   * JB339 (客户 12-03 事项 17): the company's free trial while it runs - its
   * last day, the days left (today counted) and whether this person is one of
   * its admins (公司管理员), who see 「试用还有 N 天」 in the last 7 days.
   * `null` off a trial, for MSE and for consultants; absent before JB339.
   */
  company_trial?: { ends_on: string; days_left: number; is_admin: boolean } | null;
  is_platform_staff: boolean;
  is_superuser: boolean;
  role: string | null;
  role_name: string | null;
  company: string | null;
  company_name: string | null;
  company_type: CompanyType | null;
  company_status: string | null;
  audience: Audience;
  portal: Portal;
  permissions: string[];
  /**
   * JB219 audit F1: codes this person may not give - by role, switch or tick
   * - because he does not hold them himself; empty for a 公司管理员 and MSE.
   * Missing from an older backend.
   */
  cannot_give?: string[];
  features: string[];
  /**
   * JB250: the modules of this portal the company does not have - left out
   * of its package or switched off by MSE. Missing from an older backend.
   */
  modules_off?: string[];
  project_quota: ProjectQuota | null;
  consultant_projects: ConsultantProjectAccess[];
  active_project: ActiveProject | null;
  company_preferences: CompanyPreferences | null;
  branding: Branding;
}

export interface CompanyPreferences {
  date_format: "DD/MM/YYYY" | "MM/DD/YYYY" | "YYYY-MM-DD";
  time_format: "12H" | "24H";
  language: Locale;
  timezone: string;
  home_page: "/dashboard" | "/projects" | "/notifications" | "/field-staff";
  /** 总部 Dashboard 的大标题、副标题 (J32); blank shows the default words. */
  dashboard_title?: string;
  dashboard_subtitle?: string;
  default_notification_channel: "IN_APP" | "PUSH";
  /**
   * The company's own menu names (JB251, 客户 11-24 事项 2), sent only while
   * MSE has opened renaming for it: full message key → language → name.
   * A recycler with no 显示偏好 row gets an object with this alone.
   */
  menu_names?: Record<string, Partial<Record<string, string>>>;
}

export interface ConsultantProjectAccess {
  grant_id: string;
  project_id: string;
  project_code: string;
  project_name: string;
  company_id: string;
  company_name: string;
  organization_name: string;
  /** JB210 (客户 11-16): the module ticks on this project. Absent before JB210. */
  modules?: string[];
  /** JB225 (客户 11-19 事项 5): the ticked items of 材料管理 / 工程进度. Absent before JB225. */
  sub_modules?: string[];
  permissions: string[];
  valid_from: string;
  valid_until: string | null;
  is_current: boolean;
}

export interface ActiveProject {
  project_id: string;
  project_name: string;
  company_id: string;
  company_name: string;
  /** JB210: what head office ticked on this project. Absent before JB210. */
  modules?: string[];
  /** JB225: which items of 材料管理 / 工程进度. Absent before JB225. */
  sub_modules?: string[];
}

export interface LoginResponse {
  tokens: TokenPair;
  user: CurrentUser;
}

export interface UserRow {
  id: string;
  email: string;
  full_name: string;
  phone: string;
  status: UserStatus;
  role: string | null;
  role_name: string | null;
  /** The role's code, so a preset role is named in the reader's language. */
  role_code?: string | null;
  company: string | null;
  company_name: string | null;
  company_type: CompanyType | null;
  is_platform_staff: boolean;
  mobile_access_only: boolean;
  is_field_staff: boolean;
  language: Locale;
  last_login_at: string | null;
  created_at: string;
  /**
   * JB220, MSE callers only: MSE may change this account now - true for MSE's
   * own staff, a company still onboarding, or an open 「允许 MSE 管理账号」.
   */
  company_accounts_open?: boolean;
  /**
   * JB220, every caller: an MSE staff member made this account - `owner` the
   * first 公司管理员 at onboarding, `added` any other. Shown as a plain badge.
   */
  mse_added?: "owner" | "added" | null;
}

export interface UserDetail extends UserRow {
  avatar: string | null;
  timezone: string;
  last_login_ip: string | null;
  updated_at: string;
  /** Their six-digit sign-off PIN (I29): set, reset, locked. */
  sign_off_pin?: {
    has_pin: boolean;
    was_reset: boolean;
    locked_until: string | null;
    exempt: boolean;
  };
  /** 权限开关 (J17). */
  permission_switches?: { switchable: boolean; uses_switches: boolean };
  /**
   * 所属项目 (JB119): the projects the person is on - each project's
   * 「项目人员名单」 - and whether they see every project anyway.
   */
  projects?: { all: boolean; assigned: { id: string; code: string; name: string }[] };
  /**
   * 所属公司 (JB295): `""` = 本公司, `<supplier uuid>` or `note:<text>`; the
   * name as shown (「本公司」 when empty). For 人工费用 by 所属公司.
   */
  employer_company_key?: string;
  employer_company_name?: string;
}

export interface UserStats {
  total: number;
  by_status: Partial<Record<UserStatus, number>>;
  by_audience: Partial<Record<Audience, number>>;
  active: number;
  suspended: number;
  invited: number;
  online: number;
}

export interface UserPayload {
  email: string;
  full_name: string;
  phone?: string;
  role?: string | null;
  language?: Locale;
  timezone?: string;
  /** 所属公司 (JB295), on 编辑用户 only: `""` = 本公司. */
  employer_company_key?: string;
}

export interface UserReplacementPayload {
  incoming_user?: string;
  full_name?: string;
  email?: string;
  phone?: string;
  reason: string;
  transfer_role: boolean;
  transfer_projects: boolean;
  transfer_responsibilities: boolean;
  transfer_open_tasks: boolean;
}

export interface UserReplacement {
  id: string;
  company: string;
  company_name: string;
  outgoing_user: string;
  outgoing_user_name: string;
  outgoing_user_email: string;
  incoming_user: string;
  incoming_user_name: string;
  incoming_user_email: string;
  reason: string;
  outgoing_snapshot: Record<string, unknown>;
  incoming_snapshot: Record<string, unknown>;
  transfer_summary: {
    role_transferred?: boolean;
    project_ids?: string[];
    responsibility_ids?: string[];
    task_ids?: string[];
  };
  invitation_sent: boolean;
  completed_at: string;
  created_by: string | null;
  completed_by_name: string | null;
}

export interface Role {
  id: string;
  company: string | null;
  code: string;
  name: string;
  description: string;
  permissions: string[];
  /**
   * A builder's 总部角色 (A and B ticked by the company, JB218/JB219), 项目角色
   * (A never; project permissions on by default for its people) or phone
   * role; ``plain`` for a recycler's or MSE's role, not split into A / B.
   * Missing from an older backend.
   */
  kind?: "head_office" | "phone" | "project" | "plain";
  /** JB219: the company marked it 总部角色 (公司管理员 always is). */
  head_office?: boolean;
  /** JB219: how many 总部权限 (A + B) it ticks; ``null`` outside a builder. */
  hq_permission_count?: number | null;
  /**
   * JB219 audit F1: whether the reader may put somebody in this role - only
   * a 公司管理员 gives 公司管理员, anybody else only a role whose A / B he
   * holds. Missing from an older backend (treated as yes).
   */
  can_give?: boolean;
  is_system: boolean;
  user_count?: number;
  created_at: string;
  updated_at: string;
}

export interface RolePayload {
  code: string;
  name: string;
  description?: string;
  permissions: string[];
  /** A builder's role: 总部角色 (true) or 项目角色 (false) - JB219. */
  head_office?: boolean;
}

/** One row of the permission matrix, as the registry defines it. */
export interface PermissionEntry {
  group: string;
  code: string;
  audiences: Audience[];
  /** English names from the backend: shown only when a catalogue lacks one. */
  label?: string;
  group_label?: string;
  /** 权限开关 (J17): 总部后台 or 项目后台. */
  area?: "hq" | "project";
  /** 项目查看, 金额查看, 业务操作 or 审批 (J17). */
  kind?: "scope" | "amounts" | "operate" | "approve";
  /** Only a switch: the role editor does not offer it (金额查看). */
  switch_only?: boolean;
  /**
   * 总部权限 A (总部专属), B (总部可选择授权) or 项目权限 (JB131, JB139 客户
   * 11-09 事项 3). Missing from an older backend: treated as 项目权限.
   */
  page?: "hq_reserved" | "hq_grantable" | "project";
}

/** One back-office person's permission switches (J17). */
export interface PermissionSwitchState {
  /** A contractor's back-office account; field staff and consultants are not. */
  switchable: boolean;
  /** Whether the switches (rather than the role) decide. */
  uses_switches: boolean;
  /**
   * JB139: a builder's project user - A never theirs, B for head office to
   * switch on, project permissions on unless switched off, chosen projects
   * only. Missing from an older backend.
   */
  project_user?: boolean;
  on: string[];
  off: string[];
  projects: { all: boolean; chosen: string[] };
  available_projects: { id: string; code: string; name: string }[];
  /**
   * JB219 audit F1: codes the reader does not hold himself - he may switch
   * them off, never on, for this person or himself. Missing from an older
   * backend.
   */
  locked_on?: string[];
  /** JB430: the reader's own 金额查看 is locked because somebody else switched it off. */
  amounts_off_by_other?: boolean;
  /** A 公司管理员's switches, opened by somebody who is not one: shown, not changed. */
  admin_account?: boolean;
  /**
   * JB387 (客户 12-09 事项 4): the built-in 公司管理员 role's id when the reader
   * is the account that opened the company, editing himself while he is not
   * one - he may give it back to himself with his own PIN. Else ``null``.
   */
  restore_admin_role?: string | null;
}

export interface PermissionSwitchPayload {
  off: string[];
  projects: { all: true } | { all: false; chosen: string[] };
}

/** A preset role this company does not have yet (「从预设新增」). */
export interface RoleTemplate {
  code: string;
  name: string;
  description: string;
  permissions: string[];
}

export type LoginOutcome =
  "SUCCESS" | "BAD_CREDENTIALS" | "USER_SUSPENDED" | "COMPANY_SUSPENDED";

export interface LoginRecord {
  id: string;
  user: string | null;
  user_name: string | null;
  email_attempted: string;
  company: string | null;
  outcome: LoginOutcome;
  ip_address: string | null;
  user_agent: string;
  created_at: string;
}

/** An organisational unit. `company` is null for MSE Trace's own departments. */
export interface Department {
  id: string;
  company: string | null;
  parent: string | null;
  parent_name: string | null;
  code: string;
  name: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface DepartmentPayload {
  parent: string | null;
  code: string;
  name: string;
  is_active: boolean;
}

/** A trade a site worker practises. Maintained per contractor (15.2.3). */
export interface WorkTrade {
  id: string;
  company: string | null;
  code: string;
  name: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface WorkTradePayload {
  code: string;
  name: string;
  is_active: boolean;
}
