import { ApiError } from "@/interfaces/api";

/**
 * The line under 账号 when a bank account is refused (JB378, 客户 12-07 事项31
 * 「银行账号一直提示「此值无效」…验证规则是什么？」): the server's
 * ``bank_account_invalid``, worded from the catalogue - 「账号只能是数字（可以有
 * 空格或 -），5 到 20 位。」 - never the generic 「此值无效」.
 */
export function bankNumberError(error: unknown): string | undefined {
  if (!(error instanceof ApiError)) return undefined;
  return error.errors.account_number || undefined;
}
