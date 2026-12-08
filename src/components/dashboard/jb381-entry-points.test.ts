import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { cardHref } from "@/lib/headquarters-links";

/**
 * JB381 (客户 12-07 事项 34): 「请确保关闭模块后，相关菜单、子菜单及操作入口全部
 * 同步关闭」 - the entry points outside the menu.
 */

const SRC = path.resolve(__dirname, "../..");
const read = (file: string) => readFileSync(path.join(SRC, file), "utf8");

describe("entry points close with their module", () => {
  it("the head office 在场人数 figure opens 人员进场 only while it is on", () => {
    expect(cardHref("on_site_now", { project: "p1", date: "2026-12-07" })).toBe("/attendance?project=p1");
    expect(cardHref("on_site_now", { project: "p1", date: "2026-12-07", off: ["geofences"] })).toBe(
      "/attendance?project=p1",
    );
    expect(cardHref("on_site_now", { project: "p1", date: "2026-12-07", off: ["attendance"] })).toBeNull();
  });

  it("every 在场人数 link passes the company's closed modules", () => {
    expect(read("components/dashboard/headquarters-figures.tsx")).toContain("off: data.modules_off");
    expect(read("components/dashboard/headquarters-reference.tsx")).toContain("off: data.modules_off");
    expect(read("components/dashboard/headquarters-work.tsx")).toContain("off: data.modules_off");
    expect(read("components/dashboard/headquarters-work.tsx")).not.toContain('?? "/attendance"');
    expect(read("components/dashboard/headquarters-map.tsx")).toContain("off: user?.modules_off");
  });

  it("a field task's 「已转为顾问申请」 link goes with 顾问申请", () => {
    for (const file of ["components/contractor-ops/operations-workspaces.tsx", "components/dashboard/field-task-sheet.tsx"]) {
      expect(read(file)).toContain(
        'const sentOn = companyModulesOff(user).has("consultant_applications") ? null : row.consultant_application ?? null;',
      );
    }
  });
});
