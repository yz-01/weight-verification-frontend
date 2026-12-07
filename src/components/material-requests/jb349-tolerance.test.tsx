/**
 * JB349 / JB350 (客户 12-07 事项 2、3, 图 2–5): 「允许正负3%至5%的数量偏差」「每种材料及规格
 * 独立计算，不得互相抵扣」「保留实际收货数量及超量、不足的差额，不修改原始数据」「具体允许偏差
 * 比例可按材料类别设定为3%至5%」.
 *
 * The server decides each line (`material_request_receipts.execution_lines`);
 * here: the words beside 「已收 x / 批准 y」 on the office detail and the phone's
 * 关联申请 rows, the 允许偏差 setting on 分类管理, and the explanation that no
 * longer says 「同一项目、材料、规格、单位自动对比」.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { TooltipProvider } from "@/components/ui/tooltip";
import type { LinkableRequest } from "@/interfaces/material-request-link";
import type { MaterialRequestExecutionLine } from "@/interfaces/material-request";
import { differenceKind, differenceQuantity, percentText, TOLERANCE_CHOICES } from "@/lib/mr-tolerance";
import en from "@/messages/en.json";
import ms from "@/messages/ms.json";
import zhTW from "@/messages/zh-TW.json";
import zh from "@/messages/zh.json";

vi.mock("@/components/providers/auth-provider", () => ({
  useAuth: () => ({ user: { id: "u-site", full_name: "ong", is_field_staff: true }, can: () => true }),
}));

vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  useRouter: () => ({ push: () => {}, replace: () => {} }),
  usePathname: () => "/field",
}));

const { ExecutionLines } = await import("@/components/material-requests/material-requests-office");
const { RequestLinkPicker } = await import("@/components/material-requests/request-links");

const source = (path: string) => readFileSync(join(process.cwd(), path), "utf8");

function render(node: React.ReactNode, seed?: (client: QueryClient) => void) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  client.setQueryData(["material-units", "active"], []);
  client.setQueryData(["material-units", "all"], []);
  seed?.(client);
  return renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <NextIntlClientProvider locale="zh" messages={zh} timeZone="Asia/Kuala_Lumpur">
        <TooltipProvider>{node}</TooltipProvider>
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

/** A line as the server sends it (JB349 fields). */
function line(overrides: Partial<MaterialRequestExecutionLine>): MaterialRequestExecutionLine {
  return {
    position: 1,
    material_name: "混凝土",
    specification: "G20",
    unit: "M3",
    approved_quantity: "30.000",
    received_quantity: "28.500",
    legacy_quantity: "0.000",
    tolerance_percent: "5.0",
    lower_bound: "28.500",
    upper_bound: "31.500",
    difference: "-1.500",
    within_tolerance: true,
    line_complete: true,
    over_tolerance: false,
    ...overrides,
  };
}

describe("which words a line takes", () => {
  it("short within, over within, over beyond, still to come, exact", () => {
    expect(differenceKind(line({}))).toBe("short");
    expect(differenceKind(line({ difference: "1.000" }))).toBe("overWithin");
    expect(differenceKind(line({ difference: "2.000", over_tolerance: true, within_tolerance: false }))).toBe("overBeyond");
    expect(differenceKind(line({ difference: "-1.000", line_complete: false, within_tolerance: false }))).toBe("stillToCome");
    expect(differenceKind(line({ difference: "0.000" }))).toBeNull();
    // A server from before JB349 sends no difference: the older words stay.
    expect(differenceKind({ line_complete: undefined, difference: undefined })).toBeNull();
    expect(differenceQuantity(line({}))).toBe("1.500");
    expect([percentText("5.0"), percentText("4.5"), percentText("3")]).toEqual(["5", "4.5", "3"]);
    expect([...TOLERANCE_CHOICES]).toEqual(["3.0", "4.0", "5.0"]);
  });
});

describe("the office's 收货情况 (图 2, 图 3)", () => {
  it("says the real figures and the difference, line by line", () => {
    const html = render(
      <ExecutionLines
        lines={[
          line({}),
          line({ position: 2, specification: "Y12", unit: "TONNE", approved_quantity: "35.000", received_quantity: "36.000", difference: "1.000" }),
          line({
            position: 3, specification: "Y16", unit: "TONNE", approved_quantity: "9.000", received_quantity: "8.000",
            difference: "-1.000", line_complete: false, within_tolerance: false,
          }),
          line({
            position: 4, specification: "Y10", unit: "TONNE", approved_quantity: "23.000", received_quantity: "25.000",
            difference: "2.000", over_tolerance: true, within_tolerance: false,
          }),
          line({ position: 5, specification: "Y25", approved_quantity: "20.000", received_quantity: "20.000", difference: "0.000" }),
        ]}
      />,
    );
    expect(html).toContain("已收 28.500 / 批准 30.000");
    expect(html).toContain("不足 1.500（在允许偏差 5% 内）");
    expect(html).toContain("超量 1.000（在允许偏差内）");
    expect(html).toContain("还差 1.000");
    expect(html).toContain("超量 2.000（超出允许偏差）");
    // Over the tolerance is the warning; nothing said for an exact line.
    expect(html).toMatch(/data-difference="overBeyond"[^>]*>|class="[^"]*text-warning[^"]*"[^>]*data-difference="overBeyond"/);
    expect(html.match(/data-slot="execution-difference"/g)?.length).toBe(4);
    expect(html).not.toContain("多收");
  });
});

describe("the phone's 关联申请 rows (图 5)", () => {
  it("say the same per line", () => {
    const request: LinkableRequest = {
      id: "mr-2",
      request_no: "MR-PRJ-0004-002",
      request_type: "MATERIAL",
      request_kind_name: "",
      subject: "",
      material_name: "钢筋",
      specification: "Y25",
      quantity: "20.000",
      unit: "TONNE",
      lines: [
        { material_name: "钢筋", specification: "Y25", quantity: "20.000", unit: "TONNE" },
        { material_name: "钢筋", specification: "Y16", quantity: "9.000", unit: "TONNE" },
      ],
      status: "APPROVED",
      execution_status: "IN_PROGRESS",
      execution_lines: [
        {
          material_name: "钢筋", specification: "Y25", unit: "TONNE", approved_quantity: "20.000", received_quantity: "20.000",
          tolerance_percent: "5.0", lower_bound: "19.000", upper_bound: "21.000", difference: "0.000",
          within_tolerance: true, line_complete: true, over_tolerance: false,
        },
        {
          material_name: "钢筋", specification: "Y16", unit: "TONNE", approved_quantity: "9.000", received_quantity: "8.000",
          tolerance_percent: "5.0", lower_bound: "8.550", upper_bound: "9.450", difference: "-1.000",
          within_tolerance: false, line_complete: false, over_tolerance: false,
        },
      ],
      created_at: "2026-12-04T08:49:00Z",
      project: "p-4",
    } as LinkableRequest;
    const html = render(<RequestLinkPicker project="p-4" value={[]} onChange={() => {}} />, (client) =>
      client.setQueryData(["material-request-links", "options", "p-4"], { results: [request] }),
    );
    expect(html).toContain("钢筋 Y16 已收 8.000 / 批准 9.000");
    expect(html).toContain("· 还差 1.000");
    expect(html).not.toContain("Y25 已收 20.000 / 批准 20.000 Ton · ");
  });
});

describe("分类管理: 允许偏差 per material", () => {
  const dialog = source("src/components/contractor-ops/operations-workspaces.tsx");
  const list = source("src/components/contractor-ops/category-management.tsx");

  it("the material's window offers 3 / 4 / 5 %, 5 % to start, and saves it", () => {
    expect(dialog).toContain('useState(row?.tolerance_percent ?? DEFAULT_TOLERANCE)');
    expect(dialog).toContain("TOLERANCE_CHOICES.map");
    expect(dialog).toContain("...(form.parent ? {} : { tolerance_percent: tolerance })");
    expect(dialog).toContain('tRoot("jb349.toleranceLine"');
  });

  it("the list says it on every material row", () => {
    expect(list).toContain('root("jb349.toleranceLine", { percent: percentText(row.column.tolerance_percent) })');
  });

  it("in the words the spec gives", () => {
    expect(zh.jb349.toleranceLine.replaceAll("{percent}", "5")).toBe("允许偏差 ±5%（收货数量在批准数量上下 5% 以内算收齐）");
  });
});

describe("the explanation says the rule that counts", () => {
  it("linked, accepted, each material and 规格, within the tolerance - in all four languages", () => {
    expect(zh.materialRequest.jb253.explain).toContain("关联这张 MR 的材料进场（已验收）");
    expect(zh.materialRequest.jb253.explain).toContain("允许偏差");
    expect(zh.materialRequest.jb253.explain).not.toContain("同一项目、材料、规格、单位");
    expect(zhTW.materialRequest.jb253.explain).not.toContain("同一專案、材料、規格、單位");
    expect(en.materialRequest.jb253.explain).toContain("linked to this MR");
    expect(ms.materialRequest.jb253.explain).toContain("dipautkan");
  });

  it("every new word in four languages, 你 not 您", () => {
    for (const messages of [zh, zhTW, en, ms]) {
      const all = messages as unknown as {
        jb349: Record<string, string>;
        errors: { field: Record<string, string> };
        audit: { field: Record<string, string> };
      };
      for (const key of ["tolerance", "toleranceOption", "toleranceLine", "toleranceHint", "short", "overWithin", "overBeyond", "stillToCome"]) {
        expect(all.jb349[key], key).toBeTruthy();
      }
      expect(all.errors.field.tolerance_range).toBeTruthy();
      expect(all.audit.field.tolerance_percent).toBeTruthy();
    }
    expect(JSON.stringify(zh.jb349)).not.toContain("您");
    expect(zh.materialRequest.jb253.explain).not.toContain("您");
    expect(source("src/services/api-client.ts")).toContain('"tolerance_range"');
  });
});
