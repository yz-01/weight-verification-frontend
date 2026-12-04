/**
 * The release browser walk of the 12-03 batch (coordinator, 12-04): the bugs
 * it found, each held here so it stays fixed.
 *
 * The runner has no DOM: the screens are read from their source.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import en from "@/messages/en.json";
import ms from "@/messages/ms.json";
import zhTW from "@/messages/zh-TW.json";
import zh from "@/messages/zh.json";

const src = (path: string) => readFileSync(join(process.cwd(), "src", path), "utf8");

describe("walk list 1", () => {
  it("1. a permit's badge at the top of its window says 已过期 as the list and 审批状态 do", () => {
    const parts = src("components/permits/permit-parts.tsx");
    // Every badge reads the shown status (JB346): none reads the stored one.
    expect(parts).not.toMatch(/<PermitStatusBadge status=\{permit\.status\}/);
    expect(parts).toContain("status={permit ? <PermitStatusBadge status={shownPermitStatus(permit)} /> : undefined}");
    for (const path of ["components/permits/permits-office.tsx", "components/permits/field-permits.tsx"]) {
      for (const badge of src(path).match(/<PermitStatusBadge status=\{[^}]*\}/g) ?? []) {
        expect(badge).toContain("shownPermitStatus(");
      }
    }
  });

  it("2. 杂费报销's list exports and filters 已付款 as it shows it", () => {
    const office = src("components/sundry-claims/sundry-claims-office.tsx");
    const exported = office.slice(office.indexOf("const runExport ="), office.indexOf("return (", office.indexOf("const runExport =")));
    expect(exported).toContain('key: "shown_status"');
    expect(exported).toContain('PAID: t("status.PAID")');
    expect(exported).not.toContain('key: "state"');
    expect(office).toContain('options={(["SUBMITTED", "CONFIRMED", "PAID", "REJECTED", "CANCELLED"] as const)');
    // The report words the server's PAID in the module's own words.
    expect(src("lib/report-preview.ts")).toContain('sundry_claims: "sundryClaim.status"');
    for (const messages of [zh, zhTW, en, ms]) {
      expect((messages.sundryClaim.status as Record<string, string>).PAID).toBeTruthy();
    }
    expect(zh.sundryClaim.status.PAID).toBe("已付款");
  });
});
