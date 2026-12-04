import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

/**
 * JB347 (Lucas 12-04 「确保每个功能都可以使用」): the P9 crawl caught the phone
 * home saying 「负责项目：尚未分配项目」 for a moment on every load, on phones
 * that do have a project - the words for "no project" were shown while the
 * project list was still on its way. On a slow site connection that moment
 * is long, and it reads as "you were taken off the project".
 *
 * Asserted by source: the vitest runner has no DOM to hold a query pending.
 */
const read = (file: string) =>
  readFileSync(path.join(process.cwd(), file), "utf8").replace(/\r\n/g, "\n");

describe("the phone's 负责项目 line", () => {
  const code = read("src/components/field-staff/field-staff-workspace.tsx");
  const line = code.slice(code.indexOf('t("identity.projects"'), code.indexOf('t("identity.projects"') + 500);

  it("says it is loading while the project list is still coming", () => {
    expect(line).toMatch(/projects\.isPending\s*\?\s*tCommon\("loading"\)/);
  });

  it("only says 尚未分配项目 once the list has come back empty", () => {
    const pending = line.indexOf("projects.isPending");
    const none = line.indexOf('t("identity.noProject")');
    expect(pending).toBeGreaterThan(-1);
    expect(none).toBeGreaterThan(pending);
  });

  it("uses the common word that is in all four languages", () => {
    for (const lang of ["zh", "zh-TW", "en", "ms"]) {
      const messages = JSON.parse(read(`src/messages/${lang}.json`));
      expect(typeof messages.common.loading).toBe("string");
    }
  });
});
