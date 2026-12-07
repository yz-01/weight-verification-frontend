import { redirect } from "next/navigation";

import { movedPageAddress } from "@/lib/moved-office-pages";

/**
 * JB348 (客户 12-07 事项 1): 注册申请 moved to `/companies/admin/signups`. The
 * old address - in e-mails already sent, bookmarks, a typed address -
 * redirects there with the same query (`?open=<id>` still opens the one
 * application).
 */
export default async function OldCompanySignupsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  redirect(movedPageAddress("/companies/admin/signups", await searchParams));
}
