"use client";

/**
 * 「测试用回收商」 on MSE's company page (JB365, 客户 12-07 事项 18: 「我们现在
 * 准备开始测试回收商后台及双方的完整业务对接流程」; Lucas 12-07 「全部按你的建议
 * 执行」). Next to 业务模块. While on, MSE's 云端称重 › 测试称重 can weigh this
 * recycler's queued orders; what that makes is marked 测试 and never billed.
 */

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";

import { useAuth } from "@/components/providers/auth-provider";
import { Toggle } from "@/components/site-access/settings-fields";
import type { CompanyDetail } from "@/interfaces/company";
import { setTestRecycler } from "@/services/companies.service";

export function CompanyTestRecyclerPanel({ company }: { company: CompanyDetail }) {
  const words = useTranslations("jb365.testRecycler");
  const { can } = useAuth();
  const queryClient = useQueryClient();
  const toggle = useMutation({
    mutationFn: (enabled: boolean) => setTestRecycler(company.id, enabled),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["companies", "detail", company.id] }),
  });
  if (company.type !== "RECYCLER") return null;
  return (
    <section id="company-test-recycler" className="scroll-mt-20 space-y-3 border-t p-4 sm:p-6" data-test-recycler="">
      <div className="space-y-1">
        <h2 className="text-base font-semibold">{words("title")}</h2>
        <p className="text-sm text-muted-foreground">{words("help")}</p>
      </div>
      <Toggle
        label={words("switch")}
        checked={Boolean(company.is_test_recycler)}
        disabled={!can("company.update") || toggle.isPending}
        onChange={(next) => toggle.mutate(next)}
      />
      {toggle.isError && <p className="text-sm text-destructive">{words("saveFailed")}</p>}
    </section>
  );
}
