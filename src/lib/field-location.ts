/**
 * Asking a phone where it is, and knowing what to say when it will not tell you.
 *
 * A website cannot switch a phone's GPS on and cannot grant itself permission.
 * No browser allows it, on any platform, and nothing here pretends otherwise.
 * What it can do is the part that was missing: ask at a moment the person
 * understands, and when the answer is no, say where the switch actually is.
 *
 * The user reported the consequence (2026-09-05): the field app asked for
 * location the instant it opened, most people's first reaction to an
 * unexplained system prompt is Don't Allow, and after that the app only ever
 * said "location unavailable" - so workers left the site app to hunt through
 * Settings on their own.
 *
 * Two things make this harder than it looks.
 *
 * The Permissions API cannot be relied on. Safari does not answer
 * `permissions.query({ name: "geolocation" })` at all - it throws - so on the
 * platform where this matters most there is no way to ask whether permission
 * was already refused without triggering the request itself.
 *
 * And on iOS a page-level refusal and a system-level one are indistinguishable.
 * If Location Services is off, or the browser is not allowed to use it, the
 * request fails with the same `PERMISSION_DENIED` and no prompt ever appears -
 * a silent failure that looks exactly like the person having pressed Don't
 * Allow. Nothing in the web platform separates them, so the instructions cover
 * both rather than guessing at one.
 */

import { pushReading, readingFrom } from "@/lib/presence-readings";

export interface LocationFix {
  latitude: string;
  longitude: string;
  accuracy: string;
}

/**
 * No position, accepted: GPS gave none by the time the record was saved
 * (Lucas 2026-10-23 choice A, offline only; widened by the client 2026-11-09
 * item 6 to every photo record, online too). The record is saved without
 * coordinates and the office sees 「没有定位」. A position found later is
 * never attached to it: the saved or queued record holds its own copy.
 * Only a form that allows it ever receives this.
 */
export interface NoLocation {
  missing: true;
  latitude?: undefined;
  longitude?: undefined;
  accuracy?: undefined;
}

export const NO_LOCATION: NoLocation = { missing: true };

export type LocationValue = LocationFix | NoLocation;

/** Without network, GPS alone (no assistance) can need a minute for a first fix. */
export const OFFLINE_LOCATION_TIMEOUT_MS = 60_000;

/** A real fix, or null: for forms that never accept a missing position. */
export function asFix(value: LocationValue | null): LocationFix | null {
  return value && !("missing" in value) ? value : null;
}

export function isOffline(): boolean {
  return typeof navigator !== "undefined" && navigator.onLine === false;
}

const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://127.0.0.1:8000";

/**
 * Whether the server is out of reach right now.
 *
 * The browser's own flag is not enough: an iPhone with mobile data switched
 * on but no signal still says it is online. So after GPS has failed, one
 * quick look at the server decides. Any answer at all counts as reachable
 * (`no-cors`: the reply is opaque, only its arrival matters).
 */
export async function serverUnreachable(timeoutMs = 4_000): Promise<boolean> {
  if (isOffline()) return true;
  if (typeof fetch === "undefined") return false;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    await fetch(`${API_BASE_URL}/health`, {
      mode: "no-cors",
      cache: "no-store",
      signal: controller.signal,
    });
    return false;
  } catch {
    return true;
  } finally {
    clearTimeout(timer);
  }
}

export type LocationProblem =
  /** Refused: by this person on this page, or by the system, indistinguishably. */
  | "denied"
  /** The device tried and could not get a fix - indoors, no signal. */
  | "unavailable"
  | "timeout"
  /** No geolocation API. An insecure origin, or a browser too old. */
  | "unsupported";

export class LocationRefused extends Error {
  readonly problem: LocationProblem;

  constructor(problem: LocationProblem) {
    super(`location_${problem}`);
    this.name = "LocationRefused";
    this.problem = problem;
  }
}

/** Which set of instructions applies to the phone in the reader's hand. */
export type LocationHelpTarget =
  | "iosSafari"
  | "iosOtherBrowser"
  | "androidChrome"
  | "androidOtherBrowser"
  | "desktop";

function agent(): string {
  return typeof navigator === "undefined" ? "" : navigator.userAgent;
}

export function isIos(): boolean {
  const ua = agent();
  if (/iPad|iPhone|iPod/.test(ua)) return true;
  // An iPad on iPadOS reports itself as a Mac, and the touch points are the
  // only thing that gives it away.
  return (
    /Macintosh/.test(ua) &&
    typeof navigator !== "undefined" &&
    navigator.maxTouchPoints > 1
  );
}

export function isAndroid(): boolean {
  return /Android/.test(agent());
}

/**
 * The instructions that fit this device.
 *
 * On iOS every browser is WebKit underneath, but each one holds its own entry
 * under Location Services, and only Safari has the page menu that can undo a
 * per-site refusal. So the two are told apart.
 */
export function locationHelpTarget(): LocationHelpTarget {
  const ua = agent();
  if (isIos()) {
    const isSafari = !/CriOS|FxiOS|EdgiOS|OPiOS/.test(ua);
    return isSafari ? "iosSafari" : "iosOtherBrowser";
  }
  if (isAndroid()) {
    return /Chrome|CriOS/.test(ua) ? "androidChrome" : "androidOtherBrowser";
  }
  return "desktop";
}

/**
 * Whether permission is already settled, when the browser will say.
 *
 * Returns "unknown" rather than guessing. Safari throws on this query, and a
 * wrong guess here is worse than none: it would either skip the explanation
 * for somebody who needs it, or show instructions to somebody who already
 * granted permission and is simply indoors.
 */
export async function knownPermissionState(): Promise<
  "granted" | "denied" | "prompt" | "unknown"
> {
  if (typeof navigator === "undefined" || !navigator.permissions?.query) {
    return "unknown";
  }
  try {
    const status = await navigator.permissions.query({
      name: "geolocation" as PermissionName,
    });
    return status.state;
  } catch {
    return "unknown";
  }
}

/**
 * One position fix, or a `LocationRefused` saying which kind of no it was.
 *
 * The numbers are rounded to what the server stores - seven decimal places for
 * a coordinate, two for the accuracy - because a raw reading carries more
 * decimals than the column holds and is rejected as a validation error, which
 * reaches the worker as a sentence about a field they cannot see.
 */
export function requestLocation(
  options: PositionOptions = {
    enableHighAccuracy: true,
    timeout: 15_000,
    maximumAge: 0,
  },
): Promise<LocationFix> {
  if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
    return Promise.reject(new LocationRefused("unsupported"));
  }
  return new Promise((resolve, reject) => {
    // The browser's own `timeout` only starts once permission is settled, and
    // some phones (iOS Safari with the prompt dismissed, or Location Services
    // in a bad state) then never call back at all. The form sat on 「定位中」
    // for good, and a required position kept 提交 locked with no 【重试】 to
    // press. Past this the request counts as timed out; an answer that comes
    // later is ignored, and 【重试】 asks again.
    const ownLimit = Number.isFinite(options.timeout) ? Number(options.timeout) : LOCATION_TIMEOUT_MS;
    const watchdog = setTimeout(
      () => reject(new LocationRefused("timeout")),
      ownLimit + LOCATION_GRACE_MS,
    );
    navigator.geolocation.getCurrentPosition(
      (position) => {
        clearTimeout(watchdog);
        // JB376 (客户 12-07 事项 4 / 29): a form's fix is a reading like any
        // other - the phone app sends it with the tracker's, to be judged.
        pushReading(readingFrom(position.coords, position.timestamp));
        resolve({
          latitude: position.coords.latitude.toFixed(7),
          longitude: position.coords.longitude.toFixed(7),
          accuracy: position.coords.accuracy.toFixed(2),
        });
      },
      (error) => {
        clearTimeout(watchdog);
        if (error.code === error.PERMISSION_DENIED) {
          reject(new LocationRefused("denied"));
        } else if (error.code === error.TIMEOUT) {
          reject(new LocationRefused("timeout"));
        } else {
          reject(new LocationRefused("unavailable"));
        }
      },
      options,
    );
  });
}

/** The fix's own time limit when the caller gives none. */
const LOCATION_TIMEOUT_MS = 15_000;

/**
 * Time on top of the fix's own limit for the person to answer the browser's
 * permission prompt, before a request that never answered counts as timed out.
 */
export const LOCATION_GRACE_MS = 45_000;

export function problemOf(error: unknown): LocationProblem {
  return error instanceof LocationRefused ? error.problem : "unavailable";
}
