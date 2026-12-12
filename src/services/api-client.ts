/**
 * The typed API client.
 *
 * Responsibilities, all of them here so no caller has to repeat them:
 *   - attach the bearer token
 *   - unwrap the response envelope
 *   - throw a typed `ApiError` on failure, never return one
 *   - refresh a expired access token once and replay the request
 *   - surface failures as a toast, since the design system forbids components
 *     from toasting themselves
 */

import { toast } from "sonner";

import {
  ApiError,
  type ApiEnvelope,
  type FieldError,
  type ListQuery,
  type Paginated,
} from "@/interfaces/api";
import {
  FIELD_EXPLAINED_SIGN_OUTS,
  DESKTOP_EXPLAINED_SIGN_OUTS,
  clearTokens,
  rememberFieldSignOutReason,
  rememberSignOutReason,
  getAccessToken,
  getRefreshToken,
  getSessionPortal,
  isDriverSessionContext,
  isFieldSessionContext,
  setTokens,
} from "@/lib/auth-token";
import { APP_VERSION } from "@/lib/app-version";
import {
  COMPANY_SETTINGS_PASS_HEADER,
  COMPANY_SETTINGS_PIN_REQUIRED,
  companySettingsPass,
  renewCompanySettingsPass,
} from "@/lib/company-settings-pass";
import { portalLoginPath } from "@/lib/portal";
import { MATERIAL_REQUEST_FIELD_CODES } from "@/lib/material-request-errors";
import { t } from "@/lib/i18n-runtime";
import { getActiveProjectId } from "@/lib/project-context";
import { attachOriginalManifest, carriesOriginals, markOriginalsDeclared } from "@/lib/original-photos";
import { gateForRefusal, reportPlatformGate } from "@/lib/platform-gate";
import {
  SIGN_OFF_CANCELLED,
  askSignOff,
  hasSignOffDialog,
  waitForSignOffDialog,
  isSignOffRefusal,
  settleSignOff,
} from "@/lib/sign-off";

const BASE_URL = (
  process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://127.0.0.1:8000"
).replace(/\/$/, "");

/** Endpoints that must not trigger a refresh-and-retry loop. */
/**
 * Endpoints that exchange a credential for a session.
 *
 * A 401 from one of these means the credential was wrong, not that a session
 * expired - there was no session. Treating them alike signs the visitor out
 * of a session they never had and sends them to whichever login the browser
 * last remembered, which for a first-time visitor is none of the three: a
 * person typing a password one character wrong on the admin entrance was
 * being thrown to the portal chooser with "your session has expired".
 */
const AUTH_ENDPOINTS = [
  "/api/auth/login/",
  "/api/auth/refresh_token/",
  "/api/field-access/field_login/",
  "/api/field-access/activate/",
  "/api/field-access/pwa_bootstrap/",
];

const isCredentialExchange = (path: string) =>
  AUTH_ENDPOINTS.some((endpoint) => path.startsWith(endpoint));

type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

interface RequestOptions {
  method?: Method;
  body?: unknown;
  query?: ListQuery;
  /** Suppress the automatic error toast when the caller renders its own. */
  silent?: boolean;
  /** Skip a previous bearer session for public credential exchanges. */
  auth?: boolean;
  signal?: AbortSignal;
  /**
   * The six-digit sign-off PIN (I29), sent as `X-Sign-Off-PIN`. Usually left
   * out: a refusal asking for it opens the shared dialog and the request is
   * sent again with what was typed (`lib/sign-off`).
   */
  signOffPin?: string;
  /** Leave a sign-off refusal to the caller instead of the dialog. */
  noSignOffPrompt?: boolean;
  /** What a file is fetched for (JB27): set by `withFileFetch`, not by hand. */
  fileHeaders?: Record<string, string>;
  /**
   * JB220 (客户 11-18): the customer whose record an MSE screen is opening,
   * sent as `X-MSE-Company`. The server reads it only on the few calls an MSE
   * screen makes into a customer's records (the weighing ticket's photos and
   * PDF), and only while that customer has opened 「允许 MSE 查看」; everywhere
   * else, and for every customer login, it is ignored.
   */
  platformCompany?: string;
  /** JB239: a 公司设置 pass already renewed once for this request. */
  companySettingsRenewed?: boolean;
  /**
   * JB395: the project a request kept to be sent again was sent with
   * (`X-MSE-Project`), instead of the one chosen now; `""` sends none.
   */
  project?: string;
}

function buildUrl(path: string, query?: ListQuery): string {
  const url = new URL(`${BASE_URL}${path}`);
  if (query) {
    for (const [key, value] of Object.entries(query)) {
      if (value === undefined || value === null || value === "") continue;
      url.searchParams.set(key, String(value));
    }
  }
  return url.toString();
}

/**
 * Refresh state, shared across concurrent requests.
 *
 * A table page fires several requests at once. When the access token expires,
 * all of them get a 401 together. Without a single shared refresh, each would
 * rotate the refresh token independently and every rotation after the first
 * would hit an already-blacklisted token and sign the user out mid-session.
 */
let refreshInFlight: Promise<boolean> | null = null;

/** Why the last renewal was refused, for the sign-in screen it ends on. */
let lastRefusalCode = "";

/**
 * How long renewing the session may take before it counts as no answer.
 *
 * The access token lasts 30 minutes, so a delivery typed in over a longer
 * stretch is sent, refused with 401, and renewed first. On a weak site signal
 * that renewal could hang with nothing to end it, and 提交 spun for good.
 */
export const REFRESH_TIMEOUT_MS = 30_000;

async function refreshAccessToken(): Promise<boolean> {
  const refresh = getRefreshToken();
  if (!refresh) return false;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REFRESH_TIMEOUT_MS);
  try {
    const response = await fetch(buildUrl("/api/auth/refresh_token/"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refresh }),
      signal: controller.signal,
    });

    if (!response.ok) {
      // Another tab or window of this browser renewed with the same refresh
      // token a moment earlier: the server refused ours because it was just
      // rotated, and the new pair is already stored. That is a renewal.
      const stored = getRefreshToken();
      if (stored && stored !== refresh) return true;
      // Only the server saying no is a refusal. A 429 or a 5xx on waking the
      // phone (a deploy, a busy minute) is no answer: the session is kept and
      // asked about again later (Lucas 2026-10-22: signed out after a while).
      if (response.status === 401 || response.status === 403) {
        lastRefusalCode = await response
          .json()
          .then((body: { code?: unknown }) => (typeof body?.code === "string" ? body.code : ""))
          .catch(() => "");
        return false;
      }
      throw new Error("refresh_no_answer");
    }

    const envelope = (await response.json()) as ApiEnvelope<{
      access: string;
      refresh: string;
    }>;
    if (!envelope.success) return false;

    setTokens(envelope.data);
    return true;
  } catch {
    // No answer, or cut off at the limit. Not a refusal - the session may be
    // fine - so `request` reports it as no answer, and a queued record waits
    // for a better signal instead of being refused.
    throw new Error("refresh_no_answer");
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Renew the session once for everybody who needs it.
 *
 * `usedAccess` is the access token the refused request carried. When the
 * stored one is already different, somebody renewed in the meantime (another
 * request here, or another tab), and the request is simply sent again: a
 * second renewal would present a refresh token that was just rotated. Across
 * tabs the renewal itself runs under a Web Lock where the browser has one.
 */
function ensureRefresh(usedAccess?: string | null): Promise<boolean> {
  if (refreshInFlight === null) {
    refreshInFlight = renewUnderLock(usedAccess).finally(() => {
      refreshInFlight = null;
    });
  }
  return refreshInFlight;
}

function renewUnderLock(usedAccess?: string | null): Promise<boolean> {
  const renew = () => {
    const current = getAccessToken();
    if (usedAccess !== undefined && current && current !== usedAccess) {
      return Promise.resolve(true);
    }
    return refreshAccessToken();
  };
  const locks =
    typeof navigator === "undefined"
      ? undefined
      : (navigator as Navigator & { locks?: LockManager }).locks;
  if (locks?.request) {
    return locks.request("mse-session-refresh", renew) as unknown as Promise<boolean>;
  }
  return renew();
}

function endSession(): void {
  const portal = getSessionPortal();
  const reason = lastRefusalCode;
  lastRefusalCode = "";
  clearTokens();
  const loginPath = isFieldSessionContext()
    ? "/trace/field-login"
    : isDriverSessionContext()
      ? "/scrap/login"
      : portalLoginPath(portal);
  if (typeof window !== "undefined" && window.location.pathname !== loginPath) {
    // The office's new link, 停用 or 删除 (JB154) is said as such on the phone.
    const officeReason =
      isFieldSessionContext() && FIELD_EXPLAINED_SIGN_OUTS.includes(reason)
        ? resolveMessage(reason, "")
        : "";
    if (officeReason) rememberFieldSignOutReason(officeReason, reason);
    // JB56: signed in on another computer - said here and on the sign-in page;
    // JB265: 顾问项目授权 saved - 「你的项目权限已更新，请重新登录。」.
    const replacedReason = DESKTOP_EXPLAINED_SIGN_OUTS.includes(reason) ? resolveMessage(reason, "") : "";
    if (replacedReason) rememberSignOutReason(replacedReason);
    toast.error(officeReason || replacedReason || t("auth.sessionExpired"));
    window.location.href = loginPath;
  }
}

/**
 * 系统维护 (503 `platform_maintenance`) or an outdated build (426
 * `client_update_required`), JB211: put up the one full-screen notice and say
 * so (`true`). The session is kept - this is never `endSession`.
 *
 * A sign-in refused for maintenance is the exception: the sign-in form says it
 * in place, under the page's own maintenance notice, so the form stays open
 * for MSE staff, who are never kept out.
 */
/** JB245: the server's 「你已经被移出这个项目」. */
export const PROJECT_LEFT = "project_left";
/** The window event a refusal with ``PROJECT_LEFT`` sends: whoever keeps a
 * project list (the phone's 负责项目, its pickers) reads it again. */
export const PROJECT_LEFT_EVENT = "mse:project-left";

function announceProjectLeft(code: string): void {
  if (code === PROJECT_LEFT && typeof window !== "undefined") {
    window.dispatchEvent(new Event(PROJECT_LEFT_EVENT));
  }
}

function announcePlatformGate(status: number, code: string, path: string): boolean {
  const gate = gateForRefusal(status, code);
  if (gate === null) return false;
  if (gate === "maintenance" && isCredentialExchange(path)) return true;
  reportPlatformGate(gate);
  return true;
}

/**
 * How long an upload may run before it counts as failed (A9).
 *
 * A file upload on a weak site signal could hang with no answer at all, and
 * the record sat on 「等待上传」 with nothing to say why. Two minutes is ample
 * for a few compressed photos on a poor 4G link; past that the request is
 * given up, reported as `timeout`, and the offline queue tries it again.
 * Only uploads (a FormData body) are timed: a plain read has its own retries
 * and no photo to push.
 *
 * That is the floor. A bigger body gets longer (P-phonefix): a 20 MB PDF on
 * a weak site link takes far more than two minutes, and cutting it off every
 * time meant it never arrived. See `uploadTimeoutMs`.
 */
export const UPLOAD_TIMEOUT_MS = 120_000;

/** The slowest link an upload is still given time for: ~0.5 Mbit/s. */
export const UPLOAD_SLOWEST_BYTES_PER_SECOND = 64 * 1024;

/** What the two minutes already cover: a few compressed photos. */
export const UPLOAD_BYTES_IN_FLOOR = 5 * 1024 * 1024;

/** No upload waits longer than this, however big. */
export const UPLOAD_TIMEOUT_MAX_MS = 30 * 60_000;

/** The bytes a multipart body will push: its files plus its text fields. */
export function formDataBytes(body: FormData): number {
  let bytes = 0;
  body.forEach((value) => {
    bytes += typeof value === "string" ? value.length : value.size;
  });
  return bytes;
}

/**
 * How long an upload of ``bytes`` may run: two minutes, plus the time what
 * is over ``UPLOAD_BYTES_IN_FLOOR`` needs at ``UPLOAD_SLOWEST_BYTES_PER_SECOND``,
 * never over ``UPLOAD_TIMEOUT_MAX_MS``. A few photos stay at two minutes.
 */
export function uploadTimeoutMs(bytes: number): number {
  const over = Math.max(bytes - UPLOAD_BYTES_IN_FLOOR, 0);
  const extra = Math.ceil((over / UPLOAD_SLOWEST_BYTES_PER_SECOND) * 1000);
  return Math.min(UPLOAD_TIMEOUT_MS + extra, UPLOAD_TIMEOUT_MAX_MS);
}

/** The reason an upload was cut off, told apart from a caller's own abort. */
class UploadTimeout extends Error {
  constructor() {
    super("upload_timeout");
    this.name = "UploadTimeout";
  }
}

async function fetchWithUploadTimeout(
  url: string,
  init: RequestInit,
  callerSignal: AbortSignal | undefined,
): Promise<Response> {
  const controller = new AbortController();
  const forward = () => controller.abort(callerSignal?.reason);
  if (callerSignal?.aborted) forward();
  else callerSignal?.addEventListener("abort", forward, { once: true });
  const limit = init.body instanceof FormData ? uploadTimeoutMs(formDataBytes(init.body)) : UPLOAD_TIMEOUT_MS;
  const timer = setTimeout(() => controller.abort(new UploadTimeout()), limit);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (error) {
    if (controller.signal.reason instanceof UploadTimeout) throw controller.signal.reason;
    throw error;
  } finally {
    clearTimeout(timer);
    callerSignal?.removeEventListener("abort", forward);
  }
}

/**
 * The phone itself says it has no connection. Then a request with no answer
 * is no news: the screen already says so once, calmly, and records go to the
 * offline queue (Lucas 2026-10-23: offline, the field home was a wall of red
 * 「无法连接服务器」). An outage while the phone is online is still said.
 */
function phoneSaysOffline(): boolean {
  return typeof navigator !== "undefined" && navigator.onLine === false;
}

/** A request that got no answer: offline, unreachable, or an upload cut off. */
function noAnswer(error: unknown): ApiError {
  return error instanceof UploadTimeout
    ? new ApiError(t("errors.uploadTimeout"), 0, {}, "timeout")
    : new ApiError(t("errors.network"), 0);
}

async function send(path: string, options: RequestOptions): Promise<Response> {
  const { method = "GET", body, query, signal, auth = true } = options;
  const headers: Record<string, string> = {};

  if (auth) {
    const token = getAccessToken();
    if (token) headers.Authorization = `Bearer ${token}`;
    const projectId = options.project ?? getActiveProjectId();
    if (projectId) headers["X-MSE-Project"] = projectId;
    if (options.signOffPin) headers["X-Sign-Off-PIN"] = options.signOffPin;
    if (options.fileHeaders) Object.assign(headers, options.fileHeaders);
    if (options.platformCompany) headers["X-MSE-Company"] = options.platformCompany;
    // JB239: while 公司设置 is open, the pass its PIN gave it.
    const settingsPass = companySettingsPass();
    if (settingsPass) headers[COMPANY_SETTINGS_PASS_HEADER] = settingsPass;
  }
  // JB211 (11.2.9 强制更新): which build is asking, on every signed-in call and
  // every sign-in. A public read (a visitor page, a driver link, branding)
  // goes without it, so it stays a plain request with no extra preflight.
  if (auth || isCredentialExchange(path)) headers["X-Client-Version"] = APP_VERSION;

  let payload: BodyInit | undefined;
  const offlineCreatedAt = currentOfflineCreatedAt;
  if (body instanceof FormData) {
    if (offlineCreatedAt && !body.has("offline_created_at")) {
      body.append("offline_created_at", offlineCreatedAt);
    }
    // Let the browser set the multipart boundary. Setting Content-Type here
    // would produce a header with no boundary and the upload would fail.
    payload = body;
  } else if (body !== undefined) {
    headers["Content-Type"] = "application/json";
    const stamped =
      offlineCreatedAt && body !== null && typeof body === "object" && !Array.isArray(body)
        ? { offline_created_at: offlineCreatedAt, ...(body as object) }
        : body;
    payload = JSON.stringify(stamped);
  }

  if (body instanceof FormData) {
    return fetchWithUploadTimeout(buildUrl(path, query), { method, headers, body: payload }, signal);
  }
  return fetch(buildUrl(path, query), { method, headers, body: payload, signal });
}

/**
 * What to say when the answer is not ours: a proxy's HTML page. A body too
 * big for the gateway (413) says what to do instead; a gateway that got no
 * answer from the server (502 / 503 / 504) says to try again later - never
 * the bare 「出了点问题」 (P-phonefix).
 */
export function proxyFailureMessage(status: number): { message: string; code: string } {
  if (status === 413) return { message: t("errors.uploadTooLarge"), code: "upload_too_large" };
  if (status === 502 || status === 503 || status === 504) {
    return { message: t("errors.serverBusy"), code: "server_busy" };
  }
  return { message: t("errors.generic"), code: "" };
}

async function parseEnvelope<T>(response: Response): Promise<ApiEnvelope<T>> {
  try {
    return (await response.json()) as ApiEnvelope<T>;
  } catch {
    // A gateway timeout or a proxy error page: not JSON, but still a failure
    // the caller has to see as one.
    const { message, code } = proxyFailureMessage(response.status);
    return {
      success: false,
      message,
      ...(code ? { code } : {}),
      errors: {},
    };
  }
}

export async function request<T>(
  path: string,
  options: RequestOptions = {},
): Promise<T> {
  // A photo upload declares the originals this phone keeps for its photos
  // (H5 三, WP1). Once, before the first send: a 401 resend reuses the body.
  const declared =
    options.body instanceof FormData && carriesOriginals(options.body)
      ? await attachOriginalManifest(options.body)
      : [];
  // Sent again with the sign-off PIN when the server asks for it (I29).
  const asked: SignOffMemory = {};
  for (let attempt = options; ; ) {
    let response: Response;
    const usedAccess = attempt.auth === false ? undefined : getAccessToken();
    try {
      response = await send(path, attempt);
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") throw error;
      const failure = noAnswer(error);
      if (attempt.signOffPin) settleSignOff();
      if (!attempt.silent && !phoneSaysOffline()) toast.error(failure.message);
      throw failure;
    }

    // One retry, and only for requests that are not themselves part of signing
    // in, or a failed login would try to refresh and bounce the user out.
    if (
      response.status === 401 &&
      attempt.auth !== false &&
      !isCredentialExchange(path)
    ) {
      let refreshed: boolean;
      try {
        refreshed = await ensureRefresh(usedAccess);
        if (refreshed) response = await send(path, attempt);
      } catch (error) {
        // The renewal or the resend got no answer: the same as the first send
        // getting none. Uncaught, it reached the form as a bare error, so a
        // delivery 提交 on a weak signal said 「操作失败」 instead of going into
        // the offline queue.
        if (error instanceof DOMException && error.name === "AbortError") throw error;
        const failure = noAnswer(error);
        if (!attempt.silent && !phoneSaysOffline()) toast.error(failure.message);
        throw failure;
      }
      if (!refreshed) {
        endSession();
        throw new ApiError(t("auth.sessionExpired"), 401);
      }
    }

    const envelope = await parseEnvelope<T>(response);

    if (!response.ok || !envelope.success) {
      const code = envelope.success ? "" : (envelope.code ?? "");
      const values = envelope.success ? undefined : envelope.values;
      const message = resolveMessage(code, envelope.success ? "" : envelope.message, values);
      const errors = envelope.success
        ? {}
        : refusalUnderFields(code, message, translateFieldErrors(envelope.errors));

      // JB211: 系统维护 (503) or an outdated build (426). Not a sign-out - the
      // tokens stay - and not a toast: one full-screen notice says it.
      if (announcePlatformGate(response.status, code, path)) {
        if (attempt.signOffPin) settleSignOff();
        throw new ApiError(message, response.status, {}, code, values);
      }

      // JB239: 公司设置's pass ran out (or the PIN changed) - ask the PIN
      // again through the page's gate, and send the same request once more.
      if (await renewsCompanySettings(response.status, code, attempt)) {
        attempt = { ...attempt, companySettingsRenewed: true };
        continue;
      }

      // The sign-off PIN (I29): ask, and send the same request again.
      const pin = attempt.noSignOffPrompt
        ? undefined
        : await answerSignOff(response.status, code, message, attempt.signOffPin, values, asked);
      if (pin) {
        attempt = { ...attempt, signOffPin: pin };
        continue;
      }
      if (pin === null) throw signOffCancelled(response.status);

      const failure = new ApiError(message, response.status, errors, code, values);
      announceProjectLeft(code);

      // The same exemption as the retry above. It was missing here, so a
      // wrong password skipped the refresh correctly and was then signed out
      // anyway one block later - cleared tokens, "your session has expired",
      // and a hard navigation away from the entrance being typed into.
      if (
        response.status === 401 &&
        attempt.auth !== false &&
        !isCredentialExchange(path)
      ) {
        endSession();
      } else if (!attempt.silent && quietErrors === 0 && !moduleOffRead(attempt.method, code)) {
        toast.error(message);
      }
      throw failure;
    }

    if (attempt.signOffPin) settleSignOff();
    if (declared.length) await markOriginalsDeclared(declared);
    return envelope.data;
  }
}

/**
 * A read refused only because the company does not have the module it belongs
 * to (JB250 `company_module_switched_off`). JB383 (客户 12-07 事项 36: 「目前系统
 * 在没有点击任何操作按钮的情况下，自动弹出…“你们公司没有开通这个模块”…正常浏览
 * 已开通的模块时，不应该出现此提示」): a page reads in the background - a part
 * of a record window, a count - and nobody asked for that module, so it says
 * nothing. A page of the module itself already says so on screen (「这个功能你的
 * 公司没有开通…」), and a button pressed (not a read) still says why.
 */
export function moduleOffRead(method: Method | undefined, code: string): boolean {
  return (method ?? "GET") === "GET" && code === "company_module_switched_off";
}

/**
 * The failure a closed PIN dialog leaves (I29, ID77): the person chose not to
 * go on, so there is nothing to say. It carries no message and no field
 * errors, so every screen that shows `error.message` or places
 * `error.errors` stays quiet without checking the code itself.
 */
function signOffCancelled(status: number): ApiError {
  return new ApiError("", status, {}, SIGN_OFF_CANCELLED);
}

/**
 * JB239: a 公司设置 call refused for want of a fresh PIN. True when the gate
 * got a new pass and the request should go again - once per request.
 */
async function renewsCompanySettings(
  status: number,
  code: string,
  attempt: RequestOptions,
): Promise<boolean> {
  if (status !== 403 || code !== COMPANY_SETTINGS_PIN_REQUIRED) return false;
  if (attempt.companySettingsRenewed || attempt.auth === false) return false;
  return renewCompanySettingsPass();
}

/** What one request's PIN dialog remembers between its retries. */
interface SignOffMemory {
  action?: string;
}

/**
 * A refusal about the sign-off PIN, answered in the shared dialog (I29).
 *
 * The PIN typed, to send the request again with; `null` when the dialog was
 * closed (the operation is not done, and nothing is toasted); `undefined`
 * when this refusal is not the dialog's - the caller handles it as any other.
 */
async function answerSignOff(
  status: number,
  code: string,
  message: string,
  sentPin: string | undefined,
  values: Record<string, string | number> | undefined,
  asked: SignOffMemory,
): Promise<string | null | undefined> {
  if (!isSignOffRefusal(status, code, Boolean(sentPin))) {
    if (sentPin) settleSignOff();
    return undefined;
  }
  // JB320: the first click after a refresh can come back before the dialog
  // is mounted; wait a moment for it rather than leave a bare red line. A
  // screen that never has one (the phone, a test) still ends as a failure.
  if (!hasSignOffDialog() && !(await waitForSignOffDialog())) {
    if (sentPin) settleSignOff();
    return undefined;
  }
  // The operation the first refusal named: a wrong PIN's answer keeps
  // saying what the PIN is for, even if the server left it out.
  const action = typeof values?.action === "string" ? values.action : asked.action;
  if (!asked.action) asked.action = action;
  const lockedUntil = typeof values?.locked_until === "string" ? values.locked_until : undefined;
  const pin = await askSignOff({ code, message, action: asked.action, lockedUntil });
  if (!pin) settleSignOff();
  return pin || null;
}

/**
 * Fetch a file and hand it to the browser.
 *
 * Downloads cannot be a plain link. The API is a separate origin authenticated
 * with a bearer token, so the browser has nothing to send on a navigation —
 * an `<a href>` would arrive unauthenticated. The file is fetched like any
 * other request, then handed over as a blob.
 *
 * On failure the response is JSON, not a file, so it is unwrapped through the
 * same envelope path as everything else and reaches the caller as an
 * `ApiError` worded in the reader's language.
 */
export async function download(
  path: string,
  options: RequestOptions & { fallbackFilename: string; openInNewTab?: boolean },
): Promise<void> {
  // Claimed on entry, before the first await, so a capture belongs to the
  // download its own export started (see `captureDownload`).
  const capture = captureSlot;
  captureSlot = null;
  const response = await fetchFile(path, options);
  if (response.status === 202) {
    // Too big for one download (JB48): the server is making it in the
    // background and will ring the bell. Said once, plainly; the export
    // ends without a file, quietly (an ApiError with no message).
    toast.success(t("fileActions.reportQueued"), { duration: 10_000 });
    throw new ApiError("", 202, {}, REPORT_QUEUED);
  }
  const blob = await response.blob();
  if (capture) {
    capture(
      withFileMeta(
        new File(
          [blob],
          filenameFromDisposition(response.headers.get("Content-Disposition")) ??
            options.fallbackFilename,
          { type: blob.type || "application/octet-stream" },
        ),
        response,
      ),
    );
    return;
  }
  const url = URL.createObjectURL(blob);
  if (options.openInNewTab) {
    window.open(url, "_blank", "noopener,noreferrer");
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
    return;
  }
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download =
    filenameFromDisposition(response.headers.get("Content-Disposition")) ??
    options.fallbackFilename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  // Revoking immediately can cancel the download in some browsers, which is
  // why this waits a tick rather than running on the next line.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** The code of an export the server is making in the background (JB48). */
export const REPORT_QUEUED = "report_queued";

let captureSlot: ((file: File) => void) | null = null;
let captureQueue: Promise<unknown> = Promise.resolve();

/**
 * Run an export and keep its file instead of saving it (PDF 统一操作规则,
 * 2026-10-10): 预览、打印、导出、发送 all work on the one file the export
 * produced, so what is previewed is byte for byte what is printed, saved or
 * sent.
 *
 * Every screen's export already ends in exactly one `download()` carrying the
 * columns, filters and wording only that screen knows. Rather than give forty
 * export functions a second "fetch only" twin, the `download()` that starts
 * while `run` runs hands its file here and saves nothing. Captures run one at
 * a time, so two cannot take each other's file.
 *
 * Rejects when `run` fails (the service has already toasted why) or ends
 * without downloading anything.
 */
export function captureDownload(run: () => Promise<unknown>): Promise<File> {
  const job = captureQueue.then(async () => {
    let captured: File | null = null;
    const mine = (file: File) => {
      captured = file;
    };
    captureSlot = mine;
    try {
      await run();
    } finally {
      if (captureSlot === mine) captureSlot = null;
    }
    if (!captured) throw new Error("export produced no file");
    return captured as File;
  });
  captureQueue = job.catch(() => undefined);
  return job;
}

/**
 * A file the API serves, as a `File` with the name the server gave it - for
 * handing to the phone's share sheet (2026-10 C11, Web Share API).
 */
export async function fetchAsFile(
  path: string,
  options: RequestOptions & { fallbackFilename: string },
): Promise<File> {
  const response = await fetchFile(path, options);
  const blob = await response.blob();
  const name =
    filenameFromDisposition(response.headers.get("Content-Disposition")) ??
    options.fallbackFilename;
  return withFileMeta(new File([blob], name, { type: blob.type || "application/octet-stream" }), response);
}

/**
 * What the server said a fetched file belongs to (JB27): the 「报表导出历史」
 * row that keeps it and the project it is about - written into its
 * print / download / send log row.
 */
export interface FileMeta {
  reportExport?: string;
  project?: string;
}

const fileMetas = new WeakMap<Blob, FileMeta>();

function withFileMeta(file: File, response: Response): File {
  const reportExport = response.headers.get("X-Report-Export-Id") || undefined;
  const project = response.headers.get("X-File-Project") || undefined;
  if (reportExport || project) fileMetas.set(file, { reportExport, project });
  return file;
}

export function fileMeta(file: Blob): FileMeta {
  return fileMetas.get(file) ?? {};
}

/**
 * What the files fetched while `run` runs are for (JB27, 客户 10-26 事项 3):
 *
 * * `{ preview: true }` - only to look at: the server asks no PIN for it and
 *   keeps no 「报表导出历史」 row (「正常查看、预览资料不需要密码」);
 * * `{ grant }` - a print, download or send the person has just signed for
 *   with their PIN: an export signed on its own (a daily report) is not asked
 *   a second time in the same click.
 *
 * Ambient like `captureDownload`, so the forty screens' export functions need
 * no new parameter; only file fetches (`download`, `fetchAsFile`...) carry it.
 */
export type FileFetchPurpose = { preview: true } | { grant: string };

/**
 * The runs in progress, each with its own entry. A run removes only its own
 * entry when it ends, whatever order runs end in, so a preview that finished
 * last can never leave every later fetch marked as a preview (review #1).
 */
const fileFetchRuns: Array<{ purpose: FileFetchPurpose }> = [];

export async function withFileFetch<T>(purpose: FileFetchPurpose | null, run: () => Promise<T>): Promise<T> {
  if (!purpose) return run();
  const mine = { purpose };
  fileFetchRuns.push(mine);
  try {
    return await run();
  } finally {
    const at = fileFetchRuns.indexOf(mine);
    if (at >= 0) fileFetchRuns.splice(at, 1);
  }
}

function fileFetchHeaders(): Record<string, string> | undefined {
  const purpose = fileFetchRuns.at(-1)?.purpose;
  if (!purpose) return undefined;
  return "grant" in purpose ? { "X-File-Action-Grant": purpose.grant } : { "X-File-Action": "preview" };
}

/**
 * A file the API serves, as an object URL the page can show in a frame and
 * print (the MR form's Preview / Print, C06). The caller revokes it.
 */
export async function fetchObjectUrl(path: string, options: RequestOptions = {}): Promise<string> {
  const response = await fetchFile(path, options);
  return URL.createObjectURL(await response.blob());
}

/** Fetch a file with the session's auth, refreshing once, toasting failure. */
async function fetchFile(path: string, options: RequestOptions): Promise<Response> {
  // Sent again with the sign-off PIN when the server asks for it (I29): a
  // daily report's PDF and the list's export are signed.
  const asked: SignOffMemory = {};
  const fileHeaders = options.fileHeaders ?? fileFetchHeaders();
  for (let attempt = fileHeaders ? { ...options, fileHeaders } : options; ; ) {
    let response: Response;
    const usedAccess = attempt.auth === false ? undefined : getAccessToken();
    try {
      response = await send(path, attempt);
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") throw error;
      const failure = noAnswer(error);
      if (attempt.signOffPin) settleSignOff();
      if (!attempt.silent && !phoneSaysOffline()) toast.error(failure.message);
      throw failure;
    }

    if (response.status === 401) {
      const refreshed = await ensureRefresh(usedAccess);
      if (refreshed) {
        response = await send(path, attempt);
      } else {
        endSession();
        throw new ApiError(t("auth.sessionExpired"), 401);
      }
    }

    if (!response.ok) {
      const envelope = await parseEnvelope<never>(response);
      const code = envelope.success ? "" : (envelope.code ?? "");
      const values = envelope.success ? undefined : envelope.values;
      const message = resolveMessage(code, envelope.success ? "" : envelope.message, values);
      // JB211: the same full-screen notice as any other call.
      if (announcePlatformGate(response.status, code, path)) {
        if (attempt.signOffPin) settleSignOff();
        throw new ApiError(message, response.status, {}, code);
      }
      if (await renewsCompanySettings(response.status, code, attempt)) {
        attempt = { ...attempt, companySettingsRenewed: true };
        continue;
      }
      const pin = attempt.noSignOffPrompt
        ? undefined
        : await answerSignOff(response.status, code, message, attempt.signOffPin, values, asked);
      if (pin) {
        attempt = { ...attempt, signOffPin: pin };
        continue;
      }
      if (pin === null) throw signOffCancelled(response.status);
      announceProjectLeft(code);
      if (!attempt.silent) toast.error(message);
      throw new ApiError(message, response.status, {}, code);
    }
    if (attempt.signOffPin) settleSignOff();
    return response;
  }
}

/**
 * Read the server's filename out of `Content-Disposition`.
 *
 * Prefers `filename*`, which is the RFC 5987 form and the only one that
 * survives a Chinese or Malay report title intact.
 */
function filenameFromDisposition(header: string | null): string | undefined {
  if (!header) return undefined;

  const encoded = /filename\*=UTF-8''([^;]+)/i.exec(header);
  if (encoded) {
    try {
      return decodeURIComponent(encoded[1]);
    } catch {
      // A malformed header is not worth failing a download over.
    }
  }

  const plain = /filename="([^"]+)"/i.exec(header);
  return plain?.[1];
}

/**
 * Word a failure in the reader's language.
 *
 * The backend names the failure with a code; the catalogue words it. A code
 * with no translation falls back to the server's English, which is wrong but
 * readable, and better than showing a raw identifier. That gap is what the
 * backend's error-code test exists to prevent.
 */
/** The server's generic refusal sentence (`core.viewsets.validation_error`). */
const GENERIC_VALIDATION_SENTENCE = "Validation failed.";

function resolveMessage(
  code: string,
  serverMessage: string,
  values?: Record<string, string | number>,
): string {
  if (code) {
    const key = `errors.api.${code}`;
    try {
      const translated = t(key, withPresence(values));
      if (translated !== key) return translated;
    } catch {
      // A catalogue entry that expects a value it was not given. Falling
      // through to the server's own sentence keeps the reason on screen
      // instead of printing the key path at the reader.
    }
  }
  // A refusal the server sent without a code still says 「Validation
  // failed.」 in English and names nothing (客户 11-05 事项 1, 图 2): it reads
  // as the coded one does.
  if (serverMessage === GENERIC_VALIDATION_SENTENCE) {
    return t("errors.api.validation_failed");
  }
  return serverMessage || t("errors.generic");
}

/**
 * The values, plus `<name>_given: "yes" | "no"` for each, so a catalogue
 * sentence can leave out a part the server sent empty - 「（PRJ-0003 ·
 * PUTRA_MAS）」 only when there is a project to name (JB344):
 * `{project_given, select, yes {（{project}）} other {}}`.
 */
function withPresence(
  values?: Record<string, unknown>,
): Record<string, string | number> | undefined {
  if (!values) return undefined;
  const result: Record<string, string | number> = {};
  for (const [name, value] of Object.entries(values)) {
    if (typeof value === "string" || typeof value === "number") result[name] = value;
    result[`${name}_given`] =
      value === null || value === undefined || value === "" || value === false ? "no" : "yes";
  }
  return result;
}

/**
 * Refusals whose field errors take the translated refusal itself (JB344,
 * 客户 12-03 事项 22, 图 28): the server's field entry is its English
 * sentence - 「This mobile number already belongs to an active identity: asa…」
 * printed under the phone box - while the top-level code, with its values,
 * says who holds the number and where in the reader's language.
 */
const FIELD_TAKES_REFUSAL = new Set([
  "phone_identity_in_use",
  // JB357 个人资料 【更换登录邮箱】: the refusal's own plain sentence goes under
  // the box it is about (new e-mail, password, code).
  "email_change_taken",
  "email_change_same",
  "email_change_password_incorrect",
  "email_change_code_incorrect",
  "email_change_code_expired",
  // Walk 12-04: 新增现场人员 with the number of somebody already on the
  // chosen project names him under the phone box, not 「已经有现场人员账号在用」.
  "field_already_on_project",
  // JB375 (客户 12-07 事项 28): a fence's name, shape or 主要区域 refused -
  // the sentence (with the name, or what the shape lacks) under the box.
  "geofence_name_taken",
  "geofence_invalid_shape",
  "geofence_primary_conflict",
  // JB407 walk: 派车 to a driver / lorry still on another trip - the
  // sentence with the trip number under the box, not the server's English.
  "driver_on_trip",
  "vehicle_on_trip",
]);

/**
 * DRF codes whose catalogue wording replaces the server's sentence.
 *
 * These are failures of a field's *shape*, and the server's English for them
 * is boilerplate it generated itself — "This field is required." carries
 * nothing the reader's own language would not carry better.
 *
 * `invalid` is deliberately not here, and it is the important one. DRF uses it
 * as the catch-all for every hand-written `ValidationError("...")` in the
 * backend, and those sentences are the only place the reason lives: which
 * driver, which trip already has them, what to do about it. Wording them from
 * the catalogue replaced all of it with "This value is not valid" under the
 * field — which is what a dispatcher saw while trying to work out why the
 * lorry would not go out.
 */
const CATALOGUE_WINS = new Set([
  "required",
  "blank",
  "null",
  "unique",
  "max_length",
  "min_length",
  "max_value",
  "min_value",
  "invalid_choice",
  "does_not_exist",
  // A machine switched off, removed or moved since the phone loaded its list.
  "equipment_not_found",
  // The number is held by another phone account: the catalogue says how to
  // free it - 移出项目 or delete, not suspend (JB109, JB148).
  "phone_in_use",
  // An e-mail that already has an account (邀请用户 / 新增用户, QA2 JB242):
  // 「该电子邮箱已注册」 in the reader's language, not the server's English.
  "email_in_use",
  // A phone link names one project (JB148, 客户 11-10 事项 5 第 3 点).
  "field_one_project",
  // Not on the project's 可用供应商: the catalogue says who adds it (JB115).
  "supplier_not_on_project",
  // A write to a record the office confirmed and archived: the server's
  // sentence names a model and an id, the catalogue says what to do.
  "record_archived",
  // A correction that changes nothing, and a delivery's 「增加材料」 refused
  // (JB170, 客户 11-11 第四批 事项 1): the server's English reached the
  // screen as it was - 「The correction changes nothing.」 under the reason.
  "correction_unchanged",
  "lines_required",
  "lines_too_many",
  "line_not_on_receipt",
  "line_listed_twice",
  "first_line_kept",
  "receipt_line_returned",
  // A phone role given to an office account (walk 11-18): 「Create field staff
  // from the field login link screen instead.」 reached 编辑用户 in English.
  "phone_role_office_account",
  // Django's password checks (walk 12-04): 「The password is too similar to
  // the email.」 reached the Chinese 注册 page - 注册, 重设密码 and 修改密码.
  "password_too_similar",
  "password_too_short",
  "password_too_common",
  "password_entirely_numeric",
  // JB377 / JB378 (客户 12-07 事项30, 31): the 客户管理员登录邮箱 that has an
  // account, and the bank number's rule - said in the reader's language
  // under the box, never the server's English or 「此值无效」.
  "company_admin_email_taken",
  "bank_account_invalid",
  // JB379 (事项32): 人员所属雇主 is 本公司 or a 劳务分包商 - said under the box.
  "employer_not_labour",
  // MR 新建申请 / 修改 (JB367-2, 客户 12-07 事项20 第 2 点, 图29): every field
  // refusal of the form, worded beside its field - 「Complete the request
  // before submitting.」 alone, in English, named nothing.
  ...MATERIAL_REQUEST_FIELD_CODES,
  // A material's 允许偏差 outside 3-5 % (JB349).
  "tolerance_range",
]);

/**
 * Word each field's failure, keeping only the first per field.
 *
 * A form shows one message under an input, so the rest would never be read.
 * Accepts the older shape of plain strings too, in case an endpoint has not
 * been moved onto `serialize_errors` yet.
 */
function translateFieldErrors(errors: unknown): Record<string, string> {
  const result: Record<string, string> = {};
  // A bare list or sentence where the field map should be is still a reason.
  if (typeof errors === "string" || Array.isArray(errors)) {
    const worded = wordFieldError(errors);
    return worded ? { non_field_errors: worded } : {};
  }
  if (typeof errors !== "object") return result;
  /*
   * A failure that arrived without an `errors` key at all (F-366). Django
   * always sends the envelope, but a proxy, a gateway or a rate limiter in
   * front of it does not - and `Object.entries(undefined)` throws a TypeError
   * from inside the error path, which reaches the caller *instead of* the
   * ApiError carrying the status. Everything that decides what to do by
   * reading `error.status` - signing out on a 401, retrying a 429 - is then
   * deciding from an error that has no status.
   */
  for (const [field, value] of Object.entries(errors ?? {})) {
    // An empty list names no failure: nothing to put under the field.
    if (value === undefined || (Array.isArray(value) && value.length === 0)) continue;
    // A field the server named always gets a sentence (2026-10-08). A nested
    // detail - `{photos: {0: [...]}}`, or an object with no code or message -
    // used to come out as `undefined` here, so a refusal made only of such
    // fields left the 设备进场 dialog with "check the highlighted fields" and
    // nothing highlighted.
    result[field] = wordFieldError(value) || catalogueWording("invalid") || t("errors.generic");
  }
  return result;
}

/**
 * Every field error of a `FIELD_TAKES_REFUSAL` refusal reads as the
 * translated refusal, whatever shape the server sent the field entry in (a
 * plain string from an older server, or `{code, message}`).
 */
function refusalUnderFields(
  code: string,
  message: string,
  errors: Record<string, string>,
): Record<string, string> {
  if (!FIELD_TAKES_REFUSAL.has(code) || !message) return errors;
  return Object.fromEntries(Object.keys(errors).map((field) => [field, message]));
}

/** The catalogue's wording for a DRF code, or "" when it has none. */
function catalogueWording(code: string): string {
  const key = `errors.field.${code}`;
  const translated = t(key);
  return translated === key ? "" : translated;
}

/**
 * The first sentence anywhere in one field's error detail, or "".
 *
 * Reads a plain string, a `{code, message}` entry, a list of either, and -
 * flattened depth first - a nested dict of them.
 */
function wordFieldError(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value;
  if (Array.isArray(value)) {
    for (const item of value) {
      const worded = wordFieldError(item);
      if (worded) return worded;
    }
    return "";
  }
  if (typeof value !== "object") return String(value);

  const entry = value as Partial<FieldError> & Record<string, unknown>;
  if (typeof entry.code === "string" || typeof entry.message === "string") {
    const code = typeof entry.code === "string" ? entry.code : "";
    const message = typeof entry.message === "string" ? entry.message : "";
    const catalogue = code ? catalogueWording(code) : "";
    // Outside the structural set the server's sentence is the specific one, so
    // it wins; the catalogue stays as the fallback for a failure that arrived
    // with no message at all.
    return CATALOGUE_WINS.has(code) ? catalogue || message : message || catalogue;
  }
  for (const inner of Object.values(entry)) {
    const worded = wordFieldError(inner);
    if (worded) return worded;
  }
  return "";
}

/**
 * The offline queue's provenance stamp, in force for the current replay.
 *
 * A record created on a device and uploaded hours later, and one typed in
 * minutes ago about that morning, arrive at the server looking identical —
 * same occurrence time, same upload time. The queue has always known which is
 * which; this is what carries that knowledge across.
 *
 * Ambient rather than a parameter because the replay reaches the server through
 * fourteen different service functions, several of which build their own
 * FormData. Threading an argument through all of them would leave a new offline
 * path silently unstamped the day it is added, which is exactly the failure
 * this is fixing. The replay loop is strictly sequential — one job is awaited
 * before the next begins — so there is no request this could attach to by
 * accident.
 */
let currentOfflineCreatedAt: string | null = null;

export async function withOfflineProvenance<T>(
  createdAt: string,
  run: () => Promise<T>,
): Promise<T> {
  const previous = currentOfflineCreatedAt;
  currentOfflineCreatedAt = createdAt;
  try {
    return await run();
  } finally {
    currentOfflineCreatedAt = previous;
  }
}

/** Convenience wrappers. */
export const api = {
  get: <T>(path: string, query?: ListQuery, options?: RequestOptions) =>
    request<T>(path, { ...options, method: "GET", query }),

  list: <T>(path: string, query?: ListQuery, options?: RequestOptions) =>
    request<Paginated<T>>(path, { ...options, method: "GET", query }),

  post: <T>(path: string, body?: unknown, options?: RequestOptions) =>
    request<T>(path, { ...options, method: "POST", body }),

  put: <T>(path: string, body?: unknown, options?: RequestOptions) =>
    request<T>(path, { ...options, method: "PUT", body }),

  patch: <T>(path: string, body?: unknown, options?: RequestOptions) =>
    request<T>(path, { ...options, method: "PATCH", body }),

  delete: <T>(path: string, options?: RequestOptions) =>
    request<T>(path, { ...options, method: "DELETE" }),
};

/**
 * While above zero, services' own success toasts stay quiet.
 *
 * A phone submit says one thing when it is done - 「提交成功」 or 「已暂存，等待
 * 上传」 (Lucas, 2026-10-09) - and the upload queue says what it sent in one
 * line; the per-service sentence underneath would be a second, differently
 * worded toast for the same press. Ambient for the same reason as the
 * provenance stamp: the submit reaches the server through a dozen service
 * functions that each toast for themselves.
 */
let quietSuccess = 0;

export async function withoutSuccessToasts<T>(run: () => Promise<T>): Promise<T> {
  quietSuccess += 1;
  try {
    return await run();
  } finally {
    quietSuccess -= 1;
  }
}

/**
 * While above zero, a refusal is not toasted either (JB98).
 *
 * The upload queue sends in the background, often while the worker is on
 * another screen: a refusal toasted there named a record they could not see
 * (客户 11-05 事项 1, 图 2). The queue keeps the reason on the record and says
 * 「上传失败」 once, pointing at the 「已暂存」 sign where it can be read.
 */
let quietErrors = 0;

export async function withoutErrorToasts<T>(run: () => Promise<T>): Promise<T> {
  quietErrors += 1;
  try {
    return await run();
  } finally {
    quietErrors -= 1;
  }
}

export const SUCCESS_TOAST_MS = 4000;
const SUCCESS_TOAST_FAILSAFE_MS = 3000;

/**
 * A success toast that always goes away.
 *
 * Sonner pauses a toast's timer while the list counts as hovered. On a phone
 * the tap that picked a header menu item lands where the toast then appears,
 * and iOS sends a compatibility mouse-move there that is never followed by a
 * mouse-leave - so 「资料已更新」 stayed on screen for good (Lucas, 2026-10-22).
 * A hard dismiss shortly after the normal duration closes it regardless.
 */
export function showSuccessToast(message: string): void {
  const id = toast.success(message, { duration: SUCCESS_TOAST_MS });
  setTimeout(() => toast.dismiss(id), SUCCESS_TOAST_MS + SUCCESS_TOAST_FAILSAFE_MS);
}

/** Toast a success message. Services call this; components never do. */
export function toastSuccess(messageKey: string, values?: Record<string, unknown>): void {
  if (quietSuccess > 0) return;
  showSuccessToast(t(messageKey, values));
}

/** The outcome of a phone submit or an upload pass: always said. */
export function toastOutcome(messageKey: string, values?: Record<string, unknown>): void {
  showSuccessToast(t(messageKey, values));
}

/** What an upload pass could not send (JB98): one worded line, always said. */
export function toastRefusal(messageKey: string, values?: Record<string, unknown>): void {
  toast.error(t(messageKey, values));
}
