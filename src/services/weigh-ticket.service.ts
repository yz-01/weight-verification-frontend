/** 地磅单 (JB409): the one read behind the ticket page. Every write on the
 * page goes through the endpoints that already do it (confirm, deductions,
 * settlement, payment, lock). */

import type { WeighTicketResponse } from "@/interfaces/weigh-ticket";
import type { RecyclingSite } from "@/interfaces/weighing";
import { api, toastSuccess } from "@/services/api-client";

export function getWeighTicket(id: string): Promise<WeighTicketResponse> {
  return api.get<WeighTicketResponse>(`/api/weigh-sessions/${id}/get_ticket/`);
}

/** 「回收场称重规则」 - MSE Admin only (JB409, Lucas 12-12: B). */
export async function updateSiteWeighingRules(
  siteId: string,
  payload: Pick<RecyclingSite, "weighing_mode" | "requires_dispatch" | "pairing_window_hours">,
): Promise<RecyclingSite> {
  const site = await api.post<RecyclingSite>(`/api/sites/${siteId}/update_weighing_rules/`, payload);
  toastSuccess("jb409.yardRules.saved");
  return site;
}
