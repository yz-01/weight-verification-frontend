/**
 * The release browser walk of the 12-03 batch (coordinator, 12-04): the bugs
 * it found, each held here so it stays fixed.
 *
 * The runner has no DOM: the screens are read from their source.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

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
});
