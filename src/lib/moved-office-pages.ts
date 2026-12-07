/**
 * Office pages that moved, old address → new (JB348, 客户 12-07 事项 1).
 *
 * 注册申请 lived at `/companies/signups`, where a click from the bell or the
 * task card was caught by the company dialog route `(.)companies/[id]` and
 * opened company "signups" - 「找不到这条记录」. It now lives one level deeper,
 * where no dialog route reaches. Notices already stored on the server, old
 * e-mails and bookmarks still name the old address, so every place that turns
 * a stored link into a click goes through `currentOfficeHref`, and the old
 * address itself redirects (`movedPageAddress`).
 */
export const MOVED_OFFICE_PAGES: Readonly<Record<string, string>> = {
  "/companies/signups": "/companies/admin/signups",
};

/** `href` with a moved page's path replaced; the query and hash are kept. */
export function currentOfficeHref(href: string): string {
  if (!href.startsWith("/")) return href;
  const cut = href.search(/[?#]/);
  const pathname = cut === -1 ? href : href.slice(0, cut);
  const rest = cut === -1 ? "" : href.slice(cut);
  const moved = MOVED_OFFICE_PAGES[pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname];
  return moved ? `${moved}${rest}` : href;
}

/** Where an old address redirects: `target` with the same query. */
export function movedPageAddress(
  target: string,
  searchParams: Record<string, string | string[] | undefined>,
): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(searchParams)) {
    const values = Array.isArray(value) ? value : value === undefined ? [] : [value];
    for (const one of values) query.append(key, one);
  }
  const text = query.toString();
  return text ? `${target}?${text}` : target;
}
