/**
 * JB324 / JB325 / JB327–JB333 (客户 12-03 事项 2, 3, 5, 6, 7, 9, 10, 11): Multi
 * Engine packs each record's own complete PDF; 施工准证 is 施工准证 in packs
 * and in 报表中心.
 *
 * 「目前施工准证打包后显示为「整改」，请修正业务类型名称」「将资料包类型中的「安全
 * 事故证据」调整为「安全管理资料」，涵盖施工准证、整改记录及安全事故证据」.
 */

import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { packageKindKey, packageKindName } from "@/lib/package-items";
import en from "@/messages/en.json";
import ms from "@/messages/ms.json";
import zhTW from "@/messages/zh-TW.json";
import zh from "@/messages/zh.json";

const ROOT = path.resolve(__dirname, "../../..");
const read = (file: string) => readFileSync(path.join(ROOT, file), "utf8").replace(/\r\n/g, "\n");
const CATALOGUES = { zh, "zh-TW": zhTW, en, ms } as const;

function words(catalogue: unknown, key: string): unknown {
  return key.split(".").reduce<unknown>((node, part) => (node as Record<string, unknown> | undefined)?.[part], catalogue);
}

const fake = (catalogue: unknown) => {
  const t = ((key: string) => String(words(catalogue, `multiEngine.${key}`))) as ((key: string) => string) & {
    has: (key: string) => boolean;
  };
  t.has = (key: string) => typeof words(catalogue, `multiEngine.${key}`) === "string";
  return t;
};

describe("JB327: a packed 施工准证 is named 施工准证, not 整改", () => {
  it("reads hazard_kind PERMIT as 施工准证 and a rectification as 整改", () => {
    expect(packageKindKey({ record_kind: "HAZARD", hazard_kind: "PERMIT" })).toBe("PERMIT");
    expect(packageKindKey({ record_kind: "HAZARD", hazard_kind: "HAZARD" })).toBe("HAZARD");
    expect(packageKindKey({ record_kind: "HAZARD" })).toBe("HAZARD");
    // A 材料出场 is never a permit, whatever it carries.
    expect(packageKindKey({ record_kind: "MATERIAL_OUTGOING", hazard_kind: "PERMIT" })).toBe("MATERIAL_OUTGOING");
    expect(packageKindName(fake(zh), { record_kind: "HAZARD", hazard_kind: "PERMIT" })).toBe("施工准证");
    expect(packageKindName(fake(zh), { record_kind: "HAZARD", hazard_kind: "HAZARD" })).toBe("整改");
  });

  it("has the word in all four languages, the same as the record centre's", () => {
    for (const [locale, catalogue] of Object.entries(CATALOGUES)) {
      expect(typeof words(catalogue, "multiEngine.kind.PERMIT"), locale).toBe("string");
      expect(words(catalogue, "multiEngine.kind.PERMIT"), locale).toBe(words(catalogue, "archiveQueue.kind.PERMIT"));
    }
    expect(en.multiEngine.kind.PERMIT).toBe("Permit to work");
  });

  it("every screen that lists a package's records passes the item whole to packageKindName", () => {
    for (const file of [
      "src/components/contractor-ops/multi-engine.tsx",
      "src/components/contractor-ops/package-review.tsx",
      "src/components/contractor-ops/package-exchange.tsx",
      "src/components/package-link/package-link.tsx",
    ]) {
      const source = read(file);
      expect(source, file).toMatch(/packageKindName\((t|kinds), item\)/);
    }
  });
});

describe("JB327: 「安全事故证据」 is now 「安全管理资料」", () => {
  it("renames the type in all four languages and keeps its code", () => {
    expect(zh.multiEngine.type.SAFETY_INCIDENT).toBe("安全管理资料");
    expect(zhTW.multiEngine.type.SAFETY_INCIDENT).toBe("安全管理資料");
    expect(en.multiEngine.type.SAFETY_INCIDENT).toBe("Safety management records");
    expect(ms.multiEngine.type.SAFETY_INCIDENT).toBe("Rekod pengurusan keselamatan");
    expect(read("src/interfaces/contractor-ops.ts")).toContain('"SAFETY_INCIDENT"');
  });

  it("says what it covers under the type picker when it is chosen", () => {
    expect(zh.jb331.safetyTypeHint).toBe("施工准证、整改记录及安全事故证据");
    for (const [locale, catalogue] of Object.entries(CATALOGUES)) {
      expect(typeof words(catalogue, "jb331.safetyTypeHint"), locale).toBe("string");
    }
    const source = read("src/components/contractor-ops/multi-engine.tsx");
    expect(source).toMatch(/value === "SAFETY_INCIDENT" && \(\s*<p[^>]*data-safety-type-hint/);
  });
});
