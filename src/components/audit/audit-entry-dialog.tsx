"use client";

import { ArrowRight, X } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import type { AuditLogEntry } from "@/interfaces/audit";
import {
  auditFieldLabel,
  auditObjectTypeLabel,
  auditOperationLabel,
  auditValueWords,
} from "@/lib/audit-labels";
import { cn } from "@/lib/utils";
import { useAuth } from "@/components/providers/auth-provider";
import { useDateFormat } from "@/lib/dates";

/**
 * One audit entry in full, including the before/after diff.
 *
 * The whole point of the trail is answering "what exactly changed", so the
 * diff is the body of this dialog rather than something to drill into. Values
 * render as `before → after` on one line so a scan reads left to right.
 */
export function AuditEntryDialog({
  entry,
  onClose,
}: {
  entry: AuditLogEntry;
  onClose: () => void;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const df = useDateFormat();
  const objectType = auditObjectTypeLabel(entry.object_type, t, locale);
  // JB347: field names in the reader's words. A key nothing names is shown
  // as it is to MSE staff, who read the trail to investigate, and left out
  // for a customer, who would only see an English field name.
  const { user } = useAuth();
  const mseStaff = Boolean(user?.is_platform_staff);
  const changes = auditLines(entry.changes ?? {}, t, locale, mseStaff);
  const context = auditLines(entry.context ?? {}, t, locale, mseStaff);

  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-hidden sm:max-w-170 [&>button]:hidden">
        <DialogHeader>
          <DialogTitle>
            {auditOperationLabel(entry.context?.operation, t, locale) ?? t(`audit.action.${entry.action}`)}
          </DialogTitle>
          <DialogDescription>
            {entry.object_repr || objectType || t("common.emptyValue")}
          </DialogDescription>
        </DialogHeader>

        <div className="-mx-1 max-h-[60vh] space-y-5 overflow-y-auto px-1">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Detail
              label={t("audit.field.createdAt")}
              value={df.precise(entry.created_at)}
            />
            <Detail
              label={t("audit.field.actor")}
              value={entry.actor_name ?? entry.actor_email}
            />
            <Detail
              label={t("audit.field.result")}
              value={t(`audit.result.${entry.result}`)}
            />
            <Detail
              label={t("audit.field.objectType")}
              value={objectType}
            />
            <Detail
              label={t("audit.field.ipAddress")}
              value={entry.ip_address}
            />
            {entry.impersonated_by_name && (
              <Detail
                label={t("audit.field.actor")}
                value={t("audit.impersonatedBy", {
                  name: entry.impersonated_by_name,
                })}
                className="sm:col-span-2"
              />
            )}
            {entry.reason && (
              <Detail
                label={t("audit.field.reason")}
                value={entry.reason}
                className="sm:col-span-2"
              />
            )}
          </div>

          <div>
            <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              {t("audit.field.changes")}
            </h4>
            {changes.length === 0 ? (
              <p className="text-sm italic text-muted-foreground">
                {t("audit.noChanges")}
              </p>
            ) : (
              <div className="divide-y rounded-md border">
                {changes.map((line) => (
                  <div key={line.key} className="px-3 py-2.5" data-audit-key={line.key}>
                    <p className={cn("mb-1 text-xs text-muted-foreground", line.raw && "font-mono")}>
                      {line.label}
                    </p>
                    <div className="flex flex-wrap items-center gap-2 text-sm">
                      <span className="rounded bg-destructive/8 px-1.5 py-0.5 text-destructive line-through">
                        {line.before ?? formatValue(changeSide(line.value, "before"), t("common.emptyValue"))}
                      </span>
                      <ArrowRight className="h-3.5 w-3.5 text-muted-foreground" />
                      <span className="rounded bg-success/10 px-1.5 py-0.5 text-success">
                        {line.after ?? formatValue(changeSide(line.value, "after"), t("common.emptyValue"))}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {context.length > 0 && (
            <div>
              <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                {t("audit.field.context")}
              </h4>
              <div className="divide-y rounded-md border">
                {context.map((line) => (
                  <div
                    key={line.key}
                    className="flex items-start gap-3 px-3 py-2 text-sm"
                    data-audit-key={line.key}
                  >
                    <span className={cn("min-w-24 text-xs text-muted-foreground", line.raw && "font-mono")}>
                      {line.label}
                    </span>
                    <span className="min-w-0 break-words">
                      {line.words ?? formatValue(line.value, t("common.emptyValue"))}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button
            variant="outline"
            size="sm"
            onClick={onClose}
          >
            <X className="h-4 w-4" />
            {t("common.close")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Detail({
  label,
  value,
  className,
}: {
  label: string;
  value: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={className}>
      <Label className="text-xs text-muted-foreground">{label}</Label>
      <p className="mt-0.5 break-words text-sm">{value || "—"}</p>
    </div>
  );
}

interface AuditLine {
  key: string;
  /** The key in the reader's words, or the key itself for MSE staff (`raw`). */
  label: string;
  raw: boolean;
  value: unknown;
  /** A code value in words (module, operation, yes / no); else the value is shown. */
  words?: string;
  before?: string;
  after?: string;
}

function changeSide(value: unknown, side: "before" | "after"): unknown {
  return value && typeof value === "object" ? (value as Record<string, unknown>)[side] : undefined;
}

/**
 * The 附加信息 / 变更内容 lines a reader is shown (JB347): each key in words;
 * a key - or a code value - nothing words is kept only for MSE staff.
 */
export function auditLines(
  record: Record<string, unknown>,
  t: Parameters<typeof auditFieldLabel>[1],
  locale: string,
  mseStaff: boolean,
): AuditLine[] {
  const lines: AuditLine[] = [];
  for (const [key, value] of Object.entries(record)) {
    const label = auditFieldLabel(key, t);
    if (label === null && !mseStaff) continue;
    const line: AuditLine = { key, label: label ?? key, raw: label === null, value };
    const isChange = value !== null && typeof value === "object" && ("before" in value || "after" in value);
    let hidden = false;
    for (const side of isChange ? (["before", "after"] as const) : (["words"] as const)) {
      const own = side === "words" ? value : changeSide(value, side);
      const words = auditValueWords(key, own, t, locale);
      if (words === null) {
        // A code with no words: its own spelling for MSE, nothing for a customer.
        if (!mseStaff) hidden = true;
        else line[side] = String(own);
      } else if (words !== undefined) {
        line[side] = words;
      }
    }
    if (!hidden) lines.push(line);
  }
  return lines;
}

function formatValue(value: unknown, empty: string): string {
  if (value === null || value === undefined || value === "") return empty;
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}
