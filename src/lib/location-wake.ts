/**
 * When the phone app must locate again by itself (JB321, 客户 11-30 事项 11).
 *
 * 客户：「目前手机锁屏或熄屏后，后台完全无法获取最新位置。即使重新打开手机端系统，
 * 位置也不会自动更新，必须在系统内进行任意操作后，才会重新定位。…不能依赖用户手动
 * 操作才触发定位。」
 *
 * The tracker used to restart only on `visibilitychange`. A phone that locks
 * with the app open does not always send it: iOS freezes the page without a
 * "hidden", so on unlock nothing says "visible" either, the GPS watch the
 * system stopped stays dead, and only a tap that re-renders a page asked for a
 * fix again. So every signal a browser gives on coming back counts
 * (`visibilitychange`, `pageshow`, `focus`, `online`, the page-lifecycle
 * `resume`), and a clock that ticks while the page runs notices the gap a
 * freeze leaves behind even when no event came at all.
 *
 * What a web page cannot do (JB322): run while the phone is locked or another
 * app is in front. That needs the native app; see the spec, round 40.
 */

/** How often the watchdog looks, while the page runs. */
export const WAKE_TICK_MS = 15_000;
/** A tick this late means the page was frozen in between (locked, or behind another app). */
export const FROZEN_GAP_MS = 45_000;

export type WakeReason = "visible" | "pageshow" | "focus" | "online" | "resume" | "frozen-gap" | "stale-fix";

interface Listenable {
  addEventListener(type: string, listener: (event: Event) => void): void;
  removeEventListener(type: string, listener: (event: Event) => void): void;
}

export interface LocationWakeOptions {
  doc: Listenable & { visibilityState: DocumentVisibilityState | string };
  win: Listenable;
  /** Locate again now (restart the watch and ask for a fresh fix). */
  onWake: (reason: WakeReason) => void;
  /** The page is going away or being frozen: stop the watch. */
  onSleep: () => void;
  /** When the last real fix arrived (ms), or 0 for none yet. */
  lastFixAt: () => number;
  /** The reporting interval (ms): a fix older than this is asked for again. */
  intervalMs: () => number;
  now?: () => number;
  setIntervalFn?: (callback: () => void, ms: number) => unknown;
  clearIntervalFn?: (handle: unknown) => void;
}

/** Install the listeners and the watchdog; returns the function that removes them. */
export function installLocationWake(options: LocationWakeOptions): () => void {
  const { doc, win, onWake, onSleep, lastFixAt, intervalMs } = options;
  const now = options.now ?? (() => Date.now());
  const setIntervalFn = options.setIntervalFn ?? ((callback, ms) => window.setInterval(callback, ms));
  const clearIntervalFn = options.clearIntervalFn ?? ((handle) => window.clearInterval(handle as number));
  const visible = () => doc.visibilityState === "visible";

  let lastTick = now();
  let lastWake = 0;
  let lastStaleAsk = 0;
  const wake = (reason: WakeReason) => {
    if (!visible()) return;
    // Several signals arrive together on unlock (visible + focus + pageshow):
    // one fresh fix is enough.
    const at = now();
    if (at - lastWake < 2_000) return;
    lastWake = at;
    onWake(reason);
  };

  const onVisibility = () => {
    if (visible()) wake("visible");
    else onSleep();
  };
  const onPageShow = () => wake("pageshow");
  const onFocus = () => {
    // Focus also comes after tapping inside the page; only a stale fix needs a new one.
    if (now() - lastFixAt() >= intervalMs()) wake("focus");
  };
  const onOnline = () => wake("online");
  const onResume = () => wake("resume");
  const onFreeze = () => onSleep();
  const onPageHide = () => onSleep();

  doc.addEventListener("visibilitychange", onVisibility);
  doc.addEventListener("resume", onResume);
  doc.addEventListener("freeze", onFreeze);
  win.addEventListener("pageshow", onPageShow);
  win.addEventListener("pagehide", onPageHide);
  win.addEventListener("focus", onFocus);
  win.addEventListener("online", onOnline);

  const timer = setIntervalFn(() => {
    const at = now();
    const gap = at - lastTick;
    lastTick = at;
    if (!visible()) return;
    if (gap >= FROZEN_GAP_MS) {
      wake("frozen-gap");
      return;
    }
    // The phone is still but the watch went quiet (or died): ask once per
    // interval rather than re-sending an old position as if it were new.
    // At most once per interval, so a phone with no signal is not asked
    // every tick.
    const fixAt = lastFixAt();
    if (fixAt > 0 && at - fixAt >= intervalMs() && at - lastStaleAsk >= intervalMs()) {
      lastStaleAsk = at;
      wake("stale-fix");
    }
  }, WAKE_TICK_MS);

  return () => {
    doc.removeEventListener("visibilitychange", onVisibility);
    doc.removeEventListener("resume", onResume);
    doc.removeEventListener("freeze", onFreeze);
    win.removeEventListener("pageshow", onPageShow);
    win.removeEventListener("pagehide", onPageHide);
    win.removeEventListener("focus", onFocus);
    win.removeEventListener("online", onOnline);
    clearIntervalFn(timer);
  };
}
