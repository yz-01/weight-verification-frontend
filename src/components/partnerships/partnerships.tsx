"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { BadgeCheck, Ban, FolderCog, X, XCircle } from "lucide-react";
import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";

import { useAuth } from "@/components/providers/auth-provider";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { DataTable, SortableHeader } from "@/components/shared/data-table";
import {
  ListHeader,
  StatusBadge,
  TypeBadge,
} from "@/components/shared/page-primitives";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useListQuery } from "@/hooks/use-list-query";
import type {
  CompanyPartnership,
  PartnershipStatus,
} from "@/interfaces/partnership";
import { useDateFormat } from "@/lib/dates";
import {
  getPartnerships,
  respondPartnership,
  suspendPartnership,
} from "@/services/partnership.service";

const STATUS_TONE: Record<
  PartnershipStatus,
  "positive" | "warning" | "danger" | "neutral"
> = {
  PENDING: "warning",
  ACTIVE: "positive",
  REJECTED: "danger",
  SUSPENDED: "neutral",
};

type ResponseDecision = {
  partnership: CompanyPartnership;
  status: "ACTIVE" | "REJECTED";
};

export function Partnerships() {
  const t = useTranslations();
  const df = useDateFormat();
  const { can, user } = useAuth();
  const queryClient = useQueryClient();
  const list = useListQuery(["status"]);
  const [response, setResponse] = useState<ResponseDecision | null>(null);
  const [suspending, setSuspending] = useState<CompanyPartnership | null>(null);
  const [managingId, setManagingId] = useState<string | null>(null);
  const [note, setNote] = useState("");

  const { data, isLoading, isError } = useQuery({
    queryKey: ["partnerships", list.query],
    queryFn: () => getPartnerships(list.query),
  });

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["partnerships"] });
  };

  function closeAction() {
    setResponse(null);
    setSuspending(null);
    setNote("");
  }

  const responseMutation = useMutation({
    mutationFn: ({ partnership, status }: ResponseDecision) =>
      respondPartnership(partnership.id, { status, note: note.trim() }),
    onSuccess: () => {
      refresh();
      closeAction();
    },
  });

  const suspensionMutation = useMutation({
    mutationFn: (partnership: CompanyPartnership) =>
      suspendPartnership(partnership.id, note.trim()),
    onSuccess: () => {
      refresh();
      closeAction();
    },
  });

  const canManage = can("partnership.manage");
  const currentCompanyId = user?.company ?? null;
  const columns = useMemo<ColumnDef<CompanyPartnership, unknown>[]>(
    () => [
      {
        accessorKey: "contractor_name",
        meta: { label: t("partnerships.field.contractor") },
        header: () => (
          <span className="text-xs font-semibold text-muted-foreground">
            {t("partnerships.field.contractor")}
          </span>
        ),
        cell: ({ row }) => (
          <CompanyIdentity
            name={row.original.contractor_name}
            code={row.original.contractor_code}
          />
        ),
      },
      {
        accessorKey: "recycler_name",
        meta: { label: t("partnerships.field.recycler") },
        header: () => (
          <span className="text-xs font-semibold text-muted-foreground">
            {t("partnerships.field.recycler")}
          </span>
        ),
        cell: ({ row }) => (
          <CompanyIdentity
            name={row.original.recycler_name}
            code={row.original.recycler_code}
          />
        ),
      },
      {
        accessorKey: "status",
        meta: { label: t("partnerships.field.status") },
        header: ({ column }) => (
          <SortableHeader
            label={t("partnerships.field.status")}
            isSorted={column.getIsSorted()}
            onToggle={() => column.toggleSorting(column.getIsSorted() === "asc")}
          />
        ),
        cell: ({ row }) => (
          <StatusBadge
            label={t(`partnerships.status.${row.original.status}`)}
            tone={STATUS_TONE[row.original.status]}
          />
        ),
      },
      {
        accessorKey: "requested_by_company_name",
        meta: { label: t("partnerships.field.requestedBy") },
        header: () => (
          <span className="text-xs font-semibold text-muted-foreground">
            {t("partnerships.field.requestedBy")}
          </span>
        ),
        cell: ({ row }) => (
          <span className="block max-w-45 truncate">
            {row.original.requested_by_company_name}
          </span>
        ),
      },
      {
        id: "projects",
        meta: { label: t("partnerships.field.projects") },
        header: () => (
          <span className="text-xs font-semibold text-muted-foreground">
            {t("partnerships.field.projects")}
          </span>
        ),
        cell: ({ row }) => (
          <div className="flex min-w-0 items-center gap-2">
            <TypeBadge label={String(row.original.project_bindings.length)} />
            {row.original.project_bindings[0] && (
              <span
                className="max-w-37.5 truncate text-xs text-muted-foreground"
                title={row.original.project_bindings
                  .map((binding) => binding.project_name)
                  .join(", ")}
              >
                {row.original.project_bindings[0].project_name}
              </span>
            )}
          </div>
        ),
      },
      {
        accessorKey: "response_note",
        meta: { label: t("partnerships.field.note") },
        header: () => (
          <span className="text-xs font-semibold text-muted-foreground">
            {t("partnerships.field.note")}
          </span>
        ),
        cell: ({ row }) => (
          <span
            className="block max-w-50 truncate text-muted-foreground"
            title={row.original.response_note}
          >
            {row.original.response_note || t("common.emptyValue")}
          </span>
        ),
      },
      {
        accessorKey: "updated_at",
        meta: { label: t("partnerships.field.updatedAt") },
        header: ({ column }) => (
          <SortableHeader
            label={t("partnerships.field.updatedAt")}
            isSorted={column.getIsSorted()}
            onToggle={() => column.toggleSorting(column.getIsSorted() === "asc")}
          />
        ),
        cell: ({ row }) => (
          <span className="tabular text-muted-foreground">
            {df.date(row.original.updated_at)}
          </span>
        ),
      },
      {
        id: "actions",
        enableHiding: false,
        header: () => <span className="sr-only">{t("common.actions")}</span>,
        cell: ({ row }) => {
          const partnership = row.original;
          const canRespond =
            canManage &&
            partnership.status === "PENDING" &&
            currentCompanyId !== null &&
            partnership.requested_by_company !== currentCompanyId;

          return (
            <div
              className="flex flex-wrap items-center justify-end gap-0.5"
              data-slot="partnership-row-actions"
            >
              {/* 接受 / 拒绝 in words beside the icon (JB207-10, Lucas 11-16
                  audit): a request waiting on this company is the row's
                  whole point, and two bare icons did not say so. */}
              {canRespond && (
                <>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="text-success hover:bg-success/10"
                    onClick={() =>
                      setResponse({ partnership, status: "ACTIVE" })
                    }
                  >
                    <BadgeCheck className="h-3.5 w-3.5" />
                    {t("partnerships.respond.accept")}
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="text-destructive hover:bg-destructive/10"
                    onClick={() =>
                      setResponse({ partnership, status: "REJECTED" })
                    }
                  >
                    <XCircle className="h-3.5 w-3.5" />
                    {t("partnerships.respond.reject")}
                  </Button>
                </>
              )}

              {/* 合作项目 / 暂停 in words too, as the contractor's side has
                  them since JB206-8 (JB207W, walk 11-17). JB408 (客户 12-12b
                  事项3): 合作项目 only shows what the contractor bound - the
                  recycler no longer binds or unbinds. */}
              {partnership.status === "ACTIVE" && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-7 gap-1 px-2 text-info hover:bg-info/10"
                  title={t("jb408.projects.button")}
                  onClick={() => setManagingId(partnership.id)}
                >
                  <FolderCog className="h-3.5 w-3.5" />
                  {t("jb408.projects.button")}
                </Button>
              )}

              {canManage && partnership.status === "ACTIVE" && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-7 gap-1 px-2 text-warning hover:bg-warning/10"
                  title={t("partnerships.suspend.confirm")}
                  onClick={() => setSuspending(partnership)}
                >
                  <Ban className="h-3.5 w-3.5" />
                  {t("partnerships.suspend.confirm")}
                </Button>
              )}
            </div>
          );
        },
      },
    ],
    [canManage, currentCompanyId, df, t],
  );

  const totalCount = data?.count ?? 0;
  const activeStatus = list.filters.status ?? "";
  const managing =
    data?.results.find((partnership) => partnership.id === managingId) ?? null;

  return (
    <div className="flex h-[calc(100dvh-5rem)] flex-col gap-4">
      {/* JB408 (客户 12-12b 事项3): 「业务对接必须由建筑商选择回收商并建立合作
          关系」 - no 申请合作 here and no list of the platform's builders;
          a builder's request shows up below and is answered with 接受. */}
      <ListHeader
        title={t("partnerships.title")}
        subtitle={
          isLoading
            ? t("common.loading")
            : t("partnerships.count", { count: totalCount })
        }
      />
      <p className="text-sm text-muted-foreground" data-slot="jb408-partnership-hint">
        {t("jb408.hint")}
      </p>

      <DataTable
        columns={columns}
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
        storageKey="partnerships"
        filterPills={[
          {
            key: "all",
            label: t("common.all"),
            active: activeStatus === "",
            onSelect: () => list.setFilter("status", undefined),
          },
          ...(["PENDING", "ACTIVE", "REJECTED", "SUSPENDED"] as const).map(
            (status) => ({
              key: status,
              label: t(`partnerships.status.${status}`),
              active: activeStatus === status,
              onSelect: () => list.setFilter("status", status),
            }),
          ),
        ]}
        onSearchChange={list.setSearch}
        onSortChange={list.setSort}
        onPageChange={list.setPage}
        onPageSizeChange={list.setPageSize}
        onClearFilters={list.clearFilters}
      />

      {managing && (
        <PartnerProjectsDialog
          partnership={managing}
          onClose={() => setManagingId(null)}
        />
      )}

      {response && (
        <ConfirmDialog
          open
          onOpenChange={closeAction}
          variant={response.status === "ACTIVE" ? "default" : "destructive"}
          title={t(
            response.status === "ACTIVE"
              ? "partnerships.respond.acceptTitle"
              : "partnerships.respond.rejectTitle",
            {
              name:
                user?.company_type === "RECYCLER"
                  ? response.partnership.contractor_name
                  : response.partnership.recycler_name,
            },
          )}
          description={t(
            response.status === "ACTIVE"
              ? "partnerships.respond.acceptDescription"
              : "partnerships.respond.rejectDescription",
          )}
          confirmLabel={t(
            response.status === "ACTIVE"
              ? "partnerships.respond.accept"
              : "partnerships.respond.reject",
          )}
          confirmIcon={response.status === "ACTIVE" ? BadgeCheck : XCircle}
          isPending={responseMutation.isPending}
          reason={note}
          onReasonChange={setNote}
          reasonRequired={response.status === "REJECTED"}
          reasonLabel={t("partnerships.field.note")}
          onConfirm={() => responseMutation.mutate(response)}
        />
      )}

      {suspending && (
        <ConfirmDialog
          open
          onOpenChange={closeAction}
          title={t("partnerships.suspend.title")}
          description={t("partnerships.suspend.description")}
          confirmLabel={t("partnerships.suspend.confirm")}
          confirmIcon={Ban}
          isPending={suspensionMutation.isPending}
          reason={note}
          onReasonChange={setNote}
          reasonRequired
          onConfirm={() => suspensionMutation.mutate(suspending)}
        />
      )}
    </div>
  );
}

function CompanyIdentity({ name, code }: { name: string; code: string }) {
  return (
    <div className="min-w-0">
      <p className="max-w-52.5 truncate font-medium text-foreground" title={name}>
        {name}
      </p>
      <p className="tabular truncate text-xs text-muted-foreground">{code}</p>
    </div>
  );
}

/**
 * 合作项目 (JB408, 客户 12-12b 事项3): 「回收商只能查看已经与自己建立合作关系的
 * 建筑商及相关授权业务资料」. The projects this builder bound to the recycler,
 * read only - only the builder adds or removes one (the server refuses the
 * recycler, ``partnership_projects_contractor_only``).
 */
function PartnerProjectsDialog({
  partnership,
  onClose,
}: {
  partnership: CompanyPartnership;
  onClose: () => void;
}) {
  const t = useTranslations();

  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-hidden sm:max-w-170 [&>button]:hidden">
        <DialogHeader>
          <DialogTitle>{t("jb408.projects.title")}</DialogTitle>
          <DialogDescription>
            {t("jb408.projects.description", {
              contractor: partnership.contractor_name,
            })}
          </DialogDescription>
        </DialogHeader>

        <div className="min-h-0 space-y-3 overflow-y-auto pr-1">
          <div className="flex items-center justify-between gap-3">
            <h3 className="panel-title">{t("jb408.projects.title")}</h3>
            <TypeBadge label={String(partnership.project_bindings.length)} />
          </div>

          {partnership.project_bindings.length === 0 ? (
            <p className="rounded-xl border border-dashed border-panel-border p-6 text-center text-sm text-muted-foreground">
              {t("jb408.projects.none")}
            </p>
          ) : (
            <div className="divide-y rounded-lg border">
              {partnership.project_bindings.map((item) => (
                <div key={item.id} className="flex min-h-14 items-center gap-3 p-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-foreground">
                      {item.project_name}
                    </p>
                    <p className="tabular truncate text-xs text-muted-foreground">
                      {item.project_code} - {t(`projects.status.${item.project_status}`)}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            <X className="h-4 w-4" />
            {t("common.close")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
