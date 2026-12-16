"use client";

import { Loader2, Save, X, type LucideIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { z } from "zod";

import {
  useDismissDialog,
  useRegisterDismissFallback,
} from "@/components/shared/dialog-navigation";
import { useFormSurface } from "@/components/shared/form-surface";
import { DetailHeader } from "@/components/shared/page-primitives";
import { Button } from "@/components/ui/button";
import {
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

/**
 * The create and edit screen skeleton.
 *
 * A top bar outside the card with a back link on the left and Cancel plus the
 * submit pill on the right, then a card whose sections are separated by
 * dividers. Every create screen and its edit twin render through this, so the
 * two can never drift apart in layout.
 *
 * Inside a dialog (T-216) the same sections are drawn with the dialog's own
 * header and footer instead of that page chrome: no back link, because the
 * list is still on the screen behind, and no card border, because the dialog
 * already is one. The caller passes the same props either way - this is the
 * only file that knows the difference, which is why turning 28 full-page
 * forms into dialogs did not mean editing 28 forms.
 */
export function FormShell({
  backHref,
  backLabel,
  title,
  description,
  isSubmitting,
  submitLabel,
  submitIcon: SubmitIcon = Save,
  onSubmit,
  children,
  after,
  footerError,
  submitDisabledReason,
  hideSubmit = false,
}: {
  backHref: string;
  backLabel: string;
  title: string;
  description?: string;
  isSubmitting: boolean;
  submitLabel: string;
  submitIcon?: LucideIcon;
  onSubmit: () => void;
  children: React.ReactNode;
  /**
   * A panel shown after the form's fields (e.g. the user's 权限开关, which
   * the form's own 「保存」 saves too). In a dialog it scrolls with them, above the buttons;
   * before, a sibling drawn after the dialog's buttons ran out of the dialog.
   */
  after?: React.ReactNode;
  /**
   * A refusal about the whole form rather than one field (JB170: a correction
   * that changes nothing), said beside 「保存」 - in a dialog its footer, which
   * never scrolls away - instead of under the last field.
   */
  footerError?: string | null;
  /**
   * Why the submit button cannot be pressed (QA2, JB242: inviting without
   * 「编辑用户」) - the button is greyed and says this before the click.
   */
  submitDisabledReason?: string;
  /** JB432: the page has its own button per row (各车结算), so no shared one. */
  hideSubmit?: boolean;
}) {
  const t = useTranslations();
  const surface = useFormSurface();
  // Cancel, Escape and the dialog's X all leave the same way: back to where
  // the dialog was opened from, or to `backHref` when there is no history.
  // The dialog learns `backHref` from here, so its X agrees with Cancel.
  useRegisterDismissFallback(backHref);
  const dismiss = useDismissDialog(backHref);

  if (surface === "dialog") {
    return (
      <>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {/*
           * Radix wants a description on every dialog for screen readers. The
           * forms that have nothing extra to say get the title read twice
           * rather than a warning and a missing announcement.
           */}
          <DialogDescription>{description ?? title}</DialogDescription>
        </DialogHeader>

        {/*
         * `-mx-4` so the sections keep their own padding and their dividers
         * still run the full width of the dialog, and `overflow-y-auto` so it
         * is the fields that scroll, not the buttons away from the fields.
         */}
        <div className="-mx-4 divide-y overflow-y-auto border-y">
          <form
            id="mse-form"
            className="divide-y"
            onSubmit={(event) => {
              event.preventDefault();
              onSubmit();
            }}
          >
            {children}
          </form>
          {after ? <div className="px-4 py-4">{after}</div> : null}
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={dismiss}
          >
            <X className="h-4 w-4" />
            {t("common.cancel")}
          </Button>
          {!hideSubmit && (
            <Button
              type="submit"
              form="mse-form"
              disabled={isSubmitting || Boolean(submitDisabledReason)}
              disabledReason={submitDisabledReason}
              showReason={Boolean(submitDisabledReason)}
            >
              {isSubmitting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <SubmitIcon className="h-4 w-4" />
              )}
              {submitLabel}
            </Button>
          )}
          <FormFooterError message={footerError} />
        </DialogFooter>
      </>
    );
  }

  return (
    <div className="space-y-3">
      <DetailHeader backHref={backHref} backLabel={backLabel} />

      <div className="surface-panel rounded-xl">
        <div className="px-4 py-3 sm:px-6">
          <h2 className="text-base font-semibold text-foreground">{title}</h2>
          {description && (
            <p className="mt-0.5 text-sm text-muted-foreground">
              {description}
            </p>
          )}
        </div>
        <form
          id="mse-form"
          className="divide-y border-t"
          onSubmit={(event) => {
            event.preventDefault();
            onSubmit();
          }}
        >
          {children}
        </form>
      </div>
      {after ? <div className="surface-panel rounded-xl p-4 sm:p-6">{after}</div> : null}

      {/*
       * 取消 and 保存 in one bar at the bottom, held there while the fields
       * scroll (JB357-12, 客户 12-07 事项 10 第 12 点: 「保存、提交及取消按钮固定
       * 在方便操作的位置」) - the same place, order and look as a dialog's
       * footer, so a form opened either way has its buttons where the last one
       * had them. A refusal about the whole form sits beside them (JB170).
       */}
      <div
        data-form-actions
        className="sticky bottom-0 z-10 flex flex-col-reverse gap-2 rounded-xl border border-panel-border bg-muted/95 p-3 shadow-panel backdrop-blur-sm sm:flex-row sm:items-center sm:justify-end"
      >
        <Button
          asChild
          variant="outline"
        >
          <Link href={backHref}>
            <X className="h-4 w-4" />
            {t("common.cancel")}
          </Link>
        </Button>
        {!hideSubmit && (
          <Button
            type="submit"
            form="mse-form"
            disabled={isSubmitting || Boolean(submitDisabledReason)}
            disabledReason={submitDisabledReason}
            showReason={Boolean(submitDisabledReason)}
          >
            {isSubmitting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <SubmitIcon className="h-4 w-4" />
            )}
            {submitLabel}
          </Button>
        )}
        <FormFooterError message={footerError} />
      </div>
    </div>
  );
}

/**
 * A refusal said in a dialog's footer, beside its buttons (JB170).
 *
 * Last in the footer: on a phone the footer stacks bottom-up, so this sits
 * just above 「保存」; from `sm` it moves to the left of the buttons and wraps
 * there. Nothing when there is nothing to say.
 */
export function FormFooterError({ message }: { message?: string | null }) {
  if (!message) return null;
  return (
    <p
      role="alert"
      data-form-footer-error
      className="text-sm font-medium text-destructive sm:order-first sm:flex-1"
    >
      {message}
    </p>
  );
}

/** One titled section inside a form or view card. */
export function FormSection({
  title,
  children,
  className,
  id,
}: {
  title: string;
  children: React.ReactNode;
  className?: string;
  /** A stable anchor, so the top search can open the page here (JB70). */
  id?: string;
}) {
  const surface = useFormSurface();
  // Compact on purpose (T-371, C-020 第 4 条): 「表单还是太大了，尽量缩小至一个
  // 页面可以看完，不需要往下滑，所有在系统的表单都是一样要小」. Done here, once,
  // rather than form by form - tighter padding everywhere, and a third column
  // on a wide screen so a long form spreads across instead of down.
  return (
    //
    // JB357-12 (客户 12-07 事项 10 第 12 点: 「采用合理的双栏或三栏布局；减少
    // 不必要的空白及栏目间距」): one step tighter again, and three columns
    // from 1280 px in a dialog as well - the form dialog is as wide as the
    // page there. One column under 768 px.
    <section id={id} data-form-section className={cn("scroll-mt-20 rounded-lg", surface === "dialog" ? "px-4 py-2.5" : "px-4 py-2.5 sm:px-6")}>
      <h3 className="panel-title mb-1.5">
        {title}
      </h3>
      <div
        data-form-grid
        className={cn(
          "grid grid-cols-1 gap-x-3 gap-y-2 md:grid-cols-2 xl:grid-cols-3",
          className,
        )}
      >
        {children}
      </div>
    </section>
  );
}

/** Placeholder while a record loads on an edit or view screen. */
export function FormSkeleton({ sections = 3 }: { sections?: number }) {
  const surface = useFormSurface();

  const body = (
    <div className="divide-y">
      {Array.from({ length: sections }).map((_, index) => (
        <div key={index} className="px-4 py-2.5 sm:px-6">
          <Skeleton className="mb-1.5 h-3 w-24" />
          <div className="grid grid-cols-1 gap-x-3 gap-y-2 md:grid-cols-2 xl:grid-cols-3">
            {Array.from({ length: 4 }).map((__, field) => (
              <div key={field} className="space-y-1">
                <Skeleton className="h-4 w-24" />
                <Skeleton className="h-10 w-full" />
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );

  // In a dialog the card and the page-level title bar would be a second frame
  // drawn inside the first one, so only the fields stand in for themselves.
  if (surface === "dialog") {
    return (
      <>
        <DialogHeader>
          <DialogTitle>
            <Skeleton className="h-5 w-48" />
          </DialogTitle>
        </DialogHeader>
        <div className="-mx-4 overflow-y-auto border-y">{body}</div>
      </>
    );
  }

  return (
    <div className="space-y-4">
      <Skeleton className="h-8 w-40" />
      <div className="surface-panel rounded-xl">
        <div className="px-4 py-3 sm:px-6">
          <Skeleton className="h-5 w-48" />
        </div>
        <div className="divide-y border-t">
          {Array.from({ length: sections }).map((_, index) => (
            <div key={index} className="px-4 py-2.5 sm:px-6">
              <Skeleton className="mb-1.5 h-3 w-24" />
              <div className="grid grid-cols-1 gap-x-3 gap-y-2 md:grid-cols-2 xl:grid-cols-3">
                {Array.from({ length: 4 }).map((__, field) => (
                  <div key={field} className="space-y-1">
                    <Skeleton className="h-4 w-24" />
                    <Skeleton className="h-10 w-full" />
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/** Shown when a record cannot be loaded. */
export function LoadErrorCard({
  backHref,
  backLabel,
  title,
  body,
  action,
}: {
  backHref: string;
  backLabel: string;
  /** Another reason the form cannot open; defaults to "not found". */
  title?: string;
  body?: string;
  /** Where to go instead, under the words. */
  action?: React.ReactNode;
}) {
  const t = useTranslations();
  const surface = useFormSurface();
  // So the dialog's X still knows the list when the record never loaded.
  useRegisterDismissFallback(backHref);
  const heading = title ?? t("errors.notFound");
  const detail = body ?? t("errors.notFoundBody");

  const words = (
    <>
      <p className="text-sm font-medium text-foreground">{heading}</p>
      <p className="mt-1 text-sm text-muted-foreground">{detail}</p>
      {action ? <div className="mt-4">{action}</div> : null}
    </>
  );

  if (surface === "dialog") {
    return (
      <>
        <DialogHeader>
          <DialogTitle>{heading}</DialogTitle>
          <DialogDescription>{detail}</DialogDescription>
        </DialogHeader>
        <div className="-mx-4 overflow-y-auto border-y px-6 py-10 text-center">
          {words}
        </div>
      </>
    );
  }

  return (
    <div className="space-y-4">
      <DetailHeader backHref={backHref} backLabel={backLabel} />
      <div className="surface-panel rounded-xl px-6 py-16 text-center">
        {words}
      </div>
    </div>
  );
}

/**
 * Validators.
 *
 * Zod wrapped in plain functions rather than passed as a schema, because the
 * form layer calls a validator per field and expects a message or undefined.
 */
export function required(message: string) {
  return ({ value }: { value: unknown }) => {
    const result = z.string().trim().min(1, message).safeParse(value);
    return result.success ? undefined : result.error.issues[0].message;
  };
}

export function requiredEmail(requiredMessage: string, emailMessage: string) {
  return ({ value }: { value: unknown }) => {
    if (typeof value !== "string" || value.trim() === "")
      return requiredMessage;
    // `z.email()` rather than the deprecated `z.string().email()`, which zod
    // v4 kept only for compatibility.
    const result = z.email(emailMessage).safeParse(value.trim());
    return result.success ? undefined : result.error.issues[0].message;
  };
}

export function optionalEmail(emailMessage: string) {
  return ({ value }: { value: unknown }) => {
    if (typeof value !== "string" || value.trim() === "") return undefined;
    const result = z.email(emailMessage).safeParse(value.trim());
    return result.success ? undefined : result.error.issues[0].message;
  };
}

export function optionalPositiveInteger(message: string) {
  return ({ value }: { value: unknown }) => {
    if (typeof value !== "string" || value.trim() === "") return undefined;
    const parsed = Number(value);
    return Number.isInteger(parsed) && parsed >= 1 ? undefined : message;
  };
}

export function minLength(min: number, message: string) {
  return ({ value }: { value: unknown }) => {
    const result = z.string().min(min, message).safeParse(value);
    return result.success ? undefined : result.error.issues[0].message;
  };
}

/**
 * A form whose fields this helper can write errors onto.
 *
 * Narrowed to the two methods used, so the helper does not have to name
 * TanStack Form's generic type at every call site.
 */
interface ErrorTargetForm {
  getFieldMeta: (field: string) => unknown;
  setFieldMeta: (
    field: string,
    updater: (meta: Record<string, unknown>) => Record<string, unknown>,
  ) => void;
}

/**
 * Turn a rejected API call into per-field messages the form can display.
 *
 * The fields the backend names are the ones only the server could have
 * checked: a duplicate email, a role from another company. Putting them back
 * on the input beats a toast the user has to remember while they hunt for
 * which field it meant.
 *
 * Fields the form does not have are returned rather than written. The backend
 * can name something that has no input — `company` on a screen that infers it,
 * for instance — and `setFieldMeta` on an unknown field hands the updater
 * `undefined`, which throws. That turned every unexpected server error into a
 * crash instead of a message.
 *
 * Returns the messages that had nowhere to go, for the caller to show at form
 * level.
 */
export function applyServerErrors(
  errors: Record<string, string>,
  form: ErrorTargetForm,
): string[] {
  const unplaced: string[] = [];

  for (const [field, message] of Object.entries(errors)) {
    if (!message) continue;

    if (
      field === "non_field_errors" ||
      field === "detail" ||
      form.getFieldMeta(field) === undefined
    ) {
      unplaced.push(message);
      continue;
    }

    form.setFieldMeta(field, (meta) => ({
      ...meta,
      errorMap: {
        ...((meta.errorMap as Record<string, unknown>) ?? {}),
        onSubmit: message,
      },
      errors: [message],
    }));
  }

  return unplaced;
}
