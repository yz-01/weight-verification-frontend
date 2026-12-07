"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import {
  ArrowRightLeft,
  Ban,
  Eye,
  KeyRound,
  Link2,
  LogOut,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
  UserPlus,
} from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";

import { ExportButton } from "@/components/shared/export-button";
import { useAuth } from "@/components/providers/auth-provider";
import { FieldAccessManagementDialog } from "@/components/field-staff/field-access-management";
import { PlatformReasonLine } from "@/components/platform-access/closed";
import { MseAddedBadge } from "@/components/platform-access/mse-access-section";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { DataTable, SortableHeader } from "@/components/shared/data-table";
import { KpiCard } from "@/components/shared/kpi-card";
import { FilterBar, ListHeader, QueryFailedNote, StatusBadge, TypeBadge } from "@/components/shared/page-primitives";
import { Button } from "@/components/ui/button";
import { UserHandoverDialog } from "@/components/users/user-handover-dialog";
import { Input } from "@/components/ui/input";
import { useListQuery } from "@/hooks/use-list-query";
import type { UserRow, UserStatus } from "@/interfaces/auth";
import { inviteEmailCopy } from "@/lib/invite-email";
import { useDateFormat } from "@/lib/dates";
import { accountWritesClosed } from "@/lib/platform-access";
import { roleLabel } from "@/lib/role-labels";
import { isPlaceholderEmail } from "@/lib/team-contact";
import {
  deleteUser,
  forceLogoutUser,
  getUserStats,
  getUsers,
  sendPasswordReset,
  updateUserStatus, exportUsers } from "@/services/users.service";
import { getCompanies } from "@/services/companies.service";

const FILTER_KEYS = [
  "status",
  "audience",
  "company",
  "created_from",
  "created_to",
];

const STATUS_TONE: Record<UserStatus, "positive" | "warning" | "danger"> = {
  ACTIVE: "positive",
  INVITED: "warning",
  SUSPENDED: "danger",
  REMOVED: "danger",
};

type PendingAction =
  | { kind: "remove"; user: UserRow }
  | { kind: "suspend"; user: UserRow }
  | { kind: "reinstate"; user: UserRow }
  | { kind: "force-logout"; user: UserRow }
  | { kind: "handover"; user: UserRow };

export type UserManagementSection = "management";

/**
 * MSE Admin's 用户管理 list (JB357-11): 15 px rows and 14 px headings - the
 * fitted table's 13 px (`globals.css` `[data-fit]`) is outranked with `!` -
 * and the 姓名 column sticky on the left on every width, over the card's
 * colour, with a line beside it; the 操作 column is pinned on the right as
 * on every list (I39). The middle scrolls when it must.
 */
export const ADMIN_USERS_TABLE = [
  "flex min-h-0 flex-1 flex-col",
  "[&_[data-slot=table]>tbody>tr>td]:text-[15px]!",
  "[&_[data-slot=table]>thead>tr>th]:text-sm!",
  "[&_[data-slot=table]>tbody>tr>td:first-child]:sticky",
  "[&_[data-slot=table]>tbody>tr>td:first-child]:left-0",
  "[&_[data-slot=table]>tbody>tr>td:first-child]:z-[1]",
  "[&_[data-slot=table]>tbody>tr>td:first-child]:bg-card",
  "[&_[data-slot=table]>tbody>tr>td:first-child]:min-w-44",
  "[&_[data-slot=table]>tbody>tr>td:first-child]:shadow-[inset_-1px_0_0_var(--panel-border)]",
  "[&_[data-slot=table]>tbody>tr:hover>td:first-child]:bg-[color-mix(in_oklab,var(--primary)_5%,var(--card))]",
  "[&_[data-slot=table]>thead>tr>th:first-child]:sticky",
  "[&_[data-slot=table]>thead>tr>th:first-child]:left-0",
  "[&_[data-slot=table]>thead>tr>th:first-child]:z-[12]",
  "[&_[data-slot=table]>thead>tr>th:first-child]:bg-card",
].join(" ");

const ADMIN_COLUMNS = [
  "full_name",
  "phone",
  "company_name",
  "audience",
  "role_name",
  "status",
  "last_login_at",
  "created_at",
  "actions",
];

export function Users({
  section = "management",
}: {
  section?: UserManagementSection;
}) {
  const router = useRouter();
  const t = useTranslations();
  const locale = useLocale();
  const df = useDateFormat();
  const { user: me, can } = useAuth();
  const queryClient = useQueryClient();
  const list = useListQuery(FILTER_KEYS);
  const canCreateUser = can("user.create");
  const canManageFieldAccess =
    me?.company_type === "CONTRACTOR" &&
    (canCreateUser || can("user.update"));

  const [pending, setPending] = useState<PendingAction | null>(null);
  const [fieldAccessOpen, setFieldAccessOpen] = useState(false);
  const [fieldAccessUser, setFieldAccessUser] = useState<UserRow | null>(null);
  const [reason, setReason] = useState("");

  const { data, isLoading, isError } = useQuery({
    queryKey: ["users", list.query],
    queryFn: () => getUsers(list.query),
  });
  const stats = useQuery({
    queryKey: ["users", "stats"],
    queryFn: () => getUserStats(),
  });
  const companies = useQuery({
    queryKey: ["companies", "user-filter"],
    queryFn: () => getCompanies({ page_size: 500, sort_by: "name" }),
    enabled: Boolean(me?.is_platform_staff),
  });

  function closeDialog() {
    setPending(null);
    setReason("");
  }

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ["users"] });
    closeDialog();
  };

  const removal = useMutation({
    mutationFn: (target: { id: string; phone: boolean }) =>
      deleteUser(target.id, target.phone),
    onSuccess: invalidate,
  });

  const statusChange = useMutation({
    mutationFn: ({ id, status }: { id: string; status: UserStatus }) =>
      updateUserStatus(id, {
        status: status as "ACTIVE" | "SUSPENDED",
        reason,
      }),
    onSuccess: invalidate,
  });

  const resetLink = useMutation({
    // The action from the list is "resend the sign-in link". The backend picks
    // invite versus reset by the user's state; so does the wording (JB242): a
    // person still 已邀请 gets the invitation again, saying how long its link
    // lasts (7 days); anybody else the reset, for a user who cannot get in.
    mutationFn: (target: Pick<UserRow, "id" | "status">) =>
      sendPasswordReset(
        target.id,
        target.status === "INVITED"
          ? inviteEmailCopy(t, locale)
          : { subject: t("email.reset.subject"), body: t("email.reset.body") },
      ),
  });
  const forceLogout = useMutation({
    mutationFn: (id: string) => forceLogoutUser(id),
    onSuccess: invalidate,
  });

  const columns = useMemo<ColumnDef<UserRow, unknown>[]>(
    () => [
      {
        accessorKey: "full_name",
        meta: { label: t("users.field.fullName") },
        header: ({ column }) => (
          <SortableHeader
            label={t("users.field.fullName")}
            isSorted={column.getIsSorted()}
            onToggle={() =>
              column.toggleSorting(column.getIsSorted() === "asc")
            }
          />
        ),
        cell: ({ row }) => (
          <div className="min-w-0">
            <p
              className="max-w-55 truncate font-medium text-foreground"
              title={row.original.full_name}
            >
              {row.original.full_name}
            </p>
            {/* JB220: an account MSE made says so (「MSE 加的」). */}
            <MseAddedBadge kind={row.original.mse_added} />
            {/* A phone account's email is an internal placeholder
                (field+…@mse.invalid, JB164): its number is in 电话. */}
            {!isPlaceholderEmail(row.original.email) && (
              <p
                className="max-w-55 truncate text-xs text-muted-foreground"
                // JB357-11: the whole address on hover when it is cut or wraps.
                title={row.original.email}
              >
                {row.original.email}
              </p>
            )}
          </div>
        ),
      },
      {
        accessorKey: "company_name",
        meta: { label: t("users.field.company") },
        header: () => t("users.field.company"),
        cell: ({ row }) =>
          row.original.company_name || t("users.audience.PLATFORM"),
      },
      {
        id: "audience",
        meta: { label: t("users.field.audience") },
        header: () => t("users.field.audience"),
        cell: ({ row }) =>
          t(`users.audience.${row.original.company_type ?? "PLATFORM"}`),
      },
      {
        accessorKey: "role_name",
        meta: { label: t("users.field.role") },
        header: () => (
          <span className="text-xs font-semibold text-muted-foreground">
            {t("users.field.role")}
          </span>
        ),
        cell: ({ row }) =>
          row.original.role_name ? (
            <TypeBadge
              label={roleLabel(row.original.role_code, row.original.role_name, t)}
            />
          ) : (
            <span className="italic text-muted-foreground">
              {t("common.emptyValue")}
            </span>
          ),
      },
      {
        accessorKey: "status",
        meta: { label: t("users.field.status") },
        header: ({ column }) => (
          <SortableHeader
            label={t("users.field.status")}
            isSorted={column.getIsSorted()}
            onToggle={() =>
              column.toggleSorting(column.getIsSorted() === "asc")
            }
          />
        ),
        cell: ({ row }) => (
          <StatusBadge
            label={t(`users.status.${row.original.status}`)}
            tone={STATUS_TONE[row.original.status]}
          />
        ),
      },
      {
        accessorKey: "phone",
        meta: { label: t("users.field.phone") },
        header: () => (
          <span className="text-xs font-semibold text-muted-foreground">
            {t("users.field.phone")}
          </span>
        ),
        cell: ({ row }) =>
          row.original.phone || (
            <span className="italic text-muted-foreground">
              {t("common.emptyValue")}
            </span>
          ),
      },
      {
        accessorKey: "last_login_at",
        meta: { label: t("users.field.lastLoginAt") },
        header: ({ column }) => (
          <SortableHeader
            label={t("users.field.lastLoginAt")}
            isSorted={column.getIsSorted()}
            onToggle={() =>
              column.toggleSorting(column.getIsSorted() === "asc")
            }
          />
        ),
        cell: ({ row }) =>
          row.original.last_login_at ? (
            <span className="tabular text-muted-foreground">
              {df.date(row.original.last_login_at)}
            </span>
          ) : (
            <span className="italic text-muted-foreground">
              {t("common.emptyValue")}
            </span>
          ),
      },
      {
        accessorKey: "created_at",
        meta: { label: t("users.field.createdAt") },
        header: ({ column }) => (
          <SortableHeader
            label={t("users.field.createdAt")}
            isSorted={column.getIsSorted()}
            onToggle={() =>
              column.toggleSorting(column.getIsSorted() === "asc")
            }
          />
        ),
        cell: ({ row }) => (
          <span className="text-muted-foreground tabular-nums">
            {df.date(row.original.created_at)}
          </span>
        ),
      },
      {
        id: "actions",
        enableHiding: false,
        header: () => <span className="sr-only">{t("common.actions")}</span>,
        cell: ({ row }) => {
          const target = row.original;
          // A user must not be able to lock themselves out from the list they
          // are looking at. Their own row keeps view and edit only.
          const isSelf = target.id === me?.id;
          const suspended = target.status === "SUSPENDED";
          // Deleted (JB109): its number may be someone else's now, so it is
          // never turned back on - it stays listed for its records only.
          const removed = target.status === "REMOVED";
          // JB220 (客户 11-18): MSE changes a customer's account only while
          // the customer has opened 「允许 MSE 管理账号」 (or is still
          // onboarding); until then each write button says so. 强制下线 stays.
          const accountsClosed = accountWritesClosed(me, target);
          const accountsReason = accountsClosed ? t("mseAccess.reason.accounts") : undefined;
          return (
            <div className="flex items-center justify-end gap-0.5">
              <Button
                asChild
                variant="ghost"
                size="icon"
                className="h-7 w-7 text-primary hover:bg-primary/10"
                title={t("common.view")}
              >
                <Link href={`/users/${target.id}`}>
                  <Eye className="h-3.5 w-3.5" />
                </Link>
              </Button>

              {/* A deleted account is kept for its records only: 查看, not
                  编辑 (JB164, screens 11-10 r10-s08). */}
              {can("user.update") && !removed && (accountsClosed ? (
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7 text-info hover:bg-info/10"
                  title={t("common.edit")}
                  disabled
                  disabledReason={accountsReason}
                >
                  <Pencil className="h-3.5 w-3.5" />
                </Button>
              ) : (
                <Button
                  asChild
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7 text-info hover:bg-info/10"
                  title={t("common.edit")}
                >
                  <Link href={`/users/${target.id}/edit`}>
                    <Pencil className="h-3.5 w-3.5" />
                  </Link>
                </Button>
              ))}

              {can("user.update") && !isSelf && !removed && target.is_field_staff && (
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7 text-primary hover:bg-primary/10"
                  title={t("fieldAccessAdmin.reissue")}
                  disabled={accountsClosed}
                  disabledReason={accountsReason}
                  onClick={() => {
                    setFieldAccessUser(target);
                    setFieldAccessOpen(true);
                  }}
                >
                  <Link2 className="h-3.5 w-3.5" />
                </Button>
              )}

              {can("user.update") && !isSelf && !target.is_field_staff && (
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7 text-muted-foreground hover:bg-muted hover:text-foreground"
                  title={t("users.resetPassword.action")}
                  disabled={resetLink.isPending || accountsClosed}
                  disabledReason={accountsReason}
                  onClick={() => resetLink.mutate(target)}
                >
                  <KeyRound className="h-3.5 w-3.5" />
                </Button>
              )}

              {can("user.suspend") &&
                !isSelf &&
                !target.is_field_staff &&
                target.company_type === "CONTRACTOR" &&
                target.status !== "SUSPENDED" && (
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7 text-primary hover:bg-primary/10"
                    title={t("userHandover.action.open")}
                    disabled={accountsClosed}
                    disabledReason={accountsReason}
                    onClick={() =>
                      setPending({ kind: "handover", user: target })
                    }
                  >
                    <ArrowRightLeft className="h-3.5 w-3.5" />
                  </Button>
                )}

              {can("user.suspend") &&
                !isSelf &&
                target.status === "ACTIVE" && (
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7"
                  title={t("users.forceLogout.action")}
                  onClick={() =>
                    setPending({ kind: "force-logout", user: target })
                  }
                >
                  <LogOut className="h-3.5 w-3.5" />
                </Button>
              )}

              {can("user.suspend") &&
                !isSelf &&
                !removed &&
                (suspended ? (
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7 text-success hover:bg-success/10"
                    title={t("companies.reinstate.confirm")}
                    disabled={accountsClosed}
                    disabledReason={accountsReason}
                    onClick={() =>
                      setPending({ kind: "reinstate", user: target })
                    }
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                  </Button>
                ) : (
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7 text-warning hover:bg-warning/10"
                    title={t("users.suspend.confirm")}
                    disabled={accountsClosed}
                    disabledReason={accountsReason}
                    onClick={() =>
                      setPending({ kind: "suspend", user: target })
                    }
                  >
                    <Ban className="h-3.5 w-3.5" />
                  </Button>
                ))}

              {/*
                A phone account is deleted even after use (JB109, 客户 11-06
                事项 3): its number is freed for the next project and what it
                recorded stays. An office account still only when never used.
              */}
              {can("user.suspend") &&
                !isSelf &&
                !removed &&
                (target.is_field_staff || !target.last_login_at) && (
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7 text-destructive hover:bg-destructive/10"
                  title={t("common.remove")}
                  disabled={accountsClosed}
                  disabledReason={accountsReason}
                  onClick={() => setPending({ kind: "remove", user: target })}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              )}
            </div>
          );
        },
      },
    ],
    [t, can, df, me, resetLink],
  );

  const filterPills = [
    {
      key: "all",
      label: t("common.all"),
      active: !list.filters.status,
      onSelect: () => list.setFilter("status", undefined),
    },
    {
      key: "active",
      label: t("users.status.ACTIVE"),
      active: list.filters.status === "ACTIVE",
      onSelect: () => list.setFilter("status", "ACTIVE"),
    },
    {
      key: "invited",
      label: t("users.status.INVITED"),
      active: list.filters.status === "INVITED",
      onSelect: () => list.setFilter("status", "INVITED"),
    },
    {
      key: "suspended",
      label: t("users.status.SUSPENDED"),
      active: list.filters.status === "SUSPENDED",
      onSelect: () => list.setFilter("status", "SUSPENDED"),
    },
  ];

  const totalCount = data?.count ?? 0;
  const isPending =
    removal.isPending || statusChange.isPending || forceLogout.isPending;
  const visibleColumns = useMemo(
    () =>
      me?.is_platform_staff
        ? columns.filter((column) => {
            const id =
              column.id ??
              ("accessorKey" in column ? String(column.accessorKey) : "");
            return ADMIN_COLUMNS.includes(id);
          })
        : columns,
    [columns, me?.is_platform_staff],
  );

  return (
    <div className="flex h-[calc(100dvh-5rem)] flex-col gap-4">
      <ListHeader
        title={
          me?.is_platform_staff
            ? t(`users.module.${section}.title`)
            : t("users.title")
        }
        subtitle={
          isLoading
            ? "—"
            : me?.is_platform_staff
              ? t(`users.module.${section}.subtitle`, { count: totalCount })
              : t("users.count", { count: totalCount })
        }
        action={
          <div className="flex flex-wrap justify-end gap-2">
            {/* The accounts listed, as a file (H16, HD13). */}
            <ExportButton
              disabled={totalCount === 0}
              disabledReason={t("users.count", { count: 0 })}
              title={t("users.title")}
              onExport={(format) =>
                exportUsers({
                  format,
                  title: t("users.title"),
                  subtitle: t("users.count", { count: totalCount }),
                  query: list.query,
                  columns: [
                    { key: "full_name", label: t("users.field.fullName") },
                    { key: "email", label: t("users.field.email") },
                    { key: "company_name", label: t("users.field.company") },
                    {
                      key: "company_type",
                      label: t("users.field.audience"),
                      values: {
                        CONTRACTOR: t("users.audience.CONTRACTOR"),
                        RECYCLER: t("users.audience.RECYCLER"),
                        PLATFORM: t("users.audience.PLATFORM"),
                      },
                    },
                    { key: "role_name", label: t("users.field.role") },
                    {
                      key: "status",
                      label: t("users.field.status"),
                      values: {
                        ACTIVE: t("users.status.ACTIVE"),
                        INVITED: t("users.status.INVITED"),
                        SUSPENDED: t("users.status.SUSPENDED"),
                      },
                    },
                    { key: "phone", label: t("users.field.phone") },
                    { key: "last_login_at", label: t("users.field.lastLoginAt") },
                    { key: "created_at", label: t("users.field.createdAt") },
                  ],
                })
              }
            />
          {section === "management" &&
          (canCreateUser || canManageFieldAccess) ? (
            <div className="flex flex-wrap justify-end gap-2">
              {canManageFieldAccess && (
                <Button
                  variant="outline"
                  onClick={() => {
                    setFieldAccessUser(null);
                    setFieldAccessOpen(true);
                  }}
                >
                  <Link2 className="size-4" />
                  {t("fieldAccessAdmin.action")}
                </Button>
              )}
              {canCreateUser &&
                (me?.portal === "MSE_TRACE" && !can("user.update") ? (
                  // QA2 (JB242): a builder invites on one page that sets the
                  // permissions too - 「编辑用户」 is needed; said before the click.
                  <Button disabled disabledReason={t("jb242.needsUserUpdate")} showReason>
                    <Plus className="size-4" />
                    {t("users.new")}
                  </Button>
                ) : (
                  <Button asChild>
                    <Link href="/users/create">
                      <Plus className="size-4" />
                      {t("users.new")}
                    </Link>
                  </Button>
                ))}
            </div>
          ) : null}
          </div>
        }
      />

      {fieldAccessOpen && (
        <FieldAccessManagementDialog
          initialUser={fieldAccessUser ?? undefined}
          onClose={() => {
            setFieldAccessOpen(false);
            setFieldAccessUser(null);
          }}
        />
      )}

      {me?.is_platform_staff && <QueryFailedNote query={stats} what={t("users.what.stats")} />}
      {me?.is_platform_staff && (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
            {(
              [
                "total",
                "platform",
                "contractor",
                "recycler",
                "online",
                "suspended",
              ] as const
            ).map((key) => {
              const value =
                key === "platform"
                  ? stats.data?.by_audience.PLATFORM
                  : key === "contractor"
                    ? stats.data?.by_audience.CONTRACTOR
                    : key === "recycler"
                      ? stats.data?.by_audience.RECYCLER
                      : stats.data?.[key];
              return (
                <KpiCard
                  key={key}
                  size="sm"
                  label={t(`users.summary.${key}`)}
                  value={stats.isError ? "—" : value ?? 0}
                />
              );
            })}
          </div>
        )}

      {me?.is_platform_staff && (
        <>
          <FilterBar>
            <select
              className="native-control sm:w-48"
              value={list.filters.audience ?? ""}
              onChange={(event) =>
                list.setFilter("audience", event.target.value || undefined)
              }
              aria-label={t("users.filter.audience")}
            >
              <option value="">{t("users.filter.allAudiences")}</option>
              {(["PLATFORM", "CONTRACTOR", "RECYCLER"] as const).map(
                (audience) => (
                  <option key={audience} value={audience}>
                    {t(`users.audience.${audience}`)}
                  </option>
                ),
              )}
            </select>
            <div className="space-y-1 sm:w-56">
              <select
                className="native-control"
                value={list.filters.company ?? ""}
                onChange={(event) =>
                  list.setFilter("company", event.target.value || undefined)
                }
                aria-label={t("users.filter.company")}
              >
                <option value="">{t("users.filter.allCompanies")}</option>
                {(companies.data?.results ?? []).map((company) => (
                  <option key={company.id} value={company.id}>
                    {company.name}
                  </option>
                ))}
              </select>
              <QueryFailedNote query={companies} what={t("users.what.companies")} />
            </div>
            <Input
              type="date"
              className="sm:w-44"
              value={list.filters.created_from ?? ""}
              onChange={(event) =>
                list.setFilter("created_from", event.target.value || undefined)
              }
              aria-label={t("users.filter.createdFrom")}
            />
            <Input
              type="date"
              className="sm:w-44"
              value={list.filters.created_to ?? ""}
              onChange={(event) =>
                list.setFilter("created_to", event.target.value || undefined)
              }
              aria-label={t("users.filter.createdTo")}
            />
          </FilterBar>
        </>
      )}

      {/* JB220: the greyed buttons on this page wait for their customer. */}
      {(data?.results ?? []).some((row) => accountWritesClosed(me, row)) && (
        <PlatformReasonLine text={t("mseAccess.reason.accountsList")} />
      )}

      {/* JB357-11 (客户 12-07 事项10 第 11 点 「字体太小、列表过宽…固定用户名称及右侧
          操作按钮」): on MSE Admin's 用户管理 the list reads larger, the 姓名
          column stays on the left while the middle scrolls (the 操作 column
          already stays on the right, I39), and a long e-mail wraps with the
          whole address on hover. Scoped to this list - nothing shared moves. */}
      <div
        className={me?.is_platform_staff ? ADMIN_USERS_TABLE : "contents"}
        data-admin-users-table={me?.is_platform_staff ? "" : undefined}
      >
      <DataTable
          onRowClick={(row) => router.push(`/users/${row.id}`)}
          columns={visibleColumns}
          rows={data?.results ?? []}
          totalCount={totalCount}
          page={list.page}
          pageSize={list.pageSize}
          isLoading={isLoading}
          isError={isError}
          hasFilters={list.hasFilters}
          search={list.search}
          sortBy={list.sortBy}
          sortOrder={list.sortOrder}
          storageKey={me?.is_platform_staff ? "admin-users-management" : "users"}
          filterPills={filterPills}
          onSearchChange={list.setSearch}
          onSortChange={list.setSort}
          onPageChange={list.setPage}
          onPageSizeChange={list.setPageSize}
          onClearFilters={list.clearFilters}
        />
      </div>

      {pending?.kind === "remove" && (
        <ConfirmDialog
          open
          onOpenChange={closeDialog}
          title={t(
            pending.user.is_field_staff ? "users.remove.fieldTitle" : "users.remove.title",
            { name: pending.user.full_name },
          )}
          description={t(
            pending.user.is_field_staff
              ? "users.remove.fieldDescription"
              : "users.remove.description",
          )}
          confirmLabel={t(
            pending.user.is_field_staff ? "users.remove.fieldConfirm" : "users.remove.confirm",
          )}
          confirmIcon={Trash2}
          isPending={isPending}
          onConfirm={() =>
            removal.mutate({ id: pending.user.id, phone: Boolean(pending.user.is_field_staff) })
          }
        />
      )}

      {pending?.kind === "handover" && (
        <UserHandoverDialog
          outgoing={pending.user}
          onClose={closeDialog}
          onSaved={invalidate}
        />
      )}

      {pending?.kind === "suspend" && (
        <ConfirmDialog
          open
          onOpenChange={closeDialog}
          title={t("users.suspend.title", { name: pending.user.full_name })}
          description={t("users.suspend.description")}
          confirmLabel={t("users.suspend.confirm")}
          confirmIcon={Ban}
          isPending={isPending}
          reason={reason}
          onReasonChange={setReason}
          onConfirm={() =>
            statusChange.mutate({ id: pending.user.id, status: "SUSPENDED" })
          }
        />
      )}

      {pending?.kind === "reinstate" && (
        <ConfirmDialog
          open
          onOpenChange={closeDialog}
          variant="default"
          title={t("companies.reinstate.title", {
            name: pending.user.full_name,
          })}
          description={t("users.reinstate.description")}
          confirmLabel={t("companies.reinstate.confirm")}
          confirmIcon={UserPlus}
          isPending={isPending}
          onConfirm={() =>
            statusChange.mutate({ id: pending.user.id, status: "ACTIVE" })
          }
        />
      )}

      {pending?.kind === "force-logout" && (
        <ConfirmDialog
          open
          onOpenChange={closeDialog}
          variant="default"
          title={t("users.forceLogout.title", { name: pending.user.full_name })}
          description={t("users.forceLogout.description")}
          confirmLabel={t("users.forceLogout.confirm")}
          confirmIcon={LogOut}
          isPending={isPending}
          onConfirm={() => forceLogout.mutate(pending.user.id)}
        />
      )}
    </div>
  );
}
