/**
 * JB336 (客户 12-03 事项 14, 图 17): 日报告「内容」的文字编辑工具栏、更大的编辑区和电子签名.
 *
 * 「在「内容」输入框上方设置文字编辑工具栏，支持自定义标题、字体大小、加粗、分段及文字对齐。
 * 扩大内容编辑区域…在页面底部设置电子签名区域。保存、预览、PDF导出及打印时，必须保留原有
 * 文字排版及签名。」
 *
 * Rendered to static markup (no DOM); the wiring is read in the source.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { NextIntlClientProvider } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import en from "@/messages/en.json";
import ms from "@/messages/ms.json";
import zhTW from "@/messages/zh-TW.json";
import zh from "@/messages/zh.json";

vi.mock("@/components/providers/auth-provider", () => ({
  useAuth: () => ({
    user: { id: "u-1", full_name: "mike", company_preferences: { date_format: "DD/MM/YYYY", time_format: "24H" } },
    can: () => true,
  }),
}));

const ROOT = path.resolve(__dirname, "../../..");
const read = (file: string) => readFileSync(path.join(ROOT, file), "utf8").replace(/\r\n/g, "\n");
const text = (html: string) =>
  html.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();

const { ReportHtml, plainToHtml, parseReportHtml } = await import("@/lib/report-html");
const { ReportEditor } = await import("@/components/progress/report-editor");
const { ReportSignatureView } = await import("@/components/progress/daily-reports");

function render(node: React.ReactNode) {
  return renderToStaticMarkup(
    <NextIntlClientProvider locale="zh" messages={zh} timeZone="Asia/Kuala_Lumpur">
      {node}
    </NextIntlClientProvider>,
  );
}

// As the server keeps it after cleaning.
const CLEAN =
  '<h2>工地会议记录</h2><h3>出席</h3><p style="text-align: center"><strong>重点</strong>：' +
  '<span class="fs-large">大字</span> <span class="fs-small">小字</span></p>' +
  '<ul><li>钢筋到场</li></ul><ol><li>混凝土</li></ol><p style="text-align: right">右边 &lt;b&gt;</p>';

type Report = import("@/interfaces/progress-reports").DailyReport;

describe("JB336 daily report editor and signature", () => {
  it("the formatted body is shown with its headings, sizes, bold, lists and alignment", () => {
    const html = render(<ReportHtml html={CLEAN} />);
    expect(html).toContain("<h2");
    expect(html).toContain("<h3");
    expect(html).toContain('style="text-align:center"');
    expect(html).toContain('style="text-align:right"');
    expect(html).toContain("<strong");
    expect(html).toContain('class="text-lg">大字');
    expect(html).toContain('class="text-xs">小字');
    expect(html).toContain("list-disc");
    expect(html).toContain("list-decimal");
    // Words stay words: an escaped tag is shown, never drawn.
    expect(text(html)).toContain("右边 &lt;b&gt;");
  });

  it("only the whitelist is ever drawn", () => {
    const html = render(
      <ReportHtml html={'<p onclick="x()">a</p><script>steal(1)</script><img src=x onerror=steal(1)><a href="javascript:x">b</a>'} />,
    );
    expect(html).not.toContain("onclick");
    expect(html).not.toContain("<script");
    expect(html).not.toContain("<img");
    expect(html).not.toContain("<a ");
    expect(parseReportHtml("<p>x</p>").children).toHaveLength(1);
    expect(plainToHtml("a\n\n<b>")).toBe("<p>a</p><p>&lt;b&gt;</p>");
  });

  it("the toolbar sits above a box of at least 16 lines", () => {
    const html = render(<ReportEditor label="内容" value="" onChange={() => undefined} />);
    for (const word of ["大标题", "小标题", "正文", "字体大小", "小", "中", "大", "加粗", "列表", "编号", "左", "右", "对齐", "分段"]) {
      expect(html).toContain(word);
    }
    expect(html.indexOf('role="toolbar"')).toBeLessThan(html.indexOf('data-slot="report-editor-box"'));
    expect(html).toContain("min-h-[24rem]");
    expect(html).toContain('contentEditable="true"');
  });

  it("the signature shows at the foot of an opened report, or says it is not signed", () => {
    const signed = render(
      <ReportSignatureView
        report={{ signature_url: "https://files.test/sig.png", signed_name: "mike", signed_at: "2026-12-03T05:00:00Z" } as Report}
      />,
    );
    expect(signed).toContain("电子签名");
    expect(signed).toContain('src="https://files.test/sig.png"');
    expect(signed).toContain("mike");
    const unsigned = render(<ReportSignatureView report={{ signature_url: null } as Report} />);
    expect(text(unsigned)).toContain("未签名");
  });

  it("the editor saves the format and the drawn signature; the view and the dialog are wider", () => {
    const source = read("src/components/progress/daily-reports.tsx");
    expect(source).toContain("<ReportEditor");
    expect(source).toContain("formatted ? { body_html: bodyHtml }");
    expect(source).toContain("signature: await fileAsDataUrl(signature)");
    expect(source).toContain("<FieldSignaturePad");
    expect(source).toContain("<ReportHtml html={report.body_html}");
    expect(source).toContain("<ReportSignatureView report={report} />");
    expect(source.match(/sm:max-w-4xl/g)?.length).toBeGreaterThanOrEqual(2);
    expect(source).not.toContain('<Textarea rows={8} value={body}');
  });

  it("the words, in four languages, say 你", () => {
    const keys = (value: unknown, prefix = ""): string[] =>
      value && typeof value === "object"
        ? Object.entries(value as Record<string, unknown>).flatMap(([key, child]) => keys(child, `${prefix}${key}.`))
        : [prefix];
    const zhKeys = keys((zh as Record<string, unknown>).jb336).sort();
    for (const other of [zhTW, en, ms]) {
      expect(keys((other as Record<string, unknown>).jb336).sort()).toEqual(zhKeys);
    }
    expect(JSON.stringify(zh.jb336)).not.toContain("您");
  });
});
