/**
 * JB365 walk 12-07 W2-05: every 施工准证 window asked
 * `list_corrections?kind=HAZARD&record=<permit>` and got 404 - a permit prints
 * as HAZARD but is not a hazard record, and has no correction history.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

const read = (file: string) =>
  readFileSync(path.join(process.cwd(), file), "utf8").replace(/\r\n/g, "\n");

describe("施工准证 window", () => {
  it("does not ask for a hazard's correction history", () => {
    expect(read("src/components/permits/permit-parts.tsx")).toContain(
      'exportRecord={permit ? { kind: "HAZARD", recordId: permit.id, reference: permit.incident_no, noHistory: true } : null}',
    );
    expect(read("src/components/shared/record-detail-shell.tsx")).toContain("noHistory={exportRecord.noHistory}");
    expect(read("src/components/shared/record-export-button.tsx")).toContain(
      "const versioned = Boolean(recordId) && VERSIONED.has(kind) && !noHistory;",
    );
  });
});
