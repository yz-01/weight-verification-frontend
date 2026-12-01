/**
 * JB316 (客户 11-30 事项 6): 「如果只是补充填写原本空白的材料名称、供应商或其他遗漏资料，
 * 不需要显示金色标记。金色标记仅用于更正原有资料。」 - and an MR's 已收 says what
 * came above approved (多收) instead of moving it to another MR.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { ExecutionLines, overBy } from "@/components/material-requests/material-requests-office";
import { RecordCorrectionHistory, recordCorrectionsKey } from "@/components/shared/record-correction";
import type { RecordCorrectionEntry } from "@/interfaces/record-correction";
import en from "@/messages/en.json";
import ms from "@/messages/ms.json";
import zhTW from "@/messages/zh-TW.json";
import zh from "@/messages/zh.json";

vi.mock("@/components/providers/auth-provider", () => ({
  useAuth: () => ({
    user: { id: "u-office", full_name: "Office", is_field_staff: false },
    can: () => true,
  }),
}));

vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  useRouter: () => ({ push: () => {}, replace: () => {} }),
  usePathname: () => "/receipts",
}));

function row(field: string, from: string, to: string, filled: boolean): RecordCorrectionEntry {
  return {
    id: `${field}-1`,
    batch: "b1",
    source: "MODULE",
    field,
    item_label: "",
    value_from: from,
    value_to: to,
    reason: "补供应商（现场未填）",
    corrected_by_name: "测试建筑商 1",
    created_at: "2026-11-29T12:53:00Z",
    filled,
  };
}

function history(corrections: RecordCorrectionEntry[], wasCorrected: boolean) {
  const client = new QueryClient();
  client.setQueryData(recordCorrectionsKey("MATERIAL_RECEIPT", "mi-38"), {
    kind: "MATERIAL_RECEIPT",
    record: "mi-38",
    corrections,
    was_corrected: wasCorrected,
  });
  return renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <NextIntlClientProvider locale="zh" messages={zh} timeZone="Asia/Kuala_Lumpur">
        <RecordCorrectionHistory kind="MATERIAL_RECEIPT" recordId="mi-38" />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

describe("修改记录: 补填 is not gold (JB316)", () => {
  it("图 6: 其他材料 → BRC and 件 → 片 filled in - no gold anywhere", () => {
    const html = history(
      [
        row("category", "其他材料", "BRC", true),
        row("material_name", "其他材料", "BRC", true),
        // The unit came with 「其他材料」: filled in with the material (audit A3).
        row("unit", "件", "片", true),
      ],
      false,
    );
    expect(html).toContain('data-correction-row="filled"');
    // No gold anywhere: no row tagged 更正, no 已修改.
    expect(html).not.toContain('data-correction-row="corrected"');
    expect(html).not.toContain("text-gold-fg");
    expect(html).toContain("补填");
    // The panel's own tag is the grey 补填, not the gold 已修改.
    expect(html).toContain("data-filled-tag");
    expect(html).not.toContain("data-corrected-tag");
  });

  it("a value that was there changed keeps the gold 已修改", () => {
    const html = history([row("material_name", "钢筋", "水泥", false)], true);
    expect(html).toContain("data-corrected-tag");
    expect(html).toContain("已修改");
    expect(html).not.toContain("data-filled-tag");
  });

  it("is worded in all four languages, 你 not 您", () => {
    for (const catalogue of [zh, zhTW, en, ms]) {
      const words = catalogue.recordCorrection as unknown as Record<string, string>;
      expect(words.filledTag).toBeTruthy();
      expect(words.rowFilled).toBeTruthy();
      expect(words.rowCorrected).toBeTruthy();
      expect((catalogue.materialRequest as unknown as { jb316: { overBy: string } }).jb316.overBy).toContain("{quantity}");
    }
    expect(JSON.stringify(zh.materialRequest.jb316)).not.toContain("您");
  });
});

describe("MR 已收 above approved stays on the MR (JB316)", () => {
  it("says 多收 beside 已收 / 批准", () => {
    expect(overBy({ received_quantity: "70.000", approved_quantity: "60.000" })).toBe("10.000");
    expect(overBy({ received_quantity: "60.000", approved_quantity: "60.000" })).toBe("");
    const client = new QueryClient();
    const html = renderToStaticMarkup(
      <QueryClientProvider client={client}>
        <NextIntlClientProvider locale="zh" messages={zh} timeZone="Asia/Kuala_Lumpur">
          <ExecutionLines
            lines={[
              {
                position: 1,
                material_name: "BRC",
                specification: "A7",
                unit: "PIECE",
                approved_quantity: "60.000",
                received_quantity: "70.000",
              },
            ]}
          />
        </NextIntlClientProvider>
      </QueryClientProvider>,
    );
    expect(html).toContain("已收 70.000 / 批准 60.000");
    expect(html).toContain("多收 10.000");
  });

  it("says which part came from older records (before linking), counted by material - not a link", () => {
    const client = new QueryClient();
    const html = renderToStaticMarkup(
      <QueryClientProvider client={client}>
        <NextIntlClientProvider locale="zh" messages={zh} timeZone="Asia/Kuala_Lumpur">
          <ExecutionLines
            lines={[
              {
                position: 1,
                material_name: "钢筋",
                specification: "Y12",
                unit: "TONNE",
                approved_quantity: "10.000",
                received_quantity: "10.000",
                legacy_quantity: "6.000",
              },
            ]}
          />
        </NextIntlClientProvider>
      </QueryClientProvider>,
    );
    expect(html).toContain('data-slot="execution-legacy"');
    expect(html).toContain("其中 6.000");
    expect(html).toContain("旧记录（关联功能上线前）按材料自动归入");
    for (const catalogue of [zh, zhTW, en, ms]) {
      expect((catalogue.materialRequest as unknown as { jb316: { legacy: string } }).jb316.legacy).toContain("{quantity}");
    }
  });
});
