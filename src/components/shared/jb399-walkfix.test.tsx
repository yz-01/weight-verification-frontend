/**
 * JB399 walk (12-12).
 *
 * 4. The 材料进场 archive box said 「勾选后，按【确认归档】并输入六位数密码。」 even
 *    when the 签核密码 window (same person, same record) asks no PIN. The words
 *    are true either way now.
 * 8. 系统设置 「签核密码免重复输入时间（分钟）」 61 was refused with the general
 *    「请检查该设置值后重试。」. The server answers `config_out_of_range` with
 *    min / max (platform_settings.tests.test_system_settings), worded as the
 *    other range-limited settings (「请填 1 到 365 之间的整数」).
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { createTranslator } from "next-intl";
import { describe, expect, it } from "vitest";

import en from "@/messages/en.json";
import ms from "@/messages/ms.json";
import zhTW from "@/messages/zh-TW.json";
import zh from "@/messages/zh.json";

const ALL = { zh, "zh-TW": zhTW, en, ms } as const;

describe("JB399.4 walk: the archive box's hint is true with or without a PIN", () => {
  it("says the PIN only when it is asked", () => {
    expect(zh.jb276.pinNext).toBe("勾选后，按【确认归档】（需要时输入六位数密码）。");
    expect(zhTW.jb276.pinNext).toBe("勾選後，按【確認歸檔】（需要時輸入六位數密碼）。");
    expect(en.jb276.pinNext).toBe("After ticking, press Confirm and archive (enter your six-digit PIN if asked).");
    expect(ms.jb276.pinNext).toContain("jika diminta");
    for (const messages of Object.values(ALL)) {
      expect(messages.jb276.pinNext).not.toMatch(/并输入|並輸入|and enter|dan masukkan/);
    }
  });

  it("is the line under the tick", () => {
    const source = readFileSync(path.join(process.cwd(), "src/components/shared/record-closure.tsx"), "utf8");
    expect(source).toContain('tChecklist("pinNext")');
  });
});

describe("JB399.8 walk: a setting number out of range says the range", () => {
  it("names 0 to 60 for 61 minutes, in all four languages", () => {
    const words = {
      zh: "请填 0 到 60 之间的整数。",
      "zh-TW": "請填 0 到 60 之間的整數。",
      en: "Enter a whole number from 0 to 60.",
      ms: "Masukkan nombor bulat dari 0 hingga 60.",
    } as const;
    for (const [locale, messages] of Object.entries(ALL)) {
      const t = createTranslator({ locale, messages, namespace: "errors.api" });
      expect(t("config_out_of_range", { min: 0, max: 60 })).toBe(words[locale as keyof typeof words]);
    }
  });

  it("reuses the words of the other range-limited settings", () => {
    expect(zh.errors.api.config_out_of_range.replace("{min}", "1").replace("{max}", "365")).toBe(
      `${zh.adminSystemSettings.reminderDays.invalid}。`,
    );
    expect(zh.errors.api.config_invalid_value).toBe("请检查该设置值后重试。");
  });
});
