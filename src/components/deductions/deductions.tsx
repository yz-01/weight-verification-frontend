"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import {
  Check,
  Camera,
  Info,
  Plus,
  RotateCcw,
  ScrollText,
  X,
} from "lucide-react";
import { useTranslations } from "next-intl";
import Link from "next/link";
import Image from "next/image";
import { useMemo, useState } from "react";

import { useAuth } from "@/components/providers/auth-provider";
import { PhotoFileInput } from "@/components/shared/photo-file-input";
import { DataTable, SortableHeader } from "@/components/shared/data-table";
import {
  FieldWrapper,
  ListHeader,
  StatusBadge,
  TypeBadge,
} from "@/components/shared/page-primitives";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useListQuery } from "@/hooks/use-list-query";
import type {
  Deduction,
  DeductionDecision,
  DeductionState,
} from "@/interfaces/recycler";
import { useDateFormat } from "@/lib/dates";
import { lorryLabel } from "@/lib/lorry-label";
import {
  addDeductionPhoto,
  getDeductions,
  respondToDeduction,
} from "@/services/recycler.service";
import { PhotoStrip, rowPhotos } from "@/components/shared/photo-thumb";
import { RecheckActions } from "@/components/deductions/deduction-recheck";

const STATE_TONE: Record<
  DeductionState,
  "positive" | "warning" | "danger" | "info" | "neutral"
> = {
  AUTO_ACCEPTED: "neutral",
  PENDING: "warning",
  ACCEPTED: "positive",
  REJECTED: "danger",
  RECHECK: "info",
  WITHDRAWN: "neutral",
};

/**
 * One screen for both sides of the same argument.
 *
 * A recycler comes here to see what it has claimed; a producer comes here to
 * answer. Splitting it into two screens would mean two lists of the same rows
 * that could drift, and would hide the thing worth seeing — that a claim has
 * two ends and one of them is waiting.
 *
 * Which side you are on decides what you can do, and the backend decides that,
 * not this file. The Answer button appears when the record says the claim is
 * still open and the account holds the approval permission; if that is ever
 * wrong, the request is refused rather than the wrong thing happening.
 */
export function Deductions() {
  const t = useTranslations();
  const df = useDateFormat();
  const { can } = useAuth();
  const list = useListQuery(["state", "kind", "awaiting_me"]);
  const [answering, setAnswering] = useState<Deduction | null>(null);
  const [addingPhoto, setAddingPhoto] = useState<Deduction | null>(null);
  const queryClient = useQueryClient();

  const { data, isLoading, isError } = useQuery({
    queryKey: ["deductions", list.query],
    queryFn: () => getDeductions(list.query),
  });

  const columns = useMemo<ColumnDef<Deduction, unknown>[]>(
    () => [
      {
        accessorKey: "dispatch_no",
        meta: { label: t("deductions.field.dispatchNo") },
        header: () => (
          <span className="text-xs font-semibold text-muted-foreground">
            {t("deductions.field.dispatchNo")}
          </span>
        ),
        cell: ({ row }) => (
          <div className="min-w-0">
            <p className="tabular font-medium text-foreground">
              {row.original.dispatch_no}
            </p>
            {lorryLabel(t, row.original) && (
              <p className="tabular text-xs font-medium text-foreground">{lorryLabel(t, row.original)}</p>
            )}
            <p className="max-w-50 truncate text-xs text-muted-foreground">
              {row.original.project_name}
            </p>
          </div>
        ),
      },
      {
        accessorKey: "state",
        meta: { label: t("deductions.field.state") },
        header: ({ column }) => (
          <SortableHeader
            label={t("deductions.field.state")}
            isSorted={column.getIsSorted()}
            onToggle={() => column.toggleSorting(column.getIsSorted() === "asc")}
          />
        ),
        cell: ({ row }) => (
          <StatusBadge
            label={t(`deductions.state.${row.original.state}`)}
            tone={STATE_TONE[row.original.state]}
          />
        ),
      },
      {
        accessorKey: "kind",
        meta: { label: t("deductions.field.kind") },
        header: () => (
          <span className="text-xs font-semibold text-muted-foreground">
            {t("deductions.field.kind")}
          </span>
        ),
        cell: ({ row }) => (
          <TypeBadge label={t(`deductions.kind.${row.original.kind}`)} />
        ),
      },
      {
        accessorKey: "weight_kg",
        meta: { label: t("deductions.field.weightKg") },
        header: ({ column }) => (
          <div className="flex justify-end">
            <SortableHeader
              label={t("deductions.field.weightKg")}
              isSorted={column.getIsSorted()}
              onToggle={() => column.toggleSorting(column.getIsSorted() === "asc")}
            />
          </div>
        ),
        cell: ({ row }) => (
          <span className="tabular block text-right font-medium text-foreground">
            {row.original.weight_kg}
          </span>
        ),
      },
      {
        accessorKey: "reason",
        meta: { label: t("deductions.field.reason") },
        header: () => (
          <span className="text-xs font-semibold text-muted-foreground">
            {t("deductions.field.reason")}
          </span>
        ),
        cell: ({ row }) => (
          <span
            className="block max-w-70 truncate"
            title={row.original.reason}
          >
            {row.original.reason}
          </span>
        ),
      },
      {
        accessorKey: "inspected_at",
        meta: { label: t("deductions.field.inspectedAt") },
        header: ({ column }) => (
          <SortableHeader
            label={t("deductions.field.inspectedAt")}
            isSorted={column.getIsSorted()}
            onToggle={() => column.toggleSorting(column.getIsSorted() === "asc")}
          />
        ),
        cell: ({ row }) => (
          <div className="min-w-0">
            <p className="tabular text-muted-foreground">
              {df.date(row.original.inspected_at)}
            </p>
            <p className="truncate text-xs text-muted-foreground">
              {row.original.inspected_by_name}
            </p>
          </div>
        ),
      },
      {
        id: "actions",
        enableHiding: false,
        header: () => <span className="sr-only">{t("common.actions")}</span>,
        cell: ({ row }) => (
          <div className="flex items-center justify-end gap-2">
            {/* The photographs themselves (J34-11), their stamped copies. */}
            {row.original.photos.length > 0 && (
              <PhotoStrip
                thumbs={row.original.photos.map((photo) => photo.watermarked).filter((url): url is string => Boolean(url))}
                count={row.original.photos.length}
                icon={Camera}
                reference={t("deductions.section.photos")}
                photos={rowPhotos(row.original.photos, t("deductions.section.photos"))}
              />
            )}
            {can("deduction.create") && row.original.is_open && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => setAddingPhoto(row.original)}
              >
                <Camera className="size-3.5" />
                {t("deductions.photo.add")}
              </Button>
            )}
            {/* JB346c: the recycler 修改 (after a 复检) or 撤回 its own claim. */}
            {can("deduction.create") && row.original.is_open && (
              <RecheckActions deduction={row.original} />
            )}
            {can("deduction.approve") && row.original.is_open && (
              <Button
                size="sm"
                onClick={() => setAnswering(row.original)}
              >
                {t("deductions.respond.title")}
              </Button>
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
        title={t("deductions.title")}
        subtitle={isLoading ? "—" : t("deductions.count", { count: totalCount })}
        action={
          can("deduction.create") ? (
            <Button asChild>
              {/*
                * `next/link`, like every other list. A plain anchor here threw
                * the whole application away and loaded it again - the session,
                * the caches, the filters - to reach a page one click away
                * (F-357). It was also the one link the create dialog could not
                * open from, because a hard navigation is never intercepted.
                */}
              <Link href="/deductions/create">
                <Plus className="size-4" />
                {t("deductions.new")}
              </Link>
            </Button>
          ) : undefined
        }
      />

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
        storageKey="deductions"
        filterPills={[
          {
            key: "all",
            label: t("common.all"),
            active: !list.filters.awaiting_me && !list.filters.state,
            onSelect: () => list.clearFilters(),
          },
          {
            key: "awaiting",
            label: t("deductions.awaitingMe"),
            active: list.filters.awaiting_me === "true",
            onSelect: () => list.setFilter("awaiting_me", "true"),
          },
          ...(["ACCEPTED", "REJECTED", "AUTO_ACCEPTED"] as const).map(
            (state) => ({
              key: state,
              label: t(`deductions.state.${state}`),
              active: list.filters.state === state,
              onSelect: () => list.setFilter("state", state),
            }),
          ),
        ]}
        onSearchChange={list.setSearch}
        onSortChange={list.setSort}
        onPageChange={list.setPage}
        onPageSizeChange={list.setPageSize}
        onClearFilters={list.clearFilters}
      />

      {answering && (
        <RespondDialog
          deduction={answering}
          onClose={() => setAnswering(null)}
        />
      )}

      {addingPhoto && (
        <AddDeductionPhotoDialog
          deduction={addingPhoto}
          onClose={() => setAddingPhoto(null)}
          onSaved={async () => {
            setAddingPhoto(null);
            await queryClient.invalidateQueries({ queryKey: ["deductions"] });
          }}
        />
      )}
    </div>
  );
}

/**
 * Add one more photograph to a deduction that is still open.
 *
 * A caption is optional but asked for, because a photo of a skip means
 * nothing to the producer reading it a week later without a sentence saying
 * what they are looking at. Only one file at a time: the API takes one, and
 * batching them here would hide a partial failure behind a single spinner.
 */
function AddDeductionPhotoDialog({
  deduction,
  onClose,
  onSaved,
}: {
  deduction: Deduction;
  onClose: () => void;
  onSaved: () => void | Promise<void>;
}) {
  const t = useTranslations();
  const [file, setFile] = useState<File | null>(null);
  const [caption, setCaption] = useState("");

  const save = useMutation({
    mutationFn: () => addDeductionPhoto(deduction.id, file as File, caption),
    onSuccess: onSaved,
  });

  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t("deductions.photo.add")}</DialogTitle>
          <DialogDescription>
            {[deduction.dispatch_no, lorryLabel(t, deduction)].filter(Boolean).join(" · ")}
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <FieldWrapper label={t("deductions.photo.file")} required>
            <PhotoFileInput
              label={t("deductions.photo.file")}
              files={file ? [file] : []}
              onChange={(next) => setFile(next[0] ?? null)}
            />
          </FieldWrapper>
          <FieldWrapper label={t("deductions.photo.caption")}>
            <Input
              value={caption}
              aria-label={t("deductions.photo.caption")}
              onChange={(event) => setCaption(event.target.value)}
            />
          </FieldWrapper>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button
            requires={[[file, t("deductions.photo.file")]]}
            disabled={save.isPending}
            onClick={() => save.mutate()}
          >
            {t("common.save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * The producer's answer.
 *
 * Shows the claim, the photographs and what accepting would cost, because the
 * whole point of the approval step is that somebody looks before agreeing. A
 * dialog that only offered three buttons would be a faster way to click accept
 * without reading, which is exactly what the threshold exists to avoid.
 */
function RespondDialog({
  deduction,
  onClose,
}: {
  deduction: Deduction;
  onClose: () => void;
}) {
  const t = useTranslations();
  const df = useDateFormat();
  const queryClient = useQueryClient();
  const [decision, setDecision] = useState<DeductionDecision>("ACCEPT");
  const [note, setNote] = useState("");

  const respond = useMutation({
    mutationFn: () => respondToDeduction(deduction.id, decision, note.trim()),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["deductions"] });
      void queryClient.invalidateQueries({ queryKey: ["settlements"] });
      onClose();
    },
  });

  const noteRequired = decision !== "ACCEPT";

  const choices: Array<{
    value: DeductionDecision;
    label: string;
    icon: typeof Check;
    tone: string;
  }> = [
    {
      value: "ACCEPT",
      label: t("deductions.respond.accept"),
      icon: Check,
      tone: "text-success",
    },
    {
      value: "REJECT",
      label: t("deductions.respond.reject"),
      icon: X,
      tone: "text-destructive",
    },
    {
      value: "RECHECK",
      label: t("deductions.respond.recheck"),
      icon: RotateCcw,
      tone: "text-info",
    },
  ];

  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-hidden sm:max-w-170 [&>button]:hidden">
        <DialogHeader>
          <DialogTitle>{t("deductions.respond.title")}</DialogTitle>
          <DialogDescription>
            {t("deductions.respond.weight", {
              weight: deduction.weight_kg,
              dispatchNo: deduction.dispatch_no,
            })}
          </DialogDescription>
        </DialogHeader>

        <div className="max-h-[52vh] space-y-4 overflow-y-auto pr-1">
          <div className="rounded-lg border bg-muted/30 p-3">
            <div className="flex flex-wrap items-center gap-2">
              <TypeBadge label={t(`deductions.kind.${deduction.kind}`)} />
              <span className="text-xs text-muted-foreground">
                {deduction.site_name} · {df.date(deduction.inspected_at)} ·{" "}
                {deduction.inspected_by_name}
              </span>
            </div>
            <p className="mt-2 text-sm text-foreground">{deduction.reason}</p>
          </div>

          {deduction.photos.length > 0 ? (
            <div className="space-y-2">
              <p className="flex items-start gap-2 text-xs text-muted-foreground">
                <Info className="mt-0.5 size-3.5 shrink-0" />
                {t("deductions.photoNote")}
              </p>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {deduction.photos.map((photo) => (
                  <div
                    key={photo.id}
                    className="relative aspect-4/3 overflow-hidden rounded-lg border bg-muted/40"
                  >
                    <Image
                      src={photo.watermarked || photo.image}
                      alt={photo.caption || t("deductions.section.photos")}
                      fill
                      sizes="200px"
                      className="object-cover object-bottom"
                      unoptimized
                    />
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">
              {t("deductions.noPhotos")}
            </p>
          )}

          <div className="space-y-1">
            <Label className="text-sm font-medium">
              {t("deductions.respond.title")}
            </Label>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              {choices.map((choice) => (
                <button
                  key={choice.value}
                  type="button"
                  onClick={() => setDecision(choice.value)}
                  className={
                    decision === choice.value
                      ? "flex min-h-10 items-center justify-center gap-2 rounded-lg border border-primary/30 bg-primary/10 px-3 py-2 text-sm font-medium text-primary"
                      : "flex min-h-10 items-center justify-center gap-2 rounded-lg border border-border bg-card px-3 py-2 text-sm text-muted-foreground transition-colors hover:text-foreground"
                  }
                >
                  <choice.icon className="size-4" />
                  {choice.label}
                </button>
              ))}
            </div>
          </div>

          {decision === "ACCEPT" && (
            <p className="text-xs text-muted-foreground">
              {t("deductions.respond.effect", { weight: deduction.weight_kg })}
            </p>
          )}

          <FieldWrapper
            label={t("deductions.respond.note")}
            required={noteRequired}
            hint={noteRequired ? t("deductions.respond.noteRequired") : undefined}
          >
            <Textarea
              rows={3}
              value={note}
              onChange={(event) => setNote(event.target.value)}
            />
          </FieldWrapper>
        </div>

        <DialogFooter className="gap-2 sm:gap-2">
          <Button
            variant="outline"
            onClick={onClose}
          >
            {t("common.cancel")}
          </Button>
          <Button
            requires={[[!noteRequired || note, t("deductions.respond.note")]]}
            disabled={respond.isPending}
            onClick={() => respond.mutate()}
          >
            <ScrollText className="size-4" />
            {t("common.confirm")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
