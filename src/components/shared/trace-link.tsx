import Link from "next/link";

/**
 * A reference number that opens its own record (JB346c, 客户 12-03 事项 24
 * 「双向追溯」): the load, its weighing, its settlement and its invoice each
 * open the others instead of showing the number as plain text.
 */
export function TraceLink({
  href,
  children,
}: {
  href: string;
  children: React.ReactNode;
}) {
  return (
    <Link href={href} className="text-primary underline-offset-4 hover:underline">
      {children}
    </Link>
  );
}
