/**
 * The six-digit sign-off PIN's bridge (I29, ID67).
 *
 * The office operations the client listed - a daily report written, changed,
 * exported or removed, the schedule changed, an exit approved, a role
 * changed... - are refused by the server with `sign_off_pin_required` until
 * the request carries the PIN (`X-Sign-Off-PIN`). Rather than every screen
 * growing its own PIN box, the API client hands that refusal here, the one
 * dialog mounted at the root asks for the PIN, and the client sends the same
 * request again with it. A wrong PIN comes back here too, worded with the
 * tries left; a lock is said with the time it opens.
 *
 * Nothing is registered on a screen without the dialog (a phone screen, a
 * test): the refusal is then an ordinary failure. The phone never meets it -
 * the server does not ask an account that signs in on the phone.
 */

export const SIGN_OFF_CODES = {
  required: "sign_off_pin_required",
  notSet: "sign_off_pin_not_set",
  incorrect: "sign_off_pin_incorrect",
  locked: "sign_off_pin_locked",
} as const;

/** The failure a cancelled PIN dialog leaves: nothing to toast. */
export const SIGN_OFF_CANCELLED = "sign_off_cancelled";

/**
 * Whether a failure is only the PIN dialog being closed. The API client
 * already throws it without a message or field errors; a screen that words
 * its own fallback (`error.message || t("failed")`) asks this first.
 */
export function isSignOffCancelled(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { code?: unknown }).code === SIGN_OFF_CANCELLED
  );
}

const FOLLOW_UPS: ReadonlySet<string> = new Set([
  SIGN_OFF_CODES.notSet,
  SIGN_OFF_CODES.incorrect,
  SIGN_OFF_CODES.locked,
]);

/**
 * Whether a refusal is the dialog's to answer.
 *
 * `required` always is. The others only when this request carried a PIN the
 * dialog gave it - a consultant's decision sends its PIN in its own form field
 * and words a wrong one in its own dialog.
 */
export function isSignOffRefusal(status: number, code: string, sentPin: boolean): boolean {
  if (status !== 403) return false;
  if (code === SIGN_OFF_CODES.required) return true;
  return sentPin && FOLLOW_UPS.has(code);
}

export interface SignOffAsk {
  /** The refusal being answered: `required` the first time. */
  code: string;
  /** Already in the reader's language (the tries left, when it opens). */
  message: string;
  /** The operation, `daily_report.delete` etc. - the dialog names it. */
  action?: string;
  /** While locked: the ISO time it opens again, to show the real time. */
  lockedUntil?: string;
}

type Ask = (ask: SignOffAsk) => Promise<string | null>;

/**
 * Where the mounted dialog is kept: on `globalThis`, not in this module
 * (JB320, 客户 11-30 事项 10). The client's 【新增用户】 got the server's bare
 * English 「Enter your six-digit sign-off PIN.」 and no dialog - the two things
 * the API client does only when it finds neither the dialog nor the
 * translator. Both live in module state; a second copy of these modules (a
 * script of another build or a chunk evaluated twice) starts with both empty
 * while the page's own copy has them. One registry per page, whichever copy
 * asks.
 */
interface Registry {
  asker: Ask | null;
  closer: (() => void) | null;
  queue: Promise<unknown>;
  /** A test's length for the wait below; `null` in a real page. */
  wait: number | null;
}

const REGISTRY = Symbol.for("mse.signOff.registry");

function registry(): Registry {
  const holder = globalThis as unknown as Record<symbol, Registry | undefined>;
  let found = holder[REGISTRY];
  if (!found) {
    found = { asker: null, closer: null, queue: Promise.resolve(), wait: null };
    holder[REGISTRY] = found;
  }
  return found;
}

/** The dialog registers itself; the returned function unregisters it. */
export function registerSignOff(ask: Ask, close: () => void): () => void {
  const shared = registry();
  shared.asker = ask;
  shared.closer = close;
  return () => {
    if (shared.asker === ask) {
      shared.asker = null;
      shared.closer = null;
    }
  };
}

export function hasSignOffDialog(): boolean {
  return registry().asker !== null;
}

/**
 * Wait up to `ms` for the dialog to be mounted (JB320): a refusal that comes
 * back while the page is still putting its root together - the first click
 * after a refresh - waits for the dialog instead of becoming a red line.
 * True once it is there.
 */
export async function waitForSignOffDialog(ms = signOffDialogWaitMs(), step = 100): Promise<boolean> {
  for (let waited = 0; !hasSignOffDialog() && waited < ms; waited += step) {
    await new Promise((resolve) => setTimeout(resolve, step));
  }
  return hasSignOffDialog();
}

/** 3 s in a browser; nothing where no page is (a test without a DOM). */
export function signOffDialogWaitMs(): number {
  const wait = registry().wait;
  if (wait !== null) return wait;
  return typeof window === "undefined" ? 0 : 3000;
}

/** A test's way to give the wait a length without a browser. */
export function setSignOffDialogWaitForTests(ms: number | null): void {
  registry().wait = ms;
}

/**
 * Ask for the PIN; `null` when the person closed the dialog or no dialog is
 * mounted. Two operations at once ask one after the other.
 */
export function askSignOff(ask: SignOffAsk): Promise<string | null> {
  const shared = registry();
  const current = shared.asker;
  if (!current) return Promise.resolve(null);
  const job = shared.queue.then(() => current(ask));
  shared.queue = job.catch(() => undefined);
  return job;
}

/** The request the PIN was for has finished, either way: close the dialog. */
export function settleSignOff(): void {
  registry().closer?.();
}

/** A test's way back to nothing registered. */
export function resetSignOffForTests(): void {
  const shared = registry();
  shared.asker = null;
  shared.closer = null;
  shared.queue = Promise.resolve();
  shared.wait = null;
}

/**
 * A consultant's approval credential is a signature with its PIN, switched
 * on. A PIN set alone on 「我的签核密码」, or one an administrator reset, is not
 * one: the review then asks for the credential to be set up (I29).
 */
export function signsWithCredential(
  credential: { is_active: boolean; signature: string | null } | null | undefined,
): boolean {
  return Boolean(credential && credential.is_active && credential.signature);
}
