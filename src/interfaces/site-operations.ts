import type { RecordedBy } from "@/interfaces/recorder";

/** Project-scoped records used by the contractor and site staff portals. */

export type AttendanceEvent = "CLOCK_IN" | "CLOCK_OUT";

export interface AttendanceRecord {
  /** Record No. (I6): `FT-<project>-001`, running on per project. */
  record_no?: string;
  id: string;
  project: string;
  project_name: string;
  user: string;
  user_name: string;
  /** JB351: the account was deleted - the list says 「（已删除）」 after the name. */
  user_removed?: boolean;
  event: AttendanceEvent;
  /** Who wrote it (L8): the 打卡 form, the fence, or the nightly close. */
  source: AttendanceSource;
  occurred_at: string;
  client_event_id: string;
  original_occurred_at: string | null;
  uploaded_at: string;
  latitude: string | null;
  longitude: string | null;
  location_accuracy_m: string | null;
  distance_m: string | null;
  photo: string | null;
  watermarked_photo?: string | null;
  note: string;
  geofence_result: "INSIDE" | "OUTSIDE" | "NOT_EVALUATED";
  matched_geofence: string | null;
  matched_geofence_name: string | null;
  created_at: string;
}

export type AttendanceSource = "MANUAL" | "GEOFENCE" | "SYSTEM";

/**
 * 电子围栏／人员进场 (C21), counted by the L8 rules.
 *
 * `current_total` is `app_on_site + roster_on_site + gate_on_site`: people in
 * by the phone, 人员名单 workers on site by their location link (JB296; one
 * with the phone of an app account on site there counted once), and people
 * in through the gate on a pass whose account is not already counted.
 * `entered_today` always equals `left_today + still_on_site` (人员进场记录 only).
 */
export interface PresenceNumbers {
  current_total: number;
  app_on_site: number;
  /** JB296; absent from an older server. */
  roster_on_site?: number;
  gate_on_site: number;
  still_on_site: number;
  entered_today: number;
  left_today: number;
}

export interface ProjectPresence extends PresenceNumbers {
  project_id: string;
  project_name: string;
}

export interface AttendancePresence extends PresenceNumbers {
  projects: ProjectPresence[];
}

export interface AttendancePayload {
  project: string;
  event: AttendanceEvent;
  original_occurred_at?: string;
  client_event_id?: string;
  latitude?: string;
  longitude?: string;
  location_accuracy_m?: string;
  photo?: File;
  note?: string;
}

export type FieldPositionEvent =
  | "POSITION"
  | "GEOFENCE_ENTER"
  | "GEOFENCE_EXIT"
  | "SHARING_STOPPED";

/**
 * One person on site now, where they were last seen inside the fence
 * (2026-10-10: 「在围栏内会显示现场工作人员的实时位置」). Only people with an
 * open 进场; a point outside the fence is never sent.
 *
 * JB296: `kind` "ROSTER" is a 人员名单 worker on site by their location link
 * (`user_id` is then the roster worker's id; never stale - J25).
 */
export interface OnSitePosition {
  kind?: "APP" | "ROSTER";
  user_id: string;
  full_name: string;
  department_name?: string;
  trade_name?: string;
  project_id: string;
  project_name: string;
  latitude: string;
  longitude: string;
  accuracy_m: string | null;
  last_seen_at: string;
  since: string;
  /** Not refreshed for `stale_after_seconds` (10 minutes). */
  stale: boolean;
}

export interface OnSitePositions {
  results: OnSitePosition[];
  count: number;
  stale_after_seconds: number;
}

export interface FieldStaffPosition {
  id: string;
  project: string;
  project_code: string;
  project_name: string;
  project_latitude: string | null;
  project_longitude: string | null;
  project_geofence_radius_m: number | null;
  user: string;
  user_name: string;
  client_event_id: string;
  event_type: FieldPositionEvent;
  latitude: string | null;
  longitude: string | null;
  accuracy_m: string | null;
  original_occurred_at: string;
  uploaded_at: string;
  distance_to_project_m: string | null;
  geofence_result: "INSIDE" | "OUTSIDE" | "NOT_EVALUATED";
  matched_geofence: string | null;
  matched_geofence_name: string | null;
  coordinates_are_last_in_geofence?: boolean;
  is_stale: boolean;
  created_at: string;
}

export type IncidentStatus =
  | "OPEN"
  | "INVESTIGATING"
  | "ASSIGNED"
  | "RECTIFICATION_SUBMITTED"
  | "RETURNED"
  | "VERIFIED"
  | "RESOLVED";

export interface SafetyRectificationEvidence {
  id: string;
  kind: "INCIDENT" | "RECTIFICATION" | "VERIFICATION";
  image: string;
  watermarked?: string | null;
  note: string;
  captured_at: string;
  uploaded_at: string;
  latitude: string | null;
  longitude: string | null;
  accuracy_m: string | null;
  device_id: string;
  client_event_id: string;
  submitted_by_name: string | null;
}

export interface SafetyIncident extends RecordedBy {
  /** The number before I6 renumbered it (「旧编号」); empty on a newer record. */
  legacy_no?: string;
  /** Waits for this reader's next step - the sidebar counts it (2026-10-09). */
  needs_action?: boolean;
  /** The first photograph's watermarked thumbnail, or null (E3). */
  cover_photo_url?: string | null;
  /** How many photographs the record has (E3). */
  photo_count?: number;
  id: string;
  incident_no: string;
  project: string;
  project_name: string;
  category: string | null;
  category_code: string | null;
  category_name: string | null;
  title: string;
  description: string;
  status: IncidentStatus;
  occurred_at: string;
  client_event_id: string;
  latitude: string | null;
  longitude: string | null;
  photo: string | null;
  watermarked_photo?: string | null;
  initial_evidence: SafetyRectificationEvidence[];
  resolution_note: string;
  resolved_at: string | null;
  responsible_person: string | null;
  responsible_person_name: string | null;
  rectification_due_at: string | null;
  /**
   * How long the work is expected to take, which the due date cannot say.
   *
   * The supervisor reads the deadline; the person holding the tools reads
   * this. 「需要知道什么时候会改，需要多少时间」 - two questions, two answers.
   */
  rectification_duration_hours?: string | null;
  rectification_note: string;
  rectification_submitted_at: string | null;
  verified_by: string | null;
  verified_by_name: string | null;
  /** 身份 / 职位 of whoever confirmed it, as it read that day (B21, C20). */
  verified_by_title?: string;
  verified_at: string | null;
  review_note: string;
  rectification_evidence: SafetyRectificationEvidence[];
  notified_users: string[];
  notified_user_names: string[];
  created_by: string;
  created_by_title?: string;
  photographer_name: string | null;
  /** A hazard to put right, or a 施工准证申请 to approve (C20). */
  record_type?: EhsRecordType;
  /** Where it was raised - which decides who confirms it (B21). Blank on
   *  items raised before the rule. */
  origin?: HazardOrigin | "";
  /** The one person who confirms it; null on older items and on permits. */
  confirmer?: string | null;
  confirmer_name?: string | null;
  /** Whether the reader is the confirmer, now. The only thing that shows
   *  【确认完成】 - holding safety.verify is not enough (B21). */
  can_confirm?: boolean;
  /** 待处理 / 待验收 / 已完成 (ID10), as the server reads the status. */
  stage?: "PENDING" | "AWAITING" | "DONE";
  /** 整改前 / 中 / 后, gathered in one place (B20). */
  photo_groups?: {
    before: HazardPhoto[];
    during: HazardPhoto[];
    after: HazardPhoto[];
    /**
     * JB228 (audit 11-20 F6): a consultant not in its room - its photographs
     * are not his, which is not "none were taken": no 整改中 row.
     */
    during_withheld?: boolean;
  };
  created_at: string;
  updated_at: string;
}

export type EhsRecordType = "HAZARD" | "PERMIT";
export type HazardOrigin = "SITE" | "OFFICE" | "CONSULTANT";

/** One photo in a hazard's before / during / after groups. */
export interface HazardPhoto {
  id: string;
  image: string;
  watermarked?: string | null;
  note?: string;
  captured_at: string | null;
  /** Where it was taken (the viewer's GPS); a photo said in the room keeps its message's. */
  latitude?: string | null;
  longitude?: string | null;
  submitted_by_name?: string | null;
}

/**
 * One message in a hazard's conversation.
 *
 * A hazard *is* its chat room rather than having one beside it: 「聊天室其实就
 * 是隐患上报结合一起而已，拍的照片也会发去聊天室，不是分开的」. The photograph
 * that raised the hazard arrives here as the first message, so the history is
 * whole from the first second.
 */
export interface HazardMessage {
  id: string;
  incident: string | null;
  thread: string | null;
  author: string;
  author_name: string;
  body: string;
  photo: string | null;
  watermarked_photo?: string | null;
  /** A voice note. Not an extra: the customer's crew 「不识字」 (D-094). */
  audio: string | null;
  audio_seconds: number | null;
  attachment: string | null;
  attachment_name: string;
  latitude: string | null;
  longitude: string | null;
  accuracy_m: string | null;
  sent_at: string;
  client_event_id: string;
  created_at: string;
}

export interface HazardParticipant {
  id: string;
  full_name: string;
  role_name: string;
  is_supervisor: boolean;
  is_reporter: boolean;
  is_responsible: boolean;
}

export interface HazardConversation {
  incident: SafetyIncident;
  messages: HazardMessage[];
  participants: HazardParticipant[];
  /** This reader's chat notices the read settled (see `clearedNotices`). */
  cleared_notices?: number;
  /** Ended: readable, but closed to new messages. */
  is_closed: boolean;
  /** JB241 (客户 11-23 事项 13): why it is closed - "completed" once the item
   *  is confirmed 已完成 (a permit approved), "archived" after 【确认归档】,
   *  "" while it is open. Missing from a server before JB241. */
  closed_reason?: "" | "completed" | "archived";
  audio_seconds_limit: number;
  /** The 「需要继续整改」 switch beside the box (ID11): this reader may
   *  confirm it, and it is waiting for that. */
  can_request_more_work?: boolean;
  /** JB228 (客户 11-19: 「顾问不能查看建筑商内部的沟通记录」): a consultant who
   *  is not one of this room's people. No messages and no participants come
   *  with it; the panel says one line instead and offers no message box. */
  chat_withheld?: boolean;
}

export interface SafetyIncidentPayload {
  project: string;
  /** The column it is filed under; empty from the phone, which does not ask
   *  (ID12) - the office files it later (「未分类」). */
  category?: string;
  title: string;
  description: string;
  occurred_at?: string;
  client_event_id?: string;
  field_task?: string;
  latitude?: string;
  longitude?: string;
  photos?: File[];
  notify_users?: string[];
  /** C20: a permit, rather than a hazard. */
  record_type?: EhsRecordType;
  /** 上报 → 指派 in one step (B22). */
  responsible_person?: string;
  due_at?: string;
  /** A permit's other pages: PDF, certificate. */
  attachments?: File[];
}

/** One worker currently inside a project's geofence. */
export interface WorkforcePresencePerson {
  /**
   * JB296: "ROSTER" is a 人员名单 worker on site by their location link -
   * `user_id` is then the roster worker's id, `department_name` their 所属公司.
   */
  kind?: "APP" | "ROSTER";
  user_id: string;
  full_name: string;
  phone: string;
  project_id: string;
  project_name: string;
  department_id: string | null;
  department_name: string;
  trade_id: string | null;
  trade_name: string;
  since: string;
  entry_source: AttendanceSource | null;
  last_report_at: string | null;
  /** No report for 30 minutes: still counted, shown as 未回报. */
  stale: boolean;
}

/**
 * The headcount requirement 15.2.3 asks for.
 *
 * `by_department` and `by_trade` are keyed by name; the empty-string key is
 * everyone with that field unset, which is why the parts always sum to
 * `on_site_now` rather than quietly dropping the unassigned.
 */
export interface WorkforcePresence {
  on_site_now: number;
  still_on_site: number;
  entered_today: number;
  left_today: number;
  by_department: Record<string, number>;
  by_trade: Record<string, number>;
  people: WorkforcePresencePerson[];
}
