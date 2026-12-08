/** JB365 walk 12-07 W1-11: a finished tare pass read 「称重中」 for ever. */
import { readFileSync } from "node:fs";
import path from "node:path";

import { createTranslator } from "next-intl";
import { describe, expect, it } from "vitest";

import { ticketStatusKey } from "@/lib/weigh-ticket-words";
import zh from "@/messages/zh.json";

describe("地磅单状态 of a tare pass", () => {
  const t = createTranslator({ locale: "zh", messages: zh });

  it("a finished tare pass says 皮重已记录, not 称重中", () => {
    expect(t(ticketStatusKey({ direction: "TARE", state: "COMPLETED", ticket_status: "WEIGHING" }) as never)).toBe("皮重已记录");
  });

  it("everything else reads as before", () => {
    expect(ticketStatusKey({ direction: "TARE", state: "ON_SCALE", ticket_status: "WEIGHING" })).toBe("weighing.ticketStatus.WEIGHING");
    expect(ticketStatusKey({ direction: "GROSS", state: "COMPLETED", ticket_status: "CONFIRMED" })).toBe("weighing.ticketStatus.CONFIRMED");
  });

  it("both 称重记录 screens use it", () => {
    for (const file of ["src/components/weighing/weigh-sessions.tsx", "src/components/weighing/view-weigh-session.tsx"]) {
      expect(readFileSync(path.join(process.cwd(), file), "utf8")).toContain("t(ticketStatusKey(");
    }
  });
});
