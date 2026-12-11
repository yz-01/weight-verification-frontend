import { OrderAddressRoute } from "@/components/dispatches/builder-order-redirect";

/** One order: the recycler's page; a builder is forwarded to its 环保材料出场申请 (JB405). */
export default async function ViewDispatchPage(
  props: PageProps<"/dispatches/[id]">,
) {
  const { id } = await props.params;
  return <OrderAddressRoute id={id} />;
}
