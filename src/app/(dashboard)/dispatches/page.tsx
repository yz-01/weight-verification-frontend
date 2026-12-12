"use client";

import { BuilderOrderRedirect } from "@/components/dispatches/builder-order-redirect";
import { Dispatches } from "@/components/dispatches/dispatches";
import { useAuth } from "@/components/providers/auth-provider";

/*
 * JB405 (客户 12-12 事项 8): a builder has no 废料订单 page any more - its
 * orders are seen in 环保材料出场申请, each as its application's 回收订单 (the
 * statistics line and 「以前的订单」 moved there too). An old link here
 * forwards to that page. The recycler's console keeps this list as it was.
 */
export default function DispatchesPage() {
  const { user } = useAuth();
  if (!user) return null;
  return user.portal === "MSE_TRACE" ? <BuilderOrderRedirect /> : <Dispatches />;
}
