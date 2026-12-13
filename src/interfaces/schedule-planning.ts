export type SchedulePlanStatus = "DRAFT" | "ACTIVE" | "ARCHIVED";
export type ScheduleRevisionStatus = "DRAFT" | "CONFIRMED";
export type ScheduleRevisionKind = "BASELINE" | "REVISION";
export type ScheduleSource = "MANUAL" | "EXCEL";
/**
 * Where a task stands, decided by the server (client spec 7.2.14.10-11).
 *
 * DELAYED is past its planned finish and not finished. A task finished after
 * its planned finish is COMPLETED_LATE and keeps its `delay_days`; it is never
 * DELAYED.
 */
export type ScheduleTaskStatus =
  | "NOT_STARTED"
  | "IN_PROGRESS"
  | "DELAYED"
  | "COMPLETED"
  | "COMPLETED_LATE";

export interface SchedulePlan {
  id: string;
  project: string;
  project_name: string;
  name: string;
  description: string;
  status: SchedulePlanStatus;
  revision_count: number;
  current_revision_id: string | null;
  current_revision_label: string;
  /** Who created it, and who changed the schedule last (I29, ID69). */
  created_by_name?: string | null;
  last_changed_by_name?: string | null;
  last_changed_at?: string | null;
  created_at: string;
  updated_at: string;
}

export interface ScheduleRevision {
  id: string;
  plan: string;
  plan_name: string;
  project: string;
  project_name: string;
  revision_number: number;
  kind: ScheduleRevisionKind;
  label: string;
  reason: string;
  source: ScheduleSource;
  status: ScheduleRevisionStatus;
  is_current: boolean;
  confirmed_by: string | null;
  confirmed_by_name: string | null;
  confirmed_at: string | null;
  task_count: number;
  planned_start: string | null;
  planned_end: string | null;
  created_at: string;
  updated_at: string;
}

export interface ScheduleProgressLink {
  id: string;
  progress_record: string;
  progress_description: string;
  progress_percent: string;
  progress_captured_at: string;
  created_at: string;
}

export interface ScheduleTask {
  id: string;
  project: string;
  revision: string;
  revision_label: string;
  parent: string | null;
  parent_wbs_code: string | null;
  wbs_code: string;
  name: string;
  description: string;
  planned_start: string;
  planned_end: string;
  duration_days: number;
  /**
   * How much of the job this task is, relative to its siblings.
   *
   * Not its duration. The rollup divides by the total, so 1/2/3 and 10/20/30
   * mean the same thing and no column has to add up to 100.
   */
  weight: string;
  sort_order: number;
  planned_progress: string;
  actual_progress: string;
  actual_start: string | null;
  actual_end: string | null;
  delay_days: number;
  is_delayed: boolean;
  schedule_status: ScheduleTaskStatus;
  progress_note: string;
  progress_confirmed_by: string | null;
  progress_confirmed_by_name: string | null;
  progress_confirmed_at: string | null;
  progress_links: ScheduleProgressLink[];
  /**
   * How many 施工进度 records the task is linked to (「已关联 N 条记录」). A
   * consultant without 施工进度 gets this number and no `progress_links`
   * (JB225, audit 11-19 F2); absent from an older backend.
   */
  progress_link_count?: number;
  /**
   * 「顾问审批」 (JB266, 客户 11-26 事项 7): the consultant applications of the
   * task - its 「施工计划任务」 on the application, or a photo of a site record
   * linked here among the application's evidence. Empty for a reader without
   * 顾问申请; absent from an older backend.
   */
  consultant_approvals?: ScheduleConsultantApproval[];
  /** JB412: the task's own 施工分类 (null when none was chosen). */
  phase?: string | null;
  phase_name?: string | null;
  /**
   * JB412: the 施工分类 项目进度摘要 groups the task under - its own (OWN), its
   * parent's (PARENT) or the one its linked site records share (RECORDS);
   * null = 「未归类」.
   */
  grouped_phase?: { id: string; name: string; source: "OWN" | "PARENT" | "RECORDS" } | null;
  created_at: string;
  updated_at: string;
}

export interface ScheduleConsultantApproval {
  id: string;
  application_no: string;
  revision: number;
  status: string;
}

export interface ScheduleOverview {
  plan_id: string;
  revision: ScheduleRevision | null;
  summary: {
    task_count?: number;
    completed_count?: number;
    /** Past the planned finish and not finished. */
    delayed_count?: number;
    /** Finished after the planned finish; also inside `completed_count`. */
    completed_late_count?: number;
    planned_progress?: string;
    actual_progress?: string;
    /** Actual minus planned. Negative is behind. */
    variance?: string;
    /** Leaf tasks the percentages were calculated from. */
    counted_tasks?: number;
    /** WBS summary rows set aside, so the two numbers can be reconciled. */
    summary_rows_excluded?: number;
    total_weight?: string;
    planned_start?: string | null;
    planned_end?: string | null;
  };
}

export interface ScheduleImportPreview {
  id: string;
  project: string;
  project_name: string;
  plan: string | null;
  plan_name: string | null;
  original_filename: string;
  sheet_name: string;
  header_row: number;
  headers: string[];
  preview_rows: Array<Record<string, string | number | null>>;
  suggested_mapping: Record<string, string>;
  confirmed_mapping: Record<string, string>;
  status: "PREVIEWED" | "IMPORTED" | "FAILED";
  errors: string[];
  imported_revision: string | null;
  expires_at: string;
  created_at: string;
}

export interface ScheduleHistoryEntry {
  id: string;
  plan: string;
  revision: string | null;
  revision_label: string | null;
  task: string | null;
  task_name: string | null;
  task_wbs_code?: string | null;
  event: string;
  note: string;
  snapshot: Record<string, unknown>;
  actor: string | null;
  actor_name: string | null;
  created_at: string;
  /**
   * 「确认实际进度」 rows (JB272): 完成% before and after. `progress_before`
   * is null when an entry saved before JB272 cannot tell.
   */
  progress_before?: string | null;
  progress_after?: string | null;
  /** The site records linked that time; empty for a reader without 施工进度. */
  linked_records?: ProgressCandidate[];
  linked_record_count?: number;
  /** Linked for the first time at this confirmation (empty on older rows). */
  new_record_ids?: string[];
}

/**
 * A 施工进度 record as the schedule lists it (JB271-JB273): number,
 * photographs, 施工分类, time, who recorded it.
 */
export interface ProgressCandidate {
  id: string;
  record_no?: string;
  phase?: string | null;
  phase_name: string;
  category_name?: string | null;
  description: string;
  /** Null when the site left it out (H5/H11, HD2). */
  percent_complete: string | null;
  captured_at: string;
  is_rain?: boolean;
  submitted_by_name: string;
  created_by_name?: string | null;
  cover_photo_url?: string | null;
  photo_thumbs?: string[] | null;
  photo_count?: number | null;
}

/** 项目进度摘要's figures for one schedule (JB267). */
export interface ScheduleProjectProgressPlan extends ScheduleOverview {
  plan_name: string;
  tasks: Array<{
    id: string;
    wbs_code: string;
    name: string;
    planned_progress: string;
    actual_progress: string;
    schedule_status: ScheduleTaskStatus;
    progress_confirmed_at: string | null;
  }>;
  /** JB289 一: the 计划 / 实际 curve - the schedule's planned rule by day and one point per 「确认实际进度」. */
  curve?: ScheduleProgressCurve;
  /** JB412 (客户 12-14 事项 1): one curve per 施工分类; empty while no task has one. */
  phase_curves?: SchedulePhaseCurve[];
}

/** One 施工分类's curve on 项目进度摘要 (JB412). */
export interface SchedulePhaseCurve {
  phase_id: string | null;
  code: string;
  name: string;
  /** The tasks with no 施工分类 (「未归类」). */
  unclassified: boolean;
  /** Its colour: the position in the list (same order as the PDF). */
  colour_index: number;
  task_count: number;
  planned_progress: string;
  actual_progress: string;
  curve: ScheduleProgressCurve;
}

/** One day of the planned line (JB289). */
export interface ScheduleCurvePlannedPoint {
  date: string;
  value: string;
}

/**
 * One point of the actual line (JB289): a confirmation (`at` set), the 0 % opening
 * point at the plan's start, or today's figure when the tasks hold one no
 * confirmation recorded (`at` null).
 */
export interface ScheduleCurveActualPoint {
  at: string | null;
  date: string;
  value: string;
  task_wbs_code: string;
  task_name: string;
  actor_name: string;
  progress_before: string | null;
  progress_after: string | null;
}

export interface ScheduleProgressCurve {
  start: string | null;
  end: string | null;
  today: string | null;
  planned: ScheduleCurvePlannedPoint[];
  actual: ScheduleCurveActualPoint[];
}

export interface ScheduleTaskPayload {
  weight?: string;
  /** JB412: the task's 施工分类, or null. */
  phase?: string | null;
  revision: string;
  parent?: string | null;
  wbs_code: string;
  name: string;
  description?: string;
  planned_start: string;
  planned_end: string;
  sort_order?: number;
}

/** One 确认归档 copy of 项目进度摘要's report (JB289): frozen, printed and sent from. */
export interface ScheduleProgressArchive {
  id: string;
  project: string;
  plan: string;
  plan_name: string;
  revision: string;
  revision_number: number;
  revision_label: string;
  archived_by: string;
  archived_by_name: string | null;
  archived_at: string;
  planned_progress: string | null;
  actual_progress: string | null;
}
