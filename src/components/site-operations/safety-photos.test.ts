/**
 * Every photograph taken when a hazard is raised reaches the conversation.
 *
 * The customer took four photographs and saw one in the room (2026-09-12). The
 * backend was never the problem - it writes one `IncidentReportMessage` per
 * upload and a Django test has pinned four-in-four-out since August. The office
 * form was: a single camera whose capture handler wrote `photos: [photo]`, so
 * each shot replaced the one before it and only the last was ever uploaded
 * (F-379).
 *
 * There is no DOM in this runner, so the wiring is checked by reading the
 * screen rather than by clicking it. That is the weaker of the two halves, and
 * it is paired with the array semantics below on purpose: the source check
 * proves the office branch no longer collapses the list, and the semantics
 * check proves that not collapsing it is enough.
 */

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import {
  FIELD_EVIDENCE_PHOTO_COUNT,
  completedFieldEvidence,
  createEmptyFieldEvidence,
  hasRequiredFieldEvidence,
} from "@/components/field-staff/field-evidence-grid";

const SAFETY = "src/components/site-operations/safety.tsx";
const source = readFileSync(SAFETY, "utf8");
/**
 * The same file with its comments removed.
 *
 * The first version of the test below searched the raw source for the defect's
 * literal shape and failed on the comment that explains the defect - a check
 * that cannot tell an explanation from the thing it explains is worse than no
 * check, because the only way to make it pass is to delete the explanation.
 */
const code = source
  .replace(/\/\*[\s\S]*?\*\//g, "")
  .replace(/^\s*\/\/.*$/gm, "");

/** The block that renders the hazard form's photo field. */
function photoField(): string {
  const start = code.indexOf(
    'label={t("safety.field.photo")} required',
  );
  expect(start, "the hazard form's photo field").toBeGreaterThan(-1);
  return code.slice(start, code.indexOf("</FieldWrapper>", start));
}

describe("the hazard form's photographs", () => {
  it("has no 调查中 / status dialog any more: three states only (ID10)", () => {
    expect(code).not.toContain("function SafetyStatusDialog(");
    expect(code).not.toContain("MANUAL_STATUSES");
    expect(code).not.toContain("updateSafetyStatus");
    expect(code).toContain("taskFlow.stage.${hazardStage(row.original.status)}");
  });

  it("never replaces one photograph with the next", () => {
    // The exact shape of the defect. Kept as a literal because that is what a
    // reader would otherwise reintroduce while "simplifying" the office case.
    expect(code).not.toContain("photos: [photo]");
  });

  it("uses the multi-photo grid on the phone, and no camera tiles in the office", () => {
    const field = photoField();
    expect(field).toContain("<FieldEvidenceGrid");
    expect(
      field,
      "a single camera here is how the office lost three photographs",
    ).not.toContain("<FieldCamera");
    // JB223 (客户 11-19 事项 3): 「顾问在办公室使用电脑后台要求整改，怎么可能到现场
    // 拍照？」 - the office takes what is on the computer in one box instead.
    const form = code.slice(
      code.indexOf("function SafetyCreateDialog("),
      code.indexOf("function HazardCategoryControl("),
    );
    expect(form.match(/<FieldEvidenceGrid/g)).toHaveLength(1);
    expect(code).not.toContain("safety.fieldEvidence.progressOffice");
  });

  it("asks the site for at least one and the office for none", () => {
    // D-171 kept the office at one; the client lifted it (JB223, 11-19:
    // 「照片改为选填，不应强制拍照」). The phone's four (ID12) became one at
    // JB403 (客户 12-12 事项10: 「隐患整改拍照最少1张，不需要强制4张」).
    expect(code).toContain("export const HAZARD_PHONE_MIN_PHOTOS = 1;");
    const ready = code.slice(code.indexOf("const photosReady"), code.indexOf("const fieldEvidenceLabels"));
    expect(ready).toContain("completedPhotos.length >= HAZARD_PHONE_MIN_PHOTOS");
    expect(ready).not.toContain("FIELD_EVIDENCE_PHOTO_COUNT");
    expect(ready).not.toContain("hasRequiredFieldEvidence");
    expect(photoField()).toContain('t("jb403.progress"');
    const submit = code.slice(code.indexOf("<Button requires={["));
    const phone = submit.slice(submit.indexOf("? [["), submit.indexOf(": [["));
    const office = submit.slice(submit.indexOf(": [["), submit.indexOf("]),"));
    expect(phone).toContain('[photosReady, t("safety.field.photo")]');
    expect(office).not.toContain("photosReady");
  });
});

describe("four slots keep four photographs", () => {
  it("collects every filled slot, not just the last", () => {
    const slots = createEmptyFieldEvidence();
    const taken = ["a", "b", "c", "d"].map(
      (name) => new File([name], `${name}.jpg`, { type: "image/jpeg" }),
    );
    taken.forEach((file, index) => {
      slots[index] = file;
    });

    expect(slots).toHaveLength(FIELD_EVIDENCE_PHOTO_COUNT);
    expect(completedFieldEvidence(slots).map((file) => file.name)).toEqual([
      "a.jpg",
      "b.jpg",
      "c.jpg",
      "d.jpg",
    ]);
    expect(hasRequiredFieldEvidence(slots)).toBe(true);
  });

  it("counts a partly filled set without losing what is there", () => {
    const slots = createEmptyFieldEvidence();
    slots[0] = new File(["a"], "a.jpg", { type: "image/jpeg" });
    slots[2] = new File(["c"], "c.jpg", { type: "image/jpeg" });

    // Two taken, both uploaded, and the site's four-photo rule correctly
    // not satisfied.
    expect(completedFieldEvidence(slots)).toHaveLength(2);
    expect(hasRequiredFieldEvidence(slots)).toBe(false);
  });
});
