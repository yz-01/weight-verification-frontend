/**
 * The password rule the screens check before sending (JB357, 客户 12-07 事项 10
 * 第 9 点 「简化密码设置要求，让客户能够使用容易记住的安全密码或短语」).
 *
 * At least 8 characters of any kind - a phrase with spaces is fine. The
 * server checks the rest (not a common password, not just the e-mail or the
 * name: `accounts/password_rules.py`) and its refusals carry their codes, so
 * the screen words them (`errors.field.password_*`). The one hint every form
 * shows is `jb357.password.hint`: 「至少 8 个字，可以用容易记的一句话」.
 */
export const PASSWORD_MIN_LENGTH = 8;

/** Whether `password` is long enough to send. */
export function longEnough(password: string): boolean {
  return password.length >= PASSWORD_MIN_LENGTH;
}
