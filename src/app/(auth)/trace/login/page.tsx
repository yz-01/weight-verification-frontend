import { Login } from "@/components/auth/login";
import { safeReturnPath } from "@/lib/portal";

function single(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value) ?? "";
}

export default async function TraceLoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string | string[]; email?: string | string[]; add?: string | string[] }>;
}) {
  const params = await searchParams;
  return (
    <Login
      portal="MSE_TRACE"
      nextPath={safeReturnPath(params.next)}
      // JB339 切换账号: the account chosen (its password asked) or 「添加账号」.
      initialEmail={single(params.email).slice(0, 254)}
      addingAccount={single(params.add) === "1"}
    />
  );
}
