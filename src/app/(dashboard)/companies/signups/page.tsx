import { Suspense } from "react";

import { SignupApplications } from "@/components/companies/signup-applications";

/** JB339 (客户 12-03 事项 17): MSE Admin › 公司管理 › 注册申请. */
export default function CompanySignupsPage() {
  return (
    <Suspense>
      <SignupApplications />
    </Suspense>
  );
}
