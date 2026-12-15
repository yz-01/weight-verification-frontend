/**
 * JB407 (客户 12-12b 事项2): the yard's order window, simplified.
 *
 * 1 「为什么不能安排当天收运？必须允许当天处理。」
 * 2 「为什么安排司机之前必须新增回收场？」 (one active 回收场 is used silently)
 * 4 「如果回收商接受建筑商提出的时间，就可以直接安排司机」
 * 5 「只有需要更改时间时，才要求建筑商重新确认」
 * 6 (Lucas 12-12) the site sent no time → the yard picks it and 派车 at once
 * 7 「请尽量简化整个业务流程，减少不必要的操作」
 *
 * Server side: waste/tests/test_jb407_order_flow.py.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import en from "@/messages/en.json";
import ms from "@/messages/ms.json";
import zhTW from "@/messages/zh-TW.json";
import zh from "@/messages/zh.json";

const read = (file: string) =>
  readFileSync(path.join(process.cwd(), file), "utf8").replace(/\r\n/g, "\n");

const incoming = read("src/components/incoming/incoming.tsx");
const panel = read("src/components/tasks/assign-trip.tsx");
const service = read("src/services/waste-outgoing.service.ts");

const KEYS = [
  "siteTime",
  "noSiteTime",
  "agreedTime",
  "pickTime",
  "pickTimeHint",
  "pickTimeFirst",
  "changeTime",
  "newTime",
  "changeHint",
  "saveTime",
  "keepTime",
  "waiting",
  "send",
  "descriptionPickTime",
  "descriptionWaiting",
] as const;

describe("JB407 order window", () => {
  it("1: the time boxes take later today - no 24-hour floor", () => {
    expect(incoming).not.toContain("24 * 60 * 60 * 1000");
    expect(incoming).not.toContain("min={localDateTimeInput()}");
    expect(incoming).toContain("min={earliestInput()}");
    expect(incoming).toContain("return localDateTimeInput(new Date());");
    // Default: the next half hour from now.
    expect(incoming).toContain("date.setMinutes(date.getMinutes() < 30 ? 30 : 60);");
  });

  it("2: one active 回收场 is used without a picker", () => {
    expect(panel).toContain(
      "const siteRows = (sites.data?.results ?? []).filter((row) => row.is_active !== false);",
    );
    expect(panel).toContain("const chosenSite = site || (siteRows.length === 1 ? siteRows[0].id : \"\");");
    expect(panel).toContain(") : siteRows.length !== 1 && (");
  });

  it("4: an agreed time shows read-only with 派车 straight away, no 改收运时间 in the way", () => {
    expect(incoming).toContain('{siteTime ? df.dateTime(siteTime) : t("jb407.noSiteTime")}');
    expect(incoming).toContain("const siteTime = load.requested_collection_at ?? null;");
    expect(incoming).toContain(
      '<AssignTripPanel load={load} onAssigned={onDone} assignLabel={t("jb407.send")} />',
    );
    expect(incoming).not.toContain('t("incoming.order.proposeTime")');
  });

  it("5: 【需要改时间】 opens the box; the server decides same vs different", () => {
    expect(incoming).toContain('{t("jb407.changeTime")}');
    expect(incoming).toContain("setChanging(true);");
    expect(incoming).toContain("{!waitingForContractor &&\n              !changing &&");
    expect(service).toContain("export async function saveCollectionTime(");
    expect(service).toContain('dispatch.confirmed_collection_at ? "jb407.toast.timeSaved" : "incoming.toast.collectionProposed"');
  });

  it("6: no site time → the time box and 派车 together, one press saves both", () => {
    expect(incoming).toContain(
      "load.state === \"ACCEPTED\" && !agreedAt && !load.proposed_collection_at;",
    );
    expect(incoming).toContain('blockedReason={proposedAt ? undefined : t("jb407.pickTimeFirst")}');
    // Walk 12-12b: the time rides on the 派车 request itself, so a refused
    // 派车 saves no time (the server writes both or neither).
    expect(incoming).toContain(
      "collectionAt={proposedAt ? new Date(proposedAt).toISOString() : undefined}",
    );
    expect(incoming).not.toContain("beforeAssign");
    expect(panel).toContain("...(collectionAt ? { collection_at: collectionAt } : {}),");
    expect(panel).not.toContain("beforeAssign");
    expect(panel).toContain("if (blockedReason) {");
  });

  it("walk 12-12b: a driver or lorry on another trip is refused in the reader's words", () => {
    for (const messages of [zh, zhTW, en, ms]) {
      const api = (messages as unknown as { errors: { api: Record<string, string> } }).errors.api;
      expect(api.driver_on_trip).toContain("{task_no}");
      expect(api.vehicle_on_trip).toContain("{task_no}");
    }
    expect(zh.errors.api.driver_on_trip).toContain("你");
    expect(zh.errors.api.driver_on_trip).not.toContain("您");
    // JB426 walk fix (「仅拦截同一辆车尚未完成当前任务时的重复派车」): the sentence
    // also names 第N车 of which order, through ICU placeholders; those names
    // (lower case) are not words the reader sees.
    expect(zh.errors.api.driver_on_trip.replace(/[a-z_]+/g, "")).not.toMatch(/[A-Za-z]{3,}/);
    expect(zh.errors.api.vehicle_on_trip).toContain("第{trip_no}车");
  });

  it("7: the 「已接受，不需要再接受」 line is gone", () => {
    expect(incoming).not.toContain('t("incoming.order.autoAccepted")');
  });

  it("says it in four languages, 你 never 您", () => {
    for (const messages of [zh, zhTW, en, ms]) {
      const group = (messages as unknown as { jb407: Record<string, unknown> }).jb407;
      for (const key of KEYS) expect(typeof group[key], key).toBe("string");
      expect((group.toast as Record<string, string>).timeSaved).toBeTruthy();
      expect(group.waiting as string).toContain("{time}");
      expect(group.descriptionPickTime as string).toContain("{order}");
      const audit = (messages as unknown as { audit: { operation: Record<string, string> } }).audit
        .operation;
      expect(audit.collection_time_set_by_recycler).toBeTruthy();
    }
    expect(JSON.stringify(zh.jb407)).not.toContain("您");
    expect(JSON.stringify(zhTW.jb407)).not.toContain("您");
    expect(zh.jb407.send).toBe("派车");
    expect(zh.jb407.changeTime).toBe("需要改时间");
  });
});
