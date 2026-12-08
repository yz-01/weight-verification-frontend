import { ApiError } from "@/interfaces/api";

/**
 * 「尝试次数太多」 refusals say how long to wait (JB357, 客户 12-07 事项 10 第 8 点
 * 「系统提示尝试次数过多，却没有显示何时可以重新尝试。请完善倒计时或解除限制时间的提示」).
 *
 * The server puts the whole seconds in `values.retry_after` (and the
 * `Retry-After` header) on every one: a rate limit (sign-in, 忘记密码, the
 * sign-up steps), a code asked again too soon, a locked sign-off PIN.
 */
export function retryAfterOf(error: unknown): number {
  if (!(error instanceof ApiError)) return 0;
  const raw = error.values?.retry_after;
  const seconds = typeof raw === "number" ? raw : Number(raw);
  return Number.isFinite(seconds) && seconds > 0 ? Math.ceil(seconds) : 0;
}

/** `{minutes, seconds}` of a wait, for 「请在 m 分 s 秒后再试」. */
export function waitParts(total: number): { minutes: number; seconds: number } {
  const whole = Math.max(0, Math.ceil(total));
  return { minutes: Math.floor(whole / 60), seconds: whole % 60 };
}

/** Seconds from `now` until `until` (an ISO time), never below 0. */
export function secondsUntil(until: string | null | undefined, now: number): number {
  if (!until) return 0;
  const at = new Date(until).getTime();
  return Number.isFinite(at) ? Math.max(0, Math.ceil((at - now) / 1000)) : 0;
}
