"use client";

/**
 * 「测试账号：总部审批自动批准」 on MSE's company page (JB396).
 *
 * 客户 12-11: 「请开发团队调整测试账号的审批流程，所有需要总部审批的事项，系统自动
 * 批准，无需等待总部人工审批，以方便测试。此设置仅适用于测试账号，不影响正式客户的
 * 审批流程。」 Lucas 12-11: MSE marks the test company itself, default off. Next
 * to 「测试用回收商」 (JB365); a contractor only - the server refuses the rest
 * and writes the audit row (``companies.set_test_hq_auto_approve``).
 */

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";

import { useAuth } from "@/components/providers/auth-provider";
import { Toggle } from "@/components/site-access/settings-fields";
import type { CompanyDetail } from "@/interfaces/company";
import { setTestHqAutoApprove } from "@/services/companies.service";

export function CompanyTestAccountPanel({ company }: { company: CompanyDetail }) {
  const words = useTranslations("jb396.testAccount");
  const { can } = useAuth();
  const queryClient = useQueryClient();
  const toggle = useMutation({
    mutationFn: (enabled: boolean) => setTestHqAutoApprove(company.id, enabled),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["companies", "detail", company.id] }),
  });
  if (company.type !== "CONTRACTOR") return null;
  return (
    <section id="company-test-account" className="scroll-mt-20 space-y-3 border-t p-4 sm:p-6" data-test-account="">
      <div className="space-y-1">
        <h2 className="text-base font-semibold">{words("title")}</h2>
        <p className="text-sm text-muted-foreground">{words("help")}</p>
      </div>
      <Toggle
        label={words("switch")}
        checked={Boolean(company.test_hq_auto_approve)}
        disabled={!can("company.update") || toggle.isPending}
        onChange={(next) => toggle.mutate(next)}
      />
      {toggle.isError && <p className="text-sm text-destructive">{words("saveFailed")}</p>}
    </section>
  );
}
