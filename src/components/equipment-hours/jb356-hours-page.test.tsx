/**
 * JB356 (客户 12-07 事项 9) on the 设备操作员工时 page itself: the 操作人员
 * filter, each row's money (「未设单价」 when none, never a guessed amount),
 * the 工时结算单 a row is in, the totals, and no 填写 on a row already in a
 * statement. Rendered to static markup with the server's answer seeded, as
 * `equipment-hours.test.tsx` does.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { TooltipProvider } from "@/components/ui/tooltip";
import type { EquipmentHoursSession } from "@/interfaces/equipment-hours";
import messages from "@/messages/zh.json";

vi.mock("@/components/providers/auth-provider", () => ({
  useAuth: () => ({
    user: { id: "u1", company_preferences: { date_format: "YYYY-MM-DD", time_format: "24H" } },
    can: () => true,
  }),
}));

const { EquipmentOperatorHours } = await import("@/components/equipment-hours/equipment-operator-hours");

/** The table's query with nothing chosen - the key the page asks under. */
const NO_FILTERS = { project: "", supplier: "", equipment: "", q: "", date_from: "", date_to: "" };

function session(overrides: Partial<EquipmentHoursSession>): EquipmentHoursSession {
  return {
    key: "log-a",
    equipment: "eq-1",
    equipment_name: "Excavator",
    equipment_code: "EQ-001",
    plate: "WXY 1234",
    supplier: "s1",
    supplier_name: "Ace Plant Hire",
    project: "p1",
    project_name: "Hours Tower",
    work_date: "2026-10-07",
    start_at: "2026-10-07T00:00:00Z",
    end_at: "2026-10-07T11:00:00Z",
    photo_end_at: "2026-10-07T11:00:00Z",
    previous_at: null,
    next_at: null,
    hours: "11.00",
    normal_hours: "8.00",
    overtime_hours: "3.00",
    cumulative_hours: "11.00",
    photo_count: 2,
    missing_start: false,
    missing_end: false,
    has_start_photo: true,
    adjusted: false,
    status: "OK",
    photos: [],
    adjustments: [],
    ...overrides,
  };
}

function page() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  client.setQueryData(["equipment-hours", "days", NO_FILTERS], {
    date_from: "2026-10-01",
    date_to: "2026-10-31",
    automatic_range: true,
    total_hours: "19.00",
    amounts_hidden: false,
    rows: [
      // In a statement already, nobody named on it yet.
      session({
        key: "log-a",
        operator_name: "",
        normal_rate: "25.00",
        overtime_rate: "40.00",
        rate_scope: "OPERATOR",
        rate_missing: false,
        normal_amount: "200.00",
        overtime_amount: "120.00",
        amount: "320.00",
        operator_statement: { id: "st-1", statement_no: "OHS-HR-001-001", status: "CHECKING" },
      }),
      // No rate.
      session({
        key: "log-b",
        equipment: "eq-2",
        equipment_name: "Crane",
        hours: "8.00",
        normal_hours: "8.00",
        overtime_hours: "0.00",
        operator_name: "raju",
        normal_rate: null,
        overtime_rate: null,
        rate_scope: "",
        rate_missing: true,
        normal_amount: null,
        overtime_amount: null,
        amount: null,
        operator_statement: null,
      }),
    ],
    totals: {
      session_count: 2,
      incomplete_count: 0,
      unpriced_count: 1,
      normal_hours: "16.00",
      overtime_hours: "3.00",
      hours: "19.00",
      normal_amount: "200.00",
      overtime_amount: "120.00",
      amount: "320.00",
    },
    operator_totals: [
      {
        operator_key: "raju",
        operator_name: "raju",
        session_count: 1,
        incomplete_count: 0,
        unpriced_count: 1,
        normal_hours: "8.00",
        overtime_hours: "0.00",
        hours: "8.00",
        normal_amount: "0.00",
        overtime_amount: "0.00",
        amount: "0.00",
      },
    ],
  });
  return renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <NextIntlClientProvider locale="zh" messages={messages} timeZone="Asia/Kuala_Lumpur">
        <TooltipProvider>
          <EquipmentOperatorHours />
        </TooltipProvider>
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();

describe("JB356 on 设备操作员工时", () => {
  it("has the 操作人员 filter beside 设备, and the buttons to 工时单价 and 操作人员工时结算", () => {
    const html = page();
    expect(html).toContain('data-slot="hours-operator-filter"');
    expect(text(html)).toContain(messages.jb356.filter.operator);
    expect(html).toContain('data-slot="operator-rates-button"');
    expect(html).toContain('href="/operator-hours-statements"');
  });

  it("each row's money: the amount and its two rates, or 「未设单价」 - never a guess", () => {
    const html = page();
    const flat = text(html);
    expect(flat).toContain(messages.jb356.col.amount);
    expect(flat).toContain("正常 25.00 · 超时 40.00");
    expect(html).toContain('data-slot="row-no-rate"');
    expect(flat).toContain("未设单价");
  });

  it("the totals, per operator and overall", () => {
    const flat = text(page());
    expect(flat).toContain("2 笔 · 正常工时 16.00 小时 · 超时工时 3.00 小时");
    expect(flat).toContain("金额 RM 320.00");
    expect(flat).toContain("1 笔未设单价，不算钱");
  });

  it("a row in a 工时结算单 says which, and offers no 填写", () => {
    const html = page();
    expect(text(html)).toContain("OHS-HR-001-001 · 待核对");
    // The other row has its operator; the one in the statement has none and
    // would offer 填写 - it does not.
    expect(text(html)).not.toContain(messages.equipmentHours.operator.fill);
  });
});
