import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * JB324 (客户 12-03 事项 2: 「中英文报告的语言一致性」): a list exported as
 * PDF or Excel prints the screen's words - every column heading worded with
 * `t(...)`, never a field key, and every column that holds a code (a status,
 * a direction, a pay method, a unit, an exception kind) carries the screen's
 * words for those codes in `values`, so a Chinese PDF never prints
 * `SUBMITTED` or `TONNE`. The server only prints the words it is sent
 * (`ExportColumn`, `services/contractor.service.ts`).
 */

function sourceFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) return sourceFiles(full);
    return /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [full.split(path.sep).join("/")] : [];
  });
}

/** `{ key: "x", label: ... }` export column objects, with their file and line. */
function exportColumns() {
  const found: { file: string; line: number; key: string; body: string }[] = [];
  const pattern = /\{\s*key:\s*["'`]([a-z0-9_]+)["'`]\s*,\s*label:([^{}]*(?:\{[^{}]*\}[^{}]*)*)\}/g;
  for (const file of sourceFiles("src")) {
    const text = readFileSync(file, "utf-8");
    for (const match of text.matchAll(pattern)) {
      const line = text.slice(0, match.index).split("\n").length;
      found.push({ file, line, key: match[1], body: match[2] });
    }
  }
  return found;
}

/** Columns whose cells are codes on the server. */
const CODED = /^(status|direction|method|anomaly_kind|[a-z_]+_status)$/;
/** A unit column holds a unit code - except where the record keeps the unit
 * as typed (equipment movements), which the screen shows as it is too. */
const TYPED_UNITS = ["src/components/contractor-ops/office-module-lists.tsx"];

describe("list exports print the screen's words", () => {
  const columns = exportColumns();

  it("finds the export columns", () => {
    expect(columns.length).toBeGreaterThan(100);
  });

  it("every heading is worded, never a literal key", () => {
    const literal = columns.filter((column) => /^\s*["'`]/.test(column.body));
    expect(literal.map((column) => `${column.file}:${column.line} ${column.key}`)).toEqual([]);
  });

  it("every coded column carries the screen's words for its codes", () => {
    const bare = columns.filter(
      (column) =>
        !column.body.includes("values") &&
        (CODED.test(column.key) || (column.key === "unit" && !TYPED_UNITS.includes(column.file))),
    );
    expect(bare.map((column) => `${column.file}:${column.line} ${column.key}`)).toEqual([]);
  });
});
