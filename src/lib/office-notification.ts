import { parseExitPassParam } from "@/interfaces/exit-pass";
import { currentOfficeHref } from "@/lib/moved-office-pages";
import { parseChatParam } from "@/lib/record-chat";
import { recordTarget } from "@/lib/record-routes";

/**
 * Where a notification takes someone in the office console, if anywhere.
 *
 * The customer's words for the pop-up task cards were 「点一下直接进去处理」:
 * a card opens the item it is about. Taking the stored href as-is did that for
 * only a few notifiers, so this is where the rest are turned into a link that
 * opens the one record:
 *
 * - A field-app link (`/field-staff...`) sent to an office account used to
 *   bounce that person to the field login page. It becomes the office screen
 *   for the same task, incident or record.
 * - A document approval stores no href at all, only its id.
 * - A reweigh notice links to the whole weighing list when it knows the
 *   session.
 * - A collection-date proposal names a dispatch the waste list cannot open,
 *   so it goes to the dispatch itself.
 * - A safety-incident broadcast from before it carried an href opens the
 *   incident it names.
 * - A chat message on a record (`record.message`) names the record's kind
 *   and id, and opens that record's own page, where its conversation is.
 *
 * Mapping here rather than on the server also fixes notices already sent,
 * which is every card on screen today. `null` means no destination.
 */
/** A record's own office page, when it has one. */
/**
 * JB346 (客户 12-03 事项 24 「双向追溯」): kinds with no page of their own in
 * `recordTarget` (they open the read-only sheet) whose module still opens the
 * one record from a link - a message about a machine's movement opened
 * nothing, and fell to the notice's own window.
 */
const NOTICE_PAGES: Record<string, (id: string) => string> = {
  EQUIPMENT_MOVEMENT: (id) => `/site-equipment?movement=${id}`,
  EQUIPMENT: (id) => `/site-equipment?view=register&machine=${id}`,
  SITE_EQUIPMENT: (id) => `/site-equipment?view=register&machine=${id}`,
};

function recordPage(kind: string, id: string): string | null {
  const target = recordTarget(kind, id);
  if (target && "href" in target) return target.href;
  const page = NOTICE_PAGES[kind];
  return page ? page(encodeURIComponent(id)) : null;
}

export function officeNotificationHref(
  data: Record<string, unknown>,
  subject?: { kind?: string | null; id?: string | null },
): string | null {
  const text = (value: unknown) => (typeof value === "string" && value ? value : null);
  const raw = text(data.href) ?? text(data.url);

  // JB217: a 出门条's notice (待你批准 / 已批准 / 待放行) opens the 出门条
  // itself, over the notification centre every account reaches - a safety
  // manager may hold 「安全验收」 without the exit's own page, which would
  // turn the record link away (plan D3). The window offers 【打开原记录】 to
  // whoever may open that page.
  const exitPass =
    text(data.exit_pass) ??
    (raw?.startsWith("/") ? new URL(raw, "https://office.mse-trace.local").searchParams.get("exit_pass") : null);
  if (exitPass && parseExitPassParam(exitPass)) {
    return `/notifications?exit_pass=${encodeURIComponent(exitPass)}`;
  }

  if (raw?.startsWith("/")) {
    const parsed = new URL(raw, "https://office.mse-trace.local");
    const query = parsed.searchParams;

    if (parsed.pathname === "/field-staff") {
      const task = query.get("task") ?? text(data.task_id);
      if (task) return `/field-tasks?task=${encodeURIComponent(task)}`;
      const incident = query.get("incident") ?? text(data.incident_id);
      if (incident) return `/hazard-rectifications?incident=${encodeURIComponent(incident)}`;
      const record = query.get("record");
      const outgoing = query.get("outgoing") ?? (record === "outgoing" ? text(data.record_id) : null);
      if (outgoing) return `/material-outgoing?record=${encodeURIComponent(outgoing)}`;
      // 门岗记录 (C22): the office reads it under EHS › 门岗记录 (HD9).
      const gate = query.get("gate_incident");
      if (record === "gate" && gate) {
        return `/gate-records?gate_incident=${encodeURIComponent(gate)}`;
      }
      // A record's conversation, linked for the phone (2026-10-09).
      const chat = parseChatParam(query.get("chat"));
      if (chat) return recordPage(chat.kind, chat.recordId);
      // A daily report or a document returned from a package (JB193 五 4)
      // has no conversation of its own: the notice opens the record itself.
      const returned = /^(DAILY_REPORT|DOCUMENT):(.+)$/.exec(query.get("chat") ?? "");
      if (returned) return recordPage(returned[1], returned[2]);
      if (record === "disposal") {
        const id = text(data.record_id);
        return id ? `/waste-clearance?kind=disposal&record=${encodeURIComponent(id)}` : "/waste-clearance?kind=disposal";
      }
      // 废料出场 (JB215): 「收运时间已确认」 sent to an office applicant with
      // the phone's link before the server sent the office one - it opens the
      // record on 环保材料出场, or the list when the notice names none.
      if (record === "waste") {
        const id = query.get("record_id") ?? text(data.record_id);
        const project = text(data.project_id);
        if (!id) return "/waste-outgoing";
        const page = `/waste-outgoing?record=${encodeURIComponent(id)}`;
        return project ? `${page}&project=${encodeURIComponent(project)}` : page;
      }
      return null;
    }

    const session = text(data.session_id);
    if (parsed.pathname === "/weighing" && session) {
      return `/weighing/${encodeURIComponent(session)}`;
    }

    // `/waste-outgoing?dispatch=<order>` (收运时间, 回收订单状态, 派车 ...) is
    // kept as it is: that page opens the order's application, or an order
    // made before applications itself (JB405, 客户 12-12 事项 8 - it used to
    // open the builder's 废料订单 page, which is gone).

    // 结算单已开出 / 已记录付款 filed for the contractor before JB207-4 linked
    // the recycler's `/settlements/<id>`, which the contractor's portal turns
    // away (JB215). The server sent that link only on these cards (they carry
    // the settlement's number and its load), so they open 付款凭证 found by
    // the number, as the new ones do. Nothing stored is rewritten.
    const settlementNo = text(data.settlement_no);
    if (/^\/settlements\/[^/]+$/.test(parsed.pathname) && settlementNo && text(data.dispatch_id)) {
      const project = text(data.project_id);
      const proofs = `/payment-proofs?search=${encodeURIComponent(settlementNo)}`;
      return project ? `${proofs}&project=${encodeURIComponent(project)}` : proofs;
    }

    // The section the notice is about (`/company-settings#mse-access`, JB220)
    // is kept: without it the notice opened the top of a long page.
    // JB348 (客户 12-07 事项 1): a page that moved opens at its new address -
    // 「新的注册申请」 stored `/companies/signups?open=<id>`, which a click
    // opened as company "signups" (「找不到这条记录」).
    return currentOfficeHref(`${parsed.pathname}${parsed.search}${parsed.hash}`);
  }

  // A message on a record (2026-10-09): its kind and id say which page.
  // JB97: or the record the notice is about (`subject_kind` / `subject_id`).
  const recordKind = text(data.record_kind) ?? text(subject?.kind);
  const recordId = text(data.record_id) ?? text(subject?.id);
  if (recordKind && recordId) {
    const page = recordPage(recordKind, recordId);
    if (page) return page;
  }

  const approval = text(data.approval_id);
  if (approval) return `/approvals?approval=${encodeURIComponent(approval)}`;

  // A safety-incident broadcast sent before it carried an href.
  const incident = data.entity === "safety_incident" ? text(data.id) : null;
  if (incident) return `/hazard-rectifications?incident=${encodeURIComponent(incident)}`;

  return null;
}

/** ``officeNotificationHref`` for a notice row as the server sends it (JB97). */
export function officeNoticeHref(notice: {
  data: Record<string, unknown>;
  subject_kind?: string | null;
  subject_id?: string | null;
}): string | null {
  return officeNotificationHref(notice.data, { kind: notice.subject_kind, id: notice.subject_id });
}
