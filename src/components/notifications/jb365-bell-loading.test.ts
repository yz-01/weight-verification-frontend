/**
 * JB365 walk 12-07 W1-15: opened right after a page load, the bell said
 * 「今天新增 0 项，之前未完成 0 项 … 目前没有未完成的事项」 while it was still
 * loading. It now says 加载中 until the count and the list arrive.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

describe("the bell while loading", () => {
  it("says 加载中, not 0 items or 'nothing outstanding'", () => {
    const source = readFileSync(
      path.join(process.cwd(), "src/components/notifications/notification-button.tsx"),
      "utf8",
    ).replace(/\r\n/g, "\n");
    const list = source.indexOf("listQuery.isLoading ? (");
    const empty = source.indexOf('t("notifications.nothingOutstanding")');
    expect(list).toBeGreaterThan(0);
    expect(list).toBeLessThan(empty);
    const count = source.indexOf("countQuery.isLoading");
    expect(count).toBeGreaterThan(0);
    expect(count).toBeLessThan(source.indexOf('t("notifications.outstandingSplit"'));
  });
});
