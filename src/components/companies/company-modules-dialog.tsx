"use client";

import { useTranslations } from "next-intl";

import { CompanyModulesPanel } from "@/components/companies/company-modules-panel";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

/**
 * 业务模块配置（按公司开启 / 关闭）from a list row (JB319, 客户 11-30 事项 9 第 2 点:
 * 「目前在公司管理及订阅管理页面，仍未找到针对单独客户公司开启或关闭业务模块的配置功能」).
 *
 * The very panel of the company's page (JB250, `CompanyModulesPanel`), opened
 * over 公司管理 and 公司订阅管理 from the row's own menu, so it is found where
 * the client looked for it. Saving it saves the same switches.
 */
export function CompanyModulesDialog({
  company,
  onClose,
}: {
  company: { id: string; name: string } | null;
  onClose: () => void;
}) {
  const words = useTranslations("jb250");
  return (
    <Dialog open={company !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-3xl" data-company-modules-dialog="">
        <DialogHeader>
          <DialogTitle>{words("title")}</DialogTitle>
          <DialogDescription>{company?.name ?? ""}</DialogDescription>
        </DialogHeader>
        {company ? <CompanyModulesPanel companyId={company.id} inDialog /> : null}
      </DialogContent>
    </Dialog>
  );
}
