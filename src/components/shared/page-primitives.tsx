"use client";

import { useFormSurface } from "@/components/shared/form-surface";
import { ArrowLeft, CircleHelp } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

import { useAuth } from "@/components/providers/auth-provider";
import { usePhoneOffline } from "@/hooks/use-phone-offline";
import { helpKeyFor } from "@/lib/page-help";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { toneOf, type StatusTone } from "@/lib/tones";
import { cn } from "@/lib/utils";

/**
 * The pieces every screen is assembled from.
 *
 * Kept in one module so a change to, say, how a required field marks itself
 * lands everywhere at once rather than in whichever screens someone remembers.
 */

/**
 * What a screen shows when a query fails, told apart from what it shows when
 * the answer is genuinely empty.
 *
 * `data?.results ?? []` turns a failed request into zero rows, and `?? 0`
 * turns it into a zero. From there nothing downstream can tell an empty list
 * from a dead call, so the screen words an absence it never observed - "no
 * schedule history yet" beside a red toast, or a dashboard of nine zeroes
 * that reads as a quiet day rather than as a broken request (F-222).
 *
 * `what` names the data that is missing. "Something went wrong" beside an
 * empty table still does not tell the reader whether the table is empty.
 *
 * `children` is an element rather than a call, so a list's own empty state is
 * only reached once there is a real answer for it to be empty.
 */
export function QueryBoundary({
  query,
  what,
  loading,
  children,
}: {
  query: { isError: boolean; isLoading: boolean; refetch?: () => unknown };
  what: string;
  loading?: ReactNode;
  children: ReactNode;
}) {
  const t = useTranslations("common");
  if (query.isError) {
    return (
      <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-8 text-center">
        <p className="text-sm text-destructive">{t("loadFailed", { what })}</p>
        <Button
          variant="outline"
          size="sm"
          className="mt-3"
          onClick={() => query.refetch?.()}
        >
          {t("retry")}
        </Button>
      </div>
    );
  }
  if (query.isLoading && loading !== undefined) return <>{loading}</>;
  return <>{children}</>;
}

/**
 * Stands where the data would have been, when the request for it failed.
 *
 * Pass `what` wherever the subject is known - "the reviewer list" tells the
 * reader something "this did not load" does not. Where it is omitted the
 * position on screen carries the subject instead, which is still enough to
 * stop the reader concluding an absence that was never observed (F-222).
 */
export function LoadFailed({
  what,
  onRetry,
  className,
}: {
  what?: string;
  onRetry?: () => unknown;
  className?: string;
}) {
  const t = useTranslations("common");
  return (
    <div
      className={cn(
        "rounded-lg border border-destructive/30 bg-destructive/5 p-6 text-center",
        className,
      )}
    >
      <p className="text-sm text-destructive">
        {what ? t("loadFailed", { what }) : t("sectionLoadFailed")}
      </p>
      {onRetry && (
        <Button variant="outline" size="sm" className="mt-3" onClick={() => onRetry()}>
          {t("retry")}
        </Button>
      )}
    </div>
  );
}

/**
 * One line, in place, saying a request failed - for the places `QueryBoundary`
 * is too big: a select's options, a summary number, a side panel (T-175).
 *
 * A select whose options failed looks exactly like a select with nothing to
 * choose, and the reader picks "nothing" or gives up. This sits under the
 * control and says which list did not load. It renders nothing otherwise, so
 * it can stand next to any query without changing the screen when all is well.
 */
export function QueryFailedNote({
  query,
  what,
  className,
}: {
  query: { isError: boolean; refetch?: () => unknown };
  what: string;
  className?: string;
}) {
  const t = useTranslations("common");
  const offline = usePhoneOffline();
  if (!query.isError) return null;
  // No connection is not a failure: said quietly, the screen's own offline
  // line explains the rest (Lucas 2026-10-23).
  if (offline) {
    return (
      <p className={cn("text-xs text-muted-foreground", className)}>
        {t("loadOffline", { what })}
      </p>
    );
  }
  return (
    <p role="alert" className={cn("flex flex-wrap items-center gap-x-2 text-xs text-destructive", className)}>
      <span>{t("loadFailed", { what })}</span>
      {query.refetch && (
        <button type="button" className="font-medium underline" onClick={() => query.refetch?.()}>
          {t("retry")}
        </button>
      )}
    </p>
  );
}

/** Section heading inside a card. */
export function SectionHeader({ title }: { title: string }) {
  return (
    // One step tighter (JB357-12): the same gap a form section's title has.
    <h3 className="panel-title mb-2">
      {title}
    </h3>
  );
}

/** How wide a field's box is - see `FieldWrapper`'s `size`. */
export type FieldSize = "xs" | "sm" | "md" | "lg" | "full";

/** Label, control and error message for an editable field. */
export function FieldWrapper({
  label,
  required,
  optional,
  error,
  hint,
  children,
  className,
  size,
}: {
  label: string;
  /**
   * `true` puts the red star on the label. `"quiet"` is still required - a
   * button that demands it says so - but carries no star: for a group the
   * worker may satisfy in any one of several ways, where a star on the label
   * would read as "fill every one of these" (设备操作员工时: pick, scan or type
   * the number - 「这些不一定要放红点」, 2026-10-10). Its `hint` says it in
   * words instead; `check-required-stars` insists on one.
   */
  required?: boolean | "quiet";
  /** Pass the translated word so the marker is never hardcoded English. */
  optional?: string;
  error?: string;
  hint?: string;
  children: React.ReactNode;
  className?: string;
  /**
   * How wide the box is, by what is typed into it (JB357-12, 客户 12-07 事项
   * 10 第 12 点: 「合理缩短输入框，按照实际资料长度设置宽度」): `xs` a code,
   * postcode or percent; `sm` a date, amount or quantity; `md` a phone or a
   * short name; `lg` an e-mail; `full` the whole row (备注, addresses). Left
   * out, a date / time / number / phone box is still kept short by its type
   * (`globals.css`, `[data-slot="field"]`) and anything else fills its cell.
   */
  size?: FieldSize;
}) {
  return (
    // Tight label-to-input spacing (T-371): every form in the system uses this.
    <div data-slot="field" data-size={size} className={cn("space-y-1", className)}>
      <Label className={cn("text-sm font-medium", error && "text-destructive")}>
        {label}
        {/* No red star on a phone (J13-2, Q13-3): the button says what is missing. */}
        {required === true && <span className="ml-0.5 text-destructive pointer-coarse:hidden">*</span>}
        {optional && (
          <span className="ml-1.5 text-xs font-normal text-muted-foreground">
            ({optional})
          </span>
        )}
      </Label>
      {children}
      {hint && !error && (
        <p className="text-xs text-muted-foreground">{hint}</p>
      )}
      {/* `data-field-error`: a form scrolls to the first one after a refusal (JB367-2). */}
      {error && (
        <p data-field-error className="text-xs font-medium text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

/** Label and value for a read-only field. */
export function ReadField({
  label,
  value,
  className,
}: {
  label: string;
  value: React.ReactNode;
  className?: string;
}) {
  const surface = useFormSurface();
  const isEmpty =
    value === null || value === undefined || value === "" || value === "—";
  return (
    // `min-w-0` and breaking anywhere: a long name with no spaces - a photo's
    // file name - wraps inside its box instead of running over the next one
    // (Lucas 2026-10-24: 「字已经超出格子了」).
    <div className={cn("min-w-0 space-y-1.5", className)}>
      <Label className="text-sm font-medium">{label}</Label>
      <div className={cn("flex min-w-0 items-center rounded-lg border border-input bg-muted/50 px-3 text-sm", surface === "dialog" ? "min-h-10 py-2" : "min-h-10 py-2")}>
        {isEmpty ? (
          <span className="italic text-muted-foreground">—</span>
        ) : (
          <div className="min-w-0 [overflow-wrap:anywhere]">{value}</div>
        )}
      </div>
    </div>
  );
}

export type { StatusTone } from "@/lib/tones";

/**
 * The dot colour of each tone. Exported so a timeline dot (E2) is the same
 * colour as the badge beside it, by construction rather than by copying. The
 * colours come from the one status-to-colour map in `lib/tones`.
 */
export const STATUS_DOT_CLASS: Record<StatusTone, string> = {
  positive: toneOf("positive").dot,
  warning: toneOf("warning").dot,
  danger: toneOf("danger").dot,
  info: toneOf("info").dot,
  neutral: toneOf("neutral").dot,
  primary: toneOf("primary").dot,
  equipment: toneOf("equipment").dot,
  attention: toneOf("attention").dot,
};

/** Pill with a leading dot, for lifecycle state. One height everywhere. */
export function StatusBadge({
  label,
  tone = "neutral",
}: {
  label: string;
  tone?: StatusTone;
}) {
  return (
    // One line wherever it fits, exactly as before; where the slot is too
    // narrow it wraps inside the pill instead of being cut off at the
    // container's edge (Lucas 11-16: 「已批准，需完成整改」 cut off on the
    // consultant list - 「检查一下有没有类似的问题也修复一下」).
    <span
      className={cn(
        "inline-flex min-h-6 max-w-full shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium leading-none ring-1 ring-inset",
        toneOf(tone).soft,
      )}
    >
      <span className={cn("h-1.5 w-1.5 shrink-0 rounded-full", STATUS_DOT_CLASS[tone])} />
      {/* JB202: whole words first (`keep-all`: a Chinese status is one word),
          broken only when one word alone is wider than the slot. Breaking
          anywhere let a tight table squeeze the column to one character, and
          「缺收工」 stood as three lines (设备操作员工时). */}
      <span className="min-w-0 break-words [word-break:keep-all]">{label}</span>
    </span>
  );
}

/** Pill without a dot, for a type or category. */
export function TypeBadge({
  label,
  className,
}: {
  label: string;
  className?: string;
}) {
  return (
    <span
      className={cn(
        // As StatusBadge (11-16): one line where it fits, wraps rather than
        // clipped - between whole words (JB202), not one character a line.
        "inline-flex min-h-6 max-w-full shrink-0 items-center rounded-full bg-tone-blue/12 px-2.5 py-1 text-xs font-medium leading-none text-tone-blue-fg ring-1 ring-inset ring-tone-blue/25 break-words [word-break:keep-all]",
        className,
      )}
    >
      {label}
    </span>
  );
}

/**
 * The five things someone needs to know about the screen they are on.
 *
 * Deliberately the same five questions everywhere, so a person who has read
 * one of these knows where to look in the next: what it does, who may use it,
 * what it will not let you leave blank, what pressing the button actually
 * causes, and what usually goes wrong.
 *
 * `need` is optional because plenty of screens are read-only and inventing a
 * "nothing required" line for them would be noise.
 */
const HELP_SECTIONS = ["what", "who", "need", "then", "trouble"] as const;

/** List page header: title and count on the left, one action on the right. */
export function ListHeader({
  title,
  subtitle,
  action,
}: {
  title: string;
  subtitle: string;
  action?: React.ReactNode;
}) {
  const guide = useTranslations("pageGuide");
  const help = useTranslations("pageHelp");
  const { user } = useAuth();
  const pathname = usePathname();
  const helpKey = helpKeyFor(user?.portal, pathname);

  // A screen with nothing true to say about itself shows no help button.
  // Silence beats the three generic sentences this used to open.
  const sections = helpKey
    ? HELP_SECTIONS.filter((name) => help.has(`${helpKey}.${name}`))
    : [];

  return (
    // JB202 (Lucas 11-16 「字被裁掉了」): `shrink-0` - the list pages are a
    // column of fixed height, and on a phone, where the buttons wrap below the
    // title, the column squeezed this header to the title's height, so its
    // buttons lay over the filters (整改 / EHS: 【历史档案】【建立事项】 hid
    // 「所有项目」).
    <div
      data-slot="list-header"
      className="flex min-h-12 shrink-0 flex-wrap items-end justify-between gap-x-4 gap-y-3 pb-4"
    >
      <div className="flex min-w-0 items-center gap-3">
        <span
          className="h-10 w-1 shrink-0 rounded-full bg-primary shadow-glow-sm"
          aria-hidden="true"
        />
        <div className="min-w-0">
          <h2
            className="truncate text-xl font-semibold leading-tight text-foreground sm:text-2xl"
            title={title}
          >
            {title}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p>
        </div>
      </div>
      {/* The page's own wrapper around its buttons is flattened, so the
          buttons and the help button wrap as one row on a phone instead of
          stacking in a staircase. */}
      <div className="flex w-full max-w-full flex-wrap items-center gap-2 sm:w-auto sm:justify-end [&>div:not([class*=hidden]):not([role])]:contents">
        {action}
        {sections.length > 0 && (
          <Dialog>
            <DialogTrigger asChild>
              <Button
                type="button"
                variant="outline"
                size="icon"
                title={guide("action")}
                aria-label={guide("action")}
              >
                <CircleHelp className="size-4" />
              </Button>
            </DialogTrigger>
            <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-lg">
              <DialogHeader>
                <DialogTitle>{guide("title", { page: title })}</DialogTitle>
                <DialogDescription>{subtitle}</DialogDescription>
              </DialogHeader>
              <dl className="grid gap-3">
                {sections.map((name) => (
                  <div
                    key={name}
                    className="rounded-lg border bg-muted/40 p-3"
                  >
                    <dt className="text-xs font-semibold text-muted-foreground">
                      {guide(`section.${name}`)}
                    </dt>
                    <dd className="mt-1 text-sm leading-6">
                      {help(`${helpKey}.${name}`)}
                    </dd>
                  </div>
                ))}
              </dl>
            </DialogContent>
          </Dialog>
        )}
      </div>
    </div>
  );
}

/** Detail and form page header: a plain back link, and at most one action. */
export function DetailHeader({
  backHref,
  backLabel,
  action,
  onBack,
}: {
  backHref: string;
  backLabel: string;
  action?: React.ReactNode;
  /**
   * Instead of following `backHref` (JB205-10, Lucas 11-16 audit): a page
   * reached from several lists goes back to the one it came from. The link
   * keeps `backHref`, for a new tab. Left out, nothing changes.
   */
  onBack?: () => void;
}) {
  const surface = useFormSurface();

  /*
   * Inside a dialog the back bar would be a second way out beside the dialog's
   * own close, pointing at the list that is still sitting behind it (T-243).
   * So the dialog gets a header with the module's name and the record's own
   * actions, and no navigation of its own.
   *
   * This is the same seam `FormShell` uses, and for the same reason: eleven
   * detail components already render through here, so one branch converts all
   * of them and none of them can drift from the others by being done
   * separately.
   */
  if (surface === "dialog") {
    return (
      <DialogHeader className="flex-row items-center justify-between gap-4 space-y-0 pr-8">
        <DialogTitle className="text-base">{backLabel}</DialogTitle>
        {action && <div className="flex items-center gap-2">{action}</div>}
      </DialogHeader>
    );
  }

  return (
    // Named so a test can say the page's back bar is *not* inside a dialog:
    // the dialog draws its own header and footer instead (T-216).
    <div
      data-slot="detail-header"
      className="flex items-center justify-between gap-4"
    >
      <Link
        href={backHref}
        onClick={
          onBack
            ? (event) => {
                if (event.metaKey || event.ctrlKey || event.shiftKey) return;
                event.preventDefault();
                onBack();
              }
            : undefined
        }
        className="inline-flex items-center gap-2 text-sm text-muted-foreground transition-colors hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" />
        {backLabel}
      </Link>
      {action && <div className="flex items-center gap-2">{action}</div>}
    </div>
  );
}

/**
 * Where a list or a panel has nothing to show, said plainly and centred, with
 * the module's icon so the space is never just blank (E3). The words are the
 * caller's: this only decides how an empty answer looks.
 */
export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  className,
}: {
  icon?: React.ComponentType<{ className?: string }>;
  title: React.ReactNode;
  description?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      data-slot="empty-state"
      className={cn(
        "flex min-h-36 flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-panel-border px-6 py-8 text-center",
        className,
      )}
    >
      {Icon && (
        <span className="grid size-11 place-items-center rounded-xl bg-primary/10 text-primary">
          <Icon className="size-5" />
        </span>
      )}
      <p className="text-sm font-medium text-foreground">{title}</p>
      {description && (
        <p className="prose-measure text-sm text-muted-foreground">{description}</p>
      )}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

/**
 * The filters above a list, as on the canvas (「材料进场列表」): one panel, the
 * controls side by side on a desktop and one per row on a phone, every
 * control the same height. Its padding matches the table panel's, so the
 * first filter sits straight above the first column.
 */
export function FilterBar({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      data-slot="filter-bar"
      className={cn(
        "surface-panel flex flex-wrap items-end gap-3 rounded-xl px-4 py-3 sm:px-6 sm:py-4",
        "max-sm:[&>*]:w-full max-sm:[&_[data-slot=select-trigger]]:w-full",
        className,
      )}
    >
      {children}
    </div>
  );
}

/**
 * A caption over one filter control (the canvas's 「查看」「供应商」). Only for
 * a label the screen already shows: it changes where the words sit, never
 * which words.
 */
export function FilterField({
  label,
  htmlFor,
  children,
  className,
}: {
  label: React.ReactNode;
  htmlFor?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex min-w-0 flex-col gap-1", className)}>
      <Label htmlFor={htmlFor} className="text-xs font-medium text-muted-foreground">
        {label}
      </Label>
      {children}
    </div>
  );
}

/**
 * The row an anti-mistap switch sits in (spec rule 8): the switch and its
 * words on the left, the destructive button it arms on the right, on a faint
 * rose ground so the row reads as "careful" before anything is pressed.
 */
export function ArmRow({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      data-slot="arm-row"
      className={cn(
        "flex flex-wrap items-center gap-3 rounded-xl border border-tone-rose/25 bg-tone-rose/6 p-3",
        className,
      )}
    >
      {children}
    </div>
  );
}
