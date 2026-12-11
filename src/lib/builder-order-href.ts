/**
 * JB405 (客户 12-12 事项 8): where a builder opens a 回收订单 (the order an
 * approved 环保材料出场申请 sent to the recycler). A builder has no 废料订单 page:
 *
 * - one order: 环保材料出场申请 with `?dispatch=<id>`, which opens the order's
 *   application - or, for an order made directly before applications existed,
 *   the order itself (`WasteOutgoingWorkspace`);
 * - the list (and the head-office card's `?counted=1&project=`): 环保材料出场申请
 *   on the project the link named.
 */
export function builderOrderHref(id?: string | null, params?: URLSearchParams | null): string {
  if (id) return `/waste-outgoing?dispatch=${encodeURIComponent(id)}`;
  const project = params?.get("project");
  return project ? `/waste-outgoing?project=${encodeURIComponent(project)}` : "/waste-outgoing";
}
