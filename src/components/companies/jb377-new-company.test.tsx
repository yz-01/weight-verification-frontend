/**
 * JB377 / JB378 (客户 12-07 事项30, 31): MSE Admin 「新增公司」.
 *
 * 「上方：客户开通资料（必填）公司名称、公司类型、联系人、公司电话、客户管理员登录邮箱、
 * 套餐、订阅周期。下方：客户公司详细资料（全部选填）… 可折叠，日后有需要再补充。银行账户
 * 栏目全部删除。公司内部编号由系统自动生成。只要填写上方必填资料，即可直接创建客户公司
 * 账号。下方所有选填资料留空，不得影响创建及开通。」 and 「银行账号一直提示「此值无效」…
 * 验证规则是什么？」.
 *
 * The page's two parts and their order, folded details, no bank account, the
 * billing cycles as 订阅周期, edit with the same parts, the folded block
 * opening for a refused detail, a multipart body carrying the invitation's
 * wording as JSON, and the bank rule said under 账号 in four languages. The
 * server's half: ``companies.tests.test_jb377_new_company`` and
 * ``test_jb378_bank_rule``. Rendered to static markup (no DOM) or read.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import { TooltipProvider } from "@/components/ui/tooltip";
import type { CompanyDetail } from "@/interfaces/company";
import en from "@/messages/en.json";
import ms from "@/messages/ms.json";
import zhTW from "@/messages/zh-TW.json";
import zh from "@/messages/zh.json";

vi.mock("next/navigation", () => ({
  usePathname: () => "/companies/create",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), prefetch: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/components/shared/dialog-navigation", async (original) => ({
  ...(await original<typeof import("@/components/shared/dialog-navigation")>()),
  useFinishForm: () => vi.fn(),
}));
vi.mock("@/components/providers/auth-provider", () => ({
  CURRENT_USER_KEY: ["auth", "me"],
  useAuth: () => ({
    user: { id: "mse", company: null, portal: "MSE_ADMIN", is_superuser: false },
    can: () => true,
  }),
}));

const { CreateCompany, DETAIL_FIELDS, OPENING_FIELDS, namesDetailField } = await import(
  "@/components/companies/create-company"
);

const read = (file: string) => readFileSync(path.join(process.cwd(), file), "utf8").replace(/\r\n/g, "\n");

const PLAN = {
  id: "plan-basic",
  code: "BASIC",
  name: "Basic",
  audience: "CONTRACTOR",
  tier: "SUBSCRIPTION",
  is_active: true,
  is_public: true,
  is_default: true,
  billing_cycle: "MONTHLY",
  monthly_fee: "150.00",
  yearly_fee: "0.00",
  setup_fee: "0.00",
  currency: "MYR",
  trial_days: 0,
  max_projects: 5,
  max_sites: null,
  max_scales: null,
};

function render(company?: CompanyDetail, defaultType?: "CONTRACTOR" | "RECYCLER") {
  const client = new QueryClient();
  client.setQueryData(["subscription-plans", "picker", company?.plan ?? ""], {
    results: [PLAN],
    count: 1,
  });
  if (company) {
    client.setQueryData(["companies", company.id, "owner-account"], {
      id: "owner",
      email: "ong.admin@example.test",
      full_name: "Mr Ong",
      phone: "",
      status: "INVITED",
    });
  }
  return renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <NextIntlClientProvider locale="zh" messages={zh}>
        <TooltipProvider>
          <CreateCompany company={company} defaultType={defaultType} />
        </TooltipProvider>
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

/** The markup from one heading up to the next one given (or the end). */
function between(html: string, from: string, to?: string) {
  const start = html.indexOf(from);
  expect(start, `missing ${from}`).toBeGreaterThanOrEqual(0);
  const end = to ? html.indexOf(to, start) : html.length;
  expect(end, `missing ${to}`).toBeGreaterThan(start);
  return html.slice(start, end);
}

describe("新增公司: 客户开通资料（必填） on top, 客户公司详细资料（全部选填） below", () => {
  it("puts exactly the seven opening fields on top, each required", () => {
    const html = render(undefined, "CONTRACTOR");
    const top = between(html, zh.jb377.opening.title, zh.jb377.details.title);
    for (const label of [
      zh.companies.field.name,
      zh.jb377.field.companyType,
      zh.companies.field.contactPerson,
      zh.jb377.field.companyPhone,
      zh.jb377.field.adminEmail,
      zh.companies.field.plan,
      zh.companies.field.subscriptionMonths,
    ]) {
      expect(top, label).toContain(label);
    }
    // Nothing of the details is up there.
    for (const label of [
      zh.companies.field.registrationNo,
      zh.companies.field.addressLine1,
      zh.companies.field.website,
      zh.companies.field.logo,
    ]) {
      expect(top, label).not.toContain(`>${label}<`);
    }
    // Seven red stars, no 选填 on top.
    expect(top.match(/pointer-coarse:hidden">\*</g) ?? []).toHaveLength(7);
    expect(top).not.toContain(zh.common.optional);
    expect(OPENING_FIELDS).toEqual([
      "name",
      "type",
      "contact_person",
      "contact_phone",
      "owner_email",
      "plan",
      "subscription_months",
    ]);
  });

  it("folds every other detail below, all optional, closed at first", () => {
    const html = render(undefined, "CONTRACTOR");
    const below = between(html, zh.jb377.details.title);
    expect(html).toContain('data-collapsible-form-block="true" data-open="false"');
    expect(below).toContain(zh.jb377.details.expand);
    expect(below).toMatch(/<div id="[^"]+" hidden=""/);
    for (const label of [
      zh.companies.field.registrationNo,
      zh.companies.field.ssmNewRegistrationNo,
      zh.companies.field.ssmRegisteredName,
      zh.companies.field.ssmIncorporatedOn,
      zh.companies.field.ssmExpiresOn,
      zh.companies.field.businessType,
      zh.companies.field.industryCode,
      zh.companies.field.taxId,
      zh.companies.field.sstNo,
      zh.companies.field.paidUpCapital,
      zh.companies.field.employeeCount,
      zh.companies.field.website,
      zh.companies.field.logo,
      zh.companies.field.addressLine1,
      zh.companies.field.state,
      zh.companies.onboarding.create.ssmCertificate,
      zh.companies.field.billingEmail,
      zh.companies.field.defaultLanguage,
    ]) {
      expect(below, label).toContain(label);
    }
    // None of them carries the red star; the folded part has 选填 marks.
    expect(below).not.toMatch(/pointer-coarse:hidden">\*</);
    expect(below).toContain(`(${zh.common.optional})`);
  });

  it("has no bank account at all", () => {
    const html = render(undefined, "CONTRACTOR");
    for (const word of [
      zh.companies.onboarding.bank.title,
      zh.companies.onboarding.bank.bankName,
      zh.companies.onboarding.bank.accountName,
      zh.companies.onboarding.bank.accountType,
      zh.companies.onboarding.create.sectionTitle,
    ]) {
      expect(html).not.toContain(word);
    }
    const source = read("src/components/companies/create-company.tsx");
    expect(source).not.toContain("createCompanyBankAccount");
    expect(source).not.toContain("bankRequired");
    expect(source).not.toContain("ssmRequired");
  });

  it("offers the package's billing cycles as 订阅周期, kept as months", () => {
    const source = read("src/components/companies/create-company.tsx");
    expect(source).toContain('const BILLING_CYCLES: BillingCycle[] = ["MONTHLY", "QUARTERLY", "HALF_YEARLY", "YEARLY"];');
    expect(source).toContain("value: String(BILLING_CYCLE_MONTHS[cycle])");
    expect(source).toContain("label: t(`subscriptions.billingCycle.${cycle}`)");
    expect(zh.subscriptions.billingCycle).toMatchObject({ MONTHLY: "月付", YEARLY: "年付" });
  });

  it("never types the company code", () => {
    const source = read("src/components/companies/create-company.tsx");
    expect(source).not.toMatch(/name="code"/);
  });

  it("edits with the same two parts and shows the administrator's account", () => {
    const company = {
      id: "c1",
      code: "CT-0042",
      name: "Ong Builders",
      type: "CONTRACTOR",
      plan: "plan-basic",
      contact_person: "Mr Ong",
      contact_phone: "+60192469666",
      subscription_months: 12,
      subscription_expiry_is_custom: false,
      trial_ends_on: null,
      country: "Malaysia",
      default_language: "zh",
      timezone: "Asia/Kuala_Lumpur",
    } as unknown as CompanyDetail;
    const html = render(company);
    const top = between(html, zh.jb377.opening.title, zh.jb377.details.title);
    expect(top).toContain('value="Mr Ong"');
    expect(top).toContain('value="+60192469666"');
    // The login e-mail is the owner account's, not a box to retype.
    expect(top).not.toContain(zh.jb377.field.adminEmail);
    expect(html).toContain(zh.companies.owner.account.title);
    expect(html).toContain('data-collapsible-form-block="true" data-open="false"');
    expect(between(html, zh.jb377.details.title)).toMatch(/<div id="[^"]+" hidden=""/);
  });
});

describe("the folded block opens for a detail that needs a change", () => {
  it("knows which fields are folded", () => {
    expect(namesDetailField(["website"])).toBe(true);
    expect(namesDetailField(["billing_email", "name"])).toBe(true);
    expect(namesDetailField(["contact_person", "owner_email"])).toBe(false);
    for (const field of OPENING_FIELDS) expect(DETAIL_FIELDS as readonly string[]).not.toContain(field);
  });

  it("opens on a failed check and on a refusal naming a folded field", () => {
    const source = read("src/components/companies/create-company.tsx");
    expect(source).toContain("onSubmitInvalid: ({ formApi }) => {");
    expect(source).toMatch(/if \(namesDetailField\(failing\)\) \{\s*setDetailsOpen\(true\);/);
    expect(source).toMatch(/const inDetails = namesDetailField\(Object\.keys\(error\.errors\)\);\s*if \(inDetails\) setDetailsOpen\(true\);/);
    expect(source).toContain("footerError={formError}");
  });
});

describe("with a 公司标志 the body is multipart and still carries the invitation's wording", () => {
  afterEach(() => vi.restoreAllMocks());

  it("sends owner_email_copy as JSON, not 「[object Object]」", async () => {
    vi.resetModules();
    const post = vi.fn(async () => ({ id: "c1" }));
    vi.doMock("@/services/api-client", () => ({
      api: { post, patch: vi.fn(), get: vi.fn(), list: vi.fn(), delete: vi.fn() },
      toastSuccess: vi.fn(),
    }));
    const { createCompany } = await import("@/services/companies.service");
    const logo = new File([new Uint8Array([137, 80, 78, 71])], "logo.png", { type: "image/png" });
    await createCompany({
      name: "Logo Builders",
      type: "CONTRACTOR",
      contact_person: "Mr Ong",
      contact_phone: "+60192469666",
      owner_email: "logo@example.test",
      plan: "plan-basic",
      subscription_months: 12,
      logo,
      owner_email_copy: { subject: "邀请你加入 MSE Trace", body: "{link}" },
    } as never);
    const body = (post.mock.calls[0] as unknown[])[1] as FormData;
    expect(body).toBeInstanceOf(FormData);
    expect(JSON.parse(String(body.get("owner_email_copy")))).toEqual({
      subject: "邀请你加入 MSE Trace",
      body: "{link}",
    });
    expect(body.get("logo")).toBeInstanceOf(File);
    vi.doUnmock("@/services/api-client");
  });
});

describe("the refusals say what to do, in four languages", () => {
  const catalogues = { zh, "zh-TW": zhTW, en, ms } as const;

  it("names the opening part, the taken e-mail and the bank rule", () => {
    for (const [locale, messages] of Object.entries(catalogues)) {
      const api = messages.errors.api as Record<string, string>;
      const field = messages.errors.field as Record<string, string>;
      expect(api.company_required_field, locale).toBeTruthy();
      expect(api.company_admin_email_taken, locale).toBeTruthy();
      expect(api.bank_account_invalid, locale).toContain("{min_digits}");
      expect(api.bank_account_invalid, locale).toContain("{max_digits}");
      expect(field.bank_account_invalid, locale).toMatch(/5/);
      expect(field.bank_account_invalid, locale).toMatch(/20/);
      expect(field.bank_account_invalid, locale).not.toBe(field.invalid);
      expect(field.company_admin_email_taken, locale).toBeTruthy();
    }
    expect(zh.errors.field.bank_account_invalid).toBe("账号只能是数字（可以有空格或 -），5 到 20 位。");
    expect(zh.errors.api.company_required_field).toContain("客户开通资料");
  });

  it("the catalogue's rule wins over the server's sentence under 账号", async () => {
    vi.resetModules();
    const runtime = await import("@/lib/i18n-runtime");
    const { withEnglishFallback } = await import("@/i18n/messages");
    runtime.publishTranslator("zh", withEnglishFallback(en as never, zh as never));
    globalThis.fetch = vi.fn(async () =>
      new Response(
        JSON.stringify({
          success: false,
          message: "An account number is digits only (spaces and dashes are allowed), 5 to 20 digits.",
          code: "bank_account_invalid",
          values: { min_digits: 5, max_digits: 20 },
          errors: {
            account_number: [
              {
                code: "bank_account_invalid",
                message: "An account number is digits only (spaces and dashes are allowed), 5 to 20 digits.",
              },
            ],
          },
        }),
        { status: 400, headers: { "Content-Type": "application/json" } },
      ),
    ) as unknown as typeof fetch;
    const { api } = await import("@/services/api-client");
    const { bankNumberError } = await import("@/lib/bank-account");
    let caught: unknown;
    try {
      await api.post("/api/company-bank-accounts/create_account/", {}, { silent: true });
    } catch (error) {
      caught = error;
    }
    expect((caught as Error).message).toBe("账号只能是数字（可以有空格或 -），5 到 20 位。");
    expect(bankNumberError(caught)).toBe("账号只能是数字（可以有空格或 -），5 到 20 位。");
    expect(bankNumberError(caught)).not.toBe(zh.errors.field.invalid);
  });

  it("both bank forms still in use show it under 账号", () => {
    expect(read("src/components/companies/company-onboarding.tsx")).toContain(
      "error={bankNumberError(editingBank ? saveBank.error : addBank.error)}",
    );
    expect(read("src/components/recycler-business/recycler-company-settings-workspace.tsx")).toContain(
      "error={bankNumberError(save.error)}",
    );
  });

  it("an opened company's missing paperwork reads as 「可以日后补充」", () => {
    const source = read("src/components/companies/company-onboarding.tsx");
    expect(source).toContain('data?.review_status === "APPROVED" || data?.review_status === "NOT_REQUIRED"');
    expect(source).toContain('t("jb377.onboarding.later")');
  });
});
