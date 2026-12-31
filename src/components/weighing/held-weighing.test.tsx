/**
 * A weighing that was not normal keeps its weight and waits for the recycler's
 * own 公司管理员 (12-30). A normal weighing shows none of it (客户 12-17 事项 5 / 6),
 * and there is never a place to type a weight. The server side is
 * weighing.tests.test_held_weighing.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import { TooltipProvider } from "@/components/ui/tooltip";
import type { WeighTicket, WeighTicketPass } from "@/interfaces/weigh-ticket";
import en from "@/messages/en.json";
import ms from "@/messages/ms.json";
import zhTW from "@/messages/zh-TW.json";
import zh from "@/messages/zh.json";

const post = vi.fn();
vi.mock("@/services/api-client", async (original) => {
  const real = await original<typeof import("@/services/api-client")>();
  return { ...real, api: { ...real.api, post } };
});
vi.mock("@/components/providers/auth-provider", () => ({
  useAuth: () => ({
    user: { id: "u-1", full_name: "Yard Boss", is_platform_staff: false, company_preferences: { time_format: "24H" } },
    can: () => true,
  }),
}));

const { HeldPanel, ReleasedNote } = await import("@/components/weighing/held-weighing");
const { offersRedo } = await import("@/components/weighing/weigh-ticket");
const { isHeld, ticketStatusKey } = await import("@/lib/weigh-ticket-words");
const { requestTicketReweigh, reviewHeldWeighing } = await import("@/services/weighing.service");

function render(node: React.ReactNode, messages: Record<string, unknown> = zh, locale = "zh") {
  return renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <NextIntlClientProvider locale={locale} messages={messages} timeZone="Asia/Kuala_Lumpur">
        <TooltipProvider>{node}</TooltipProvider>
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

const pass = (extra: Partial<WeighTicketPass> = {}) =>
  ({ session_id: "g", session_no: "S-1", weight_kg: "26000.000", weighed_at: null, photos: [], ...extra }) as WeighTicketPass;
const ticket = (review: { allowed: boolean; reason: string | null }, gross = pass(), tare: WeighTicketPass | null = null) =>
  ({ id: "g", direction: "GROSS", gross_pass: gross, tare_pass: tare, actions: { review } }) as unknown as WeighTicket;

const HELD = pass({ held: true, findings: ["SUDDEN_RISE"] });
const MAY = { allowed: true, reason: null };
const MAY_NOT = { allowed: false, reason: "admin_only" };

afterEach(() => post.mockReset());

describe("a held weighing", () => {
  it("shows nothing on a normal one", () => {
    expect(render(<HeldPanel ticket={ticket(MAY_NOT, pass(), pass())} onChanged={() => {}} />)).toBe("");
    expect(render(<ReleasedNote pass={pass()} />)).toBe("");
  });

  it("gives the 公司管理员 the weight, the reason and two buttons, and no field", () => {
    const html = render(<HeldPanel ticket={ticket(MAY, HELD)} onChanged={() => {}} />);
    for (const words of ["26,000 kg", "通过", "作废", "重量不能修改", zh.weighing.anomaly.SUDDEN_RISE]) {
      expect(html, words).toContain(words);
    }
    expect(html.match(/<button/g)).toHaveLength(2);
    expect(html).not.toContain("<input");
  });

  it("gives everyone else the reason without the buttons", () => {
    const html = render(<HeldPanel ticket={ticket(MAY_NOT, HELD)} onChanged={() => {}} />);
    expect(html).toContain("只有公司管理员可以通过");
    expect(html).not.toContain("<button");
  });

  it("names only the pass that waits", () => {
    const html = render(<HeldPanel ticket={ticket(MAY, pass(), HELD)} onChanged={() => {}} />);
    expect(html).toContain('data-held-pass="TARE"');
    expect(html).not.toContain('data-held-pass="GROSS"');
  });

  it("says who passed it and why, and when it was the person who registered the lorry", () => {
    const released = { at: "2026-12-30T02:00:00Z", by: "Yard Boss", reason: "Seen on camera", same_person: true };
    const html = render(<ReleasedNote pass={pass({ findings: ["SUDDEN_DROP"], released })} />);
    for (const words of ["人工通过", "Yard Boss", "Seen on camera", "通过的人也是登记上磅的人"]) {
      expect(html, words).toContain(words);
    }
    const other = render(<ReleasedNote pass={pass({ released: { ...released, same_person: false } })} />);
    expect(other).not.toContain("通过的人也是登记上磅的人");
  });

  it("never sends a weight", async () => {
    post.mockResolvedValue({});
    await reviewHeldWeighing("g", "PASS", "ok");
    expect(post).toHaveBeenCalledWith("/api/weigh-sessions/g/review_held/", { decision: "PASS", reason: "ok" });
  });

  it("reads 等人工查看 in the lists until it is decided or void", () => {
    const row = { direction: "GROSS", state: "COMPLETED", ticket_status: "WEIGHING" };
    expect(ticketStatusKey({ ...row, held: true })).toBe("heldWeighing.status");
    expect(ticketStatusKey(row)).not.toBe("heldWeighing.status");
    expect(isHeld({ ...row, ticket_status: "VOIDED", held: true })).toBe(false);
  });
});

describe("只重称空车", () => {
  it("asks for the empty lorry only, or for the whole ticket", async () => {
    post.mockResolvedValue({ ticket: {}, gate_binding: {} });
    await requestTicketReweigh("g", "half off", true);
    await requestTicketReweigh("g", "half off");
    expect(post.mock.calls.map((call) => call[1])).toEqual([
      { reason: "half off", only_empty: true },
      { reason: "half off", only_empty: false },
    ]);
  });

  it("is not offered where there is no empty weighing", () => {
    expect(offersRedo({ allowed: false, reason: "no_empty_pass" })).toBe(false);
  });
});

describe("words", () => {
  it("exist in all four languages", () => {
    const keys = Object.keys(zh.heldWeighing).sort();
    for (const messages of [en, ms, zhTW]) expect(Object.keys(messages.heldWeighing).sort()).toEqual(keys);
  });
});
