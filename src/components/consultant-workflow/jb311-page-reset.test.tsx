/**
 * JB311 audit A4: the consultant applications list goes back to page 1
 * whenever the top search box, the project, the tab, 待处理 or a filter
 * changes - a search typed on page 3 asked for 「page=3」 of a one-page list
 * and the server answered 404 「Invalid page」.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it, vi } from "vitest";

vi.mock("@/components/providers/auth-provider", () => ({
  useAuth: () => ({ user: { id: "u-1", full_name: "Office", is_field_staff: false }, can: () => true }),
}));

const { listScope, pageFor } = await import("@/components/consultant-workflow/applications-list");

const base = { project: "p-1", search: "", stage: "archive", waitingOnly: false, filters: {} };

describe("the applications list's page (audit A4)", () => {
  it("keeps the page while the list is the same", () => {
    const scope = listScope(base);
    expect(pageFor(scope, scope, 3)).toBe(3);
    // The same filters in another order, or an empty one, are the same list.
    expect(listScope({ ...base, filters: { type: "RFI", number: "" } })).toBe(
      listScope({ ...base, filters: { number: undefined, type: "RFI" } }),
    );
    expect(listScope({ ...base, search: " RFI-0003 " })).toBe(listScope({ ...base, search: "RFI-0003" }));
  });

  it("goes back to page 1 when the search, project, tab, 待处理 or a filter changes", () => {
    const before = listScope(base);
    for (const changed of [
      { ...base, search: "RFI-0003" },
      { ...base, project: "p-2" },
      { ...base, project: "" },
      { ...base, stage: "all" },
      { ...base, waitingOnly: true },
      { ...base, filters: { archived_from: "2026-11-01" } },
    ]) {
      expect(pageFor(listScope(changed), before, 3)).toBe(1);
    }
  });

  it("the list asks for that page and a page chosen belongs to the list on screen", () => {
    const source = readFileSync(join(process.cwd(), "src/components/consultant-workflow/applications-list.tsx"), "utf8");
    expect(source).toContain("const page = pageFor(scope, pageScope, pageInAddress);");
    expect(source).toContain("setPageScope(scope);");
    expect(source).toMatch(/queryKey: \["consultant-applications", [^\]]*page\]/);
  });
});
