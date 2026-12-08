/**
 * JB352 (客户 12-07 事项 5, 图 7): the tick boxes of 填写日报告.
 *
 * 「日报告目前无法勾选照片及相关现场记录。请检查并恢复原有的资料勾选功能，确保选中的
 * 照片及现场记录能够完整显示在日报告预览、PDF 导出及打印文件中。」
 *
 * The form lists what the days hold (H15: every record and photograph) and
 * remembers only what the writer UNticked - so everything starts ticked (a
 * report saved without touching a box is the report H15 made), whatever
 * 「重新整理」 finds later comes in ticked, and what he unticked stays
 * unticked while the days are read again. The ids sent on saving are the
 * ticked ones (`chosenIds`); the server checks each and keeps only those.
 *
 * - A record unticked takes its photographs out with it (they show unticked);
 *   ticking it again brings back the photographs that were ticked under it.
 * - Ticking a photograph of an unticked record brings that record back with
 *   that one photograph.
 * - A ticked record whose photographs are all unticked stays, with its note.
 * - Something deleted since the report was saved (D4, `is_deleted`) may stay
 *   ticked or be unticked, but once unticked it cannot be ticked again - the
 *   server refuses a deleted record or photograph.
 */
import type { DailyReportEntry, ProgressPhoto } from "@/interfaces/progress-reports";

/** What the writer unticked: record ids and photograph ids. */
export interface Unticked {
  records: ReadonlySet<string>;
  photos: ReadonlySet<string>;
}

export const NOTHING_UNTICKED: Unticked = { records: new Set(), photos: new Set() };

/**
 * A saved report's ticks, from its `candidates`. A photograph under an
 * unticked record is not remembered as unticked itself - ticking the record
 * again brings it back - unless it was deleted (it could not come back).
 */
export function untickedFrom(candidates: readonly DailyReportEntry[]): Unticked {
  const records = new Set<string>();
  const photos = new Set<string>();
  for (const entry of candidates) {
    const recordOut = entry.chosen === false;
    if (recordOut) records.add(entry.id);
    for (const photo of entry.photos) {
      if (photo.chosen !== false) continue;
      if (!recordOut || photo.is_deleted) photos.add(photo.id);
    }
  }
  return { records, photos };
}

export function recordTicked(unticked: Unticked, entry: DailyReportEntry): boolean {
  return !unticked.records.has(entry.id);
}

export function photoTicked(unticked: Unticked, entry: DailyReportEntry, photo: ProgressPhoto): boolean {
  return recordTicked(unticked, entry) && !unticked.photos.has(photo.id);
}

/** Unticked and deleted since the report was saved: it cannot be ticked again. */
export function recordLocked(unticked: Unticked, entry: DailyReportEntry): boolean {
  return Boolean(entry.is_deleted) && !recordTicked(unticked, entry);
}

export function photoLocked(unticked: Unticked, entry: DailyReportEntry, photo: ProgressPhoto): boolean {
  return (Boolean(photo.is_deleted) && unticked.photos.has(photo.id)) || recordLocked(unticked, entry);
}

function withRecord(unticked: Unticked, id: string, out: boolean): Unticked {
  const records = new Set(unticked.records);
  if (out) records.add(id);
  else records.delete(id);
  return { records, photos: unticked.photos };
}

/** The record's own box. */
export function toggleRecord(unticked: Unticked, entry: DailyReportEntry): Unticked {
  if (recordTicked(unticked, entry)) return withRecord(unticked, entry.id, true);
  if (recordLocked(unticked, entry)) return unticked;
  return withRecord(unticked, entry.id, false);
}

/** A photograph's own box. */
export function togglePhoto(unticked: Unticked, entry: DailyReportEntry, photo: ProgressPhoto): Unticked {
  const photos = new Set(unticked.photos);
  if (photoTicked(unticked, entry, photo)) {
    photos.add(photo.id);
    return { records: unticked.records, photos };
  }
  if (photoLocked(unticked, entry, photo)) return unticked;
  photos.delete(photo.id);
  if (recordTicked(unticked, entry)) return { records: unticked.records, photos };
  // The record comes back with this photograph only.
  for (const other of entry.photos) if (other.id !== photo.id) photos.add(other.id);
  const records = new Set(unticked.records);
  records.delete(entry.id);
  return { records, photos };
}

/** 【全选】 of one record: the record and every photograph that can be ticked. */
export function tickGroup(unticked: Unticked, entry: DailyReportEntry): Unticked {
  if (recordLocked(unticked, entry)) return unticked;
  const records = new Set(unticked.records);
  records.delete(entry.id);
  const photos = new Set(unticked.photos);
  for (const photo of entry.photos) {
    // A deleted photograph already unticked stays out: it cannot come back.
    if (photo.is_deleted && unticked.photos.has(photo.id)) continue;
    photos.delete(photo.id);
  }
  return { records, photos };
}

/** 【全不选】 of one record: the record and its photographs out. */
export function untickGroup(unticked: Unticked, entry: DailyReportEntry): Unticked {
  const records = new Set(unticked.records);
  records.add(entry.id);
  const photos = new Set(unticked.photos);
  for (const photo of entry.photos) photos.add(photo.id);
  return { records, photos };
}

/** 【全选】 / 【全不选】 over everything shown. */
export function tickAll(unticked: Unticked, entries: readonly DailyReportEntry[]): Unticked {
  return entries.reduce(tickGroup, unticked);
}

export function untickAll(unticked: Unticked, entries: readonly DailyReportEntry[]): Unticked {
  return entries.reduce(untickGroup, unticked);
}

/** What is ticked, as the server takes it - in the order shown. */
export function chosenIds(
  unticked: Unticked,
  entries: readonly DailyReportEntry[],
): { chosen_record_ids: string[]; chosen_photo_ids: string[] } {
  const kept = entries.filter((entry) => recordTicked(unticked, entry));
  return {
    chosen_record_ids: kept.map((entry) => entry.id),
    chosen_photo_ids: kept.flatMap((entry) =>
      entry.photos.filter((photo) => !unticked.photos.has(photo.id)).map((photo) => photo.id),
    ),
  };
}

/** 「已勾选 N 条记录 · M 张照片（共 X 条 · Y 张）」 */
export function chosenCounts(unticked: Unticked, entries: readonly DailyReportEntry[]) {
  const chosen = chosenIds(unticked, entries);
  return {
    records: chosen.chosen_record_ids.length,
    photos: chosen.chosen_photo_ids.length,
    allRecords: entries.length,
    allPhotos: entries.reduce((sum, entry) => sum + entry.photos.length, 0),
  };
}

/** Only the ticked records and photographs, as the report will show them. */
export function chosenEntries(unticked: Unticked, entries: readonly DailyReportEntry[]): DailyReportEntry[] {
  return entries
    .filter((entry) => recordTicked(unticked, entry))
    .map((entry) => ({ ...entry, photos: entry.photos.filter((photo) => !unticked.photos.has(photo.id)) }));
}
