/**
 * JB347 (Lucas 12-04 「不能有空壳功能和不能用的功能」, via the coordinator): the
 * 用户操作记录 window's 附加信息 and 变更内容 listed the server's English field
 * names - `module`, `operation`, `project_id`, `sections` - and their codes
 * (`CONTRACTOR_DASHBOARD`, `dashboard_viewed`). Now:
 *
 * - a key is said in the reader's words (existing words first: 原因, 结果, the
 *   系统设置 rows; then the new `jb347.auditField` group);
 * - a key nothing words is shown as it is to MSE staff and left out for a
 *   customer;
 * - a code value uses the words the product already has (module, operation,
 *   yes / no).
 */
import { createTranslator } from "next-intl";
import { describe, expect, it, vi } from "vitest";

import en from "@/messages/en.json";
import ms from "@/messages/ms.json";
import zhTW from "@/messages/zh-TW.json";
import zh from "@/messages/zh.json";

vi.mock("@/components/providers/auth-provider", () => ({
  useAuth: () => ({ user: null, can: () => false }),
}));

const { auditLines } = await import("@/components/audit/audit-entry-dialog");

function translator(messages: Record<string, unknown>, locale: string) {
  const t = createTranslator({ locale, messages }) as unknown as ((key: string) => string) & {
    has: (key: string) => boolean;
  };
  return t;
}

const context = {
  module: "CONTRACTOR_DASHBOARD",
  operation: "dashboard_viewed",
  date: "2026-12-04",
  project_id: "533a51f2-4f71-45ae-9c81-efd95d8ea9d1",
  sections: ["overview", "activity"],
  reason: "测试",
  notified: true,
};

describe("附加信息 in the reader's words", () => {
  it("a customer sees words, never an English field name or an id", () => {
    const lines = auditLines(context, translator(zh, "zh"), "zh", false);
    const shown = Object.fromEntries(lines.map((l) => [l.key, [l.label, l.words]]));
    expect(shown.module).toEqual(["模块", "仪表板"]);
    expect(shown.operation[0]).toBe("操作");
    expect(shown.date[0]).toBe("日期");
    expect(shown.sections[0]).toBe("看板分区");
    expect(shown.reason[0]).toBe(zh.audit.field.reason);
    expect(shown.notified).toEqual(["已通知", "是"]);
    expect(shown.project_id).toBeUndefined();
    expect(lines.every((l) => !l.raw)).toBe(true);
  });

  it("MSE staff still see a key nothing words, as it is", () => {
    const lines = auditLines(context, translator(zh, "zh"), "zh", true);
    const id = lines.find((l) => l.key === "project_id");
    expect(id).toMatchObject({ label: "project_id", raw: true });
  });

  it("a module code with no words is left out for a customer, spelled for MSE", () => {
    const odd = { module: "SOMETHING_NEW" };
    expect(auditLines(odd, translator(zh, "zh"), "zh", false)).toEqual([]);
    expect(auditLines(odd, translator(zh, "zh"), "zh", true)[0].words).toBe("SOMETHING_NEW");
  });

  it("变更内容 keys and values: a setting row's own words, yes / no for a switch", () => {
    const changes = {
      "notification.enabled_types": { before: [], after: ["X"] },
      "archive_rules.lock_after_archive": { before: false, after: true },
      status: { before: "OPEN", after: "CLOSED" },
    };
    const lines = auditLines(changes, translator(zh, "zh"), "zh", false);
    const by = Object.fromEntries(lines.map((l) => [l.key, l]));
    expect(by["notification.enabled_types"].label).toBe(zh.adminSystemSettings.field.notification_enabled_types);
    expect(by["archive_rules.lock_after_archive"]).toMatchObject({ label: "归档后锁定", before: "否", after: "是" });
    expect(by.status.label).toBe("状态");
  });

  it("the new words exist in all four languages under the same keys", () => {
    const keys = (m: typeof zh) => [Object.keys(m.jb347.auditField).sort(), Object.keys(m.jb347.auditModule).sort()];
    for (const other of [zhTW, en, ms]) expect(keys(other as typeof zh)).toEqual(keys(zh));
    const lines = auditLines(context, translator(en, "en"), "en", false);
    expect(lines.find((l) => l.key === "module")).toMatchObject({ label: "Module", words: "Dashboard" });
  });
});
