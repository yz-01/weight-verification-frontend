import { Suspense } from "react";

import { SignupApplications } from "@/components/companies/signup-applications";

/**
 * JB339 (客户 12-03 事项 17): MSE Admin › 公司管理 › 注册申请.
 *
 * JB348 (客户 12-07 事项 1): here, two segments deep, because at
 * `/companies/signups` a click from the bell or the task card was caught by
 * the company dialog route `(.)companies/[id]` (id = "signups") and showed
 * 「找不到这条记录」. A static folder beats `[section]`, and no dialog route
 * reaches two segments under `/companies`.
 */
export default function CompanySignupsPage() {
  return (
    <Suspense>
      <SignupApplications />
    </Suspense>
  );
}
