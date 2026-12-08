import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

/**
 * General waste photographs follow the 10-02 confirmation (L6 / B24).
 *
 * 「一次最多 4 张，不要求拍满，不规定每阶段几张」; on the driver's link
 * 「取消装车 / 卸货 / DO / 其他四类强制模板」; and 「没有最终处理证明不能算完成」.
 * The server holds the same numbers (`core/tests/test_field_photo_rules.py`,
 * `test_the_external_link_takes_*`); this holds the screens to them, because a
 * screen that still demands four kinds is a button that never lights.
 */

const code = readFileSync(
  path.join(process.cwd(), "src/components/contractor-ops/site-disposal-workspaces.tsx"),
  "utf8",
);

function componentBody(name: string): string {
  const start = code.search(new RegExp(`^(?:export )?function ${name}\\b`, "m"));
  if (start === -1) throw new Error(`${name} not found`);
  const rest = code.slice(start + 1);
  const end = rest.search(/^(?:export )?function \w/m);
  return end === -1 ? rest : rest.slice(0, end);
}

describe("general waste photographs (L6 / B24)", () => {
  it("allows four per submission", () => {
    expect(code).toMatch(/const DISPOSAL_PHOTO_MAX = 4;/);
  });

  it("asks the phone for none on the request, and stops at four", () => {
    expect(code).toMatch(/maxFiles=\{DISPOSAL_PHOTO_MAX\}/);
    expect(code).toMatch(/\[isFieldStaff \|\| submissionPhotos\.length >= 1, t\("field\.photos"\)\]/);
  });

  it("InternalDisposalWorkspace submits on one photo of any kind, and no more than four", () => {
    const body = componentBody("InternalDisposalWorkspace");
    expect(body).toMatch(/const evidenceComplete = sent\.length > 0;/);
    expect(body).toMatch(/const full = sent\.length >= DISPOSAL_PHOTO_MAX;/);
    expect(body).not.toMatch(/EXECUTION_EVIDENCE\.every/);
  });

  it("InternalDisposalWorkspace has one field, the final disposal proof, not four kinds", () => {
    const body = componentBody("InternalDisposalWorkspace");
    expect(body).not.toMatch(/EXECUTION_EVIDENCE\.map/);
    expect(body).toMatch(/upload\("DISPOSAL_PROOF", file\)/);
  });

  // JB363 (客户 12-07 事项 19 三): the outside hauler's link has two labelled
  // cameras - the disposal site and the 地磅单 / 处理收据 - both required, and
  // still no more than four photos a lorry.
  it("ExternalDisposalWorkspace wants both labelled photos, and no more than four", () => {
    const body = componentBody("ExternalDisposalWorkspace");
    expect(body).toMatch(/const full = sent\.length >= DISPOSAL_PHOTO_MAX;/);
    // JB382: one camera per slot, each with its own label.
    expect(body).toContain('slotCamera("site_photo", w363("hauler.sitePhoto"))');
    expect(body).toContain('slotCamera("receipt_photo", w363("hauler.receiptPhoto"))');
    expect(body).toContain('[slots.site_photo.length > 0, w363("hauler.sitePhoto")]');
    expect(body).toContain('[slots.receipt_photo.length > 0, w363("hauler.receiptPhoto")]');
    expect(body).not.toMatch(/EXECUTION_EVIDENCE\.map/);
  });
});

/**
 * X11 (C5) overturns E04: submitting sends one lorry, which the office checks
 * on 【验收这一车】; the job finishes when the last lorry is checked. The old
 * request-level 验收 / 退回 stays gone.
 */
describe("general waste: one lorry per submission, checked by the office (X11)", () => {
  it("offers the office no request-level confirm or return step", () => {
    expect(code).not.toMatch(/confirmDisposalCompletion/);
    expect(code).not.toMatch(/"confirming"/);
    expect(code).not.toMatch(/ConfirmDisposalDialog/);
  });

  it("shows both executors a finished screen only once the job is complete", () => {
    expect(componentBody("ExternalDisposalWorkspace")).toMatch(/const finished = current\.status === "COMPLETED"/);
    expect(componentBody("InternalDisposalWorkspace")).toMatch(/current\.status === "COMPLETED"/);
  });

  it("tells both executors when every lorry has gone, instead of a camera", () => {
    for (const screen of ["ExternalDisposalWorkspace", "InternalDisposalWorkspace"]) {
      const body = componentBody(screen);
      expect(body).toMatch(/!load\.allSent/);
      expect(body).toMatch(/tTrips\("allSentTitle"\)/);
      expect(body).toMatch(/const sent = load\.photos;/);
    }
  });

  it("lets the driver start from the link handed out at approval (D10)", () => {
    expect(componentBody("ExternalDisposalWorkspace")).toMatch(/\["APPROVED", "ASSIGNED", "IN_PROGRESS", "RETURNED"\]/);
  });
});
