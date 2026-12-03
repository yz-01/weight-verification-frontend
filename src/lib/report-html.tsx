/**
 * JB336 (客户 12-03 事项 14): a daily report's formatted 「内容」 on screen.
 *
 * The server keeps the body as HTML cleaned to a strict whitelist
 * (`contractor_ops/daily_report_html.py`): `h2` / `h3` / `p` / `strong` /
 * `ul` / `ol` / `li`, `span` with `fs-small` / `fs-large`, `text-align` on a
 * block. This reads that HTML again into React elements - only those tags,
 * only those two attributes, everything else as plain words - so nothing is
 * ever put into the page as raw HTML.
 */

import { Fragment, type CSSProperties, type ReactNode } from "react";

const TAGS = new Set(["h2", "h3", "p", "strong", "ul", "ol", "li", "span"]);
const BLOCKS = new Set(["h2", "h3", "p", "li"]);
const ALIGNS = new Set(["left", "center", "right"]);

/** The classes each tag is drawn with. */
const CLASSES: Record<string, string> = {
  h2: "mt-2 text-lg font-semibold",
  h3: "mt-1.5 text-base font-semibold",
  p: "min-h-[1lh]",
  strong: "font-semibold",
  ul: "list-disc space-y-0.5 pl-5",
  ol: "list-decimal space-y-0.5 pl-5",
  li: "",
};
const SIZES: Record<string, string> = { "fs-small": "text-xs", "fs-large": "text-lg" };

interface Node {
  tag: string;
  align?: string;
  size?: string;
  children: Array<Node | string>;
}

function decode(text: string): string {
  return text
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&#x27;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&");
}

function alignOf(attrs: string): string | undefined {
  const match = /text-align\s*:\s*(left|center|right)/i.exec(attrs);
  const value = match?.[1]?.toLowerCase();
  return value && ALIGNS.has(value) ? value : undefined;
}

function sizeOf(attrs: string): string | undefined {
  const match = /class\s*=\s*"([^"]*)"/i.exec(attrs);
  return match?.[1]?.split(/\s+/).find((name) => name in SIZES);
}

/** The cleaned HTML as a small tree (unknown tags drop, their words stay). */
export function parseReportHtml(html: string): Node {
  const root: Node = { tag: "root", children: [] };
  const stack: Node[] = [root];
  const pattern = /<(\/?)([a-zA-Z0-9]+)([^>]*)>|([^<]+)/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(html)) !== null) {
    const [, closing, rawTag, attrs = "", text] = match;
    const top = stack[stack.length - 1];
    if (text !== undefined) {
      top.children.push(decode(text));
      continue;
    }
    const tag = (rawTag ?? "").toLowerCase();
    if (!TAGS.has(tag)) continue;
    if (closing) {
      const at = stack.map((node) => node.tag).lastIndexOf(tag);
      if (at > 0) stack.length = at;
      continue;
    }
    const node: Node = {
      tag,
      align: BLOCKS.has(tag) ? alignOf(attrs) : undefined,
      size: tag === "span" ? sizeOf(attrs) : undefined,
      children: [],
    };
    top.children.push(node);
    stack.push(node);
  }
  return root;
}

function draw(node: Node | string, key: number): ReactNode {
  if (typeof node === "string") return <Fragment key={key}>{node}</Fragment>;
  const children = node.children.map(draw);
  const style: CSSProperties | undefined = node.align && node.align !== "left" ? { textAlign: node.align as CSSProperties["textAlign"] } : undefined;
  const className = node.tag === "span" ? (node.size ? SIZES[node.size] : undefined) : CLASSES[node.tag];
  const Tag = node.tag as "h2" | "h3" | "p" | "strong" | "ul" | "ol" | "li" | "span";
  return (
    <Tag key={key} className={className || undefined} style={style}>
      {children}
    </Tag>
  );
}

/** The report's formatted body as React elements. */
export function ReportHtml({ html, className }: { html: string; className?: string }) {
  const tree = parseReportHtml(html);
  return (
    <div className={className} data-slot="report-html">
      {tree.children.map(draw)}
    </div>
  );
}

function escape(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/** An old plain body (or added notes) as the editor's HTML: a paragraph a line. */
export function plainToHtml(text: string): string {
  return text
    .split("\n")
    .map((line) => (line.trim() ? `<p>${escape(line)}</p>` : ""))
    .join("");
}
