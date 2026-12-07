import { redirect } from "next/navigation";

import { movedPageAddress } from "@/lib/moved-office-pages";

/**
 * JB348 (客户 12-07 事项 1): a click that still names the old 注册申请 address
 * (`/companies/signups`) - a page loaded before this release - lands here
 * rather than in the company dialog `(.)companies/[id]`, which read company
 * "signups" and said 「找不到这条记录」. It goes on to the page's new place.
 */
export default async function OldCompanySignupsDialogRoute({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  redirect(movedPageAddress("/companies/admin/signups", await searchParams));
}
