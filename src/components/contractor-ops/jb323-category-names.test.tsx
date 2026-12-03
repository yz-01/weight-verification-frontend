/**
 * 分类及子分类 随系统语言显示 (JB323, 客户 12-03 事项 1).
 *
 * 「请检查所有模块的分类管理、筛选栏、列表、详情页面及报表，确保分类名称能够随系统
 * 语言正确切换。」「只需完善多语言显示，不改变现有分类编号、历史记录及业务关联。」
 *
 * Pinned here: every category form - a project's (any kind, sub-category), the
 * company list, the recyclable waste categories (both windows) and the
 * document categories and sub-categories - asks for 中文名称 and 英文名称 (at
 * least one) and sends both; an older row with one name puts it in the box
 * its characters say; the words are in four languages and say 你; the
 * evidence picker shows a category by the server's label. What a list, a
 * filter or a detail shows comes from the server, already in the reader's
 * language.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { NextIntlClientProvider } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import {
  CategoryNameFields,
  hasAName,
  namesOf,
  namesPayload,
} from "@/components/contractor-ops/category-name-fields";
import en from "@/messages/en.json";
import ms from "@/messages/ms.json";
import zh from "@/messages/zh.json";
import zhTW from "@/messages/zh-TW.json";

const read = (file: string) => readFileSync(path.join(process.cwd(), "src", file), "utf8");

function render(locale: "zh" | "en", zhName: string, enName: string, material = false) {
  return renderToStaticMarkup(
    <NextIntlClientProvider locale={locale} messages={locale === "zh" ? zh : en} timeZone="Asia/Kuala_Lumpur">
      <CategoryNameFields
        zh={zhName}
        en={enName}
        onZhChange={() => {}}
        onEnChange={() => {}}
        material={material}
      />
    </NextIntlClientProvider>,
  );
}

describe("JB323: two names on every category", () => {
  it("shows 中文名称 and 英文名称 with both stored names", () => {
    const html = render("zh", "顾问要求整改", "Consultant-Requested Rectification");
    expect(html).toContain("中文名称");
    expect(html).toContain("英文名称");
    expect(html).toContain('value="顾问要求整改"');
    expect(html).toContain('value="Consultant-Requested Rectification"');
    expect(html).toContain(zh.jb323.namesHint);
    const english = render("en", "顾问要求整改", "Consultant-Requested Rectification");
    expect(english).toContain("Chinese name");
    expect(english).toContain("English name");
    expect(english).toContain(en.jb323.namesHint);
  });

  it("a material keeps JB293's words", () => {
    expect(render("zh", "钢筋", "Rebar", true)).toContain(zh.jb293.namesHint);
  });

  it("an older row with one name puts it in the box its characters say", () => {
    expect(namesOf({ name: "顾问要求整改", name_zh: "", name_en: "" })).toEqual({ zh: "顾问要求整改", en: "" });
    expect(namesOf({ name: "Sundry Claim" })).toEqual({ zh: "", en: "Sundry Claim" });
    expect(namesOf({ name: "Sundry Claim", name_zh: "杂项索赔", name_en: "Sundry Claim" })).toEqual({
      zh: "杂项索赔",
      en: "Sundry Claim",
    });
    expect(namesOf(null)).toEqual({ zh: "", en: "" });
  });

  it("sends both names, and at least one is needed", () => {
    expect(namesPayload(" 图纸 ", "Drawings ")).toEqual({ name: "图纸", name_zh: "图纸", name_en: "Drawings" });
    expect(namesPayload("", "Drawings")).toEqual({ name: "Drawings", name_zh: "", name_en: "Drawings" });
    expect(hasAName(" ", "")).toBe(false);
    expect(hasAName("", "Drawings")).toBe(true);
  });

  it("every category form uses the two names", () => {
    for (const file of [
      "components/contractor-ops/operations-workspaces.tsx",
      "components/contractor-ops/company-categories.tsx",
      "components/contractor-ops/waste-category-dialog.tsx",
      "components/contractor-ops/waste-outgoing-workspace.tsx",
      "components/document-workflow/documents.tsx",
    ]) {
      const source = read(file);
      expect(source, file).toContain("<CategoryNameFields");
      expect(source, file).toContain("namesPayload(");
      expect(source, file).toContain("hasAName(");
    }
    // Both document forms: the category and the sub-category.
    expect(read("components/document-workflow/documents.tsx").split("<CategoryNameFields").length - 1).toBe(2);
  });

  it("has its words in four languages, saying 你", () => {
    for (const catalogue of [en, ms, zh, zhTW]) {
      const group = catalogue.jb323;
      expect(Object.keys(group).sort()).toEqual(["nameEnPlaceholder", "nameZhPlaceholder", "namesHint"]);
      expect(JSON.stringify(group)).not.toContain("您");
    }
    expect(zhTW.jb323.namesHint).toContain("名稱");
    expect(ms.jb323.namesHint).toContain("Inggeris");
  });

  it("the evidence picker shows a category by the server's label", () => {
    const source = read("components/consultant-workflow/application-detail.tsx");
    expect(source).toContain("row.label || row.value");
    expect(source).toContain("label: categoryLabel(row)");
  });
});
