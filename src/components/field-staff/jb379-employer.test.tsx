/**
 * JB379 / JB380 (客户 12-07 事项32, 33): 「人员所属雇主」 in 现场人员管理.
 *
 * 「建议将名称调整为「人员所属雇主」，下拉菜单只显示本公司及相关劳务分包商，不应混入
 * 材料供应商、设备供应商等无关公司。请确保该栏目仅用于人员归属及人工费用统计，不影响
 * 用户的账号归属和数据隔离。」 and 「…建议统一放在「现场人员管理」，不要混在后台用户账号
 * 管理中。」
 *
 * Gone from 编辑用户; in 现场人员管理's new-person form, the existing person's
 * window (with its own save) and on every card; the list comes from the
 * labour-subcontractor endpoint; the supplier form has the 劳务分包商 tick;
 * the words in four languages. The server's half:
 * ``accounts.tests.test_jb379_employer``. Static markup (no DOM) or source.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  EmployerCompanyField,
  employerDraftOf,
  employerKeyOf,
  employerNameOf,
} from "@/components/users/employer-company-field";
import { TooltipProvider } from "@/components/ui/tooltip";
import en from "@/messages/en.json";
import ms from "@/messages/ms.json";
import zhTW from "@/messages/zh-TW.json";
import zh from "@/messages/zh.json";

const read = (file: string) => readFileSync(path.join(process.cwd(), file), "utf8").replace(/\r\n/g, "\n");

describe("人员所属雇主: the field and its words", () => {
  it("keeps the 人员名单 convention: 本公司, a listed company, or a name typed in", () => {
    expect(employerKeyOf(employerDraftOf("", ""))).toBe("");
    expect(employerKeyOf(employerDraftOf("sup-1", "Carpentors Con"))).toBe("sup-1");
    expect(employerKeyOf(employerDraftOf("note:Ali 劳务队", "Ali 劳务队"))).toBe("note:Ali 劳务队");
    expect(employerNameOf("", "", "本公司")).toBe("本公司");
    expect(employerNameOf("sup-1", "Carpentors Con", "本公司")).toBe("Carpentors Con");
    expect(employerNameOf("note:Ali 劳务队", "", "本公司")).toBe("Ali 劳务队");
  });

  it("is called 「人员所属雇主」 with 「名单里没有的雇主（手动填写）」 beside it", () => {
    const client = new QueryClient();
    client.setQueryData(["field-access", "employer-options", "", ""], [
      { value: "sup-1", label: "Carpentors Con", kind: "SUPPLIER" },
    ]);
    const html = renderToStaticMarkup(
      <QueryClientProvider client={client}>
        <NextIntlClientProvider locale="zh" messages={zh}>
          <TooltipProvider>
            <EmployerCompanyField draft={employerDraftOf("", "")} onChange={() => undefined} />
          </TooltipProvider>
        </NextIntlClientProvider>
      </QueryClientProvider>,
    );
    expect(html).toContain("人员所属雇主");
    expect(html).toContain("名单里没有的雇主（手动填写）");
    expect(html).toContain(zh.jb379.employer.listHint);
    expect(html).not.toContain(zh.jb295.employer.label);
  });

  it("lists only the labour subcontractors the server gives", async () => {
    vi.resetModules();
    const get = vi.fn(async () => ({ results: [] }));
    vi.doMock("@/services/api-client", () => ({ api: { get, post: vi.fn() }, toastSuccess: vi.fn() }));
    const { getEmployerOptions } = await import("@/services/field-access.service");
    await getEmployerOptions({ search: "carp" });
    expect(get).toHaveBeenCalledWith("/api/field-access/get_employer_options/", { search: "carp" });
    vi.doUnmock("@/services/api-client");
    const field = read("src/components/users/employer-company-field.tsx");
    expect(field).toContain("getEmployerOptions(");
    expect(field).not.toContain("getWorkerCompanyOptions");
  });

  it("speaks four languages", () => {
    for (const [locale, messages] of Object.entries({ zh, "zh-TW": zhTW, en, ms })) {
      const words = (messages as typeof zh).jb379;
      expect(words.employer.label, locale).toBeTruthy();
      expect(words.employer.noteLabel, locale).toBeTruthy();
      expect(words.employer.save, locale).toBeTruthy();
      expect(words.labourSubcontractor, locale).toBeTruthy();
      expect((messages as typeof zh).errors.api.employer_not_labour, locale).toBeTruthy();
      expect((messages as typeof zh).errors.field.employer_not_labour, locale).toBeTruthy();
    }
    expect(zh.jb379.labourSubcontractor).toBe("劳务分包商");
  });
});

describe("not on the back-office account pages, but in 现场人员管理", () => {
  afterEach(() => vi.restoreAllMocks());

  it("编辑用户 no longer has it, nor sends it", () => {
    const form = read("src/components/users/create-user.tsx");
    expect(form).not.toContain("EmployerCompanyField");
    expect(form).not.toContain("employer_company_key");
    expect(read("src/components/users/view-user.tsx")).not.toContain("employer_company");
    expect(read("src/components/users/invite-user.tsx")).not.toContain("employer_company");
  });

  it("现场人员管理: the new person's form sends it, an existing person changes it, cards show it", () => {
    const dialog = read("src/components/field-staff/field-access-management.tsx");
    expect(dialog).toMatch(/\{mode === "new" && \(\s*<EmployerCompanyField/);
    expect(dialog).toContain("employer_company_key: employerKeyOf(employer),");
    expect(dialog).toContain('error={fieldErrors?.fieldError("employer_company_key")}');
    expect(dialog).toMatch(/\{mode === "existing" && chosenStaff && \(\s*<ExistingEmployer/);
    expect(dialog).toContain("setFieldStaffEmployer(person.id, employerKeyOf(draft))");
    const page = read("src/components/field-staff/field-staff-management.tsx");
    expect(page).toContain('data-testid="field-staff-employer"');
    expect(page).toContain('employerWords("onCard"');
  });

  it("a supplier can be marked 劳务分包商", () => {
    const form = read("src/components/suppliers/create-supplier.tsx");
    expect(form).toContain('(["SUPPLIER", "SUBCONTRACTOR", "LABOUR_SUBCONTRACTOR"] as const)');
    expect(form).toContain('t("jb379.labourSubcontractor")');
    expect(read("src/interfaces/contractor.ts")).toContain('"LABOUR_SUBCONTRACTOR"');
  });

  it("the refusal is said under the box in the reader's language", () => {
    expect(read("src/services/api-client.ts")).toContain('"employer_not_labour",');
  });
});
