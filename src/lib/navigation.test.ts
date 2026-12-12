import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { BADGE_FEATURES } from "@/hooks/use-unread-badges";

import {
  PORTAL_NAVIGATION,
  badgeKeysFor,
  hubDestination,
  isRouteAllowed,
  navLeaves,
  navTabOf,
  visibleNavigation,
  type FeatureNavChild,
} from "./navigation";
import { helpKeyFor, helpKeys } from "./page-help";

/**
 * The rule this file protects: a feature the backend hands out must have a way
 * in.
 *
 * `recycling_records` failed it. The backend granted it to every contractor
 * role holding weighing.view, `accounts/tests/test_portals.py` asserted it,
 * the customer acceptance plan wrote it up as step B8, and the label was
 * translated into all four languages - but the registry below had no entry for
 * it, so the sidebar never showed it and `isRouteAllowed` denied `/weighing`
 * to exactly the people the feature exists for. Everything was in place except
 * the door.
 *
 * That is the shape of failure worth a permanent check, because nothing else
 * catches it: the types compile, the build passes, the page renders fine for
 * the role that does have a way in, and the only symptom is a customer saying
 * "I was told this was there and I cannot find it".
 */

/** Every key the union declares, read from the source it is declared in. */
function declaredFeatureKeys(): string[] {
  const source = readFileSync(
    path.join(process.cwd(), "src/lib/navigation.ts"),
    "utf8",
  );
  const start = source.indexOf("export type PortalFeatureKey =");
  const end = source.indexOf(";", start);
  expect(start, "the feature key union moved").toBeGreaterThan(-1);
  return [...source.slice(start, end).matchAll(/"([a-z_]+)"/g)].map(
    (match) => match[1],
  );
}

/** Every key that has an entry somewhere - a module of its own, or a child. */
function reachableFeatureKeys(): Set<string> {
  const keys = new Set<string>();
  for (const items of Object.values(PORTAL_NAVIGATION)) {
    for (const item of items) {
      keys.add(item.feature);
      for (const child of navLeaves(item.children)) {
        if (child.feature) keys.add(child.feature);
        for (const key of child.anyFeatures ?? []) keys.add(key);
      }
    }
  }
  return keys;
}

/** Every child at every level, headings included. */
function everyChild(children: readonly FeatureNavChild[] | undefined): FeatureNavChild[] {
  return (children ?? []).flatMap((child) => [child, ...everyChild(child.children)]);
}

const LOCALES = ["en", "zh", "zh-TW", "ms"] as const;

/** Read one catalogue. */
function catalogue(locale: string): Record<string, unknown> {
  return JSON.parse(
    readFileSync(
      path.join(process.cwd(), `src/messages/${locale}.json`),
      "utf8",
    ),
  ) as Record<string, unknown>;
}

/** The string at a dotted path, or undefined if nothing is there. */
function messageAt(tree: unknown, dotted: string): unknown {
  let node: unknown = tree;
  for (const part of dotted.split(".")) {
    if (typeof node !== "object" || node === null || !(part in node)) {
      return undefined;
    }
    node = (node as Record<string, unknown>)[part];
  }
  return node;
}

/** Every label the sidebar will ask the catalogue for. */
function requestedLabels(): string[] {
  const keys = new Set<string>();
  for (const items of Object.values(PORTAL_NAVIGATION)) {
    for (const item of items) {
      keys.add(`nav.${item.labelKey}`);
      for (const child of everyChild(item.children)) keys.add(child.labelKey);
    }
  }
  return [...keys].sort();
}

describe("the feature registry", () => {
  it("gives every declared feature a way in", () => {
    const reachable = reachableFeatureKeys();
    const stranded = declaredFeatureKeys().filter((key) => !reachable.has(key));
    expect(
      stranded,
      "these feature keys exist in the type but nothing in the sidebar or " +
        "route table opens them, so a user granted one has no way to reach it",
    ).toEqual([]);
  });

  it("opens the weighing list to a contractor who may see recycling records", () => {
    // The exact hole that was open: the feature was granted and the route
    // refused.
    expect(
      isRouteAllowed("MSE_TRACE", ["recycling_records"], "/weighing"),
    ).toBe(true);
  });

  it("still refuses the weighing list to a contractor without that feature", () => {
    expect(isRouteAllowed("MSE_TRACE", ["projects"], "/weighing")).toBe(false);
  });

  it("refuses a route no feature owns", () => {
    expect(
      isRouteAllowed("MSE_TRACE", ["recycling_records"], "/nothing-here"),
    ).toBe(false);
  });

  it("gives every grouped recycler module a real child route", () => {
    const grouped = PORTAL_NAVIGATION.MSE_SCRAP.filter((item) =>
      item.href.startsWith("/recycler-modules/"),
    );
    expect(grouped.map((item) => item.feature)).toEqual([
      "customer_management",
      "yards",
      "waste_orders",
      "weighing_records",
      "inventory_management",
    ]);
    for (const item of grouped) {
      expect(item.children?.length ?? 0).toBeGreaterThan(0);
      for (const child of item.children ?? []) {
        expect(child.href.startsWith("/recycler-modules/"), child.href).toBe(false);
        expect(
          isRouteAllowed(
            "MSE_SCRAP",
            [item.feature, ...(child.feature ? [child.feature] : [])],
            child.href,
          ),
          `${item.feature} must open ${child.href}`,
        ).toBe(true);
      }
    }
  });
});

/**
 * The sidebar renders `t(item.labelKey)` and `t(child.labelKey)`, so the key
 * reaches next-intl inside a variable. `check-message-keys.mjs` scans for
 * literal `t("...")` calls and structurally cannot see these, which is how
 * `nav.submodule.photoApprovals` and `nav.submodule.materialColumns` sat
 * missing from all four catalogues while every other check stayed green - and
 * the contractor's menu printed the key path where a name belongs.
 */
/**
 * The rule this protects: the help button must say something true about the
 * screen it is on.
 *
 * It used to open the same three sentences everywhere - look at what is there,
 * do the thing, check the result - which is true of every screen ever built
 * and therefore describes none of them. A person opens that once, learns
 * nothing, and never opens it again, so the feature was worse than absent: it
 * occupied the place where real help would have gone.
 *
 * `need` is the one optional section, because plenty of screens are read-only
 * and a "nothing is required here" line would be noise.
 */
const REQUIRED_HELP = ["what", "who", "then", "trouble"] as const;

describe("the sidebar's waiting counts", () => {
  /** The contractor menu for a reader with every feature and permission. */
  const entries = () => {
    const features = new Set<string>();
    for (const item of PORTAL_NAVIGATION.MSE_TRACE) {
      features.add(item.feature);
      for (const leaf of navLeaves(item.children)) {
        if (leaf.feature) features.add(leaf.feature);
        for (const key of leaf.anyFeatures ?? []) features.add(key);
      }
    }
    return visibleNavigation("MSE_TRACE", [...features], [], true).flatMap(
      (group) => group.items,
    );
  };

  // By label: an entry with pages opens its first page, so its `href` is
  // that page's (A03).
  const entry = (labelKey: string) => {
    const found = entries().find((item) => item.labelKey === labelKey);
    expect(found, labelKey).toBeDefined();
    return found!;
  };

  it("adds a parent entry's pages up, the way 材料管理 shows both of its pages", () => {
    expect(badgeKeysFor(entry("materialManagement"))).toEqual([
      "material_receipts",
      "material_outgoing",
    ]);
    expect(badgeKeysFor(entry("equipment"))).toEqual(["equipment"]);
    expect(badgeKeysFor(entry("recyclers"))).toEqual(
      expect.arrayContaining(["waste_outgoing"]),
    );
    // 垃圾清运 is its own entry since JB248, with its own count.
    expect(badgeKeysFor(entry("site_disposals"))).toEqual(["site_disposals"]);
    expect(badgeKeysFor(entry("documents"))).toEqual(expect.arrayContaining(["approvals"]));
    // 门岗记录 moved to 工地门禁 (I25), and its count with it.
    expect(badgeKeysFor(entry("hazard_rectification"))).toEqual([
      "hazard_rectification",
      "safety",
    ]);
    expect(badgeKeysFor(entry("site_access"))).toEqual(["site_access", "gate_records"]);
  });

  it("lets an entry name its own count when summing its pages would be wrong", () => {
    // 杂费报销, 归档队列 and 分类管理 are all `project_categories`; only the
    // claims carry work waiting, so only that entry names a key.
    expect(badgeKeysFor(entry("submodule.sundryClaims"))).toEqual(["sundry_claims"]);
    expect(badgeKeysFor(entry("submodule.archiveQueue"))).toEqual(["project_categories"]);
    expect(badgeKeysFor(entry("submodule.categoryManagement"))).toEqual(["project_categories"]);
    // 顾问's 审批凭证 and 多引擎审查 pages are on `approvals`, but the
    // document approvals are 文件's number, not 顾问's.
    expect(badgeKeysFor(entry("consultant_applications"))).toEqual(["consultant_applications"]);
  });

  it("gives every count the backend can send an entry to appear on", () => {
    const reachable = new Set(entries().flatMap((item) => badgeKeysFor(item)));
    for (const key of BADGE_FEATURES) {
      expect(reachable.has(key), key).toBe(true);
    }
  });
});

describe("every module explains itself", () => {
  for (const locale of LOCALES) {
    it(`in ${locale}`, () => {
      const messages = catalogue(locale);
      const gaps: string[] = [];
      for (const key of helpKeys()) {
        for (const section of REQUIRED_HELP) {
          if (typeof messageAt(messages, `pageHelp.${key}.${section}`) !== "string") {
            gaps.push(`pageHelp.${key}.${section}`);
          }
        }
      }
      expect(
        gaps,
        `these modules would open a help panel with a hole in it in ${locale}`,
      ).toEqual([]);
    });
  }

  it("puts a route on the module a reader is actually looking at", () => {
    // The same path under two portals is two different screens, and the help
    // has to follow the one in front of the reader.
    expect(helpKeyFor("MSE_SCRAP", "/weighing")).toBe("weighing_records");
    expect(helpKeyFor("MSE_TRACE", "/weighing")).toBe("recycling_records");
    expect(helpKeyFor("MSE_ADMIN", "/weighing")).toBe("cloud_weighing");
  });

  it("prefers the child entry over its parent module", () => {
    expect(helpKeyFor("MSE_TRACE", "/waste-outgoing")).toBe("waste_outgoing");
  });

  it("claims nothing for a route no module owns", () => {
    expect(helpKeyFor("MSE_TRACE", "/nothing-here")).toBeNull();
  });
});

describe("every menu entry has a name", () => {
  for (const locale of LOCALES) {
    it(`in ${locale}`, () => {
      const messages = catalogue(locale);
      const nameless = requestedLabels().filter(
        (key) => typeof messageAt(messages, key) !== "string",
      );
      expect(
        nameless,
        `these menu entries would render their key path in ${locale}`,
      ).toEqual([]);
    });
  }
});

/**
 * The category module has one entry, not ten (T-219, D-125, F-335).
 *
 * The earlier plan gave the customer's seven modules a sidebar entry each,
 * plus a combined one. Their own words describe something else - "the user
 * picks the module first, then sees the columns under it" - which is one
 * screen with a list down its side. Ten entries would have been ten places to
 * maintain one thing, and the drift would start the first time a module was
 * added.
 *
 * Asserted here rather than in a browser: this is a fact about the registry,
 * and the registry is where somebody would undo it.
 */
describe("the category module", () => {
  /*
   * 「现场资料」 is no longer a container (D-283). The customer: 「栏目管理、
   * 总栏目、Multi Engine、进度 Claim、杂费报销……并不是同一个层级……『现场资料』
   * 不要作为一个总容器」. Each of the five is its own entry, at its own level.
   */
  const entries = PORTAL_NAVIGATION.MSE_TRACE.filter(
    (item) => item.feature === "project_categories",
  );
  const where = (href: string) => entries.find((item) => item.href === href);

  it("is four entries at their own levels, and no container", () => {
    expect(entries.every((item) => !item.children?.length)).toBe(true);
    expect(entries.map((item) => item.href)).not.toContain("/modules/categories");
    // Business entries.
    expect(where("/sundry-claims")?.group).toBe("operations");
    // Tools across every entry.
    expect(where("/archive-queue")?.group).toBe("tools");
    expect(where("/evidence-packages")?.group).toBe("tools");
    // A setting.
    expect(where("/category-management")?.group).toBe("system");
    expect(entries).toHaveLength(4);
  });

  it("folds 进度 Claim into Multi Engine (H10 / HD17)", () => {
    // Progress Claim is one package type, not a module of its own.
    expect(entries.map((item) => item.href)).not.toContain("/claims");
    expect(where("/evidence-packages")?.routePrefixes).toContain("/claims");
    // Head office reads claims without reading packages: it still gets in.
    const office = visibleNavigation("MSE_TRACE", ["project_categories"], ["claim.view"])
      .flatMap((group) => group.items.map((item) => item.href));
    expect(office).toContain("/evidence-packages");
    expect(isRouteAllowed("MSE_TRACE", ["project_categories"], "/evidence-packages", ["claim.view"])).toBe(true);
    expect(isRouteAllowed("MSE_TRACE", ["project_categories"], "/evidence-packages", [])).toBe(false);
  });

  it("shows the tools group between the business entries and finance", () => {
    const groups = visibleNavigation(
      "MSE_TRACE",
      ["project_categories", "material_receipts"],
      ["package.view", "claim.view", "sundry_claim.view"],
    ).map((group) => group.key);
    expect(groups.indexOf("tools")).toBe(groups.indexOf("operations") + 1);
    const tools = visibleNavigation("MSE_TRACE", ["project_categories"], ["package.view"])
      .find((group) => group.key === "tools")
      ?.items.map((item) => item.href);
    expect(tools).toEqual(["/archive-queue", "/evidence-packages"]);
  });

  it("hides an entry from somebody without its permission", () => {
    const hrefs = visibleNavigation("MSE_TRACE", ["project_categories"], [])
      .flatMap((group) => group.items.map((item) => item.href));
    expect(hrefs).toContain("/category-management");
    expect(hrefs).toContain("/archive-queue");
    for (const gated of ["/claims", "/sundry-claims", "/evidence-packages"]) {
      expect(hrefs).not.toContain(gated);
    }
  });

  it("sends the old container's address to Category Management", () => {
    expect(
      isRouteAllowed("MSE_TRACE", ["project_categories"], "/modules/categories"),
    ).toBe(true);
    const page = readFileSync(
      path.join(process.cwd(), "src/app/(dashboard)/modules/[module]/page.tsx"),
      "utf8",
    );
    expect(page).toMatch(/categories: "\/category-management"/);
    expect(page).not.toMatch(/categories: "project_categories"/);
  });

  /*
   * Multi Engine is a third sibling, not a tab of the queue (T-235). 总栏目
   * answers "what has nobody looked at yet"; a package answers "why was this
   * bundle put together". Both list records and they mean different things,
   * which is the same reason the first two are separate.
   *
   * Gated on `package.view`, because that is what the endpoints behind it
   * check. An entry that leads to a 403 is worse than no entry: the person
   * cannot tell whether the feature is missing or they are.
   */
  it("keeps Multi Engine behind the permission its endpoints check", () => {
    expect(
      isRouteAllowed(
        "MSE_TRACE",
        ["project_categories"],
        "/evidence-packages",
        ["package.view"],
      ),
    ).toBe(true);
    expect(
      isRouteAllowed("MSE_TRACE", ["project_categories"], "/evidence-packages", []),
    ).toBe(false);
  });

  /*
   * Two entries and not two tabs, because the two screens' status columns mean
   * different things: active/inactive for a category definition, and
   * unarchived/archived for a record (D-125). One column with two meanings is
   * how somebody deactivates a column believing they archived a delivery.
   */
  it("opens the record queue to every module whose records it lists", () => {
    expect(
      isRouteAllowed("MSE_TRACE", ["project_categories"], "/archive-queue"),
    ).toBe(true);
    /*
     * The queue merges nine modules and the server already answers each caller
     * with only the kinds they may read. Gating the route on the category
     * feature alone would hide a project manager's own deliveries from them
     * because of a feature flag about categories - the same silent removal
     * the old material columns screen once suffered (F-340).
     */
    expect(
      isRouteAllowed("MSE_TRACE", ["material_receipts"], "/archive-queue"),
    ).toBe(true);
    expect(isRouteAllowed("MSE_TRACE", [], "/archive-queue")).toBe(false);
  });

  it("keeps the retired column screens out of the sidebar", () => {
    const entries = PORTAL_NAVIGATION.MSE_TRACE.flatMap((item) => [
      item.href,
      ...(item.children ?? []).map((child) => child.href),
    ]);

    /*
     * Both only redirect to Category Management now (D-263): every module's
     * categories, the material budgets included, are managed there in
     * dialogs. They stay claimed by the category feature so an old link
     * reaches the redirect rather than a refusal on the way.
     */
    expect(entries).not.toContain("/material-columns");
    expect(entries).not.toContain("/project-categories");
    expect(
      isRouteAllowed("MSE_TRACE", ["project_categories"], "/material-columns"),
    ).toBe(true);
    expect(
      isRouteAllowed("MSE_TRACE", ["project_categories"], "/project-categories"),
    ).toBe(true);
    expect(isRouteAllowed("MSE_TRACE", [], "/material-columns")).toBe(false);
  });

  it("keeps the management screen behind the category feature", () => {
    expect(
      isRouteAllowed("MSE_TRACE", ["project_categories"], "/category-management"),
    ).toBe(true);
    expect(isRouteAllowed("MSE_TRACE", [], "/category-management")).toBe(false);
  });
});

describe("project and field workflows", () => {
  it("keeps Project limited to project records", () => {
    const projects = PORTAL_NAVIGATION.MSE_TRACE.find(
      (item) => item.feature === "projects",
    );
    expect(projects?.children?.map((child) => child.href)).toEqual(["/projects"]);
  });

  it("puts MR / Other Request right after field tasks", () => {
    const hrefs = PORTAL_NAVIGATION.MSE_TRACE.map((item) => item.href);
    const fieldTasks = hrefs.indexOf("/field-tasks");
    expect(hrefs[fieldTasks + 1]).toBe("/material-requests");
    expect(hrefs).not.toContain("/photo-approvals");
    const requests = PORTAL_NAVIGATION.MSE_TRACE.find((item) => item.href === "/material-requests");
    expect(requests?.feature).toBe("material_requests");
    expect(isRouteAllowed("MSE_TRACE", ["field_tasks"], "/field-tasks")).toBe(true);
    expect(isRouteAllowed("MSE_TRACE", ["material_requests"], "/material-requests")).toBe(true);
  });

  it("sends the old photo review address to field tasks, not to MR (I17)", () => {
    // The old page forwards to the 待验收 view of 现场任务, so it opens with
    // field tasks. The MR entry has no photo tab any more: it neither owns
    // the old address nor opens for field tasks alone.
    expect(isRouteAllowed("MSE_TRACE", ["field_tasks"], "/photo-approvals")).toBe(true);
    expect(isRouteAllowed("MSE_TRACE", ["material_requests"], "/photo-approvals")).toBe(false);
    expect(isRouteAllowed("MSE_TRACE", ["field_tasks"], "/material-requests")).toBe(false);
    expect(isRouteAllowed("MSE_TRACE", ["suppliers"], "/material-requests")).toBe(false);
    // The MR page's help is its own again, not the field tasks' help.
    expect(helpKeyFor("MSE_TRACE", "/material-requests")).toBe("material_requests");
  });
});

describe("document archive workflows", () => {
  it("keeps evidence archive under the document archive module", () => {
    const documents = PORTAL_NAVIGATION.MSE_TRACE.find(
      (item) => item.feature === "documents",
    );
    expect(documents?.children?.map((child) => child.href)).toEqual([
      "/documents",
      "/approvals",
      "/evidence",
    ]);
    expect(
      PORTAL_NAVIGATION.MSE_TRACE.filter((item) => item.feature === "evidence"),
    ).toHaveLength(0);
    expect(
      isRouteAllowed("MSE_TRACE", ["evidence"], "/evidence", ["audit.view"]),
    ).toBe(true);
    expect(isRouteAllowed("MSE_TRACE", [], "/evidence", [])).toBe(false);
  });

  it("does not list the evidence archive in the menu any more (T-345, 第 67 条)", () => {
    const groups = visibleNavigation("MSE_TRACE", ["documents", "approvals", "evidence"], ["audit.view"]);
    const hrefs = groups.flatMap((group) =>
      group.items.flatMap((item) => (item.children ?? []).map((child) => child.href)),
    );
    expect(hrefs).toContain("/documents");
    expect(hrefs).not.toContain("/evidence");
    // …and the page still opens by its address.
    expect(isRouteAllowed("MSE_TRACE", ["evidence"], "/evidence", ["audit.view"])).toBe(true);
  });
});

/*
 * A03 / B03: the card page between an entry and its pages is gone. The entry
 * opens its first page, the old address forwards there, and a further level
 * is a heading that opens the first page under it.
 */
describe("entries open their pages directly", () => {
  const trace = (features: string[], permissions: string[] = []) =>
    visibleNavigation("MSE_TRACE", features, permissions).flatMap(
      (group) => group.items,
    );

  it("points an entry at its first page, not at the card hub", () => {
    const materials = trace(["material_receipts", "material_outgoing"]).find(
      (item) => item.feature === "material_receipts",
    );
    expect(materials?.href).toBe("/receipts");
    for (const item of trace(["projects", "suppliers", "report_center", "material_quantity_report"])) {
      expect(item.href.startsWith("/modules/"), item.href).toBe(false);
    }
  });

  it("opens the first page this reader may open, skipping the rest", () => {
    const materials = trace(["material_outgoing"]).find(
      (item) => item.feature === "material_receipts",
    );
    expect(materials?.href).toBe("/material-outgoing");
    expect(materials?.children?.map((child) => child.href)).toEqual(["/material-outgoing"]);
  });

  it("forwards an old hub address to the same first page", () => {
    expect(hubDestination("MSE_TRACE", "material_receipts", ["material_outgoing"])).toBe(
      "/material-outgoing",
    );
    expect(hubDestination("MSE_SCRAP", "yards", ["yards", "vehicles"])).toBe("/sites");
    // 新增公司 is listed only with company.create (JB208-3, Lucas 11-16 audit).
    expect(
      hubDestination("MSE_ADMIN", "company_management", ["company_management"], ["company.create"]),
    ).toBe("/companies/create");
    expect(hubDestination("MSE_TRACE", "material_receipts", [])).toBeNull();
    // The old address itself stays open, so the forward can happen.
    expect(isRouteAllowed("MSE_TRACE", ["material_outgoing"], "/modules/materials")).toBe(true);
  });

  it("keeps a page that is the parent's own, like the admin dashboard", () => {
    const admin = visibleNavigation("MSE_ADMIN", ["dashboard"]).flatMap((group) => group.items);
    expect(admin.find((item) => item.feature === "dashboard")?.href).toBe("/dashboard");
  });

  it("goes a level deeper where a heading has pages of its own", () => {
    const reports = trace(["report_center", "material_quantity_report", "material_cost_report"]).find(
      (item) => item.feature === "report_center",
    );
    const heading = reports?.children?.find((child) => child.children?.length);
    expect(heading?.labelKey).toBe("nav.submodule.materialReports");
    expect(heading?.children?.map((child) => child.href)).toEqual([
      "/reports/material-quantity",
      "/reports/material-cost",
    ]);
    // A heading with nothing visible under it is not shown at all...
    const without = trace(["report_center"]).find((item) => item.feature === "report_center");
    expect(without?.children?.some((child) => child.labelKey === "nav.submodule.materialReports")).toBe(false);
    // ...and a heading with one page lands on that page.
    const one = trace(["report_center", "material_cost_report"]).find((item) => item.feature === "report_center");
    expect(one?.children?.find((child) => child.children?.length)?.href).toBe("/reports/material-cost");
    expect(isRouteAllowed("MSE_TRACE", ["material_cost_report"], "/reports/material-cost")).toBe(true);
  });
});

/*
 * I25 (ID61): 「请将以下 5 个现有页面统一放在左侧『工地门禁』分类下面」, in the
 * client's order, and 门岗记录 no longer under 整改 / EHS. Only the menu moved:
 * the pages, their addresses and who may open them are as they were.
 */
describe("工地门禁 holds the guard's five pages (I25)", () => {
  const entry = (features: string[]) =>
    visibleNavigation("MSE_TRACE", features)
      .flatMap((group) => group.items)
      .find((item) => item.feature === "site_access");

  it("lists them in the client's order", () => {
    const access = PORTAL_NAVIGATION.MSE_TRACE.find((item) => item.feature === "site_access");
    expect(access?.children?.map((child) => [child.labelKey, child.href])).toEqual([
      ["nav.submodule.gatePhotoRecords", "/gate-records?tab=photos"],
      ["nav.submodule.gateIssues", "/gate-records?tab=issues"],
      ["nav.submodule.siteAccessPasses", "/site-access"],
      ["nav.submodule.gateScanning", "/site-access?tab=gate"],
      ["nav.submodule.visitorRecords", "/visitor-records"],
    ]);
    // Keys stay unique and numbered in that order.
    expect(access?.children?.map((child) => child.key)).toEqual([
      "17.2.1",
      "17.2.2",
      "17.2.3",
      "17.2.4",
      "17.2.5",
    ]);
  });

  it("takes 门岗记录 out of 整改 / EHS", () => {
    const hrefs = PORTAL_NAVIGATION.MSE_TRACE.filter((item) => item.feature !== "site_access").flatMap(
      (item) => navLeaves(item.children).map((child) => child.href),
    );
    expect(hrefs.some((href) => href.startsWith("/gate-records"))).toBe(false);
    const safety = PORTAL_NAVIGATION.MSE_TRACE.find((item) => item.feature === "hazard_rectification");
    expect(safety?.children?.map((child) => child.href)).toEqual(["/hazard-rectifications", "/permits"]);
  });

  it("shows each page to whoever could open it before, and opens on 日常拍照记录", () => {
    expect(entry(["site_access", "gate_records"])?.children?.map((child) => child.href)).toEqual([
      "/gate-records?tab=photos",
      "/gate-records?tab=issues",
      "/site-access",
      "/site-access?tab=gate",
      "/visitor-records",
    ]);
    expect(entry(["site_access", "gate_records"])?.href).toBe("/gate-records?tab=photos");
    // Without the gate records feature, the two gate pages are not offered.
    expect(entry(["site_access"])?.children?.map((child) => child.href)).toEqual([
      "/site-access",
      "/site-access?tab=gate",
      "/visitor-records",
    ]);
    expect(entry(["gate_records"])?.children?.map((child) => child.href)).toEqual([
      "/gate-records?tab=photos",
      "/gate-records?tab=issues",
    ]);
    expect(entry([])).toBeUndefined();
    // The addresses open exactly as before.
    expect(isRouteAllowed("MSE_TRACE", ["gate_records"], "/gate-records")).toBe(true);
    expect(isRouteAllowed("MSE_TRACE", ["site_access"], "/visitor-records")).toBe(true);
    expect(isRouteAllowed("MSE_TRACE", ["safety"], "/gate-records")).toBe(false);
    expect(hubDestination("MSE_TRACE", "site_access", ["site_access", "gate_records"])).toBe(
      "/gate-records?tab=photos",
    );
  });

  it("lights the entry of the tab on screen, 日常拍照记录 when the address names none", () => {
    expect(navTabOf("/gate-records", new URLSearchParams(""))).toBe("photos");
    expect(navTabOf("/gate-records", new URLSearchParams("tab=issues&issue_status=OPEN"))).toBe("issues");
    expect(navTabOf("/gate-records", new URLSearchParams("gate_incident=g1"))).toBe("photos");
    expect(navTabOf("/site-access", new URLSearchParams(""))).toBeNull();
    expect(navTabOf("/site-access", new URLSearchParams("tab=gate"))).toBe("gate");
  });
});

/**
 * 建筑商后台全面简化 (JB99, 客户 11-05 事项 4 第 5、9、10 点): 系统集成、外部访问
 * 链接、技术管理 leave the contractor's menu, and typing their address does not
 * open them - even for an account that somehow still holds the old codes.
 * 外部设备接入 stays; 部门与工种 is new under 用户. The recycler is unchanged.
 */
describe("the contractor's technical pages (JB99)", () => {
  const features = ["company_settings", "integrations", "users", "roles"];
  const everything = [
    "company_settings.manage",
    "integration.view",
    "integration.manage",
    "external_access.view",
    "external_access.manage",
    "department.view",
    "work_trade.view",
  ];

  it("refuses 系统集成、外部访问链接、技术管理 by address", () => {
    for (const path of ["/integrations", "/external-access", "/technical"]) {
      expect(isRouteAllowed("MSE_TRACE", features, path, everything)).toBe(false);
    }
    expect(isRouteAllowed("MSE_TRACE", features, "/device-integration", ["integration.view"])).toBe(true);
    expect(isRouteAllowed("MSE_TRACE", features, "/company-settings", everything)).toBe(true);
  });

  // JB409 (客户 12-12b 事项4): not the recycler's any more either - MSE sets
  // its connections and devices up.
  it("hides 系统集成 and 外部设备接入 from a recycler (JB409)", () => {
    const all = ["integration.view", "integration.manage"];
    expect(isRouteAllowed("MSE_SCRAP", features, "/integrations", all)).toBe(false);
    expect(isRouteAllowed("MSE_SCRAP", features, "/device-integration", all)).toBe(false);
  });

  it("puts 部门与工种 under 用户, for whoever reads either list", () => {
    const users = PORTAL_NAVIGATION.MSE_TRACE.find((entry) => entry.href === "/modules/users");
    expect(navLeaves(users?.children).map((child) => child.href)).toContain("/departments-trades");
    expect(isRouteAllowed("MSE_TRACE", ["users"], "/departments-trades", ["work_trade.view"])).toBe(true);
    expect(isRouteAllowed("MSE_TRACE", ["users"], "/departments-trades", ["user.view"])).toBe(false);
    const company = PORTAL_NAVIGATION.MSE_TRACE.find((entry) => entry.feature === "company_settings");
    expect(navLeaves(company?.children).map((child) => child.href)).toEqual(["/company-settings"]);
  });
});
