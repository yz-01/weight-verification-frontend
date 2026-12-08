/**
 * JB357-12 (客户 12-07 事项 10 第 12 点): 「请统一优化整个系统的页面布局：合理
 * 缩短输入框，按照实际资料长度设置宽度；采用合理的双栏或三栏布局；减少不必要
 * 的空白及栏目间距；保持字体清晰、大小适中；保存、提交及取消按钮固定在方便操作
 * 的位置；根据屏幕尺寸自动适配」.
 *
 * Done once, in the shared pieces every form draws through - the field
 * (`FieldWrapper` and the bound fields), the section grid (`FormSection`),
 * the page form's button bar (`FormShell`), the dialog footer and the form
 * dialog - so these tests read those pieces, plus a light scan of the forms.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

import { NextIntlClientProvider } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { SelectField, TextAreaField, TextField, type BoundField } from "@/components/shared/form-fields";
import { FormSection, FormShell } from "@/components/shared/form-shell";
import { FormSurfaceProvider } from "@/components/shared/form-surface";
import { FieldWrapper } from "@/components/shared/page-primitives";
import { TooltipProvider } from "@/components/ui/tooltip";
import zh from "@/messages/zh.json";

vi.mock("next/navigation", () => ({
  usePathname: () => "/companies/create",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), prefetch: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

const ROOT = path.resolve(__dirname, "../../..");
const read = (file: string) => readFileSync(path.join(ROOT, file), "utf8");

function render(node: React.ReactNode, surface: "page" | "dialog" = "page") {
  return renderToStaticMarkup(
    <NextIntlClientProvider locale="zh" messages={zh}>
      <TooltipProvider>
        <FormSurfaceProvider value={surface}>{node}</FormSurfaceProvider>
      </TooltipProvider>
    </NextIntlClientProvider>,
  );
}

function bound(name: string): BoundField {
  return {
    name,
    state: { value: "", meta: { errors: [] } },
    handleBlur: () => undefined,
    handleChange: () => undefined,
  };
}

/** The opening tag of the field box around the control named `name`. */
function fieldBox(html: string, name: string): string {
  const at = html.indexOf(`id="${name}"`);
  const open = html.lastIndexOf('<div data-slot="field"', at);
  return html.slice(open, html.indexOf(">", open) + 1);
}

describe("合理缩短输入框，按照实际资料长度设置宽度", () => {
  it("a field says how wide its box is; left out, it says nothing and fills its cell", () => {
    const html = render(
      <>
        <FieldWrapper label="邮编" size="xs"><input id="postcode" /></FieldWrapper>
        <FieldWrapper label="名称"><input id="name" /></FieldWrapper>
      </>,
    );
    expect(fieldBox(html, "postcode")).toContain('data-size="xs"');
    expect(fieldBox(html, "name")).not.toContain("data-size");
    // The label spacing T-371 set stays.
    expect(fieldBox(html, "name")).toContain('class="space-y-1"');
  });

  it("the bound fields pass the size on; long text takes the whole row by default", () => {
    const html = render(
      <>
        <TextField field={bound("phone")} label="电话" type="tel" size="md" />
        <SelectField field={bound("state")} label="州属" options={[]} size="md" />
        <TextAreaField field={bound("remarks")} label="备注" />
        <TextAreaField field={bound("short_note")} label="说明" size="lg" />
      </>,
    );
    expect(fieldBox(html, "phone")).toContain('data-size="md"');
    expect(fieldBox(html, "state")).toContain('data-size="md"');
    expect(fieldBox(html, "remarks")).toContain('data-size="full"');
    expect(fieldBox(html, "short_note")).toContain('data-size="lg"');
  });

  it("the widths live in one stylesheet: by size, and by type when a form says nothing", () => {
    const css = read("src/app/globals.css");
    expect(css).toMatch(/\[data-slot="field"\]:not\(\[data-size\]\) > :is\(input\[type="date"\], input\[type="time"\], input\[type="month"\], input\[type="number"\]\) \{\s*max-width: 12rem;/);
    expect(css).toMatch(/\[data-slot="field"\]:not\(\[data-size\]\) > :is\(input\[type="tel"\], input\[type="datetime-local"\]\) \{\s*max-width: 16rem;/);
    for (const [size, width] of [["xs", "8rem"], ["sm", "12rem"], ["md", "16rem"], ["lg", "24rem"]]) {
      expect(css).toMatch(new RegExp(`\\[data-slot="field"\\]\\[data-size="${size}"\\] > :not\\(label, p\\) \\{\\s*max-width: ${width};`));
    }
    expect(css).toMatch(/\[data-slot="field"\]\[data-size="full"\] \{\s*grid-column: 1 \/ -1;/);
  });
});

describe("采用合理的双栏或三栏布局；减少不必要的空白及栏目间距；根据屏幕尺寸自动适配", () => {
  for (const surface of ["page", "dialog"] as const) {
    it(`one column on a phone, two from 768 px, three from 1280 px (${surface})`, () => {
      const html = render(<FormSection title="基本资料"><div /></FormSection>, surface);
      expect(html).toContain('data-form-grid="true" class="grid grid-cols-1 gap-x-3 gap-y-2 md:grid-cols-2 xl:grid-cols-3"');
      // Section padding and the title's gap one step tighter than before.
      expect(html).toMatch(/data-form-section="true" class="[^"]*py-2\.5/);
      expect(html).toContain('class="panel-title mb-1.5"');
    });
  }

  it("a short form dialog is as tall as its fields, not the whole window", () => {
    const dialog = read("src/components/shared/form-dialog.tsx");
    expect(dialog).toContain('<DialogContent data-form-dialog className="flex flex-col overflow-hidden sm:max-w-[min(96vw,80rem)]">');
    expect(dialog).not.toContain("h-[calc(100dvh-2rem)]");
  });

  it("a form with its own loose grid or stack of fields gets FormSection's gaps", () => {
    const css = read("src/app/globals.css");
    expect(css).toMatch(/\.grid:is\(\.gap-4, \.gap-5, \.gap-6\):has\(> \[data-slot="field"\]\) \{\s*row-gap: 0\.5rem;\s*column-gap: 0\.75rem;/);
    expect(css).toMatch(/:is\(\.space-y-4, \.space-y-5, \.space-y-6\):has\(> \[data-slot="field"\]\) > :not\(:last-child\) \{\s*margin-block-start: 0;\s*margin-block-end: 0\.75rem;/);
    // Outside the layers, so the forms' own gap-4 does not win over it.
    const rule = css.indexOf('.grid:is(.gap-4');
    expect(css.lastIndexOf("@layer", rule)).toBeLessThan(css.lastIndexOf("\n}", rule));
  });

  it("the type stays the size it was: inputs text-sm on a computer, 16px on a phone", () => {
    expect(read("src/components/ui/input.tsx")).toMatch(/md:text-sm pointer-coarse:text-base/);
    expect(read("src/components/shared/page-primitives.tsx")).toMatch(/<Label className=\{cn\("text-sm font-medium"/);
  });
});

describe("保存、提交及取消按钮固定在方便操作的位置", () => {
  const shell = (surface: "page" | "dialog") =>
    render(
      <FormShell
        backHref="/companies"
        backLabel="公司"
        title="新增公司"
        isSubmitting={false}
        submitLabel="保存"
        onSubmit={() => undefined}
      >
        <div data-fields />
      </FormShell>,
      surface,
    );

  it("on a page: one bar held at the bottom, after the fields, 取消 then 保存 on the right", () => {
    const html = shell("page");
    const bar = html.slice(html.indexOf("<div data-form-actions"));
    expect(bar).toMatch(/^<div data-form-actions="true" class="sticky bottom-0 z-10 [^"]*sm:justify-end/);
    expect(html.indexOf("data-form-actions")).toBeGreaterThan(html.indexOf("data-fields"));
    expect(bar.indexOf(zh.common.cancel)).toBeGreaterThan(-1);
    expect(bar.indexOf("保存")).toBeGreaterThan(bar.indexOf(zh.common.cancel));
    // Not twice: the top bar is the back link only.
    expect(html.split('form="mse-form"').length - 1).toBe(1);
  });

  it("every dialog's footer is held at the bottom, on a computer as well as a phone", () => {
    const dialog = read("src/components/ui/dialog.tsx");
    const footer = dialog.slice(dialog.indexOf("function DialogFooter("));
    expect(footer).toMatch(/"sticky -bottom-4 z-10 -mx-4 -mb-4 flex flex-col-reverse gap-2 [^"]*sm:justify-end/);
    expect(footer).not.toContain("max-sm:sticky");
  });
});

describe("这不是单一页面的问题 - the forms use the sizes, and sensibly", () => {
  function sources(dir: string): string[] {
    const out: string[] = [];
    for (const name of readdirSync(dir)) {
      const full = path.join(dir, name);
      if (statSync(full).isDirectory()) out.push(...sources(full));
      else if (name.endsWith(".tsx") && !name.includes(".test.")) out.push(full);
    }
    return out;
  }
  const all = sources(path.join(ROOT, "src")).map((file) => [path.relative(ROOT, file), readFileSync(file, "utf8")] as const);

  it("the client's three forms carry sizes (建立公司, 编辑用户, 订阅设置)", () => {
    const company = read("src/components/companies/create-company.tsx");
    expect(company.match(/size="(xs|sm|md|lg|full)"/g)?.length ?? 0).toBeGreaterThanOrEqual(15);
    expect(read("src/components/users/create-user.tsx")).toMatch(/size="lg"/);
    expect(read("src/components/users/invite-user.tsx")).toMatch(/size="lg"/);
    expect(read("src/components/subscriptions/plan-manager.tsx")).toContain("md:grid-cols-2 lg:grid-cols-3");
  });

  it("no date, time, number or phone box is stretched to a long-text width", () => {
    const wrong: string[] = [];
    for (const [file, text] of all) {
      for (const tag of text.match(/<(TextField|FieldWrapper)\b[^>]*?>/g) ?? []) {
        if (/type="(date|time|number|tel|datetime-local)"/.test(tag) && /size="(lg|full)"/.test(tag)) wrong.push(`${file}: ${tag}`);
      }
    }
    expect(wrong).toEqual([]);
  });
});
