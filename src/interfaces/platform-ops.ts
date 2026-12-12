export type NotificationKind =
  | "SYSTEM"
  | "APPROVAL"
  | "EVENT"
  | "REMINDER"
  | "EXCEPTION"
  | "PROJECT_NOTICE"
  | "SUBSCRIPTION"
  | "BILLING"
  | "COMPANY"
  | "PARTNERSHIP"
  | "DISPATCH"
  | "DRIVER_TASK"
  | "DRIVER_TASK_ASSIGNED"
  | "DRIVER_TASK_UPDATED"
  | "DRIVER_TASK_REMOVED"
  | "DRIVER_TASK_CANCELLED"
  | "DRIVER_TASK_COMPLETED"
  | "WEIGHING"
  | "SAFETY"
  | "ORDER"
  | "ASSET"
  | "PARTNER"
  | "waste.collection_date_proposed"
  | "waste.collection_date_confirmed"
  | "waste.collection_date_set";

/**
 * What is happening to the thing a notice is about (D-206).
 *
 * There is deliberately no "read" here. The customer's complaint was that
 * opening a notice counted as doing the job, so opening one now changes
 * nothing at all: 「点进去查看不减少数量」.
 */
export type NotificationState = "PENDING" | "DONE" | "CLOSED";

export interface NotificationRow {
  id: string;
  kind: NotificationKind;
  /** The kind by name, in the reader's language (T-176, D-261). Show this, never `kind`. */
  kind_label: string;
  /** Title and message come already said in the reader's language. */
  title: string;
  message: string;
  data: Record<string, unknown>;
  event: string | null;
  subject_kind: string;
  subject_id: string | null;
  /** ACTION asks this person to do something; NOTICE only tells them (D-207). */
  card?: "ACTION" | "NOTICE";
  state: NotificationState;
  resolved_at: string | null;
  is_outstanding: boolean;
  created_at: string;
  /** JB326 (事项 4): its category code and words, in the reader's language. */
  group?: string;
  group_label?: string;
  /** JB326: removed from the inbox by the reader - still kept in the history. */
  is_removed?: boolean;
  /** JB326: PENDING / DONE / CLOSED, or REMOVED. */
  history_state?: NotificationState | "REMOVED";
}

/** JB326: a category of the reader's notification history, and how many. */
export interface NotificationHistoryGroup {
  code: string;
  label: string;
  count: number;
}

export interface NotificationSummary {
  /** Everything still waiting. This is the bell's red dot, and the only one. */
  total: number;
  /** Of that total, how much is work rather than news - the My Tasks size. */
  action: number;
  /** Of that total, how much arrived today. */
  today: number;
  /** The rest - the backlog. `today + earlier === total`. */
  earlier: number;
  by_kind: Partial<Record<NotificationKind, number>>;
  /**
   * Threads with an unread message for this person - one waiting chat notice
   * per thread - whatever `card` asked for (2026-10-09). The phone's red dot
   * adds them to its to-do number (`fieldBellCount`). Optional: an older
   * server omits them.
   */
  conversations?: number;
  /** Of `conversations`, how many moved today. */
  conversations_today?: number;
  /**
   * Waiting notices that are news - a 项目通知 from the office, an approval,
   * an announcement - whatever `card` asked for (JB153). The phone's red dot
   * adds them too; each goes when its 「确认完成」 is pressed. Optional: an
   * older server omits them.
   */
  notices?: number;
  /** Of `notices`, how many arrived today. */
  notices_today?: number;
  /**
   * JB342 J6 (客户 12-03 事项 20: 「连续收到五至六条未读消息，桌面红色数字却只显示
   * 1」): a phone account's number - each unread chat message until its
   * conversation is opened, plus each other waiting notice. Exactly the
   * `badge` every push carries, so the phone's red dot and the icon's number
   * are one. `null` for office accounts; absent from a server before JB342.
   */
  phone_total?: number | null;
}

export type HealthStatus =
  | "ok"
  | "configured"
  | "degraded"
  | "unhealthy"
  | "not_running"
  | "not_configured";
export type MonitoringMode = "SIMULATED" | "LIVE";

export interface SystemStatus {
  status: HealthStatus;
  checked_at: string;
  server: {
    status: HealthStatus;
    hostname: string;
    process_id: number;
    process_uptime_seconds: number;
  };
  api: {
    status: HealthStatus;
    [key: string]: unknown;
  };
  database: {
    status: HealthStatus;
    latency_ms: number | null;
  };
  storage: {
    status: HealthStatus;
    backend?: string;
    usage_bytes?: number;
    [key: string]: unknown;
  };
  queue: {
    by_state: Record<string, number>;
    oldest_waiting_at: string | null;
    workers: {
      status: HealthStatus;
      total: number;
      online: number;
      stale: number;
      stopped: number;
      last_seen_at: string | null;
    };
  };
  devices: { total: number; online: number; offline: number };
  errors_24h: number;
  failed_jobs_24h: number;
  performance: Record<string, unknown>;
  latest_snapshot_at: string | null;
}

export interface SystemEvent {
  id: string;
  company: string | null;
  company_name: string | null;
  project: string | null;
  project_name: string | null;
  source: string;
  event_type: string;
  severity: "INFO" | "WARNING" | "ERROR" | "CRITICAL";
  message: string;
  payload: Record<string, unknown>;
  actor_id: string | null;
  device_id: string;
  occurred_at: string;
  correlation_id: string;
  resolution_status: "OPEN" | "ACKNOWLEDGED" | "RESOLVED";
  handled_by_name: string | null;
  resolution_note: string;
  resolved_at: string | null;
  created_at: string;
}

export interface IntegrationMonitor {
  key: string;
  name: string;
  mode: MonitoringMode;
  requested_mode?: MonitoringMode;
  status: HealthStatus;
  configured: number;
  enabled: number;
  total_devices: number;
  online_devices: number;
  offline_devices: number;
  successes_24h: number;
  failures_24h: number;
  last_checked_at: string | null;
}

export interface IntegrationInventoryConnection {
  id: string;
  company_id: string;
  company_name: string;
  company_code: string;
  company_type: "CONTRACTOR" | "RECYCLER";
  kind: string;
  name: string;
  mode: MonitoringMode;
  requested_mode?: MonitoringMode;
  status: string;
  is_enabled: boolean;
  is_live_ready: boolean;
  last_success_at: string | null;
  last_error: string;
  total_devices: number;
  online_devices: number;
  offline_devices: number;
}

export interface IntegrationInventoryDevice {
  id: string;
  company_id: string;
  company_name: string;
  company_code: string;
  company_type: "CONTRACTOR" | "RECYCLER";
  integration_id: string | null;
  integration_name: string | null;
  integration_kind: string | null;
  integration_mode: MonitoringMode;
  requested_mode?: MonitoringMode;
  integration_status: string | null;
  device_type: string;
  device_id: string;
  project_name: string | null;
  site_name: string | null;
  scale_name: string | null;
  firmware_version: string;
  reported_status: "ONLINE" | "DEGRADED" | "ERROR" | string;
  is_active: boolean;
  is_online: boolean;
  is_live_ready: boolean;
  last_seen_at: string | null;
}

export interface MonitoringOverview {
  generated_at: string;
  platform: {
    online_contractors: number;
    online_recyclers: number;
    online_projects: number;
    active_projects: number;
    online_users: number;
    active_users_today: number;
    active_companies: number;
  };
  cwe: {
    mode: MonitoringMode;
    status: HealthStatus;
    total_scales: number;
    active_scales: number;
    online_gateways: number;
    offline_gateways: number;
    weighings_today: number;
    anomalies_today: number;
    reweighs_today: number;
    in_progress: number;
    scales: Array<{
      id: string;
      code: string;
      name: string;
      company: string;
      site: string;
      protocol: string;
      is_active: boolean;
      gateway_count: number;
      online: boolean;
      last_seen_at: string | null;
      current_weight_kg: string | number | null;
      current_weight_at_ms: number | null;
    }>;
  };
  cctv: IntegrationMonitor;
  anpr: IntegrationMonitor;
  integration_inventory: {
    connections: IntegrationInventoryConnection[];
    devices: IntegrationInventoryDevice[];
  };
  api_gateway: {
    mode: MonitoringMode;
    status: HealthStatus;
    requests_24h: number;
    failures_24h: number;
    success_rate: number;
    average_latency_ms: number;
    max_latency_ms: number;
  };
  sync: {
    mode: MonitoringMode;
    status: HealthStatus;
    configured: number;
    attempts_24h: number;
    sent_24h: number;
    failed_24h: number;
    pending_24h: number;
    success_rate: number;
    integrations: Array<{
      id: string;
      name: string;
      kind: string;
      company: string;
      mode: MonitoringMode;
      status: string;
      last_success_at: string | null;
      last_error: string;
    }>;
  };
  exceptions: {
    open: number;
    acknowledged: number;
    resolved: number;
    last_24h: number;
  };
  runtime: {
    uptime_seconds: number;
    exceptions_24h: number;
    average_response_ms: number;
    api_success_rate: number;
    sync_success_rate: number;
    worker_status: {
      status: HealthStatus;
      total: number;
      online: number;
      stale: number;
      stopped: number;
      last_seen_at: string | null;
    };
  };
  services: Array<{
    key: string;
    name: string;
    mode: MonitoringMode;
    status: HealthStatus;
    last_checked_at: string | null;
    failures_24h: number;
  }>;
}

export interface SystemEventResolution {
  id: string;
  event: string;
  status: "ACKNOWLEDGED" | "RESOLVED";
  note: string;
  handled_by: string;
  handled_by_name: string;
  handled_at: string;
  created_at: string;
}

export type DashboardMarkerKind =
  "PROJECT" | "RECYCLER" | "SCALE" | "HEADQUARTERS";

export interface AdminDashboardMarker {
  id: string;
  kind: DashboardMarkerKind;
  latitude: number | string;
  longitude: number | string;
  name: string;
  company_id: string;
  company_name: string;
  company_type: "CONTRACTOR" | "RECYCLER";
  project_id?: string;
  project_name?: string;
  state: string;
  status: string;
  address: string;
  recycler_names?: string[];
  recycler_ids?: string[];
  today_orders?: number;
  today_weight_kg?: number | string;
  scale_code?: string;
}

export interface AdminDashboardTrendPoint {
  month: string;
  value: number | string;
}

export interface AdminDashboardData {
  generated_at: string;
  map: {
    markers: AdminDashboardMarker[];
    states: string[];
    coverage?: Record<
      DashboardMarkerKind,
      { total: number; mapped: number; missing: number }
    >;
    /** JB220 (PO-1 = A): customer sites left off the map until the customer opens 「允许 MSE 查看」. */
    hidden_project_pins?: number;
  };
  platform: {
    companies: number;
    contractors: number;
    recyclers: number;
    projects: number;
    active_companies: number;
    inactive_companies: number;
    users: number;
    online_users: number;
    projects_by_status: Record<string, number>;
  };
  business_today: {
    orders: number;
    completed_orders: number;
    recovered_weight_kg: number | string;
    settlement_amount: number | string;
    service_commission: number | string;
  };
  subscriptions: {
    active: number;
    expiring_soon: number;
    expired: number;
    paused: number;
    not_started: number;
    renewed_today: number;
    monthly_revenue: number | string;
  };
  commission: {
    business_weight_kg: number | string;
    settlement_amount: number | string;
    receivable: number | string;
    received: number | string;
    outstanding: number | string;
  };
  pending: {
    company_reviews: number;
    contractor_reviews: number;
    recycler_reviews: number;
    payments: number;
    system_exceptions: number;
    customer_service: number;
    support_tickets: number;
  };
  weighing: {
    online_scales: number;
    offline_scales: number;
    today_sessions: number;
    today_anomalies: number;
    today_reweighs: number;
    service_status: HealthStatus;
  };
  system: SystemStatus;
  notifications: NotificationRow[];
  trends: {
    companies: AdminDashboardTrendPoint[];
    contractors: AdminDashboardTrendPoint[];
    recyclers: AdminDashboardTrendPoint[];
    orders: AdminDashboardTrendPoint[];
    weight_kg: AdminDashboardTrendPoint[];
    saas_revenue: AdminDashboardTrendPoint[];
    commission_revenue: AdminDashboardTrendPoint[];
  };
}

/** A recurring background job the platform runs for itself. */
export interface ScheduledJob {
  id: string;
  company: string | null;
  code: string;
  name: string;
  kind: string;
  handler: string;
  payload: Record<string, unknown>;
  interval_minutes: number | null;
  next_run_at: string;
  is_active: boolean;
  max_attempts: number;
  retry_delay_seconds: number;
  last_run_at: string | null;
  last_run_state: string;
  created_at: string;
  updated_at: string;
}

/** One execution of a job, including its retry state and error. */
export interface JobRun {
  id: string;
  job: string | null;
  job_code: string | null;
  company: string | null;
  company_name: string | null;
  handler: string;
  state: "QUEUED" | "RUNNING" | "RETRY_WAIT" | "SUCCEEDED" | "FAILED" | "CANCELLED";
  attempt: number;
  max_attempts: number;
  scheduled_for: string;
  available_at: string;
  started_at: string | null;
  completed_at: string | null;
  worker_id: string;
  result: Record<string, unknown>;
  error: string;
  correlation_id: string;
}

/** Background worker health, as the monitoring page shows it. */
export interface WorkerStatusSummary {
  total: number;
  active: number;
  stale: number;
}

/** What the create form sends. `handler` must be one of getJobHandlers(). */
export interface ScheduledJobPayload {
  code: string;
  name: string;
  kind: string;
  handler: string;
  interval_minutes: number | null;
  next_run_at: string;
  is_active: boolean;
}

/** 运营统计 (JB385, 客户 12-09 事项 2); the rules are the server's (platform_ops/operating_stats.py). */
export type BusinessLineKey = "CONSTRUCTION" | "PROPERTY" | "";

export interface OperatingStatsRow {
  id: string;
  code: string;
  name: string;
  business_line: BusinessLineKey;
  status: string;
  trial_state: "TRIAL" | "TRIAL_ENDED" | "PAID" | "STOPPED";
  /** Opened from a self sign-up (注册申请). */
  signed_up: boolean;
  opened_on: string | null;
  /** 最后使用时间: sign-in, phone or saved record, whichever is latest. */
  last_used_at: string | null;
  last_desktop_at: string | null;
  last_phone_at: string | null;
  /** Used within the last `active_days` days. */
  active: boolean;
  /** Phone accounts used within the last `active_days` days. */
  phone_users: number;
  trial_started_on: string | null;
  trial_ends_on: string | null;
  paid: boolean;
}

export interface OperatingStats {
  generated_at: string;
  active_days: number;
  totals: {
    customers: number;
    by_business_line: Record<BusinessLineKey, number>;
    active: number;
    phone_users: number;
    on_trial: number;
    paid: number;
    unpaid: number;
  };
  companies: OperatingStatsRow[];
}
