/**
 * JB311 (客户 11-30 事项 1, 图 1): 顾问申请's 归档 search and filters.
 *
 * 「请在「归档」页面支持以下查询及筛选：申请类型、申请编号、材料名称及规格、顾问名称、
 * 日期范围……无须另建页面，完善现有搜索功能即可」. What each filter sends the
 * server (the archive date on 「归档」, the application date elsewhere), the
 * tabs keeping the filters, 【清除筛选】, the page kept per person, and the
 * fields in four languages. Rendered to static markup (the runner has no DOM),
 * or read in the source.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import {
  APPLICATION_FILTER_KEYS,
  ApplicationFilterFields,
  filterQuery,
  filtersFrom,
  hasFilters,
  tabHref,
} from "@/components/consultant-workflow/application-filters";
import { TooltipProvider } from "@/components/ui/tooltip";
import en from "@/messages/en.json";
import ms from "@/messages/ms.json";
import zhTW from "@/messages/zh-TW.json";
import zh from "@/messages/zh.json";

const read = (file: string) => readFileSync(path.join(process.cwd(), file), "utf8").replace(/\r\n/g, "\n");

function render(stage: string, filters = {}, messages: Record<string, unknown> = zh, locale = "zh") {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  client.setQueryData(["consultant-applications", "type-choices", ""], {
    results: [
      { code: "MATERIAL_APPROVAL", label: "Material Approval" },
      { code: "RFI", label: "RFI" },
      { code: "WIR", label: "WIR" },
    ],
  });
  return renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <NextIntlClientProvider locale={locale} messages={messages} timeZone="Asia/Kuala_Lumpur">
        <TooltipProvider>
          <ApplicationFilterFields stage={stage} project="" filters={filters} onChange={() => undefined} onClear={() => undefined} />
        </TooltipProvider>
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

describe("what the filters send the server", () => {
  const filters = {
    type: "RFI",
    no: "0003",
    material: "BRC A7",
    consultant: "lily",
    from: "2026-11-01",
    to: "2026-11-30",
  };

  it("sends the archive dates on 归档", () => {
    expect(filterQuery("archive", filters)).toEqual({
      application_type_code: "RFI",
      application_no: "0003",
      material: "BRC A7",
      consultant_name: "lily",
      archived_from: "2026-11-01",
      archived_to: "2026-11-30",
    });
  });

  it("sends the application dates on the other tabs", () => {
    const sent = filterQuery("final", filters);
    expect(sent.date_from).toBe("2026-11-01");
    expect(sent.date_to).toBe("2026-11-30");
    expect(sent).not.toHaveProperty("archived_from");
  });

  it("sends nothing for an empty filter", () => {
    expect(Object.values(filterQuery("archive", {})).every((value) => value === undefined)).toBe(true);
  });

  it("reads the filters from the address", () => {
    const found = filtersFrom(new URLSearchParams("stage=archive&type=RFI&no=%200003%20&page=2&material="));
    expect(found).toEqual({ type: "RFI", no: "0003" });
    expect(hasFilters(found)).toBe(true);
    expect(hasFilters({})).toBe(false);
  });
});

describe("the tabs keep the filters", () => {
  it("carries them on every tab but 待整理现场资料, and drops the page", () => {
    const filters = { type: "RFI", from: "2026-11-01" };
    expect(tabHref("archive", filters)).toBe("/consultant-applications?stage=archive&type=RFI&from=2026-11-01");
    expect(tabHref("all", filters)).toBe("/consultant-applications?type=RFI&from=2026-11-01");
    expect(tabHref("inbox", filters)).toBe("/consultant-applications?stage=inbox");
    expect(tabHref("all", {})).toBe("/consultant-applications");
  });

  it("is used for the tab links, the server query, the export, and kept per person", () => {
    const list = read("src/components/consultant-workflow/applications-list.tsx");
    expect(list).toContain("const href = tabHref(value, filters);");
    expect(list).toContain('useKeptFilters("consultant-applications", APPLICATION_FILTER_KEYS)');
    // Asked only once a kept choice is back in the address.
    expect(list).toMatch(/enabled: kept\.ready &&/);
    // The list and its export send the same filters; the list is paged.
    expect(list.match(/\.\.\.serverFilters,/g)).toHaveLength(2);
    expect(list).toMatch(/page,\n\s+page_size: PAGE_SIZE,/);
    // 【清除筛选】 empties every filter and the page.
    expect(list).toMatch(/APPLICATION_FILTER_KEYS\.map\(\(key\) => \[key, undefined\]\)/);
    expect(APPLICATION_FILTER_KEYS).toEqual(["type", "no", "material", "consultant", "from", "to"]);
  });
});

describe("the fields", () => {
  it("lists the company's own types and says which date it filters by", () => {
    const archive = render("archive");
    expect(archive).toContain("申请类型");
    expect(archive).toContain(">Material Approval</option>");
    expect(archive).toContain(">WIR</option>");
    expect(archive).toContain("申请编号");
    expect(archive).toContain("材料名称及规格");
    expect(archive).toContain("顾问名称");
    expect(archive).toContain("开始（按归档日期）");
    expect(archive).toContain("清除筛选");
    expect(render("all")).toContain("开始（按申请日期）");
  });

  it("names a chosen type even when the list does not have it", () => {
    expect(render("archive", { type: "AFI" })).toContain('<option value="AFI" selected="">AFI</option>');
  });

  it("speaks four languages, with 你 not 您", () => {
    for (const [messages, locale, word] of [
      [en, "en", "Application type"],
      [ms, "ms", "Jenis permohonan"],
      [zhTW, "zh-TW", "申請類型"],
      [zh, "zh", "申请类型"],
    ] as const) {
      expect(render("archive", {}, messages as unknown as Record<string, unknown>, locale)).toContain(word);
    }
    expect(JSON.stringify(zh.jb311)).not.toContain("您");
  });
});
