"use client";

import { useTranslations } from "next-intl";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect } from "react";

import { ViewDispatch } from "@/components/dispatches/view-dispatch";
import { useAuth } from "@/components/providers/auth-provider";
import { builderOrderHref } from "@/lib/builder-order-href";

/**
 * JB405 (客户 12-12 事项 8): 「请取消「废料订单」栏目及相关名称…相关通知、页面跳转、
 * 业务记录及报表同步调整，保留原有业务资料及数据关联。」
 *
 * A builder has no 废料订单 page: an order is seen in its 环保材料出场申请, as
 * the application's 回收订单. The old addresses stay routes, so a bookmark, an
 * old notice or a link on another record still opens the right thing:
 *
 * - `/dispatches` (and its `?counted=1&project=` from the head-office card)
 *   opens 环保材料出场申请, on the project the link named;
 * - `/dispatches/<id>` opens 环保材料出场申请 with `?dispatch=<id>`, which
 *   opens that order's application - or, for an order made directly before
 *   applications existed, the order itself (`WasteOutgoingWorkspace`).
 *
 * The recycler keeps `/dispatches/<id>` as it was. Where it lands:
 * `builderOrderHref`. This forwards a builder from an old 废料订单 address and
 * says what it is doing meanwhile.
 */
export function BuilderOrderRedirect({ id, quiet = false }: { id?: string; quiet?: boolean }) {
  const t = useTranslations("jb405");
  const router = useRouter();
  const searchParams = useSearchParams();
  const target = builderOrderHref(id, searchParams);
  useEffect(() => {
    router.replace(target);
  }, [router, target]);
  // Over another page (the popup slot) nothing is drawn: the page forwards.
  if (quiet) return null;
  return (
    <p className="p-6 text-sm text-muted-foreground" data-builder-order-redirect="">
      {t("opening")}
    </p>
  );
}

/**
 * `/dispatches/<id>`, as a page or as the popup a soft navigation opens: the
 * recycler's order as before, a builder forwarded to its application.
 */
export function OrderAddressRoute({
  id,
  presentation = "page",
}: {
  id: string;
  presentation?: "page" | "dialog";
}) {
  const { user } = useAuth();
  if (!user) return null;
  if (user.portal === "MSE_TRACE") return <BuilderOrderRedirect id={id} quiet={presentation === "dialog"} />;
  return <ViewDispatch id={id} presentation={presentation} />;
}
