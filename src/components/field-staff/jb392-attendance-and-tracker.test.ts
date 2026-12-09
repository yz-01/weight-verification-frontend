/**
 * JB392 (12-09):
 * - Lucas: 「人员进场不应该会有草稿也不应该删除不了，其他的草稿请不要影响到」 -
 *   the 人员进场 tab is not wrapped in a draft; the other tabs still are.
 * - 客户图: 「位置没有送到后台：你们公司没有开通这个模块。」 on every phone page -
 *   a company without the location module stops reporting and shows nothing.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const read = (file: string) => readFileSync(path.join(__dirname, file), "utf8");

describe("JB392 人员进场 has no draft", () => {
  const source = read("field-staff-workspace.tsx");
  it("the attendance tab is not inside FieldDraft", () => {
    expect(source).toContain('{shownTab === "attendance" && <FieldAttendancePanel />}');
    expect(source).not.toContain('<FieldDraft scope="attendance">');
  });
  it("other phone forms keep their drafts", () => {
    expect(read("field-records-panel.tsx")).toContain("<FieldDraft");
  });
});

describe("JB392 location module off: the tracker stops quietly", () => {
  const source = read("field-location-tracker.tsx");
  it("a module-off refusal stops sending, clears the status line and keeps no readings", () => {
    const catchStart = source.indexOf("} catch (sendError) {");
    const block = source.slice(catchStart, catchStart + 600);
    expect(block).toContain('sendError.code === "company_module_switched_off"');
    expect(block.indexOf("company_module_switched_off")).toBeLessThan(block.indexOf("putBack(readings)"));
    expect(block).toContain('setPresenceStatus({ answer: null, error: "" })');
    expect(block).toContain("clearWatcher()");
  });
  it("no later send or restart once the module is known to be off", () => {
    expect(source).toMatch(/const send = useCallback\(async \(\) => \{\s*if \(moduleOff\.current\) return;/);
    expect(source).toMatch(/const start = useCallback\(\(background = false\) => \{\s*if \(moduleOff\.current\) return;/);
  });
});
