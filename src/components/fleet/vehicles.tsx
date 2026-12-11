"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { Eye, Pencil, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { useRouter } from "next/navigation";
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
import { useListQuery } from "@/hooks/use-list-query";
import type { Vehicle, VehicleWorkStatus } from "@/interfaces/recycler";
import { useDateFormat } from "@/lib/dates";
import { deleteVehicle, getVehicles } from "@/services/recycler.service";

const WORK_STATUSES: VehicleWorkStatus[] = [
  "AVAILABLE",
  "ON_TASK",
  "MAINTENANCE",
  "INACTIVE",
];

export function Vehicles() {
  const t = useTranslations();
  const router = useRouter();
  const df = useDateFormat();
  const { can } = useAuth();
  const queryClient = useQueryClient();
  const list = useListQuery(["work_status"]);

  const [removing, setRemoving] = useState<Vehicle | null>(null);

  const { data, isLoading, isError } = useQuery({
    queryKey: ["vehicles", list.query],
    queryFn: () => getVehicles(list.query),
  });

  const removal = useMutation({
    mutationFn: (id: string) => deleteVehicle(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["vehicles"] });
      setRemoving(null);
    },
  });

  const columns = useMemo<ColumnDef<Vehicle, unknown>[]>(
    () => [
      {
        accessorKey: "plate_no",
        meta: { label: t("vehicles.field.plateNo") },
        header: ({ column }) => (
          <SortableHeader
            label={t("vehicles.field.plateNo")}
            isSorted={column.getIsSorted()}
            onToggle={() => column.toggleSorting(column.getIsSorted() === "asc")}
          />
        ),
        cell: ({ row }) => (
          <span className="tabular font-medium text-foreground">
            {row.original.plate_no}
          </span>
        ),
      },
      {
        accessorKey: "vehicle_type",
        meta: { label: t("vehicles.field.vehicleType") },
        header: () => (
          <span className="text-xs font-semibold text-muted-foreground">
            {t("vehicles.field.vehicleType")}
          </span>
        ),
        cell: ({ row }) => (
          <TypeBadge label={t(`vehicles.type.${row.original.vehicle_type}`)} />
        ),
      },
      {
        accessorKey: "tare_weight_kg",
        meta: { label: t("vehicles.field.tareWeight") },
        header: () => (
          <span className="block text-right text-xs font-semibold text-muted-foreground">
            {t("vehicles.field.tareWeight")}
          </span>
        ),
        // JB404 (Lucas 12-12 「固定皮重只能来自地磅」): read-only - the
        // weighbridge's empty weighing it came from, or one typed before
        // 12-12 that is shown but no longer used.
        cell: ({ row }) =>
          row.original.has_stored_tare ? (
            <div className="min-w-0 text-right" data-tare-source="weighbridge">
              <p className="tabular font-medium text-foreground">
                {row.original.tare_weight_kg}
              </p>
              <p className="tabular text-xs text-muted-foreground">
                {row.original.tare_source_session_no
                  ? `${t("jb404.tare.fromTicket", { no: row.original.tare_source_session_no })} · `
                  : ""}
                {df.date(row.original.tare_measured_at)}
              </p>
            </div>
          ) : row.original.tare_is_manual ? (
            <div className="min-w-0 text-right" data-tare-source="manual">
              <p className="tabular text-muted-foreground line-through">
                {row.original.tare_weight_kg}
              </p>
              <p className="text-xs text-muted-foreground">
                {t("jb404.tare.manualOld")}
              </p>
            </div>
          ) : (
            <span className="block text-right text-xs italic text-muted-foreground">
              {t("vehicles.noTare")}
            </span>
          ),
      },
      {
        accessorKey: "brand",
        meta: { label: t("vehicles.field.brandModel") },
        header: () => (
          <span className="text-xs font-semibold text-muted-foreground">
            {t("vehicles.field.brandModel")}
          </span>
        ),
        cell: ({ row }) => (
          <span className="block max-w-50 truncate">
            {[row.original.brand, row.original.model].filter(Boolean).join(" ") ||
              row.original.make_model ||
              t("common.emptyValue")}
          </span>
        ),
      },
      {
        accessorKey: "work_status",
        meta: { label: t("vehicles.field.workStatus") },
        header: () => (
          <span className="text-xs font-semibold text-muted-foreground">
            {t("vehicles.field.workStatus")}
          </span>
        ),
        cell: ({ row }) => (
          <StatusBadge
            label={t(`vehicles.status.${row.original.work_status}`)}
            tone={vehicleStatusTone(row.original.work_status)}
          />
        ),
      },
      {
        id: "actions",
        enableHiding: false,
        header: () => <span className="sr-only">{t("common.actions")}</span>,
        cell: ({ row }) => (
          <div className="flex items-center justify-end gap-0.5">
            <Button
              asChild
              variant="ghost"
              size="icon"
              className="h-7 w-7 text-primary hover:bg-primary/10"
              title={t("common.view")}
            >
              <Link href={`/vehicles/${row.original.id}`}>
                <Eye className="h-3.5 w-3.5" />
              </Link>
            </Button>
            {can("fleet.manage") && (
              <>
                <Button
                  asChild
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7 text-info hover:bg-info/10"
                  title={t("common.edit")}
                >
                  <Link href={`/vehicles/${row.original.id}/edit`}>
                    <Pencil className="h-3.5 w-3.5" />
                  </Link>
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7 text-destructive hover:bg-destructive/10"
                  title={t("common.remove")}
                  onClick={() => setRemoving(row.original)}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </>
            )}
          </div>
        ),
      },
    ],
    [t, df, can],
  );

  const totalCount = data?.count ?? 0;

  return (
    <div className="flex h-[calc(100dvh-5rem)] flex-col gap-4">
      <ListHeader
        title={t("vehicles.title")}
        subtitle={isLoading ? "—" : t("vehicles.count", { count: totalCount })}
      />

      <DataTable
        onRowClick={(row) => router.push(`/vehicles/${row.id}`)}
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
        storageKey="vehicles"
        filterPills={WORK_STATUSES.map((status) => ({
          key: status,
          label: t(`vehicles.status.${status}`),
          active: list.filters.work_status === status,
          onSelect: () =>
            list.setFilter(
              "work_status",
              list.filters.work_status === status ? undefined : status,
            ),
        }))}
        onSearchChange={list.setSearch}
        onSortChange={list.setSort}
        onPageChange={list.setPage}
        onPageSizeChange={list.setPageSize}
        onClearFilters={list.clearFilters}
      />

      {removing && (
        <ConfirmDialog
          open
          onOpenChange={() => setRemoving(null)}
          title={t("vehicles.remove.title", { name: removing.plate_no })}
          description={t("vehicles.remove.description")}
          confirmLabel={t("vehicles.remove.confirm")}
          confirmIcon={Trash2}
          isPending={removal.isPending}
          onConfirm={() => removal.mutate(removing.id)}
        />
      )}
    </div>
  );
}

function vehicleStatusTone(status: VehicleWorkStatus) {
  if (status === "AVAILABLE") return "positive" as const;
  if (status === "ON_TASK") return "info" as const;
  if (status === "MAINTENANCE") return "warning" as const;
  return "neutral" as const;
}

