/**
 * JB375 (客户 12-07 事项 28, 图 32): a 工地围栏 saves, or says why under the box.
 *
 * 「圆形围栏：无法保存。多点围栏：无法保存。」 - the server crashed on a name the
 * project already used and the window could only say 「出了点问题」. The server
 * now refuses with a code (backend `site_access.test_jb375_geofence_save`);
 * here: each refusal reads in all four languages, lands under the box it is
 * about (not the server's English), and the window shows it there.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { createTranslator } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "@/interfaces/api";
import { publishTranslator } from "@/lib/i18n-runtime";
import en from "@/messages/en.json";
import ms from "@/messages/ms.json";
import zhTW from "@/messages/zh-TW.json";
import zh from "@/messages/zh.json";
import { api } from "@/services/api-client";

const CATALOGUES = { zh, "zh-TW": zhTW, en, ms } as const;
const PROBLEMS = ["centre", "radius", "points", "too_many_points"] as const;

function source(file: string) {
  return readFileSync(path.join(process.cwd(), "src", file), "utf8");
}

async function refusal(body: unknown): Promise<ApiError> {
  globalThis.fetch = vi.fn(async () =>
    new Response(JSON.stringify(body), { status: 400, headers: { "Content-Type": "application/json" } }),
  ) as unknown as typeof fetch;
  try {
    await api.post("/api/site-geofences/create_geofence/", {}, { silent: true });
  } catch (error) {
    return error as ApiError;
  }
  throw new Error("The save was expected to be refused.");
}

describe("JB375 fence refusals read in every language", () => {
  it.each(Object.entries(CATALOGUES))("%s words each refusal with its values", (locale, messages) => {
    const t = createTranslator({ locale, messages });
    const taken = t("errors.api.geofence_name_taken", { name: "OIL & GAS 工地" });
    expect(taken).toContain("OIL & GAS 工地");
    const lines = [
      taken,
      ...PROBLEMS.map((problem) => t("errors.api.geofence_invalid_shape", { problem, max: 200 })),
      t("errors.api.geofence_primary_conflict"),
      t("errors.api.attendance_already_in", { project: "OIL & GAS", since: "07:12" }),
    ];
    expect(new Set(lines).size).toBe(lines.length);
    for (const line of lines) {
      expect(line).not.toContain("{");
      expect(line).not.toContain("您");
    }
    expect(t("errors.api.geofence_invalid_shape", { problem: "too_many_points", max: 200 })).toContain("200");
  });

  it("says it in the client's words in Chinese", () => {
    const t = createTranslator({ locale: "zh", messages: zh });
    expect(t("errors.api.geofence_name_taken", { name: "工地" })).toBe(
      "这个项目已经有一个叫「工地」的围栏（停用的也算），请换一个名字。",
    );
    expect(t("errors.api.geofence_invalid_shape", { problem: "points", max: 200 })).toContain("至少要 3 个边界点");
  });
});

describe("JB375 the refusal lands under the box", () => {
  beforeEach(() => publishTranslator("zh", zh as unknown as Record<string, unknown>));
  afterEach(() => vi.restoreAllMocks());

  it("puts the Chinese sentence, with the name, under 名称 - not the server's English", async () => {
    const failure = await refusal({
      success: false,
      message: "The geofence cannot be saved as it is.",
      code: "geofence_name_taken",
      values: { name: "工地" },
      errors: {
        name: [{ code: "geofence_name_taken", message: 'This project already has a fence called "工地".' }],
      },
    });
    expect(failure.code).toBe("geofence_name_taken");
    expect(failure.message).toBe("这个项目已经有一个叫「工地」的围栏（停用的也算），请换一个名字。");
    expect(failure.fieldError("name")).toBe(failure.message);
  });

  it("says what a circle lacks under 纬度 / 经度", async () => {
    const failure = await refusal({
      success: false,
      message: "The geofence cannot be saved as it is.",
      code: "geofence_invalid_shape",
      values: { problem: "centre" },
      errors: {
        latitude: [{ code: "geofence_invalid_shape", message: "A circular geofence needs a centre point." }],
        longitude: [{ code: "geofence_invalid_shape", message: "A circular geofence needs a centre point." }],
      },
    });
    expect(failure.fieldError("latitude")).toContain("圆心");
    expect(failure.fieldError("longitude")).toBe(failure.fieldError("latitude"));
  });

  it("the window shows the field sentences under 名称, 纬度, 经度, 半径, the points and 主要区域", () => {
    const window = source("components/site-access/geofence-workspace.tsx");
    for (const field of ["name", "latitude", "longitude", "radius_m", "polygon", "is_primary"]) {
      expect(window).toContain(`fieldError("${field}")`);
    }
    // Shown for the form that was refused, gone once anything changes.
    expect(window).toContain("refusedForm === form");
  });
});
