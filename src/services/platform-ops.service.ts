import type { ListQuery, Paginated } from "@/interfaces/api";
import type {
  AdminNotificationRow,
  NotificationChannelStatus,
  NotificationDeliveryRecord,
  NotificationStatusRecord,
} from "@/interfaces/admin-notification";
import type {
  AdminDashboardData,
  OperatingStats,
  JobRun,
  MonitoringOverview,
  NotificationHistoryGroup,
  NotificationRow,
  NotificationSummary,
  SystemEvent,
  ScheduledJob,
  ScheduledJobPayload,
  SystemStatus,
  SystemEventResolution,
  WorkerStatusSummary,
} from "@/interfaces/platform-ops";
import type {
  DeviceMedia,
  ThirdPartyAccessEvent,
} from "@/interfaces/integration";
import { api, download, toastSuccess } from "@/services/api-client";
import { exportBody, exportQuery, type ExportRequest } from "@/services/contractor.service";

export function getNotifications(
  query: ListQuery,
  options: { silent?: boolean } = {},
): Promise<Paginated<NotificationRow>> {
  return api.list<NotificationRow>(
    "/api/notifications/get_notifications/",
    query,
    options,
  );
}

/** JB326 (客户 12-03 事项 4): the categories of this reader's notification history. */
export async function getNotificationHistoryGroups(): Promise<NotificationHistoryGroup[]> {
  const data = await api.get<{ results: NotificationHistoryGroup[] }>(
    "/api/notifications/get_history_groups/",
    undefined,
    { silent: true },
  );
  return data.results;
}

/**
 * One notice by its id, settled or not (JB97): what `?notice=<id>` opens - a
 * push about something with no screen of its own, on the phone and in the
 * office. `null` when it is not this reader's or no longer there.
 */
export async function getNotification(id: string): Promise<NotificationRow | null> {
  const page = await api.list<NotificationRow>(
    "/api/notifications/get_notifications/",
    { id, state: "ALL", page_size: 1 },
    { silent: true },
  );
  return page.results[0] ?? null;
}

/** Read every matching notification page without imposing a client-side cap. */
export async function getAllNotifications(
  query: ListQuery,
  options: { silent?: boolean } = {},
): Promise<Paginated<NotificationRow>> {
  const pageSize = 100;
  const first = await getNotifications(
    { ...query, page: 1, page_size: pageSize },
    options,
  );
  if (first.total_pages <= 1) return first;
  const remaining = await Promise.all(
    Array.from({ length: first.total_pages - 1 }, (_, index) =>
      getNotifications(
        { ...query, page: index + 2, page_size: pageSize },
        options,
      ),
    ),
  );
  return {
    ...first,
    page: 1,
    page_size: pageSize,
    results: [first, ...remaining].flatMap((page) => page.results),
  };
}

/**
 * How much is still waiting on this person, split today versus backlog.
 *
 * Replaces the unread count. The number no longer moves when somebody opens
 * the list, which is the point of D-206.
 */
export function getOutstandingNotificationCount(
  options: { silent?: boolean; card?: "ACTION" } = {},
): Promise<NotificationSummary> {
  const { card, ...request } = options;
  return api.get<NotificationSummary>(
    "/api/notifications/get_outstanding_count/",
    card ? { card } : undefined,
    request,
  );
}

/**
 * The field phone's one to-do number (L1).
 *
 * The red dot on the phone's bell and the number on its My Tasks card are the
 * same query under the same key, so they are one cached answer rather than
 * two requests that happen to agree. `card=ACTION` narrows the server's whole
 * summary - total, today, earlier - to what asks the worker to do something;
 * news stays in the bell's list without counting.
 */
export const fieldTodoCountQuery = {
  queryKey: ["notifications", "outstanding-count", "ACTION"],
  queryFn: () => getOutstandingNotificationCount({ silent: true, card: "ACTION" }),
};

/**
 * The recipient says they have done their part.
 *
 * One notice, deliberately. There is no "confirm all" to replace the old
 * "mark all read": D-207 requires that confirming one item leaves the others
 * standing, and a button whose whole job was to empty the list without doing
 * the work is what the customer complained about.
 */
export function confirmNotificationDone(id: string): Promise<NotificationRow> {
  return api.post<NotificationRow>(`/api/notifications/${id}/confirm_done/`);
}

export async function dismissNotification(id: string): Promise<void> {
  await api.delete(`/api/notifications/${id}/dismiss/`);
}

export async function sendProjectNotification(input: {
  project_id: string;
  recipient_scope: "ALL" | "ROLE" | "PEOPLE";
  recipient_ids?: string[];
  recipient_role_codes?: string[];
  title: string;
  message: string;
}): Promise<{ sent: number; project_id: string }> {
  const result = await api.post<{ sent: number; project_id: string }>(
    "/api/notifications/send_project_notification/",
    input,
  );
  toastSuccess("notifications.toast.sent", { count: result.sent });
  return result;
}

export function getSystemStatus(): Promise<SystemStatus> {
  return api.get<SystemStatus>("/api/platform-ops/get_system_status/");
}

export function getAdminNotifications(
  query: ListQuery,
): Promise<Paginated<AdminNotificationRow>> {
  return api.list<AdminNotificationRow>(
    "/api/notifications/get_admin_notifications/",
    query,
  );
}

/**
 * Put a notice back on somebody's pile (platform staff only).
 *
 * The counterpart of the old "mark unread". Something confirmed by mistake,
 * or closed by a module that turned out to be wrong, has to be recoverable;
 * the append-only history keeps both the confirmation and this reversal.
 */
export function reopenAdminNotification(
  id: string,
): Promise<AdminNotificationRow> {
  return api.post<AdminNotificationRow>(`/api/notifications/${id}/reopen/`);
}

export function removeAdminNotification(id: string): Promise<void> {
  return api.delete(`/api/notifications/${id}/remove_notification/`);
}

export function getNotificationChannelStatus(): Promise<{
  channels: NotificationChannelStatus[];
}> {
  return api.get("/api/notifications/get_channel_status/");
}

export function getNotificationDeliveryRecords(
  query: ListQuery = {},
): Promise<Paginated<NotificationDeliveryRecord>> {
  return api.list("/api/notifications/get_notification_records/", {
    ...query,
    record_type: "DELIVERY",
  });
}

export function getNotificationStatusRecords(
  query: ListQuery = {},
): Promise<Paginated<NotificationStatusRecord>> {
  return api.list("/api/notifications/get_notification_records/", {
    ...query,
    record_type: "STATUS",
  });
}

export async function sendAdminNotification(input: {
  company_id: string;
  kind: string;
  title: string;
  message: string;
  channels: Array<"IN_APP" | "EMAIL" | "PUSH">;
}): Promise<{ sent: number }> {
  const result = await api.post<{ sent: number }>(
    "/api/notifications/send_notification/",
    input,
  );
  // JB205-10 (Lucas 11-16 audit): the form only emptied itself, which
  // looked the same as nothing happening. Say how many it reached - and
  // plainly when that is nobody.
  toastSuccess(
    result.sent > 0
      ? "adminNotifications.toast.sent"
      : "adminNotifications.toast.sentToNobody",
    { count: result.sent },
  );
  return result;
}

/** 运营统计 (JB385, 客户 12-09 事项 2): MSE's customers, one row each. */
export function getOperatingStats(): Promise<OperatingStats> {
  return api.get<OperatingStats>("/api/platform-ops/get_operating_stats/");
}

export function getAdminDashboard(): Promise<AdminDashboardData> {
  return api.get<AdminDashboardData>(
    "/api/platform-ops/get_admin_dashboard/",
  );
}

export async function captureSystemStatus(): Promise<unknown> {
  const snapshot = await api.post(
    "/api/platform-ops/capture_system_status/",
  );
  toastSuccess("monitoring.toast.captured");
  return snapshot;
}

export function getSystemEvents(
  query: ListQuery,
): Promise<Paginated<SystemEvent>> {
  return api.list<SystemEvent>("/api/platform-ops/get_events/", query);
}

export function getMonitoringOverview(): Promise<MonitoringOverview> {
  return api.get<MonitoringOverview>(
    "/api/platform-ops/get_monitoring_overview/",
  );
}

export async function recordSystemEventResolution(
  eventId: string,
  input: { status: "ACKNOWLEDGED" | "RESOLVED"; note: string },
): Promise<SystemEventResolution> {
  const result = await api.post<SystemEventResolution>(
    `/api/platform-ops/${eventId}/record_event_resolution/`,
    input,
  );
  toastSuccess("monitoring.toast.resolutionSaved");
  return result;
}

/**
 * Plate reads across every tenant, for the platform monitoring page.
 *
 * Deliberately not the site-access module's list: that one is scoped to one
 * contractor and gated by a contractor permission, so a platform operator
 * watching every yard gets a 403 from it. Same data, different audience.
 */
export function getRecentAccessReads(
  query: ListQuery = {},
): Promise<Paginated<ThirdPartyAccessEvent>> {
  return api.list<ThirdPartyAccessEvent>(
    "/api/platform-ops/get_recent_access_reads/",
    query,
  );
}

/** Captures across every tenant, for the same page and the same reason. */
export function getRecentDeviceMediaForPlatform(
  query: ListQuery = {},
): Promise<Paginated<DeviceMedia>> {
  return api.list<DeviceMedia>(
    "/api/platform-ops/get_recent_device_media/",
    query,
  );
}

/**
 * Background jobs (F-077).
 *
 * The platform runs its own recurring work — billing generation, subscription
 * reminders, announcement publication, monitoring snapshots. All nine
 * endpoints existed with no caller, so an administrator could neither see a
 * failed run nor re-run it.
 */
export function getScheduledJobs(
  query?: ListQuery & { kind?: string },
): Promise<Paginated<ScheduledJob>> {
  return api.list<ScheduledJob>("/api/platform-ops/get_jobs/", query);
}

export function getJobRuns(
  query?: ListQuery & { job?: string; state?: string },
): Promise<Paginated<JobRun>> {
  return api.list<JobRun>("/api/platform-ops/get_job_runs/", query);
}

/**
 * The handler names this deployment can actually run.
 *
 * The API refuses a job pointed at anything else, so the create form offers
 * this list rather than a free text box - a box would mostly produce a 400,
 * and a control that mostly fails is worse than no control.
 */
export function getJobHandlers(): Promise<string[]> {
  return api.get<string[]>("/api/platform-ops/get_job_handlers/");
}

export async function createScheduledJob(
  payload: ScheduledJobPayload,
): Promise<ScheduledJob> {
  const job = await api.post<ScheduledJob>(
    "/api/platform-ops/create_job/",
    payload,
  );
  toastSuccess("monitoring.jobs.toast.created");
  return job;
}

export async function runJobNow(id: string): Promise<JobRun> {
  const run = await api.post<JobRun>(`/api/platform-ops/${id}/run_job_now/`, {});
  toastSuccess("monitoring.jobs.toast.queued");
  return run;
}

export async function setScheduledJobActive(
  id: string,
  isActive: boolean,
): Promise<ScheduledJob> {
  const job = await api.patch<ScheduledJob>(
    `/api/platform-ops/${id}/update_job/`,
    { is_active: isActive },
  );
  toastSuccess("monitoring.jobs.toast.updated");
  return job;
}

export function getWorkerStatus(): Promise<WorkerStatusSummary> {
  return api.get("/api/platform-ops/get_worker_status/");
}

/** 通知中心 (H16, HD13): the rows the list shows, as Excel or PDF. */
export function exportNotifications(request: ExportRequest): Promise<void> {
  return download("/api/notifications/export_notifications/", {
    method: "POST",
    query: exportQuery(request),
    body: exportBody(request),
    fallbackFilename: `notifications.${request.format}`,
  });
}
