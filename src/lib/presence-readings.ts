/**
 * Every position reading the phone takes, on its way to the server (JB376).
 *
 * 客户 12-07 事项 29: 「采用 W3C Geolocation API 的 watchPosition() 持续定位机制…结合
 * coords.accuracy…只有连续3次有效定位的误差范围完全处于围栏内或围栏外，才确认进场或
 * 离场」. The server judges every reading (`presence.apply_readings`), so none
 * may be dropped on the phone: the tracker's `watchPosition` and every form
 * that takes a fix (材料进场 and the rest - 事项 4: 「ah ong 今天多次使用手机提交材料
 * 进场记录，系统却没有自动生成进场记录」) put their readings here, and the
 * tracker sends what is waiting every few seconds, oldest first.
 *
 * The tracker also leaves the server's last answer here, for the status line
 * (「在工地内（已进场 07:12）」…).
 */

import type { PresenceAnswer } from "@/services/field-staff-gps.service";

export interface PresenceReading {
  latitude: string;
  longitude: string;
  /** `coords.accuracy`, metres; without it the reading decides nothing. */
  accuracy: string | null;
  recorded_at: string;
  client_event_id: string;
}

/** The most readings kept while the network is down (the server takes 300 a report). */
export const MAX_WAITING = 300;
/** A reading older than this when sent is stale for the server: not kept. */
export const KEEP_FOR_MS = 2 * 60_000;

let waiting: PresenceReading[] = [];
let sequence = 0;
/** The newest reading taken, sent or not (JB434). */
let latest: PresenceReading | null = null;
const arrivals = new Set<() => void>();

/** One reading from a fix, rounded to what the server stores. */
export function readingFrom(
  coords: { latitude: number; longitude: number; accuracy?: number | null },
  timestamp: number,
): PresenceReading {
  const accuracy = coords.accuracy;
  // A fix without a usable time (some browsers, the tests' fake) is "now",
  // never a RangeError that loses the position itself.
  const at = Number.isFinite(timestamp) ? timestamp : Date.now();
  sequence += 1;
  return {
    latitude: coords.latitude.toFixed(7),
    longitude: coords.longitude.toFixed(7),
    accuracy: typeof accuracy === "number" && Number.isFinite(accuracy) ? accuracy.toFixed(2) : null,
    recorded_at: new Date(at).toISOString(),
    client_event_id: `r-${at}-${sequence}`,
  };
}

/** Queue a reading; the same moment twice (two callers, one fix) is kept once. */
export function pushReading(reading: PresenceReading): void {
  if (waiting.some((other) => other.recorded_at === reading.recorded_at && other.latitude === reading.latitude)) {
    return;
  }
  waiting = [...waiting, reading].slice(-MAX_WAITING);
  if (!latest || reading.recorded_at >= latest.recorded_at) latest = reading;
  for (const listener of arrivals) listener();
}

/** A form takes a reading this young and this sure as "where I am now" (JB434). */
export const USABLE_FOR_MS = 30_000;
export const USABLE_ACCURACY_M = 100;

/**
 * The tracker's newest reading when it is still where the phone is now, or
 * null (JB434, 客户 12-17 图 4: 「Getting a location took too long」 on a form
 * while the app behind it had a position). It keeps its own time and accuracy;
 * an older or vaguer one is never handed out.
 */
export function usableReading(now = Date.now()): PresenceReading | null {
  if (!latest || latest.accuracy === null) return null;
  if (now - Date.parse(latest.recorded_at) > USABLE_FOR_MS) return null;
  return Number(latest.accuracy) <= USABLE_ACCURACY_M ? latest : null;
}

/** Whether this visit ever had a fix: the permission prompt is long answered. */
export function everLocated(): boolean {
  return latest !== null;
}

/** Everything waiting, oldest first, and the queue emptied. */
export function takeReadings(now = Date.now()): PresenceReading[] {
  const taken = waiting
    .filter((reading) => now - Date.parse(reading.recorded_at) <= KEEP_FOR_MS)
    .sort((a, b) => Date.parse(a.recorded_at) - Date.parse(b.recorded_at));
  waiting = [];
  return taken;
}

/** A send that failed: the readings wait again, unless they are too old by now. */
export function putBack(readings: PresenceReading[], now = Date.now()): void {
  const fresh = readings.filter((reading) => now - Date.parse(reading.recorded_at) <= KEEP_FOR_MS);
  waiting = [...fresh, ...waiting].slice(-MAX_WAITING);
}

export function waitingCount(): number {
  return waiting.length;
}

/** Be told when a reading arrives; returns the function that stops it. */
export function onReading(listener: () => void): () => void {
  arrivals.add(listener);
  return () => arrivals.delete(listener);
}

// -- the server's last answer, for the status line --------------------------

export interface PresenceStatus {
  answer: PresenceAnswer | null;
  /** The last send failed: what the reader is told, already worded. */
  error: string;
}

let status: PresenceStatus = { answer: null, error: "" };
const watchers = new Set<() => void>();

export function presenceStatus(): PresenceStatus {
  return status;
}

export function setPresenceStatus(next: Partial<PresenceStatus>): void {
  status = { ...status, ...next };
  for (const watcher of watchers) watcher();
}

export function watchPresenceStatus(watcher: () => void): () => void {
  watchers.add(watcher);
  return () => watchers.delete(watcher);
}

/** For tests: start empty. */
export function resetPresenceReadings(): void {
  waiting = [];
  sequence = 0;
  latest = null;
  status = { answer: null, error: "" };
}
