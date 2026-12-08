/**
 * JB365 walk 12-07 W1-14: 库存管理's three cards always said 0.000 kg - the
 * page read totals.PLATFORM / PRIVATE / TOTAL; the server sends
 * platform_weight_kg / private_weight_kg / total_weight_kg
 * (recycler_business.services.inventory_totals; the dashboard reads them right).
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

const read = (file: string) => readFileSync(path.join(process.cwd(), file), "utf8");

describe("库存管理 cards", () => {
  it("read the names the server sends", () => {
    const page = read("src/components/recycler-business/recycler-inventory-workspace.tsx");
    for (const name of ["platform_weight_kg", "private_weight_kg", "total_weight_kg"]) {
      expect(page).toContain(`totals.${name}`);
    }
    expect(page).not.toMatch(/totals\.(PLATFORM|PRIVATE|TOTAL)\b/);
  });
});
