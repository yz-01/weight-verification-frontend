import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { chosenReviewer, materialRequestReviewView } from "@/components/material-requests/review-gate";

/**
 * The applicant never approves their own material request (D2, Q14).
 *
 * The customer's screenshot: the applicant "test" opened his own request and
 * saw 「批准」. The project manager and the company admin both hold submit and
 * review, so a permission check alone put the buttons in front of them.
 */
const APPLICANT = "user-applicant";
const REVIEWER = "user-reviewer";

const pending = { status: "SUBMITTED" as const, submitted_by: APPLICANT };

describe("who sees approve / return on a material request (D2)", () => {
  it("never shows them to the applicant, even one holding the review permission", () => {
    expect(materialRequestReviewView(pending, APPLICANT, true)).toBe("own");
    expect(materialRequestReviewView(pending, APPLICANT, false)).toBe("own");
  });

  it("shows them to somebody else who holds the review permission", () => {
    expect(materialRequestReviewView(pending, REVIEWER, true)).toBe("decide");
  });

  it("only waits for anybody else", () => {
    expect(materialRequestReviewView(pending, REVIEWER, false)).toBe("waiting");
  });

  it("does not offer them before it knows who is reading", () => {
    expect(materialRequestReviewView(pending, undefined, true)).toBe("waiting");
    expect(materialRequestReviewView(pending, null, true)).toBe("waiting");
  });

  it("offers nothing once the request is decided", () => {
    for (const status of ["APPROVED", "RETURNED"] as const) {
      expect(materialRequestReviewView({ status, submitted_by: APPLICANT }, REVIEWER, true)).toBe("none");
    }
  });

  it("shows them only to the person it was sent to (Q15)", () => {
    const sent = { ...pending, assigned_reviewer: REVIEWER };
    expect(materialRequestReviewView(sent, REVIEWER, true)).toBe("decide");
    // Another approver takes it over first (「改派给我」).
    expect(materialRequestReviewView(sent, "user-other-approver", true)).toBe("takeOver");
    // Somebody without the permission only waits; the applicant is still "own".
    expect(materialRequestReviewView(sent, "user-other", false)).toBe("waiting");
    expect(materialRequestReviewView(sent, APPLICANT, true)).toBe("own");
    // A request from before D2 names nobody: any approver but the applicant.
    expect(materialRequestReviewView({ ...pending, assigned_reviewer: null }, REVIEWER, true)).toBe("decide");
  });

  it("is what the request detail actually renders the buttons from", () => {
    const detail = readFileSync(
      path.join(process.cwd(), "src/components/material-requests/material-requests-office.tsx"),
      "utf8",
    );
    // The approve button sits under the gate's "decide" - and, since JB367
    // (客户 12-07 事项26 「项目经理具有批准权限时，可以直接批准」), in the project
    // manager's block, live only when the server says he may approve.
    expect(detail).toMatch(/reviewView === "decide" && \([\s\S]*?t\("action\.approve"\)/);
    expect(detail.match(/t\("action\.approve"\)/g)).toHaveLength(2);
    expect(detail).toMatch(/disabled=\{busy \|\| !row\.may_approve\}[\s\S]{0,200}t\("action\.approve"\)/);
    // The applicant reads 「等待审批」 instead.
    expect(detail).toMatch(/reviewView === "own" && \([\s\S]*?t\("ownRequestWaiting"\)/);
    // The permission is read once, into the gate, not straight into the JSX.
    expect(detail.match(/can\("material_request\.review"\)/g)).toHaveLength(1);
    expect(detail).toMatch(/materialRequestReviewView\(row, user\?\.id, can\("material_request\.review"\)\)/);
  });
});

describe("「提交给」 picks who approves (D2, Q15)", () => {
  const one = [{ id: "hq-1" }];
  const two = [{ id: "hq-1" }, { id: "hq-2" }];

  it("chooses the only person for the applicant", () => {
    expect(chosenReviewer(one, "")).toBe("hq-1");
    expect(chosenReviewer(one, "someone-else")).toBe("hq-1");
  });

  it("leaves the choice to the applicant when there are several", () => {
    expect(chosenReviewer(two, "")).toBe("");
    expect(chosenReviewer(two, "hq-2")).toBe("hq-2");
  });

  it("never sends somebody who is not on this project's list", () => {
    expect(chosenReviewer(two, "left-the-company")).toBe("");
    expect(chosenReviewer([], "hq-1")).toBe("");
  });
});

describe("a site staff's request with the project manager first (I12, ID29)", () => {
  const row = {
    status: "SUBMITTED" as const,
    submitted_by: "worker",
    assigned_reviewer: "pm",
    awaiting_manager: true,
  };
  it("is the project manager's to send on, never to approve", () => {
    expect(materialRequestReviewView(row, "pm", false)).toBe("manager");
  });
  it("leaves head office waiting until it is sent on", () => {
    expect(materialRequestReviewView(row, "hq", true)).toBe("waiting");
  });
  it("is decided by head office once sent on", () => {
    expect(
      materialRequestReviewView({ ...row, assigned_reviewer: "hq", awaiting_manager: false }, "hq", true),
    ).toBe("decide");
  });
});
