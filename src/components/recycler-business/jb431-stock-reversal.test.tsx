/**
 * JB431 (客户 12-17 事项 5 / 8): an automatic 地磅单 can be voided; its stock is
 * taken back by a ledger row of its own, which says which ticket it was.
 */
import { createTranslator, NextIntlClientProvider } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import type { InventoryMovement } from "@/interfaces/recycler-business";
import en from "@/messages/en.json";
import ms from "@/messages/ms.json";
import zhTW from "@/messages/zh-TW.json";
import zh from "@/messages/zh.json";

vi.mock("@/components/providers/auth-provider", () => ({ useAuth: () => ({ user: null, can: () => true }) }));

const { MovementTicket } = await import("@/components/recycler-business/recycler-inventory-workspace");

const ROW = {
  id: "m-1", kind: "INBOUND", weigh_session: null, session_no: null, quantity_kg: "-10160.000",
  reason: "Weigh ticket SC-1 voided (reverses IM-1)", reverses_session_no: "SC-1",
} as unknown as InventoryMovement;

const render = (row: InventoryMovement) =>
  renderToStaticMarkup(
    <NextIntlClientProvider locale="zh" messages={zh} timeZone="Asia/Kuala_Lumpur">
      <MovementTicket row={row} />
    </NextIntlClientProvider>,
  );

describe("库存流水: the stock of a voided 地磅单", () => {
  it("says which ticket was voided, never the server's English reason", () => {
    const html = render(ROW);
    expect(html).toContain("地磅单 SC-1 已作废，冲回库存");
    expect(html).not.toContain("reverses");
  });

  it("other rows are as before: the ticket link, an adjustment's reason, or a dash", () => {
    const other = { ...ROW, reverses_session_no: null };
    expect(render({ ...other, weigh_session: "s-1", session_no: "SC-2" })).toContain('href="/weighing/s-1"');
    expect(render({ ...other, kind: "ADJUSTMENT", reason: "盘点" })).toContain("盘点");
    expect(render(other)).toContain("—");
  });

  it("is worded in all four languages", () => {
    for (const [locale, messages] of Object.entries({ zh, "zh-TW": zhTW, en, ms })) {
      const t = createTranslator({ locale, messages });
      expect(t("jb431.inventory.reversal", { no: "SC-1" }), locale).toContain("SC-1");
    }
  });
});
