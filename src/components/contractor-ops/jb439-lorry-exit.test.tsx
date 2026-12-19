/**
 * JB439 (客户 12-19 事项 1):
 *
 *   「1. 简化手机端操作，将「拍车辆出场 / Gate Pass」和「填写车牌和签名」两个按钮合并为一个操作入口。
 *   2. 拍照、填写车牌、备注、司机及工地负责人签名，全部在同一个页面完成，一次性提交后台，避免重复操作。
 *   4. 出门条批准后，手机端及电脑后台必须同步锁定该车次的出场照片、车牌及签名资料，隐藏或禁用相关操作按钮，
 *   只允许查看已批准的出场记录。」
 *
 * The server holds the lock (`contractor_ops/tests/test_jb439_lorry_exit.py`);
 * these prove what the phone and the office window draw.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it, vi } from "vitest";

import type { DisposalLorryExit } from "@/interfaces/contractor-ops";
import en from "@/messages/en.json";
import ms from "@/messages/ms.json";
import zhTW from "@/messages/zh-TW.json";
import zh from "@/messages/zh.json";

vi.mock("@/components/ui/dialog", async () =>
  (await import("@/components/shared/record-detail-test-kit")).inlineDialogModule(),
);
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), back: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/field-staff",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/components/providers/auth-provider", () => ({
  useAuth: () => ({ user: { id: "u-site", full_name: "Ah Ong", is_field_staff: true }, can: () => true }),
}));

const { renderDetail } = await import("@/components/shared/record-detail-test-kit");
const { LorryExitButton, LorryExitDialog, lorryExitMissing, lorryExitStep } = await import(
  "@/components/contractor-ops/disposal-lorry-sheet"
);

const here = (file: string) => readFileSync(path.join(__dirname, file), "utf8");
const root = (file: string) => readFileSync(path.join(__dirname, "..", "..", file), "utf8");
const LANGUAGES = { zh, "zh-TW": zhTW, en, ms } as const;

const open: DisposalLorryExit = { state: "open", seq: 1, trip: "t-1", refill: false, photos_needed: true, approved: false };
const locked: DisposalLorryExit = { state: "locked", seq: 1, trip: "t-1", refill: false, photos_needed: false, approved: true };

describe("JB439: one button", () => {
  it("follows the server's lorry_exit, and needs 现场证据 permission", () => {
    const row = { status: "IN_PROGRESS", trips: [], trips_closed_at: null, lorry_exit: open };
    expect(lorryExitStep(row as never, { submit: true })).toEqual(open);
    expect(lorryExitStep(row as never, { submit: false })).toBeNull();
    expect(lorryExitStep({ ...row, lorry_exit: locked } as never, { submit: true })?.state).toBe("locked");
    expect(lorryExitStep({ ...row, lorry_exit: { ...open, state: "closed" } } as never, { submit: true })).toBeNull();
    // An older server: open while the job runs (JB290's rule).
    expect(lorryExitStep({ status: "IN_PROGRESS", trips: [], trips_closed_at: null } as never, { submit: true })?.state).toBe("open");
    expect(lorryExitStep({ status: "COMPLETED", trips: [], trips_closed_at: null } as never, { submit: true })).toBeNull();
  });

  it("open: one button; locked: no button, only the read-only mark", () => {
    const openHtml = renderDetail(<LorryExitButton step={open} onOpen={() => {}} />);
    expect(openHtml).toContain("data-lorry-exit-open");
    expect(openHtml).toContain("车辆出场：拍照、车牌和签名");
    const lockedHtml = renderDetail(<LorryExitButton step={locked} onOpen={() => {}} />);
    expect(lockedHtml).not.toContain("data-lorry-exit-open");
    expect(lockedHtml).toContain("第 1 车出场资料已随出门条批准锁定，只能查看");
  });

  it("the record's actions draw the one button in place of the two", () => {
    const source = here("site-disposal-workspaces.tsx");
    expect(source).toContain('<LorryExitButton step={lorryExitStep(row, { submit: can("disposal.submit") })} onOpen={() => onStep("lorryExit")} />');
    expect(source).not.toContain('onClick={() => onStep("siteEvidence")}');
    expect(source).not.toContain("<LorrySignButton");
    expect(root("services/contractor-ops.service.ts")).toContain("/submit_lorry_exit/");
  });
});

describe("JB439: one page", () => {
  it("draws photos, GPS, note, plate, both names and both signatures with one submit", () => {
    const row = { id: "d-1", reference_no: "DISP-PRJ-0004-006", status: "IN_PROGRESS", trips: [], trips_closed_at: null, lorry_exit: open };
    const html = renderDetail(<LorryExitDialog row={row as never} onClose={() => {}} onSaved={() => {}} />);
    for (const words of [
      "第 1 车：车辆出场（拍照、车牌和签名）", "车辆出场", "Gate Pass", "备注", "车辆车牌号码",
      "清运司机姓名", "清运司机签名", "工地现场负责人姓名", "工地现场负责人签名", "一次提交后台",
    ]) {
      expect(html, words).toContain(words);
    }
    expect(html).toContain("data-lorry-exit-submit");
  });

  it("says what is still missing, photos only when the lorry has none", () => {
    const sig = new File(["x"], "s.png", { type: "image/png" });
    const base = { plate: "", driverName: "", siteName: "", location: false };
    expect(lorryExitMissing({ ...base, photos: 0, photosNeeded: true })).toEqual([
      "photos", "location", "plate", "driverName", "driverSignature", "siteName", "siteSignature",
    ]);
    expect(
      lorryExitMissing({ photos: 0, photosNeeded: false, plate: "WXY 1", driverName: "M", driverSignature: sig, siteName: "A", siteSignature: sig, location: true }),
    ).toEqual([]);
  });

  it("is worded in four languages, the refusal too", () => {
    for (const [lang, messages] of Object.entries(LANGUAGES)) {
      for (const key of ["action", "actionRefill", "dialogTitle", "dialogHelp", "refillNote", "photosAlreadyIn", "submit", "toastSent", "lockedMark", "linkLocked"] as const) {
        expect(messages.jb439[key], `${lang} ${key}`).toBeTruthy();
      }
      expect(messages.errors.api.disposal_lorry_exit_locked, lang).toBeTruthy();
      expect(messages.audit.operation.disposal_lorry_exit_submitted, lang).toBeTruthy();
      expect(messages.audit.operation.record_archived_on_acceptance, lang).toBeTruthy();
    }
  });
});
