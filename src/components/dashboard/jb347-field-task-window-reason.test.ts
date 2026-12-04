import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

/**
 * JB347 (P9 crawl): a QS opening a 操作记录 row about a site task he may not
 * read got a window titled 「载入中…」 over 「这一部分没有载入成功…请重试」,
 * beside a 「你没有权限」 toast - a retry can never mend a 403. The task window
 * now says why, as JB183's record windows do (`RecordWindowFailure`):
 * 「你的账号没有权限看这一条记录。」 or 「这一条记录已经删除，或者找不到了。」.
 *
 * Asserted by source: the runner has no DOM to hold a failed query.
 */
const read = (file: string) =>
  readFileSync(path.join(process.cwd(), file), "utf8").replace(/\r\n/g, "\n");

describe("the field-task window when the task cannot be read", () => {
  const code = read("src/components/dashboard/field-task-sheet.tsx");
  const failure = code.slice(code.indexOf("if (task.isLoadingError || !row)"), code.indexOf("if (task.isLoadingError || !row)") + 900);

  it("names a 403 / 404 in plain words instead of offering 重试", () => {
    expect(failure).toContain("recordWindowReason(task.error)");
    expect(failure).toMatch(/reason \?\s*\(\s*<RecordWindowFailure query=\{task\}/);
  });

  it("is not titled 载入中 when it has failed for a reason", () => {
    expect(failure).toMatch(/title=\{reason \? tWindow\("record"\) : t\("loading"\)\}/);
  });

  it("keeps 重试 for any other failure", () => {
    expect(failure).toContain("<LoadFailed onRetry={() => void task.refetch()} />");
  });
});
