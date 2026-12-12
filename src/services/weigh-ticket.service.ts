/** 地磅单 (JB409): the one read behind the ticket page. Every write on the
 * page goes through the endpoints that already do it (confirm, deductions,
 * settlement, payment, lock). */

import type { WeighTicketResponse } from "@/interfaces/weigh-ticket";
import { api } from "@/services/api-client";

export function getWeighTicket(id: string): Promise<WeighTicketResponse> {
  return api.get<WeighTicketResponse>(`/api/weigh-sessions/${id}/get_ticket/`);
}
