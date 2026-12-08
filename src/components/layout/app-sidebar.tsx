"use client";

import { ChevronDown, ChevronRight } from "lucide-react";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { LanguageSwitcher } from "@/components/layout/language-switcher";
import {
  FLYOUT_ATTRIBUTE,
  NavFlyout,
  WaitingBadge,
  type FlyoutNode,
} from "@/components/layout/sidebar-flyout";
import { UserMenu } from "@/components/layout/user-menu";
import { useAuth } from "@/components/providers/auth-provider";
import { badgeFor, menuWaiting, useUnreadBadges } from "@/hooks/use-unread-badges";
import { useNavLabel } from "@/hooks/use-nav-label";
import { OfflineStatus } from "@/components/shared/offline-status";
import { BrandIcon } from "@/components/shared/brand-icon";
import type { CurrentUser } from "@/interfaces/auth";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuAction,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  useSidebar,
} from "@/components/ui/sidebar";
import {
  badgeKeysFor,
  isActivePath,
  navTabOf,
  navLeaves,
  visibleNavigation,
  type FeatureNavChild,
  type FeatureNavItem,
  type PortalFeatureKey,
} from "@/lib/navigation";
import { itemNameKey } from "@/lib/menu-names";
import { PORTAL_LABELS } from "@/lib/portal";
import { MODULE_TILE, moduleTone } from "@/lib/tones";
import { cn } from "@/lib/utils";

/**
 * The application sidebar.
 *
 * Built on the shadcn sidebar primitives, which bring the mobile sheet, the
 * collapse state and its keyboard shortcut. What is added here is which
 * entries appear: one app serves three consoles, so the navigation is the
 * ordered intersection of the user's portal registry and the feature keys
 * already authorised by the backend.
 *
 * An entry with several pages under it opens them on hover, to the right of
 * the sidebar, a level at a time (B03, 图7); a click on the entry itself goes
 * straight to its first page (A03). A phone has no hover, so there the arrow
 * opens the same levels in place.
 *
 * The account controls sit in the footer rather than in a top bar. The page
 * shell sizes itself to `100dvh - 5rem`, where the 5rem is the layout's own
 * padding, so a horizontal bar above the page slot would push every table's
 * pagination footer below the fold.
 */
export function AppSidebar() {
  const t = useTranslations();
  // JB251: the company's own menu names, when MSE has opened them.
  const navLabel = useNavLabel();
  const badges = useUnreadBadges();
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user } = useAuth();
  const { isMobile, setOpenMobile } = useSidebar();
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  const groups = useMemo(
    () =>
      visibleNavigation(
        user?.portal,
        user?.features,
        user?.permissions,
        user?.is_superuser,
        // JB381: a module the company does not have keeps no heading.
        user?.modules_off,
      ),
    [user?.features, user?.is_superuser, user?.modules_off, user?.permissions, user?.portal],
  );

  // Tapping a link on a phone should reveal the page it went to, not leave the
  // sheet sitting over it.
  const closeOnMobile = () => {
    if (isMobile) setOpenMobile(false);
  };

  // The desktop cascade. One entry's menu is open at a time; leaving the
  // entry or the menu closes it after a moment, long enough for the pointer
  // to cross the gap between the two.
  const [flyout, setFlyout] = useState<{
    key: string;
    anchor: DOMRect;
    focusFirst: boolean;
    opener: HTMLElement | null;
  } | null>(null);
  const closeTimer = useRef<number | null>(null);
  const cancelClose = useCallback(() => {
    if (closeTimer.current !== null) window.clearTimeout(closeTimer.current);
    closeTimer.current = null;
  }, []);
  const closeFlyout = useCallback(() => {
    cancelClose();
    setFlyout(null);
  }, [cancelClose]);
  const scheduleClose = useCallback(() => {
    cancelClose();
    closeTimer.current = window.setTimeout(() => setFlyout(null), 180);
  }, [cancelClose]);
  const openFlyout = (key: string, row: HTMLElement, focusFirst: boolean) => {
    cancelClose();
    if (flyout?.key === key && !focusFirst) return;
    // Against the sidebar's edge rather than the row's, which stops short of
    // it by the menu's padding.
    const rect = row.getBoundingClientRect();
    const edge =
      row.closest('[data-slot="sidebar-container"]')?.getBoundingClientRect().right ??
      rect.right;
    setFlyout({
      key,
      anchor: new DOMRect(rect.left, rect.top, edge - rect.left, rect.height),
      focusFirst,
      opener: row.querySelector<HTMLElement>('[data-sidebar="menu-action"]'),
    });
  };

  // The menu is placed against the row it opened from, so anything that
  // moves the row - scrolling the sidebar, resizing the window - closes it,
  // as does a click anywhere else. Scrolling inside the menu itself does not.
  useEffect(() => {
    if (!flyout) return;
    const inMenu = (target: EventTarget | null) =>
      target instanceof Element &&
      Boolean(target.closest(`[${FLYOUT_ATTRIBUTE}], [data-sidebar="menu-item"]`));
    const onScroll = (event: Event) => {
      if (!inMenu(event.target)) closeFlyout();
    };
    const onPointerDown = (event: PointerEvent) => {
      if (!inMenu(event.target)) closeFlyout();
    };
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", closeFlyout);
    document.addEventListener("pointerdown", onPointerDown);
    return () => {
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", closeFlyout);
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, [flyout, closeFlyout]);

  // A page change closes it too, including one made with the back button.
  useEffect(() => closeFlyout, [pathname, closeFlyout]);

  /**
   * The menu's rows, with which one holds the page being read. A detail page
   * (`/receipts/<id>`) belongs to the closest entry above it, so the menu
   * still shows where the reader is after opening a record. Each row carries
   * its waiting count (`menuWaiting`); together they make the entry's.
   */
  const flyoutNodes = (item: FeatureNavItem): FlyoutNode[] => {
    const children = item.children ?? [];
    const closest = closestRoute(navLeaves(children), pathname);
    const waiting = menuWaiting(item, badges);
    const build = (level: readonly FeatureNavChild[]): FlyoutNode[] =>
      level.map((child) => {
        const below = child.children?.length ? build(child.children) : undefined;
        return {
          key: child.key,
          label: navLabel(child.labelKey),
          href: child.href,
          waiting: waiting[child.key],
          children: below,
          active: below
            ? below.some((node) => node.active)
            : isActiveChild(child.href, pathname, searchParams, closest),
        };
      });
    return build(children);
  };

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className="border-b border-sidebar-border">
        <SidebarBrand user={user} appName={t("app.name")} />
      </SidebarHeader>

      <SidebarContent>
        {groups.map((group, groupIndex) => (
          <SidebarGroup key={`${group.key}-${groupIndex}`}>
            <SidebarGroupLabel>{t(`nav.group.${group.key}`)}</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const label = navLabel(itemNameKey(item));
                  const entryKey = `${item.feature}:${item.href}`;
                  // `menuHidden` children are already gone: visibleNavigation
                  // drops them with whatever the reader may not open, at
                  // every level, so the menus never list a page the address
                  // bar alone keeps (「证据归档」, T-345).
                  const nodes = flyoutNodes(item);
                  // One page under an entry is the entry: no menu to open.
                  const hasMenu =
                    nodes.length > 1 || Boolean(nodes[0]?.children?.length);
                  const active =
                    isActivePath(item.href, pathname, item.exact) ||
                    nodes.some((node) => node.active);
                  const isExpanded =
                    expanded[entryKey] ?? nodes.some((node) => node.active);
                  const flyoutOpen = flyout?.key === entryKey;
                  // The entry's number is the sum of its pages' (材料管理 is
                  // 材料进场 and 材料出场 together); shown only above zero.
                  const waiting = badgeFor(badges, badgeKeysFor(item));
                  return (
                    <SidebarMenuItem
                      key={entryKey}
                      onPointerEnter={(event) => {
                        if (isMobile || event.pointerType !== "mouse") return;
                        if (hasMenu) openFlyout(entryKey, event.currentTarget, false);
                        else closeFlyout();
                      }}
                      onPointerLeave={(event) => {
                        if (event.pointerType === "mouse") scheduleClose();
                      }}
                    >
                      <SidebarMenuButton
                        asChild
                        isActive={active}
                        tooltip={hasMenu && !isMobile ? undefined : label}
                        // JB202 (Lucas 11-16 「字被裁掉了」): a long entry
                        // (「Hazard rectification / EHS」) takes a second line
                        // instead of ending in 「…」, so the row grows with it.
                        className={cn(
                          "h-auto min-h-10 rounded-lg px-2 py-1.5 pointer-coarse:h-auto pointer-coarse:min-h-11 data-[active=true]:bg-sidebar-accent data-[active=true]:font-semibold data-[active=true]:text-sidebar-accent-foreground data-[active=true]:shadow-[inset_2px_0_0_var(--sidebar-primary)]",
                          flyoutOpen &&
                            "bg-sidebar-accent text-sidebar-accent-foreground",
                        )}
                      >
                        <Link
                          href={item.href}
                          prefetch={false}
                          onPointerEnter={() => router.prefetch(item.href)}
                          onFocus={() => router.prefetch(item.href)}
                          onClick={() => {
                            closeFlyout();
                            closeOnMobile();
                          }}
                          aria-current={active ? "page" : undefined}
                        >
                          <span
                            aria-hidden
                            className={cn(
                              "grid size-7 shrink-0 place-items-center rounded-lg",
                              MODULE_TILE[moduleTone(item.feature)],
                            )}
                          >
                            <Icon />
                          </span>
                          {/* `!` beats the menu button's own
                              `[&>span:last-child]:truncate`. */}
                          <span className="min-w-0 break-words leading-snug whitespace-normal!">{label}</span>
                          {/* Inside the Link, not in a SidebarMenuAction: the
                              right-hand slot already holds the submodule
                              arrow on every entry that has children, and
                              material receipts is one of them. */}
                          <WaitingBadge
                            count={waiting}
                            feature={item.feature}
                            data-sidebar-badge={item.feature}
                            className="group-data-[collapsible=icon]:hidden"
                          />
                        </Link>
                      </SidebarMenuButton>
                      {hasMenu && (
                        <SidebarMenuAction
                          type="button"
                          aria-label={t("nav.toggleSubmodules", {
                            module: label,
                          })}
                          aria-haspopup={isMobile ? undefined : "menu"}
                          aria-expanded={isMobile ? isExpanded : flyoutOpen}
                          onClick={(event) => {
                            if (isMobile) {
                              setExpanded((current) => ({
                                ...current,
                                [entryKey]: !isExpanded,
                              }));
                              return;
                            }
                            const row = event.currentTarget.closest("li");
                            if (flyoutOpen && !flyout?.focusFirst) {
                              // Hover opened it; a click asks for the keyboard
                              // version of the same menu.
                              if (row) openFlyout(entryKey, row, true);
                            } else if (flyoutOpen) {
                              closeFlyout();
                            } else if (row) {
                              openFlyout(entryKey, row, true);
                            }
                          }}
                        >
                          {isMobile ? (
                            <ChevronDown
                              className={
                                isExpanded
                                  ? "rotate-180 transition-transform"
                                  : "transition-transform"
                              }
                            />
                          ) : (
                            <ChevronRight />
                          )}
                        </SidebarMenuAction>
                      )}
                      {isMobile && hasMenu && isExpanded && (
                        <InlineLevel
                          feature={item.feature}
                          nodes={nodes}
                          expanded={expanded}
                          onToggle={(key, open) =>
                            setExpanded((current) => ({ ...current, [key]: !open }))
                          }
                          onNavigate={closeOnMobile}
                          toggleLabel={(module) =>
                            t("nav.toggleSubmodules", { module })
                          }
                        />
                      )}
                      {!isMobile && flyoutOpen && flyout && (
                        <NavFlyout
                          anchor={flyout.anchor}
                          title={label}
                          feature={item.feature}
                          nodes={nodes}
                          focusFirst={flyout.focusFirst}
                          onPointerEnter={cancelClose}
                          onPointerLeave={scheduleClose}
                          onClose={(restoreFocus) => {
                            const opener = flyout.opener;
                            closeFlyout();
                            if (restoreFocus) opener?.focus();
                          }}
                        />
                      )}
                    </SidebarMenuItem>
                  );
                })}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        ))}
      </SidebarContent>

      <SidebarFooter className="border-t border-sidebar-border">
        <div className="flex items-center justify-between gap-1 group-data-[collapsible=icon]:flex-col">
          <UserMenu />
          <div className="flex items-center gap-1 group-data-[collapsible=icon]:hidden">
            <OfflineStatus />
            <LanguageSwitcher />
          </div>
        </div>
      </SidebarFooter>
    </Sidebar>
  );
}

/**
 * The top of the sidebar: whose system this is.
 *
 * JB161 (客户 11-10 第十批, 图28): 「logo设置的位置太小了，mse trace那个字母可以不要」,
 * and 第十一批: 「仪表盘左侧「仪表板」菜单下方显示客户 Logo，建议显示区域
 * 180 × 100px。保持 Logo 原始比例，不拉伸、不变形」. A company account shows its
 * own logo in a 180 × 100 box at the top of the menu, right above 总览 /
 * 仪表板 - fitted whole and centred, never stretched or cropped - over the
 * company's name, and no 「MSE Trace」. Collapsed, the logo alone fits the
 * rail's 44 px square.
 *
 * JB164 (Lucas 11-11: 「把白色的边边去掉，留Logo就好，弄成会适配所有logo的」): no
 * plate - no white box, border, padding, rounded frame or glow - only the
 * picture: 100 px high at its own ratio, never wider than 180 px (a wider
 * one is fitted whole inside 180 × 100), so a square logo shows square, a
 * wide one wide, a tall one tall. A transparent PNG sits straight on the
 * sidebar; in the dark theme a 1 px faint light halo follows its own shape
 * so a dark logo does not vanish. The block's padding is trimmed to the
 * logo (JB164 item 6).
 *
 * A company with no logo yet (or one that fails to load) keeps the MSE icon,
 * beside its name. An account with no company of its own - MSE Admin, the
 * platform, a consultant - keeps the portal's name as before.
 */
function SidebarBrand({
  user,
  appName,
}: {
  user: CurrentUser | null;
  appName: string;
}) {
  const branding = user?.branding;
  const company = user?.company
    ? branding?.company_name || user.company_name || ""
    : "";
  const [failedLogo, setFailedLogo] = useState<string | null>(null);
  const logo =
    company && branding?.company_logo_url !== failedLogo
      ? branding?.company_logo_url
      : null;

  if (company && logo) {
    return (
      <div
        data-sidebar-brand="logo"
        title={company}
        className="flex flex-col items-center gap-1.5 px-1 py-0.5 group-data-[collapsible=icon]:px-0"
      >
        {/* The company's own upload, public like every branding URL. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={logo}
          alt=""
          draggable={false}
          onError={() => setFailedLogo(logo)}
          data-sidebar-logo
          className="block h-25 w-auto max-w-[min(100%,11.25rem)] object-contain dark:drop-shadow-[0_0_1px_color-mix(in_oklch,var(--foreground)_40%,transparent)] group-data-[collapsible=icon]:h-11 group-data-[collapsible=icon]:max-w-11"
        />
        <p className="line-clamp-2 w-full text-center text-sm font-semibold leading-snug break-words group-data-[collapsible=icon]:sr-only">
          {company}
        </p>
      </div>
    );
  }

  return (
    <div
      data-sidebar-brand={company ? "company" : "portal"}
      className="flex items-center gap-3 px-1 py-2 group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-0"
    >
      <span className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-panel-border bg-card p-1 shadow-glow-sm">
        <BrandIcon
          branding={branding}
          alt={company ? "" : (branding?.company_name ?? branding?.name ?? "")}
        />
      </span>
      {company ? (
        <p className="line-clamp-2 min-w-0 text-base font-semibold leading-tight break-words group-data-[collapsible=icon]:sr-only">
          {company}
        </p>
      ) : (
        <div className="min-w-0 group-data-[collapsible=icon]:hidden">
          <p className="truncate text-base font-semibold leading-tight">
            {user ? PORTAL_LABELS[user.portal] : appName}
          </p>
          {user?.company_name && (
            <p className="truncate text-xs text-muted-foreground">
              {user.company_name}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * One level of the phone menu, and the levels under it once opened. Each row
 * carries its waiting count, as the desktop flyout's rows do.
 */
function InlineLevel({
  feature,
  nodes,
  expanded,
  onToggle,
  onNavigate,
  toggleLabel,
}: {
  feature: PortalFeatureKey;
  nodes: FlyoutNode[];
  expanded: Record<string, boolean>;
  onToggle: (key: string, open: boolean) => void;
  onNavigate: () => void;
  toggleLabel: (module: string) => string;
}) {
  return (
    <SidebarMenuSub className="my-1 gap-0.5">
      {nodes.map((node) => {
        const hasLevel = Boolean(node.children?.length);
        const open = expanded[node.key] ?? node.active;
        return (
          <SidebarMenuSubItem key={node.key}>
            <div className="flex items-center gap-1">
              <SidebarMenuSubButton
                asChild
                isActive={node.active && !hasLevel}
                // JB202 (Lucas 11-16 「字被裁掉了」): on a phone a long page name
                // (「Environmental material outgoing」) takes a second line
                // instead of ending in 「…」; `!` beats the sub-button's own
                // `[&>span:last-child]:truncate`.
                className="h-auto min-h-10 min-w-0 flex-1 rounded-lg px-3 py-2 pointer-coarse:h-auto pointer-coarse:min-h-11 data-[active=true]:bg-sidebar-accent data-[active=true]:font-medium data-[active=true]:text-sidebar-accent-foreground"
              >
                <Link
                  href={node.href}
                  prefetch={false}
                  onClick={onNavigate}
                  aria-current={node.active && !hasLevel ? "page" : undefined}
                >
                  <span className="min-w-0 flex-1 break-words leading-snug whitespace-normal!">{node.label}</span>
                  <WaitingBadge
                    count={node.waiting}
                    feature={feature}
                    data-inline-badge={node.key}
                  />
                </Link>
              </SidebarMenuSubButton>
              {hasLevel && (
                <button
                  type="button"
                  aria-label={toggleLabel(node.label)}
                  aria-expanded={open}
                  onClick={() => onToggle(node.key, open)}
                  className="grid size-10 shrink-0 place-items-center rounded-lg text-muted-foreground hover:bg-sidebar-accent pointer-coarse:size-11"
                >
                  <ChevronDown
                    className={cn("size-4 transition-transform", open && "rotate-180")}
                  />
                </button>
              )}
            </div>
            {hasLevel && open && (
              <InlineLevel
                feature={feature}
                nodes={node.children ?? []}
                expanded={expanded}
                onToggle={onToggle}
                onNavigate={onNavigate}
                toggleLabel={toggleLabel}
              />
            )}
          </SidebarMenuSubItem>
        );
      })}
    </SidebarMenuSub>
  );
}

/** The longest entry route the current page sits under, if any. */
function closestRoute(
  leaves: readonly FeatureNavChild[],
  pathname: string,
): string | null {
  let best: string | null = null;
  for (const leaf of leaves) {
    const route = leaf.href.split("?", 1)[0];
    if (
      (pathname === route || pathname.startsWith(`${route}/`)) &&
      route.length > (best?.length ?? -1)
    ) {
      best = route;
    }
  }
  return best;
}

function isActiveChild(
  href: string,
  pathname: string,
  searchParams: Pick<URLSearchParams, "get">,
  closest: string | null,
) {
  const [route, query = ""] = href.split("?", 2);
  if (pathname !== route) return route === closest && pathname.startsWith(`${route}/`);

  const expected = new URLSearchParams(query);
  if (expected.has("tab")) {
    return navTabOf(route, searchParams) === expected.get("tab");
  }

  // A scanned gate link also belongs to the gate view, not the pass list.
  return searchParams.get("tab") !== "gate" && !searchParams.get("scan");
}
