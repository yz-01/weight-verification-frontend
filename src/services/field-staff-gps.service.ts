import type { ListQuery, Paginated } from "@/interfaces/api";
import type { PresenceReading } from "@/lib/presence-readings";
import type {
  FieldStaffPosition,
  OnSitePositions,
  WorkforcePresence,
} from "@/interfaces/site-operations";
import { api } from "@/services/api-client";

export function getFieldStaffLivePositions(
  query: ListQuery = {},
): Promise<Paginated<FieldStaffPosition>> {
  return api.list<FieldStaffPosition>(
    "/api/field-staff-positions/get_live_positions/",
    query,
  );
}

export function getFieldStaffRouteHistory(
  projectId: string,
  query: ListQuery = {},
): Promise<Paginated<FieldStaffPosition>> {
  return api.list<FieldStaffPosition>(
    "/api/field-staff-positions/get_route_history/",
    { ...query, project: projectId },
  );
}

export function recordFieldStaffPosition(payload: {
  project: string;
  latitude: string;
  longitude: string;
  accuracy_m?: string;
  original_occurred_at: string;
  client_event_id: string;
}): Promise<FieldStaffPosition> {
  return api.post<FieldStaffPosition>(
    "/api/field-staff-positions/record_position/",
    payload,
  );
}

/**
 * What one automatic report decided (L8): `presence` is set only when this
 * report itself recorded 进场 or 离开.
 */
export interface AutoPositionResult {
  matched: boolean;
  position: FieldStaffPosition | null;
  presence?: {
    event: "CLOCK_IN" | "CLOCK_OUT";
    occurred_at: string;
    project_name: string;
  } | null;
}

export function recordAutomaticFieldStaffPosition(payload: {
  latitude: string;
  longitude: string;
  accuracy_m?: string;
  original_occurred_at: string;
  client_event_id: string;
}): Promise<AutoPositionResult> {
  return api.post<AutoPositionResult>(
    "/api/field-staff-positions/record_auto_position/",
    payload,
    { silent: true },
  );
}

/**
 * What the server made of the phone's readings (JB376, 客户 12-07 事项 29): where
 * the person stands on the project they are in (or the nearest fenced one),
 * the run of readings it is counting, and why the last reading decided
 * nothing, if it did not. `confirmed_entry_id` / `confirmed_exit_id` name a
 * 进场 / 离开 these readings confirmed. The keys of `AutoPositionResult` stay
 * for older builds.
 */
export interface PresenceAnswer extends AutoPositionResult {
  state: "inside" | "outside";
  project_id: string | null;
  project_name: string;
  since: string | null;
  confirmed_entry_id: string | null;
  confirmed_exit_id: string | null;
  streak: { kind: "inside" | "outside" | null; count: number };
  needed: number;
  accuracy_cap_m: number;
  last_result: "inside" | "outside" | "uncertain" | "invalid" | null;
  last_problem: "no_accuracy" | "inaccurate" | "stale" | "clock" | null;
  last_accuracy_m: string | null;
  judged: number;
}

/** Every reading since the last report, judged by the server (JB376). */
export function sendPresenceReadings(readings: PresenceReading[]): Promise<PresenceAnswer> {
  return api.post<PresenceAnswer>(
    "/api/field-staff-positions/record_auto_position/",
    { readings },
    { silent: true },
  );
}

export function getFieldStaffLastPositions(
  query: ListQuery = {},
): Promise<Paginated<FieldStaffPosition>> {
  return api.list<FieldStaffPosition>(
    "/api/field-staff-positions/get_last_positions/",
    query,
  );
}

export function stopFieldStaffLocationSharing(payload: {
  project: string;
  client_event_id: string;
}): Promise<FieldStaffPosition | null> {
  return api.post<FieldStaffPosition | null>(
    "/api/field-staff-positions/stop_sharing/",
    payload,
  );
}

/**
 * On-site headcount and its breakdown (requirement 15.2.3).
 *
 * Presence here is the geofence verdict, not a gate scan: the requirement is
 * explicit that a worker counts as on site once inside the project fence.
 */
export function getWorkforcePresence(params: {
  project?: string;
  department?: string;
  trade?: string;
}): Promise<WorkforcePresence> {
  return api.get<WorkforcePresence>(
    "/api/field-staff-positions/get_workforce_presence/",
    params,
  );
}

/** A phone account not on site, and why (JB434). */
export interface PhoneSignal {
  user_id: string;
  full_name: string;
  project_id: string;
  project_name: string;
  state: "never" | "silent" | "vague" | "confirming" | "outside";
  last_reading_at: string | null;
  accuracy_m: string | null;
}

export function getPhoneSignals(project?: string): Promise<{ results: PhoneSignal[] }> {
  return api.get<{ results: PhoneSignal[] }>(
    "/api/field-staff-positions/get_phone_signals/",
    project ? { project } : {},
  );
}

/**
 * Everybody on site now, at their newest point inside the fence. Drawn on the
 * office's 人员进场, 人员实时位置 and head-office maps.
 */
export function getOnSitePositions(project?: string): Promise<OnSitePositions> {
  return api.get<OnSitePositions>(
    "/api/field-staff-positions/get_on_site_positions/",
    project ? { project } : {},
  );
}
