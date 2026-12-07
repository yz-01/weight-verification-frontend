/**
 * The words for a company's status on MSE's screens (JB358).
 *
 * 客户 12-07 事项 11: 「到期未付费，系统自动停止使用…不产生欠费，不自动续费。」 A
 * free trial that ended is stopped with the status a lapsed subscription
 * gets (OVERDUE), whose word is 「欠费」 - but nothing is owed for a trial. So
 * a stopped trial reads 「试用已结束」; every other company reads as before.
 */
export function companyStatusKey(company: { status: string; trial_state?: string | null }): string {
  return company.status === "OVERDUE" && company.trial_state === "TRIAL_ENDED"
    ? "jb339.trial.state.TRIAL_ENDED"
    : `companies.status.${company.status}`;
}

/** Whether the status badge would only repeat the trial badge beside it. */
export function statusRepeatsTrial(company: { status: string; trial_state?: string | null }): boolean {
  return companyStatusKey(company) === "jb339.trial.state.TRIAL_ENDED";
}
