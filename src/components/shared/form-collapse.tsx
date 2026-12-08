"use client";

import { ChevronDown, ChevronUp } from "lucide-react";
import { useId } from "react";

import { useFormSurface } from "@/components/shared/form-surface";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * A part of a form that starts folded (JB377, 客户 12-07 事项30: 「统一集中在
 * 下方，可折叠，日后有需要再补充」).
 *
 * Its header - title, one line of help, 【展开】 / 【收起】 - sits where a
 * `FormSection` would, with the same padding; what it folds are ordinary
 * `FormSection`s, so the platform's form layout reaches them as any other.
 * Folded, they stay mounted and only hidden: their fields keep their values
 * and their checks, so the form can open the block when a field inside it
 * needs a change (`open` is the caller's).
 */
export function CollapsibleFormBlock({
  title,
  hint,
  open,
  onOpenChange,
  expandLabel,
  collapseLabel,
  children,
  id,
}: {
  title: string;
  hint?: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  expandLabel: string;
  collapseLabel: string;
  children: React.ReactNode;
  /** A stable anchor, as `FormSection`'s. */
  id?: string;
}) {
  const surface = useFormSurface();
  const panelId = useId();
  return (
    <div id={id} className="scroll-mt-20" data-collapsible-form-block data-open={open ? "true" : "false"}>
      <div
        className={cn(
          "flex flex-wrap items-center justify-between gap-2",
          surface === "dialog" ? "px-4 py-3" : "px-4 py-3 sm:px-6",
        )}
      >
        <div className="min-w-0">
          <h3 className="panel-title">{title}</h3>
          {hint ? <p className="mt-0.5 text-sm text-muted-foreground">{hint}</p> : null}
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => onOpenChange(!open)}
          data-collapsible-toggle
        >
          {open ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          {open ? collapseLabel : expandLabel}
        </Button>
      </div>
      <div id={panelId} hidden={!open} className="divide-y border-t">
        {children}
      </div>
    </div>
  );
}
