import { OrderAddressRoute } from "@/components/dispatches/builder-order-redirect";

/**
 * `/dispatches/<id>` opened from inside the app (T-243): the record-detail
 * popup over the list (E8, Q31 - 「以弹窗显示」).
 *
 * The same component as the page, in its dialog frame rather than wrapped
 * in a second dialog, so the header (number, status and its buttons) is the
 * popup's own and closing it goes back to the list. A direct visit to the
 * address does not come through here at all - it renders the full page,
 * which is how old links and notifications keep working.
 *
 * JB405 (客户 12-12 事项 8): a builder has no 废料订单 page; the click goes
 * on to the order's 环保材料出场申请 instead (`OrderAddressRoute`).
 */
export default async function ModalDispatchDetail(
  props: PageProps<"/dispatches/[id]">,
) {
  const { id } = await props.params;
  return <OrderAddressRoute id={id} presentation="dialog" />;
}
