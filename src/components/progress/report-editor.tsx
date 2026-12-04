"use client";

/**
 * JB336 (客户 12-03 事项 14, 图 17): the daily report's 「内容」 box with a
 * toolbar above it - 标题（两级）、字体大小（小 / 中 / 大）、加粗、分段（段落、列表、
 * 编号）、对齐（左 / 中 / 右） - and much taller (at least 16 lines; it grows
 * with the text).
 *
 * A small `contentEditable` box and the browser's own editing commands, no new
 * library: what it writes (`b`, `div`, `font size`, `text-align`) is cleaned
 * to a strict whitelist by the server (`daily_report_html.clean`) before it is
 * kept. Pasted text comes in as plain words, so nothing foreign is pasted in.
 */

import { AlignCenter, AlignLeft, AlignRight, Bold, List, ListOrdered } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef } from "react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** The box's own look for what the toolbar makes (as `ReportHtml` draws it). */
const CONTENT_LOOK = cn(
  "[&_h2]:mt-2 [&_h2]:text-lg [&_h2]:font-semibold [&_h3]:mt-1.5 [&_h3]:text-base [&_h3]:font-semibold",
  "[&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5 [&_b]:font-semibold [&_strong]:font-semibold",
  "[&_.fs-small]:text-xs [&_.fs-large]:text-lg",
);

function run(command: string, value?: string) {
  if (typeof document === "undefined") return;
  // Tags, not inline styles: the server's whitelist reads tags (b, font, h2).
  document.execCommand("styleWithCSS", false, "false");
  document.execCommand(command, false, value);
}

export function ReportEditor({
  value,
  onChange,
  label,
}: {
  /** The body's HTML (the server's clean one, or the editor's own). */
  value: string;
  /** The HTML as the box holds it now, and its words. */
  onChange: (html: string, text: string) => void;
  label: string;
}) {
  const t = useTranslations("jb336");
  const box = useRef<HTMLDivElement>(null);
  const written = useRef<string | null>(null);
  // Put a value from outside into the box (opening, 「带入这几天的备注」), never
  // the one the box itself just reported - that would move the caret.
  useEffect(() => {
    if (box.current && value !== written.current) {
      box.current.innerHTML = value;
      written.current = value;
    }
  }, [value]);
  const changed = () => {
    const element = box.current;
    if (!element) return;
    written.current = element.innerHTML;
    onChange(element.innerHTML, element.innerText);
  };
  const act = (command: string, argument?: string) => {
    box.current?.focus();
    run(command, argument);
    changed();
  };
  // A toolbar button keeps the selection in the box.
  const keep = (event: React.MouseEvent) => event.preventDefault();
  // Each button's own name (walk 12-04: font size 「中」 and centre 「中」
  // shared one accessible name).
  const named = useTranslations("jbfix.editor");
  const tool = "h-9 min-w-9 px-2";
  return (
    <div className="space-y-1.5" data-slot="report-editor">
      <div
        role="toolbar"
        aria-label={t("toolbar")}
        className="flex flex-wrap items-center gap-1 rounded-t-lg border border-b-0 bg-muted/40 p-1.5"
      >
        <span className="px-1 text-xs text-muted-foreground">{t("heading")}</span>
        <Button type="button" variant="ghost" className={tool} onMouseDown={keep} onClick={() => act("formatBlock", "<h2>")}>
          {t("heading1")}
        </Button>
        <Button type="button" variant="ghost" className={tool} onMouseDown={keep} onClick={() => act("formatBlock", "<h3>")}>
          {t("heading2")}
        </Button>
        <Button type="button" variant="ghost" className={tool} onMouseDown={keep} onClick={() => act("formatBlock", "<p>")}>
          {t("headingNormal")}
        </Button>
        <span className="mx-1 h-6 w-px bg-border" aria-hidden />
        <span className="px-1 text-xs text-muted-foreground">{t("size")}</span>
        <Button
          type="button"
          variant="ghost"
          className={tool}
          title={named("sizeSmall")}
          aria-label={named("sizeSmall")}
          onMouseDown={keep}
          onClick={() => act("fontSize", "2")}
        >
          {t("sizeSmall")}
        </Button>
        <Button
          type="button"
          variant="ghost"
          className={tool}
          title={named("sizeMedium")}
          aria-label={named("sizeMedium")}
          onMouseDown={keep}
          onClick={() => act("fontSize", "3")}
        >
          {t("sizeMedium")}
        </Button>
        <Button
          type="button"
          variant="ghost"
          className={tool}
          title={named("sizeLarge")}
          aria-label={named("sizeLarge")}
          onMouseDown={keep}
          onClick={() => act("fontSize", "5")}
        >
          {t("sizeLarge")}
        </Button>
        <span className="mx-1 h-6 w-px bg-border" aria-hidden />
        <Button
          type="button"
          variant="ghost"
          className={tool}
          title={t("bold")}
          aria-label={t("bold")}
          onMouseDown={keep}
          onClick={() => act("bold")}
        >
          <Bold />
        </Button>
        <span className="mx-1 h-6 w-px bg-border" aria-hidden />
        <span className="px-1 text-xs text-muted-foreground">{t("paragraph")}</span>
        <Button
          type="button"
          variant="ghost"
          className={tool}
          title={t("bullet")}
          aria-label={t("bullet")}
          onMouseDown={keep}
          onClick={() => act("insertUnorderedList")}
        >
          <List />
        </Button>
        <Button
          type="button"
          variant="ghost"
          className={tool}
          title={t("numbered")}
          aria-label={t("numbered")}
          onMouseDown={keep}
          onClick={() => act("insertOrderedList")}
        >
          <ListOrdered />
        </Button>
        <span className="mx-1 h-6 w-px bg-border" aria-hidden />
        <span className="px-1 text-xs text-muted-foreground">{t("align")}</span>
        <Button
          type="button"
          variant="ghost"
          className={tool}
          title={named("alignLeft")}
          aria-label={named("alignLeft")}
          onMouseDown={keep}
          onClick={() => act("justifyLeft")}
        >
          <AlignLeft />
        </Button>
        <Button
          type="button"
          variant="ghost"
          className={tool}
          title={named("alignCenter")}
          aria-label={named("alignCenter")}
          onMouseDown={keep}
          onClick={() => act("justifyCenter")}
        >
          <AlignCenter />
        </Button>
        <Button
          type="button"
          variant="ghost"
          className={tool}
          title={named("alignRight")}
          aria-label={named("alignRight")}
          onMouseDown={keep}
          onClick={() => act("justifyRight")}
        >
          <AlignRight />
        </Button>
      </div>
      <div
        ref={box}
        role="textbox"
        aria-multiline="true"
        aria-label={label}
        contentEditable
        suppressContentEditableWarning
        // At least 16 lines (客户: 「扩大内容编辑区域」); it grows with the text.
        className={cn(
          "-mt-1.5 min-h-[24rem] w-full rounded-b-lg border bg-background px-3 py-2 text-sm leading-6 outline-none",
          "focus-visible:ring-2 focus-visible:ring-ring",
          CONTENT_LOOK,
        )}
        data-slot="report-editor-box"
        onInput={changed}
        onBlur={changed}
        onPaste={(event) => {
          // Words only: a page copied from elsewhere brings no tags with it.
          event.preventDefault();
          const text = event.clipboardData.getData("text/plain");
          run("insertText", text);
          changed();
        }}
      />
      <p className="text-xs text-muted-foreground">{t("editorHint")}</p>
    </div>
  );
}
