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
      <TraceLink href="/settlements/abc">ST-RC-001</TraceLink>,
    );
    expect(html).toContain('href="/settlements/abc"');
    expect(html).toContain("ST-RC-001");
  });

  it("the load page opens its weighing and its settlement", () => {
    const source = read("dispatches/view-dispatch.tsx");
    expect(source).toContain("href={`/weighing/${execution.weighing.session_id}`}");
    expect(source).toContain("href={`/settlements/${execution.settlement.id}`}");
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
    const source = read("billing/invoice-list.tsx");
    expect(source).toContain("href={`/settlements/${link.settlement}`}");
  });
});
