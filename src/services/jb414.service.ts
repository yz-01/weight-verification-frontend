/** JB414: the builder's e-Invoice on a 地磅单, and an order's 派车进度 + 实时位置. */

import type { OrderProgress, TicketEInvoiceCard } from "@/interfaces/jb414";
import { api, toastSuccess } from "@/services/api-client";

export const ticketEInvoiceKey = (sessionId: string) => ["ticket-einvoices", sessionId] as const;
export const orderProgressKey = (dispatchId: string) => ["order-progress", dispatchId] as const;

export function getTicketEInvoices(sessionId: string): Promise<TicketEInvoiceCard> {
  return api.get<TicketEInvoiceCard>("/api/ticket-einvoices/get_for_ticket/", { session: sessionId });
}

export async function uploadTicketEInvoice(payload: {
  session: string;
  invoice_no: string;
  document: File;
  notes?: string;
}): Promise<TicketEInvoiceCard> {
  const form = new FormData();
  form.append("session", payload.session);
  form.append("invoice_no", payload.invoice_no);
  form.append("document", payload.document);
  if (payload.notes) form.append("notes", payload.notes);
  const card = await api.post<TicketEInvoiceCard>("/api/ticket-einvoices/upload_einvoice/", form);
  toastSuccess("jb414.docs.einvoice.uploaded");
  return card;
}

export function getOrderProgress(dispatchId: string): Promise<OrderProgress> {
  return api.get<OrderProgress>(`/api/order-progress/${dispatchId}/get_progress/`);
}
