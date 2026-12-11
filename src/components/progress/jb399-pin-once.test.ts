/**
 * JB399 (客户 12-12 事项 2 + 9): the sign-off PIN asked once, at the end.
 *
 * 「工程进度、日报告及其他业务报告，在开始填写、编辑及预览时，无需输入签核密码，完成后
 * 最终确认时才输入一次。」「同一业务操作流程，避免重复要求输入签核密码。」
 * 「材料进场验收也一样，不需要六位数和密码，其他的保留」
 *
 * The server decides when the PIN is asked (`sign_off_pin_required`, then the
 * shared dialog opens and the same request is sent again). Nothing on these
 * screens asks for it before the server does: the daily report's editor
 * opens at once, 验收 is one click. MSE Admin sets the minutes in 系统设置.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import en from "@/messages/en.json";
import ms from "@/messages/ms.json";
import zhTW from "@/messages/zh-TW.json";
import zh from "@/messages/zh.json";

const read = (file: string) => readFileSync(path.join(process.cwd(), "src", file), "utf8");

describe("JB399: the daily report's editor opens without the PIN", () => {
  const source = read("components/progress/daily-reports.tsx");

  it("does not ask for the PIN when the editor opens", () => {
    expect(source).not.toContain("signOffBeforeEditing");
    expect(source).not.toContain("useSignOffBeforeEditing");
    expect(source).not.toContain("if (signOff === undefined) return null;");
  });

  it("saves and removes without a PIN of its own - the server's answer opens the dialog", () => {
    expect(source).toContain("createDailyReport({ ...payload, name: name.trim(), project })");
    expect(source).toContain("deleteDailyReport(report!.id, removeReason.trim())");
  });
});

describe("JB399: 材料进场 验收 is one click", () => {
  it("the receipt's 验收合格 / 不合格 never ask for the PIN first", () => {
    const source = read("components/receipts/view-receipt.tsx");
    expect(source).not.toMatch(/signOffBeforeEditing|askSignOff|signOffPin/);
    expect(source).toContain('review.mutate("ACCEPTED")');
  });
});

describe("JB399: MSE Admin sets the minutes in 系统设置", () => {
  it("the row has its plain words and its help line in every language", () => {
    const source = read("components/platform-settings/system-settings-workspace.tsx");
    expect(source).toContain('"sign_off.pin_grace_minutes": "help.sign_off_pin_grace_minutes"');
    expect(zh.adminSystemSettings.field.sign_off_pin_grace_minutes).toBe("签核密码免重复输入时间（分钟）");
    expect(zh.adminSystemSettings.help.sign_off_pin_grace_minutes).toBe(
      "同一个人处理同一笔记录，输入签核密码后这段时间内下一步不再问。0 = 每一步都要输入。",
    );
    for (const messages of [zhTW, en, ms]) {
      expect(messages.adminSystemSettings.field.sign_off_pin_grace_minutes).toBeTruthy();
      expect(messages.adminSystemSettings.help.sign_off_pin_grace_minutes).toBeTruthy();
    }
    expect(zhTW.adminSystemSettings.help.sign_off_pin_grace_minutes).not.toContain("您");
  });
});

describe("JB399: a draft package's 申请金额 does not promise a PIN", () => {
  it("the new-package form and the draft sheet drop 「保存时要输入六位数密码」 (walk 12-12)", () => {
    const source = read("components/contractor-ops/multi-engine.tsx");
    expect(source).not.toContain('hint={loop("money.pinHint")}');
    // The reviewer's 核定金额 and a signed resubmission still carry it.
    expect(read("components/contractor-ops/package-review-loop.tsx")).toContain('hint={loop("money.pinHint")}');
    expect(read("components/contractor-ops/package-exchange.tsx")).toContain('hint={loop("money.pinHint")}');
  });
});
