/**
 * 「批准」+「提交总部审批」 at the project (JB367, JB369–JB374; 客户 12-07 事项22–27).
 *
 * 事项26: 「统一设置两个操作按钮：「批准」「提交总部审批」…项目经理具有批准权限时，可以
 * 直接批准；需要总部审批时，点击「提交总部审批」，状态更新为「待总部审批」，并通知总部。」
 *
 * Shared by MR／其他申请, 材料出场, 设备退场 and 杂费报销. The server decides who
 * may press what (`may_submit_to_head_office`, `may_approve`,
 * `approve_blocked_reason`); the pages follow it.
 */

/** The status every module shows while a record waits for head office. */
export const PENDING_HQ = "PENDING_HQ";

/** The fields a record carries for the two buttons (spec C 「接口和资料」). */
export interface HeadOfficeFields {
  may_submit_to_head_office?: boolean;
  may_approve?: boolean;
  /** An error code (`approve_needs_permission`), worded under `errors.api`. */
  approve_blocked_reason?: string | null;
  submitted_to_head_office_by_name?: string | null;
  submitted_to_head_office_at?: string | null;
}

/** Whether a status (stored or shown) is 「待总部审批」. */
export function isPendingHeadOffice(status: string | null | undefined): boolean {
  return status === PENDING_HQ;
}

/**
 * Why 【批准】 is greyed, as the page words it: the server's code under
 * `errors.api`, or nothing when the button is live.
 */
export function approveBlockedText(
  row: Pick<HeadOfficeFields, "may_approve" | "approve_blocked_reason">,
  t: (key: string) => string,
): string | undefined {
  if (row.may_approve || !row.approve_blocked_reason) return undefined;
  return t(`errors.api.${row.approve_blocked_reason}`);
}

/**
 * A 材料出场 status in the module's words - 「待总部审批」 for `PENDING_HQ`,
 * which lives with the shared words (`jb369.status`).
 */
export function outgoingStatusText(
  status: string,
  t: (key: string) => string,
  tHq: (key: string) => string,
): string {
  return status === PENDING_HQ ? tHq("status") : t(`outgoingStatus.${status}`);
}
