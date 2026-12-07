/**
 * JB357-11 (客户 12-07 事项10 第 11 点): MSE Admin's 用户管理 list.
 *
 * 「目前字体太小、列表过宽，需要不断左右拖动才能查看用户名称、邮箱及操作按钮，非常不方便。
 * 请优化字体大小、栏目宽度，并固定用户名称及右侧操作按钮，方便查找及操作。」
 *
 * Larger type (15 px rows, 14 px headings, outranking the fitted table's
 * 13 px), the 姓名 column (name over e-mail) sticky on the left at every
 * width, the 操作 column pinned on the right (shared I39 rule), a long e-mail
 * wrapping with the whole address on hover - on MSE Admin's list only.
 * Read in the source (no DOM in the runner); the walk checks it at 1366 px.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  usePathname: () => "/users/admin/management",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), prefetch: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

const { ADMIN_USERS_TABLE } = await import("@/components/users/users");

const read = (file: string) => readFileSync(path.join(process.cwd(), file), "utf8").replace(/\r\n/g, "\n");

describe("MSE Admin 用户管理 list", () => {
  it("reads larger than the fitted 13 px", () => {
    expect(ADMIN_USERS_TABLE).toContain("[&_[data-slot=table]>tbody>tr>td]:text-[15px]!");
    expect(ADMIN_USERS_TABLE).toContain("[&_[data-slot=table]>thead>tr>th]:text-sm!");
    expect(read("src/app/globals.css")).toMatch(/\[data-slot="table"\]\[data-fit\] > tbody > tr > td \{[^}]*font-size: 13px;/);
  });

  it("keeps the 姓名 column on the left while the middle scrolls", () => {
    for (const part of ["td:first-child]:sticky", "td:first-child]:left-0", "td:first-child]:bg-card", "th:first-child]:sticky", "th:first-child]:z-[12]"]) {
      expect(ADMIN_USERS_TABLE).toContain(part);
    }
    const list = read("src/components/users/users.tsx");
    // 姓名 is the list's first column, with the e-mail under the name.
    expect(list.indexOf('accessorKey: "full_name"')).toBeLessThan(list.indexOf('accessorKey: "company_name"'));
    expect(list).toMatch(/const ADMIN_COLUMNS = \[\s*"full_name",/);
    // The 操作 column stays the last one, pinned on the right (I39).
    expect(list).toMatch(/"created_at",\s*"actions",\s*\];/);
    expect(read("src/components/shared/data-table.tsx")).toContain('export const PINNED_END_COLUMNS = ["actions", "view"] as const;');
  });

  it("shows the whole e-mail on hover", () => {
    expect(read("src/components/users/users.tsx")).toContain("title={row.original.email}");
  });

  it("changes MSE Admin's list only", () => {
    const list = read("src/components/users/users.tsx");
    expect(list).toContain('className={me?.is_platform_staff ? ADMIN_USERS_TABLE : "contents"}');
  });
});
