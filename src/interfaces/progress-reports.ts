/**
 * 日报告, 项目进度摘要 and the 现场照片 list behind them (2026-10 B17).
 * Mirrors `contractor_ops/progress_reports.py`.
 */

/** One progress photograph with the record and 施工分类 it belongs to. */
export interface ProgressPhoto {
  id: string;
  image: string;
  watermarked: string | null;
  caption: string;
  captured_at: string | null;
  latitude: string | null;
  longitude: string | null;
  project: string;
  project_name: string;
  /** The progress record the photo was taken for. */
  progress: string;
  /** Null while the record is 待归类 (J40). */
  phase: string | null;
  phase_name: string | null;
  /** Null when the site left it out (H5/H11, HD2). */
  percent_complete: string | null;
  /** The record's note from the site (H14), on the card as well as the detail. */
  description?: string;
}

/**
 * One progress record in a daily report (H15, HD12): the site's note and all
 * its photographs.
 */
export interface DailyReportEntry {
  id: string;
  /** JB346: the record's own number - the entry opens it. */
  record_no?: string;
  captured_at: string | null;
  phase: string | null;
  phase_name: string | null;
  /** Null when the site left it out (HD2). */
  percent_complete: string | null;
  /** The site's note (H14) - what 「带入这几天的备注」 brings in. */
  description: string;
  status: string;
  recorded_by_name: string | null;
  /** Deleted after the report was saved: the report still holds it (D4). */
  is_deleted?: boolean;
  photos: ProgressPhoto[];
}

/**
 * A daily report: every progress record and photograph of its days (H15,
 * HD12), frozen when saved. A list row (`compact`) carries the counts only;
 * `entries` and `photos` arrive when one report is opened.
 */
export interface DailyReport {
  /** Record No. (I6): `FT-<project>-001`, running on per project. */
  record_no?: string;
  /** Edited since it was written: the gold 「已修改」 (J20). */
  was_corrected?: boolean;
  id: string;
  project: string;
  project_name: string;
  /** 日报名称 */
  name: string;
  body: string;
  /**
   * JB336 (客户 12-03 事项 14): the formatted 「内容」, cleaned by the server to
   * h2 / h3 / p / strong / ul / ol / li / span.fs-small|fs-large / text-align.
   * Empty for a report written before: show `body` as it always was.
   */
  body_html?: string;
  /** JB336 「电子签名」 of the 填写人: the drawn picture (white), who and when. */
  signature_url?: string | null;
  signed_name?: string;
  signed_at?: string | null;
  /** The first day the report covers. */
  report_date: string;
  /** The last day; null when the report covers `report_date` only. */
  end_date: string | null;
  photos: ProgressPhoto[];
  photo_count: number;
  /** J34-11: the first photographs' thumbnails, for the list's photo strip. */
  photo_thumbs?: string[];
  record_count: number;
  entries: DailyReportEntry[];
  /** When its records were collected; null for a report from before H15 (photos ticked by hand). */
  collected_at: string | null;
  author: string | null;
  author_name: string | null;
  /**
   * 填写人 and 修改记录 (I29, ID69): every write, change, export and removal,
   * oldest first, recorded by the server from the signed-in account. Empty
   * in a list (compact) and for a report written before I29.
   */
  signatures?: DailyReportSignature[];
  created_at: string;
  updated_at: string;
}

/** JB336: SIGN - the 填写人's 电子签名 drawn (again). */
export type DailyReportSignatureAction = "CREATE" | "UPDATE" | "EXPORT" | "DELETE" | "SIGN";

export interface DailyReportSignature {
  id: string;
  action: DailyReportSignatureAction;
  signer_name: string;
  /** The account: its sign-in email. */
  signer_account: string;
  signed_at: string;
  /** Confirmed with the sign-off PIN. */
  pin_verified: boolean;
  detail: string;
}

export interface DailyReportPayload {
  project: string;
  name: string;
  body: string;
  report_date: string;
  end_date: string | null;
  /** 「重新整理」: collect the report's days again when saving. */
  recollect?: boolean;
  /** JB336: the formatted body (the server cleans it and derives `body`). */
  body_html?: string;
  /** JB336: a new 电子签名, `data:image/png;base64,…`; left out keeps the one there. */
  signature?: string;
}

/**
 * What an opened report's 上一篇 / 下一篇 turn through (JB175): every report
 * of one project in one month - the month of the last day a report covers -
 * oldest first. Ids, names and days only; each is read in full when turned to.
 */
export interface DailyReportMonthBook {
  project: { id: string; code: string; name: string };
  /** `YYYY-MM`. */
  month: string;
  /** The months this project has reports in, oldest first (上个月 / 下个月). */
  months: string[];
  reports: Pick<DailyReport, "id" | "name" | "record_no" | "report_date" | "end_date">[];
}

/** Which month book: the one a report is in, or a project's month. */
export type DailyReportMonthBookQuery = { report: string } | { project: string; month: string };

/** What a report of these days would hold, before it is saved. */
export interface DailyReportCollection {
  entries: DailyReportEntry[];
  record_count: number;
  photo_count: number;
}

export type SummaryBlockType = "text" | "photos" | "number" | "chart";

export interface SummaryTextBlock {
  id: string;
  type: "text";
  text: string;
}

export interface SummaryPhotosBlock {
  id: string;
  type: "photos";
  caption: string;
  photo_ids: string[];
  /** Filled in by the server on the way out; never sent back. */
  photos?: ProgressPhoto[];
}

export interface SummaryNumberBlock {
  id: string;
  type: "number";
  label: string;
  value: string;
  unit: string;
  note: string;
}

export interface SummaryChartPoint {
  label: string;
  value: number | string;
}

export interface SummaryChartBlock {
  id: string;
  type: "chart";
  chart: "bar" | "line";
  title: string;
  series: string;
  points: SummaryChartPoint[];
}

export type SummaryBlock =
  | SummaryTextBlock
  | SummaryPhotosBlock
  | SummaryNumberBlock
  | SummaryChartBlock;

export interface ProgressSummary {
  id: string;
  project: string;
  project_name: string;
  title: string;
  blocks: SummaryBlock[];
  author: string | null;
  author_name: string | null;
  updated_by_name: string | null;
  created_at: string;
  updated_at: string;
  /** JB25: 【确认归档】 - locked, and only then printed and sent. Optional: older answers. */
  archived_at?: string | null;
  archived_by_name?: string | null;
}
