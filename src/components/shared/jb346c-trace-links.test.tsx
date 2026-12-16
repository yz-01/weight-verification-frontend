/**
 * JB346c (客户 12-03 事项 24): 「目前先完成所有模块的业务关联验收，确保数据准确、
 * 双向追溯及业务闭环。」 The recycler chain - 出场单 (load) ↔ 地磅单 (weighing)
 * ↔ 结算单 (settlement) ↔ 佣金账单 (invoice) - showed each other's numbers as
 * plain text. Each number now opens its own record, both ways.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { TraceLink } from "@/components/shared/trace-link";

const read = (file: string) =>
  readFileSync(path.join(process.cwd(), "src/components", file), "utf8");

describe("JB346c recycler chain trace links", () => {
  it("renders a reference as a link to its record", () => {
    const html = renderToStaticMarkup(
      <TraceLink href="/settlements/abc">{"0001"}</TraceLink>,
    );
    expect(html).toContain('href="/settlements/abc"');
    expect(html).toContain("0001");
  });

  it("the load page opens its weighing and its settlement", () => {
    const source = read("dispatches/view-dispatch.tsx");
    expect(source).toContain("href={`/weighing/${execution.weighing.session_id}`}");
    // JB432 (客户 12-17 事项 9): each lorry's own 结算单.
    expect(source).toContain("href={`/settlements/${settlement.id}`}");
  });

  it("the settlement opens its load and its weighing", () => {
    const source = read("settlements/view-settlement.tsx");
    expect(source).toContain("href={`/dispatches/${data.dispatch}`}");
    expect(source).toContain("href={`/weighing/${data.session}`}");
  });

  it("the weighing opens its load", () => {
    const source = read("weighing/view-weigh-session.tsx");
    expect(source).toContain("href={`/dispatches/${record.dispatch}`}");
  });

  it("the commission invoice opens each settlement it bills", () => {
    // JB411: the bill view is billing/invoice-detail.tsx, shared by MSE and the recycler.
    const source = read("billing/invoice-detail.tsx");
    expect(source).toContain("href={`/settlements/${link.settlement}`}");
  });

  it("MSE: a company opens its subscription and its bills, and each opens back", () => {
    const company = read("companies/view-company.tsx");
    expect(company).toContain("href={`/subscriptions/companies?search=${encodeURIComponent(data.code)}`}");
    expect(company).toContain("href={`/billing/search?company=${data.id}`}");
    expect(company).toContain('can("subscription.view")');
    expect(company).toContain('can("billing.view")');
    expect(read("subscriptions/company-subscriptions.tsx")).toContain(
      "href={`/companies/${row.original.id}`}",
    );
    const invoices = read("billing/invoice-list.tsx");
    expect(invoices).toContain("href={`/companies/${row.original.company}`}");
    // Only MSE's own staff: a recycler reading its own bills has no company directory.
    expect(invoices).toContain('const isPlatform = user?.portal === "MSE_ADMIN";');
  });

  it("MSE overview: a money tile opens the bills it counts", () => {
    const source = read("dashboard/admin-dashboard.tsx");
    expect(source).toContain(
      "`/billing/search?kind=${kind}&date_basis=issued&issued_only=true&date_from=${today.slice(0, 8)}01&date_to=${today}`",
    );
    expect(source).toContain('href: monthBills("SAAS")');
    expect(source.match(/href: monthBills\("COMMISSION"\)/g)?.length).toBe(5);
    // The bill list forwards those two filters to the server.
    expect(read("billing/invoice-list.tsx")).toContain('"date_basis", "issued_only"');
  });

  it("a task cannot go to a phone without a task page, in every language", async () => {
    for (const lang of ["zh", "zh-TW", "en", "ms"]) {
      const messages = (await import(`@/messages/${lang}.json`)).default as {
        errors: { field: Record<string, string> };
      };
      expect(messages.errors.field.assignee_phone_has_no_tasks, lang).toBeTruthy();
    }
  });
});
