import { taskStatusView } from "@/components/schedule-planning/task-status";
import type {
  ContractorReportRecord,
  ContractorReportType,
} from "@/interfaces/contractor-report";
import { PACKAGE_PROGRESS } from "@/interfaces/contractor-ops";
import { attendanceRecordHref } from "@/lib/dashboard-cards";
import { recordTarget, type RecordTarget } from "@/lib/record-routes";
import { PHOTO_CATEGORIES, PHOTO_ORIGINS, photoCategoryKey, photoOriginKey } from "@/lib/report-menu";

/**
 * 报表中心 → 报表预览 (2026-10-09). Lucas: 「所有的报表预览，每一项如果有照片
 * 的话就放照片的 previews，然后每一项都可以点进去操作，是每个报表。」
 *
 * Three things a preview row needs beyond its columns, kept here so they can
 * be tested without the screen:
 *
 * - where the row opens (`reportRowTarget`): the record where its own module
 *   opens it - the same links the dashboard and the notifications use;
 * - which module screen that is (`reportRowRoute`), so a row is a link only
 *   for a reader the console would let in;
 * - the words for a column that holds a code (`reportValueKey`): 「DISPOSAL」
 *   and 「COMPLETED」 were printed as they came from the server.
 */

type ReportRow = Record<string, string | number | boolean | null>;

/**
 * Where a row opens: a page, the shared record sheet, or nowhere.
 *
 * Mostly `recordTarget`, the one function every "open this record" asks. Three
 * kinds open better here than there, each on its module's own screen:
 *
 * - a clock-in has no page; it opens that person's day in 人员进场记录, as the
 *   dashboard's 今日进出打卡 does;
 * - an equipment movement opens in 设备进退场, where the office accepts it
 *   (`?movement=`), rather than in the read-only sheet;
 * - a document opens its detail in 文件资料 (`?document=`).
 */
export function reportRowTarget(
  entry: ContractorReportRecord | null | undefined,
): RecordTarget {
  if (!entry?.kind || !entry.id) return null;
  const id = encodeURIComponent(entry.id);
  switch (entry.kind) {
    case "ATTENDANCE":
      return entry.user_id && entry.date
        ? {
            href: attendanceRecordHref({
              user: entry.user_id,
              date: entry.date,
              project: entry.project_id ?? undefined,
            }),
          }
        : null;
    case "EQUIPMENT_MOVEMENT":
      return { href: `/site-equipment?movement=${id}` };
    case "DOCUMENT":
      return { href: `/documents?document=${id}` };
    // 进度 Claim 报表 (JB258): a row is a Multi Engine Progress Claim package,
    // opened in Multi Engine.
    case "EVIDENCE_PACKAGE":
      return { href: `/evidence-packages?package=${id}` };
    // 项目进度摘要 opens on the progress page's own tab, at that summary (I8).
    case "PROGRESS_SUMMARY":
      return {
        href: `/progress?tab=summary&summary=${id}${
          entry.project_id ? `&project=${encodeURIComponent(entry.project_id)}` : ""
        }`,
      };
    default:
      return recordTarget(entry.kind, entry.id);
  }
}

/** The module screen behind a record sheet, for the route check. */
const SHEET_ROUTES: Record<string, string> = {
  PROGRESS: "/progress",
  SITE_EQUIPMENT: "/site-equipment",
  EQUIPMENT_MOVEMENT: "/site-equipment",
  DELIVERY_NOTE: "/receipts",
};

/**
 * The path the console's route guard is asked about before a row is a link:
 * the page itself, or the module a record sheet belongs to.
 */
export function reportRowRoute(target: RecordTarget): string | null {
  if (!target) return null;
  if ("href" in target) return target.href.split("?", 1)[0];
  return SHEET_ROUTES[target.sheet] ?? null;
}

/** The columns that name a row, first match wins - for the viewer and the label. */
const REFERENCE_COLUMNS = [
  "reference_no",
  "return_note_no",
  "receipt_no",
  "incident_no",
  "application_no",
  "document_no",
  "equipment",
  "worker",
  "phase",
  "task",
  "target_name",
  "file_name",
  // A daily report and a summary are named, not numbered (I8).
  "name",
  "title",
] as const;

export function reportRowReference(row: ReportRow): string {
  for (const key of REFERENCE_COLUMNS) {
    const value = row[key];
    if (value !== null && value !== undefined && value !== "") return String(value);
  }
  return "";
}

/** Reference numbers: wide enough to read whole, and never clamped. */
export const REPORT_REFERENCE_COLUMNS: ReadonlySet<string> = new Set([
  "reference_no",
  "incident_no",
  "application_no",
  "document_no",
  // J29: the RN, the delivery, and the delivery a return came from.
  "return_note_no",
  "receipt_no",
  "source_receipt_no",
]);

/** Each report's statuses, in the words its own module uses. */
const STATUS_NAMESPACE: Partial<Record<ContractorReportType, string>> = {
  progress: "contractorOps.progressStatus",
  safety: "safetyRectification.status",
  consultant: "consultantWorkflow.status",
  documents: "documents.status",
  // I11 (ID27): the four new reports, worded as their own pages word them.
  field_tasks: "contractorOps.taskStatus",
  material_outgoing: "contractorOps.outgoingStatus",
  // JB258: a Progress Claim package's 状态, as Multi Engine's list words it.
  claims: "multiEngine.state",
  sundry_claims: "sundryClaim.status",
};

/** Columns that hold a code, wherever they appear. */
const COLUMN_NAMESPACE: Record<string, string> = {
  // 设备检验 (JB330): 合格 / 不合格, and 有效 / 30 天内到期 / 已过期 / 不合格.
  result: "documents.inspection.result",
  validity: "jb330.state",
  // 材料取样 (JB334): 未检测 / 合格 / 不合格 / 部分.
  test_state: "jb334.state",
  final_decision: "consultantWorkflow.status",
  // 清运与回收报表's 结算状态 (JB287): 未核对 / 准备结算 / 结算完毕 ...
  settlement_status: "jb287.state",
  // 进度 Claim 报表's 结算状态 (JB298): 待核对 / 已核对 / 已结算 / 待归档 / 不需要结算.
  claim_settle_state: "jb298.state",
  event: "attendance.event",
  geofence_result: "fieldStaffPwa.attendance.geofence",
  direction: "contractorOps.direction",
  ocr_status: "siteDisposal.ocr",
  target_type: "contractorReports.value.targetType",
  period: "businessTargets.period",
  task_type: "contractorOps.taskType",
  claim_kind: "claims.kind",
  payment_state: "claims.payment",
  submit_to: "sundryClaim.submitTo",
  // 报表中心 › 施工准证 (JB329b, 客户 12-03 事项 7): 待审批 / 已批准 / 已退回, as the
  // 施工准证 screens say them - never 整改's 已验收.
  permit_status: "permits.status",
};

/** 记录类型 of the recycling report: the two tabs of 清运与回收. */
const RECORD_TYPE_KEYS: Record<string, string> = {
  DISPOSAL: "wasteClearance.kind.disposal",
  RECYCLE_ORDER: "wasteClearance.kind.dispatch",
};

/**
 * The message key for a cell that holds a code, or `null` for a cell that is
 * already the reader's text (a name, a number, a date).
 */
export function reportValueKey(
  reportType: ContractorReportType,
  column: string,
  value: string | number | boolean | null,
  row: ReportRow,
): string | null {
  if (typeof value === "boolean") {
    return value ? "contractorReports.value.yes" : "contractorReports.value.no";
  }
  if (value === null || value === "") return null;
  const code = String(value);
  if (reportType === "photos") {
    // 业务分类 and 照片来源 (JB29): a code is worded here; the server's rows
    // already carry the reader's words, which are shown as they are.
    if (column === "category") {
      return (PHOTO_CATEGORIES as readonly string[]).includes(code) ? photoCategoryKey(code) : null;
    }
    if (column === "origin") {
      return (PHOTO_ORIGINS as readonly string[]).includes(code) ? photoOriginKey(code) : null;
    }
    return null;
  }
  if (column === "record_type") return RECORD_TYPE_KEYS[code] ?? null;
  if (column === "status") {
    if (reportType === "recycling") {
      return row.record_type === "DISPOSAL"
        ? `siteDisposal.status.${code}`
        : `dispatches.state.${code}`;
    }
    if (reportType === "schedule") {
      const view = taskStatusView({
        schedule_status: code as Parameters<typeof taskStatusView>[0]["schedule_status"],
        delay_days: 0,
      });
      return `schedulePlanning.status.${view.key}`;
    }
    if (reportType === "target") {
      return `businessTargets.status.${code === "ACTIVE" ? "active" : "inactive"}`;
    }
    // 进度 Claim 报表: 已完成（已归档） as Multi Engine's list says it (JB252).
    if (reportType === "claims" && code === "COMPLETED") return "jb252.stateCompleted";
    const namespace = STATUS_NAMESPACE[reportType];
    return namespace ? `${namespace}.${code}` : null;
  }
  const namespace = COLUMN_NAMESPACE[column];
  return namespace ? `${namespace}.${code}` : null;
}

const SCHEDULE_STATUSES = ["NOT_STARTED", "IN_PROGRESS", "DELAYED", "COMPLETED", "COMPLETED_LATE"];

/**
 * 进度 Claim 报表's 审阅 (JB258), as Multi Engine's list words it
 * (`SendStatusWords`, JB252): the server's `claim_report.review_cell` sends
 * the package's review (`jb252.progress`), or `CIRCULATION` for a package only
 * sent to read (`jb252.purpose.CIRCULATION`), then an outside share after
 * `+` - `IN_REVIEW+SENT` reads 「审核处理中 · 已对外发送」.
 */
export function claimReviewKeys(code: string): string[] {
  const [review, ...shares] = code.split("+");
  const first = review === "CIRCULATION" ? "jb252.purpose.CIRCULATION" : `jb252.progress.${review}`;
  return [first, ...shares.filter(Boolean).map((part) => `multiEngine.sendStatus.${part}`)];
}

/** Every 审阅 code the server can send, for the exported file's words. */
export const CLAIM_REVIEW_CODES: readonly string[] = (() => {
  const reviews = [...PACKAGE_PROGRESS, "CIRCULATION"];
  const shares = ["", "STARTED", "SENT"];
  return reviews.flatMap((review) => shares.map((share) => (share ? `${review}+${share}` : review)));
})();

/**
 * The message keys that word one cell, in order (most cells: one), or `null`
 * for a cell that is already the reader's text.
 */
export function reportValueKeys(
  reportType: ContractorReportType,
  column: string,
  value: string | number | boolean | null,
  row: ReportRow,
): string[] | null {
  if (reportType === "claims" && column === "review" && typeof value === "string" && value) {
    return claimReviewKeys(value);
  }
  const key = reportValueKey(reportType, column, value, row);
  return key ? [key] : null;
}

/** A cell's words from its keys, or `null` when one of them has no words. */
export function reportValueWords(
  keys: readonly string[] | null,
  word: (key: string) => string | null,
): string | null {
  if (!keys?.length) return null;
  const words = keys.map(word);
  return words.every((text): text is string => Boolean(text)) ? words.join(" · ") : null;
}

/**
 * Every code a column of `reportType` can hold, each with a row that says
 * which namespace words it (a recycling status depends on its row's type).
 */
function columnCodes(
  reportType: ContractorReportType,
  column: string,
  codes: (namespace: string) => string[],
): Array<[string, ReportRow]> {
  const plain = (list: readonly string[]) => list.map((code): [string, ReportRow] => [code, {}]);
  if (reportType === "photos") {
    if (column === "category") return plain(PHOTO_CATEGORIES);
    if (column === "origin") return plain(PHOTO_ORIGINS);
    return [];
  }
  if (column === "record_type") return plain(Object.keys(RECORD_TYPE_KEYS));
  if (reportType === "claims" && column === "review") return plain(CLAIM_REVIEW_CODES);
  if (column === "status") {
    if (reportType === "recycling") {
      return [
        ...codes("siteDisposal.status").map((code): [string, ReportRow] => [code, { record_type: "DISPOSAL" }]),
        ...codes("dispatches.state").map((code): [string, ReportRow] => [code, { record_type: "RECYCLE_ORDER" }]),
      ];
    }
    if (reportType === "schedule") return plain(SCHEDULE_STATUSES);
    if (reportType === "target") return plain(["ACTIVE", "INACTIVE"]);
    if (reportType === "claims") return plain(["DRAFT", "CONFIRMED", "COMPLETED"]);
    const namespace = STATUS_NAMESPACE[reportType];
    return namespace ? plain(codes(namespace)) : [];
  }
  const namespace = COLUMN_NAMESPACE[column];
  return namespace ? plain(codes(namespace)) : [];
}

/**
 * `{column: {code: words}}` for a report's PDF and spreadsheet (10-28): the
 * file printed 「ENTRY」「PENDING」 and 「True」 where the preview said 进场,
 * 待处理 and 是. The server has no message catalogue, so the screen sends the
 * words for every code a column may hold - not only those on the preview's
 * page, since the file holds every row.
 *
 * - `word(key)`: the message, or `null` when the catalogue has none;
 * - `codes(namespace)`: the codes a namespace words;
 * - `units`: the company's units, built-in and added (`useUnitExportValues`).
 */
export function reportColumnValues(
  reportType: ContractorReportType,
  columns: readonly string[],
  word: (key: string) => string | null,
  codes: (namespace: string) => string[],
  units: Record<string, string> = {},
): Record<string, Record<string, string>> {
  const yes = word("contractorReports.value.yes");
  const no = word("contractorReports.value.no");
  const result: Record<string, Record<string, string>> = {};
  for (const column of columns) {
    const values: Record<string, string> = {};
    if (yes) values.true = yes;
    if (no) values.false = no;
    if (column === "unit") Object.assign(values, units);
    for (const [code, row] of columnCodes(reportType, column, codes)) {
      const text = reportValueWords(reportValueKeys(reportType, column, code, row), word);
      if (text) values[code] = text;
    }
    result[column] = values;
  }
  return result;
}

/** The codes a message namespace words (`{"ENTRY": "进场", ...}` → its keys). */
export function messageCodes(
  t: { has: (key: string) => boolean; raw: (key: string) => unknown },
  namespace: string,
): string[] {
  if (!t.has(namespace)) return [];
  const words = t.raw(namespace);
  if (!words || typeof words !== "object") return [];
  return Object.entries(words as Record<string, unknown>)
    .filter(([, value]) => typeof value === "string")
    .map(([code]) => code);
}
