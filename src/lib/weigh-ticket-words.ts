/**
 * The 地磅单状态 a weighing reads as (JB365 walk 12-07 W1-11).
 *
 * Only the gross pass becomes a ticket to confirm; the tare pass that is paired
 * to it keeps the engine's ticket status 「称重中」 for ever, which read as an
 * unfinished weighing on both 称重记录 lists. A finished tare pass says
 * 「皮重已记录」 instead.
 */

type Row = { direction: string; state: string; ticket_status: string };

export function ticketStatusKey(row: Row): string {
  if (row.direction === "TARE" && row.state === "COMPLETED" && row.ticket_status === "WEIGHING") {
    return "jb365.tare.recorded";
  }
  return `weighing.ticketStatus.${row.ticket_status}`;
}
