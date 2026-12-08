/**
 * JB365 walk 12-07 W1-10: after 【确认地磅单】 the open weigh window still read
 * 「待操作员确认」 with all three buttons. The server answers with the ticket
 * as it now is; the window shows that answer at once (then reloads).
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

describe("the weigh window after 确认 / 作废", () => {
  it("puts the server's answer in front of the reader at once", () => {
    const source = readFileSync(
      path.join(process.cwd(), "src/components/weighing/view-weigh-session.tsx"),
      "utf8",
    ).replace(/\r\n/g, "\n");
    expect(source).toContain('if (ticket) queryClient.setQueryData(["weigh-sessions", "detail", id], ticket);');
    for (const call of ["confirmWeighTicket(id, note)", "voidWeighTicket(id, reason)"]) {
      const at = source.indexOf(`mutationFn: () => ${call}`);
      const block = source.slice(at, source.indexOf("});", at));
      expect(block, call).toContain("onSuccess: (ticket) =>");
      expect(block, call).toContain("refreshSession(ticket);");
    }
  });
});
