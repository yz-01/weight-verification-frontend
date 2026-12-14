/** 项目现场费用总览 (JB259, 客户 11-24b 事项 6): the five site costs of a project. */

import { api } from "@/services/api-client";

/** The five sources, in the client's order (事项 6). */
export const SITE_COST_SOURCES = [
  "material_cost",
  "equipment_rental",
  "progress_claim",
  "sundry_claims",
  "disposal",
  // JB295 (客户 11-27i 「经核对确认的人工费用自动关联至项目总花费，避免重复累计」):
  // the 人工结算单 that are 已核对 or 已结算, by the days they priced.
  "labour",
] as const;
export type SiteCostSource = (typeof SITE_COST_SOURCES)[number];

export interface SiteCostAmount {
  key: SiteCostSource;
  /** RM as a string; null when 金额查看 is off for the reader. */
  amount: string | null;
  /** False: the source has no money field (yet) - shown as 0 and said so. */
  available: boolean;
  /** Per cent of the total, one decimal; null when the total is 0. */
  share: string | null;
  /**
   * JB250: the source's module is not open for the company - 0, and the card
   * says 「没有开通」. Missing from an older backend.
   */
  switched_off?: boolean;
  /**
   * JB287, `disposal` only: 垃圾清运 jobs in range whose supplier has no fee
   * per lorry yet - counted 0, and the card says how many.
   */
  no_fee_count?: number;
  /**
   * JB295, `labour` only: 待核对 statements and confirmed months not in a
   * statement yet, for the same days - not counted, said under the card.
   */
  not_counted_amount?: string | null;
}

export interface SiteCostMonth {
  month: string;
  date_from: string;
  date_to: string;
  sources: { key: SiteCostSource; amount: string | null }[];
  total_amount: string | null;
}

export interface SiteCostOverview {
  project: string;
  date_from: string;
  date_to: string;
  total_amount: string | null;
  sources: SiteCostAmount[];
  months: SiteCostMonth[];
}

export function getSiteCostOverview(query: {
  project?: string;
  date_from: string;
  date_to: string;
}): Promise<SiteCostOverview> {
  return api.get<SiteCostOverview>("/api/site-cost-overview/get_overview/", {
    date_from: query.date_from,
    date_to: query.date_to,
    ...(query.project ? { project: query.project } : {}),
  });
}

/**
 * Where 「查看明细」 and the quick links go: the source's own report with the
 * same project and dates, so its rows add up to the amount here.
 */
export function siteCostReportHref(
  source: SiteCostSource,
  filters: { project?: string; date_from: string; date_to: string },
): string {
  const params = new URLSearchParams();
  if (filters.project) params.set("project", filters.project);
  params.set("date_from", filters.date_from);
  params.set("date_to", filters.date_to);
  const base = {
    material_cost: "/reports/material-cost",
    equipment_rental: "/reports/contractor/equipment",
    progress_claim: "/reports/contractor/claims",
    sundry_claims: "/reports/contractor/sundry_claims",
    disposal: "/reports/contractor/recycling",
    labour: "/site-workers",
  }[source];
  // 人工费用 (JB346): the days the amount counts - an 已核对 / 已结算 人工结算单's
  // days inside the same dates - above the 人工月结单 tab on 人员名单, which
  // adds up to the card (``counted_days``).
  if (source === "labour") {
    params.set("tab", "statements");
    params.set("counted", "1");
    return `${base}?${params.toString()}`;
  }
  // JB346 (事项 24): Progress Claim - the 已结算 claims by their 审核归档 day;
  // 杂费报销 (Q2, Lucas 12-04 「只算已结算」) - the 已收款 claims by the day paid.
  // Exactly the ones the card adds up (each report's own default is unchanged).
  if (source === "progress_claim" || source === "sundry_claims") params.set("settled", "1");
  return `${base}?${params.toString()}`;
}

/**
 * JB422 (客户 12-14b 事项 7 二): the same overview for the 仪表盘 and the
 * 总部大屏's cost block - no monthly trend (`months=0`), and with no 开始日期
 * it reads from the project's start (`since=start`, 「项目开始至今」). `silent`:
 * the wall keeps its last picture without a toast.
 */
export function getSiteCostBoard(
  query: { project?: string; date_from?: string; date_to?: string },
  options: { silent?: boolean } = {},
): Promise<SiteCostOverview> {
  return api.get<SiteCostOverview>(
    "/api/site-cost-overview/get_overview/",
    {
      since: "start",
      months: "0",
      ...(query.date_from ? { date_from: query.date_from } : {}),
      ...(query.date_to ? { date_to: query.date_to } : {}),
      ...(query.project && query.project !== "all" ? { project: query.project } : {}),
    },
    options.silent ? { silent: true } : undefined,
  );
}
