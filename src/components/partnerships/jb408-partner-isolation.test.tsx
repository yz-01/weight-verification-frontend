/**
 * JB408 (客户 12-12b 事项3):
 *
 * > 回收商后台不允许显示平台内所有建筑商的名单、公司编号及相关资料。
 * > 业务对接必须由建筑商选择回收商并建立合作关系。回收商只能查看已经与自己建立合作关系的建筑商及相关授权业务资料。
 *
 * Lucas 12-12: only the builder picks; the recycler still answers with 【接受】.
 * The recycler's 建筑商合作 page: no 申请合作, no list of the platform's
 * builders, and 合作项目 shows the bound projects read only.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { createTranslator } from "next-intl";
import { describe, expect, it } from "vitest";

import en from "@/messages/en.json";
import ms from "@/messages/ms.json";
import zhTW from "@/messages/zh-TW.json";
import zh from "@/messages/zh.json";

function read(file: string) {
  return readFileSync(path.join(process.cwd(), file), "utf8").replace(/\r\n/g, "\n");
}

const source = read("src/components/partnerships/partnerships.tsx");

describe("JB408 the recycler's 建筑商合作", () => {
  it("never asks the server for the platform's builders and has no 申请合作", () => {
    for (const gone of [
      "getAvailablePartnerCompanies",
      "requestPartnership",
      "partnerships.request.action",
      "RequestPartnershipDialog",
    ]) {
      expect(source, gone).not.toContain(gone);
    }
  });

  it("合作项目 is read only: no bind, no unbind, no project picker", () => {
    for (const gone of [
      "bindPartnershipProject",
      "unbindPartnershipProject",
      "getAvailablePartnerProjects",
      "partnerships.projects.bind",
      "partnerships.projects.unbind",
    ]) {
      expect(source, gone).not.toContain(gone);
    }
    expect(source).toContain('t("jb408.projects.button")');
    expect(source).toContain("partnership.project_bindings.map");
  });

  it("still answers a builder's request with 接受 / 拒绝 and says how it works", () => {
    expect(source).toContain('setResponse({ partnership, status: "ACTIVE" })');
    expect(source).toContain('setResponse({ partnership, status: "REJECTED" })');
    expect(source).toContain('t("jb408.hint")');
  });
});

describe("JB408 words", () => {
  const catalogues = { zh, "zh-TW": zhTW, en, ms } as const;

  it("every language has the page words and both refusals", () => {
    for (const [locale, messages] of Object.entries(catalogues)) {
      const t = createTranslator({ locale, messages });
      for (const key of [
        "jb408.hint",
        "jb408.projects.button",
        "jb408.projects.title",
        "jb408.projects.none",
        "errors.api.partnership_contractor_chooses",
        "errors.api.partnership_projects_contractor_only",
      ]) {
        expect(t(key as never), `${locale} ${key}`).not.toBe(key);
      }
      expect(t("jb408.projects.description" as never, { contractor: "ABC" } as never)).toContain("ABC");
    }
  });

  it("speaks plain Chinese with 你", () => {
    const words = JSON.stringify([
      zh.jb408,
      zhTW.jb408,
      zh.errors.api.partnership_contractor_chooses,
      zh.errors.api.partnership_projects_contractor_only,
      zhTW.errors.api.partnership_contractor_chooses,
      zhTW.errors.api.partnership_projects_contractor_only,
    ]);
    expect(words).not.toContain("您");
    expect(zh.jb408.projects.button).toBe("合作项目");
    expect(zh.errors.api.partnership_contractor_chooses).toContain("【接受】");
  });
});
