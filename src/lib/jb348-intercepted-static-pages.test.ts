import { existsSync, readdirSync, statSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

/**
 * JB348 (客户 12-07 事项 1 「公司审核客户申请了可是这里按不进去」): no page a
 * dialog route swallows.
 *
 * The dashboard opens records in a dialog through intercepting routes
 * (`@modal/(.)companies/[id]`). On a soft navigation - a bell row, a tray
 * card, a `<Link>`, `router.push` - Next asks the dialog routes first, and
 * `(.)companies/[id]` matched `/companies/signups` with id = "signups": the
 * 注册申请 page opened as a company dialog that read company "signups" and
 * said 「找不到这条记录」. Typing the address loaded the real page, so a walk
 * that typed addresses never saw it.
 *
 * The rule, read off the route tree itself: a real page whose address a
 * dialog route catches by a `[param]` segment must have a dialog route of its
 * own name (`@modal/(.)companies/create` beside `companies/create`), or live
 * one level deeper where no dialog route reaches (`/companies/admin/signups`).
 */

const DASHBOARD = path.join(process.cwd(), "src", "app", "(dashboard)");
const MODAL = path.join(DASHBOARD, "@modal");

/** Every directory holding a `page.tsx` under `root`, as an address. */
function pageRoutes(root: string, skip: (entry: string) => boolean): string[] {
  const found: string[] = [];
  const walk = (dir: string, route: string) => {
    for (const entry of readdirSync(dir)) {
      if (skip(entry)) continue;
      const full = path.join(dir, entry);
      if (!statSync(full).isDirectory()) continue;
      // Route groups such as `(public)` are not part of the address.
      const next = /^\([^.].*\)$/.test(entry) ? route : `${route}/${entry}`;
      if (existsSync(path.join(full, "page.tsx"))) found.push(next);
      walk(full, next);
    }
  };
  walk(root, "");
  return found.sort();
}

/** The dashboard's real pages (the dialog slot is not one of them). */
function dashboardPages(): string[] {
  return pageRoutes(DASHBOARD, (entry) => entry.startsWith("@"));
}

/** What the dialog slot intercepts: `(.)x/[id]` → `/x/[id]`. */
function dialogRoutes(): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(MODAL)) {
    const match = /^\(\.\)(.+)$/.exec(entry);
    if (!match || !statSync(path.join(MODAL, entry)).isDirectory()) continue;
    const base = `/${match[1]}`;
    if (existsSync(path.join(MODAL, entry, "page.tsx"))) found.push(base);
    for (const below of pageRoutes(path.join(MODAL, entry), () => false)) {
      found.push(`${base}${below}`);
    }
  }
  return found.sort();
}

const isDynamic = (segment: string) => /^\[[^.].*\]$/.test(segment);

/**
 * The dialog route a soft navigation to `page` renders, if any: Next prefers a
 * fixed segment to a `[param]` one, left to right.
 */
function catchingDialog(page: string, dialogs: string[]): string | null {
  const want = page.split("/").slice(1);
  const matches = dialogs.filter((dialog) => {
    const have = dialog.split("/").slice(1);
    if (have.length !== want.length) return false;
    // A dialog's fixed segment never catches a page's `[param]`: that page
    // is the record the dialog is the twin of.
    return have.every((segment, index) =>
      isDynamic(segment) ? true : segment === want[index],
    );
  });
  if (matches.length === 0) return null;
  const rank = (dialog: string) =>
    dialog
      .split("/")
      .slice(1)
      .map((segment) => (isDynamic(segment) ? "1" : "0"))
      .join("");
  return [...matches].sort((a, b) => rank(a).localeCompare(rank(b)))[0];
}

/**
 * `[page, dialog]` for each real page that a dialog route with a `[param]`
 * swallows on a soft navigation.
 */
function swallowedPages(pages: string[], dialogs: string[]): [string, string][] {
  const swallowed: [string, string][] = [];
  for (const page of pages) {
    const dialog = catchingDialog(page, dialogs);
    if (!dialog) continue;
    const want = page.split("/").slice(1);
    const have = dialog.split("/").slice(1);
    const caughtByParam = have.some(
      (segment, index) => isDynamic(segment) && !isDynamic(want[index]),
    );
    if (caughtByParam) swallowed.push([page, dialog]);
  }
  return swallowed;
}

describe("JB348: no dashboard page is swallowed by a dialog route", () => {
  it("reads the routes it checks", () => {
    // The check is only as good as the two lists: an empty one would pass.
    expect(dialogRoutes()).toContain("/companies/[id]");
    expect(dashboardPages()).toContain("/companies/[id]");
    expect(dashboardPages()).toContain("/companies/admin/signups");
  });

  it("every page a `[param]` dialog route would catch has its own dialog route or sits deeper", () => {
    const found = swallowedPages(dashboardPages(), dialogRoutes()).map(
      ([page, dialog]) =>
        `${page}: a click opens @modal/(.)${dialog.slice(1)} instead - move the page one level deeper (as /companies/admin/signups) or give it @modal/(.)${page.slice(1)}`,
    );
    expect(found).toEqual([]);
  });

  it("flags the tree the client met on 12-07 (注册申请 at /companies/signups)", () => {
    const dialogs = ["/companies/[id]", "/companies/[id]/edit", "/companies/create"];
    const pages = [
      "/companies",
      "/companies/[id]",
      "/companies/[id]/edit",
      "/companies/admin/[section]",
      "/companies/create",
      "/companies/signups",
    ];
    expect(swallowedPages(pages, dialogs)).toEqual([["/companies/signups", "/companies/[id]"]]);
    // The fix: the page one level deeper, where no dialog route reaches ...
    const moved = pages.filter((page) => page !== "/companies/signups").concat("/companies/admin/signups");
    expect(swallowedPages(moved, dialogs)).toEqual([]);
    // ... while the old address that still redirects has a dialog route of
    // its own name, so a stale link soft-navigating to it is redirected too.
    expect(swallowedPages(pages, [...dialogs, "/companies/signups"])).toEqual([]);
  });
});
