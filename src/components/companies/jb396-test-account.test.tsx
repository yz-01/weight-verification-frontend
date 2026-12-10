/**
 * JB396 (客户 12-11): 「请开发团队调整测试账号的审批流程，所有需要总部审批的事项，系统
 * 自动批准，无需等待总部人工审批，以方便测试。此设置仅适用于测试账号，不影响正式客户的
 * 审批流程。」 Lucas 12-11: MSE marks the test company on its company page,
 * default off. The server approves (contractor_ops.tests.
 * test_jb396_test_account_auto_approval); the page carries the switch, and the
 * approval reads 「系统自动批准（测试账号）」 as its opinion.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";
import { readFileSync } from "node:fs";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { CompanyTestAccountPanel } from "@/components/companies/company-test-account-panel";
import type { CompanyDetail } from "@/interfaces/company";
import en from "@/messages/en.json";
import ms from "@/messages/ms.json";
import zhTW from "@/messages/zh-TW.json";
import zh from "@/messages/zh.json";

vi.mock("@/components/providers/auth-provider", () => ({
  useAuth: () => ({ user: { id: "mse-1", full_name: "MSE" }, can: () => true }),
}));

const read = (file: string) =>
  readFileSync(path.join(process.cwd(), file), "utf8").replace(/\r\n/g, "\n");

function render(company: Partial<CompanyDetail>) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return renderToStaticMarkup(
    <QueryClientProvider client={qc}>
      <NextIntlClientProvider locale="zh" messages={zh} timeZone="Asia/Kuala_Lumpur">
        <CompanyTestAccountPanel company={{ id: "c-1", ...company } as CompanyDetail} />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

function leaves(tree: unknown, prefix = ""): string[] {
  if (typeof tree !== "object" || tree === null) return [prefix];
  return Object.entries(tree).flatMap(([key, value]) => leaves(value, prefix ? `${prefix}.${key}` : key));
}

const all = { zh, "zh-TW": zhTW, en, ms } as Record<string, Record<string, unknown>>;

describe("测试账号：总部审批自动批准", () => {
  it("a contractor's page shows the switch with its one-line explanation, off by default", () => {
    const off = render({ type: "CONTRACTOR" });
    expect(off).toContain("测试账号");
    expect(off).toContain("测试账号：总部审批自动批准");
    expect(off).toContain("正式客户不要打开");
    expect(off).toContain('aria-checked="false"');
    expect(render({ type: "CONTRACTOR", test_hq_auto_approve: true })).toContain('aria-checked="true"');
  });

  it("a recycler has no head-office approvals: no switch", () => {
    expect(render({ type: "RECYCLER" })).toBe("");
  });

  it("the switch sits on MSE's company page and saves through its own endpoint", () => {
    expect(read("src/components/companies/view-company.tsx")).toContain("<CompanyTestAccountPanel company={data} />");
    expect(read("src/services/companies.service.ts")).toContain("/api/companies/${id}/set_test_hq_auto_approve/");
  });

  it("the approval reads 「系统自动批准（测试账号）」 - the opinion beside head office's approval", () => {
    // The server writes it as the approval's opinion (MR 批准备注, the others'
    // 审批意见 / note); the record window shows that field as it is.
    const detail = read("src/components/material-requests/material-requests-office.tsx");
    expect(detail).toContain('t("field.decisionNote"), value: row.decision_note');
    expect(zh.audit.operation.test_account_auto_approved).toBe("系统自动批准（测试账号）");
    expect(zhTW.audit.operation.test_account_auto_approved).toBe("系統自動批准（測試帳號）");
  });

  it("every word is in all four languages, and the Chinese say 你 not 您", () => {
    const keys = leaves(zh.jb396).sort();
    for (const [locale, messages] of Object.entries(all)) {
      expect(leaves(messages.jb396).sort(), locale).toEqual(keys);
      const api = (messages.errors as Record<string, Record<string, string>>).api;
      const ops = (messages.audit as Record<string, Record<string, string>>).operation;
      expect(api.test_hq_auto_approve_not_contractor, locale).toBeTruthy();
      expect(ops.test_hq_auto_approve_switch, locale).toBeTruthy();
      expect(ops.test_account_auto_approved, locale).toBeTruthy();
    }
    for (const messages of [zh, zhTW]) {
      expect(JSON.stringify(messages.jb396)).not.toContain("您");
    }
  });
});
