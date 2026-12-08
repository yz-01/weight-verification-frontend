/**
 * JB367-2 (客户 12-07 事项20 第 2 点, 图29): 「项目经理通过后台直接新增材料申请，所有标有红色
 * 星号的必填资料均已填写，系统仍然提示「Complete the request before submitting」，无法提交申请。
 * 请检查并修复必填字段的验证逻辑，选填栏目不应该影响提交。」
 *
 * The causes (backend `test_jb367_office_mr_form`): a material with no
 * specification but its 「其他」 went without one and without its unit; a named
 * specification without a unit had its chosen unit refused. Here: the lines
 * the office form sends, the typed words never blocking, and a refusal shown
 * field by field in the reader's language - scrolled to, toasted with names.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { MaterialLinesEditor } from "@/components/shared/material-lines";
import type { MaterialCatalogue } from "@/interfaces/material-request";
import { emptyLine, lineProblems, requestLinesPayload, type CatalogueRow, type MaterialLineDraft } from "@/lib/material-lines";
import {
  MATERIAL_REQUEST_FIELD_CODES,
  joinFieldNames,
  requestErrorLabels,
  requestErrorTargets,
  requestFieldError,
  requestLineErrors,
  withoutRequestErrors,
} from "@/lib/material-request-errors";
import en from "@/messages/en.json";
import ms from "@/messages/ms.json";
import zhTW from "@/messages/zh-TW.json";
import zh from "@/messages/zh.json";

vi.mock("@/components/providers/auth-provider", () => ({
  useAuth: () => ({ user: { id: "u-pm", full_name: "steven ong 1", is_field_staff: false }, can: () => true }),
}));

const ROOT = join(process.cwd(), "src");
const read = (path: string) => readFileSync(join(ROOT, path), "utf8");

const paint: CatalogueRow = {
  id: "mat-paint",
  code: "MAT-PAINT",
  name: "油漆",
  is_fixed: false,
  is_other: false,
  default_unit: "LITER",
  default_unit_label: "Liter",
  specs: [{ id: "paint-other", code: "S-9", name: "其他", default_unit: "", default_unit_label: "", is_other: true, is_active: true, sort_order: 9999 }],
} as unknown as CatalogueRow;
const diesel: CatalogueRow = {
  id: "mat-diesel",
  code: "MAT-DIESEL",
  name: "柴油",
  is_fixed: false,
  is_other: false,
  default_unit: "",
  default_unit_label: "",
  specs: [
    { id: "diesel-b10", code: "S-1", name: "B10", default_unit: "", default_unit_label: "", is_other: false, is_active: true, sort_order: 0 },
    { id: "diesel-other", code: "S-2", name: "其他", default_unit: "", default_unit_label: "", is_other: true, is_active: true, sort_order: 9999 },
  ],
} as unknown as CatalogueRow;
const rebar: CatalogueRow = {
  id: "mat-rebar",
  code: "MAT-REBAR",
  name: "钢筋",
  is_fixed: false,
  is_other: false,
  default_unit: "TONNE",
  default_unit_label: null,
  specs: [
    { id: "rebar-y12", code: "S-3", name: "Y12", default_unit: "TONNE", default_unit_label: null, is_other: false, is_active: true, sort_order: 0 },
    { id: "rebar-other", code: "S-4", name: "其他", default_unit: "", default_unit_label: "", is_other: true, is_active: true, sort_order: 9999 },
  ],
} as unknown as CatalogueRow;
const materials = [paint, diesel, rebar];

const line = (patch: Partial<MaterialLineDraft>): MaterialLineDraft => ({ ...emptyLine(), ...patch });

describe("the lines the office form sends (图29's 「Liter」)", () => {
  it("a material with only 「其他」 sends the unit it shows - the material's own", () => {
    const [sent] = requestLinesPayload([line({ category: "mat-paint", quantity: "3" })], materials);
    expect(sent).toMatchObject({ category: "mat-paint", spec_category: "", unit: "LITER", specification: "", quantity: "3" });
    expect(lineProblems(line({ category: "mat-paint", quantity: "3" }), materials, { typedWordsOptional: true })).toEqual([]);
  });

  it("a named specification without a unit sends the unit chosen", () => {
    const [sent] = requestLinesPayload(
      [line({ category: "mat-diesel", spec_category: "diesel-b10", unit: "LITER", quantity: "200" })],
      materials,
    );
    expect(sent).toMatchObject({ spec_category: "diesel-b10", unit: "LITER" });
  });

  it("a specification with its own unit still sends none (the server takes the spec's)", () => {
    const [sent] = requestLinesPayload([line({ category: "mat-rebar", spec_category: "rebar-y12", quantity: "20" })], materials);
    expect(sent).not.toHaveProperty("unit");
    expect(sent).not.toHaveProperty("specification");
  });

  it("the typed name / specification never block an MR (JB152), but still do elsewhere", () => {
    const typed = line({ category: "mat-rebar", spec_category: "rebar-other", unit: "LITER", quantity: "5" });
    expect(lineProblems(typed, materials, { typedWordsOptional: true })).toEqual([]);
    expect(lineProblems(typed, materials)).toEqual(["specificationName"]);
  });
});

describe("a refusal, field by field", () => {
  const errors = {
    remark: "字数太多，最多 10000 个字。",
    "lines.1.unit": "请选单位。",
    assigned_reviewer: "请选提交给谁审批。",
    "lines.0.spec_category": "请选规格。",
    "lines.0": "这一项材料的资料不完整，请删掉这一项再重新加。",
    non_field_errors: "ignored",
  };

  it("is put in the form's order, lines by place", () => {
    expect(requestErrorTargets(errors).map((target) => target.key)).toEqual([
      "assigned_reviewer",
      "lines.0",
      "lines.0.spec_category",
      "lines.1.unit",
      "remark",
    ]);
  });

  it("each box finds its own message; a line's own goes under its title", () => {
    const targets = requestErrorTargets(errors);
    expect(requestFieldError(targets, "assignedReviewer")).toBe("请选提交给谁审批。");
    expect(requestLineErrors(targets)).toEqual({
      0: { "": "这一项材料的资料不完整，请删掉这一项再重新加。", specification: "请选规格。" },
      1: { unit: "请选单位。" },
    });
  });

  it("the toast names them as the form labels them, 「、」 in Chinese", () => {
    const names = requestErrorLabels(requestErrorTargets(errors), {
      field: (field) => ({ assignedReviewer: "提交给", remark: "备注" })[field as "remark"] ?? field,
      line: (place) => `材料 ${place}`,
      lineField: (field) => ({ specification: "规格", unit: "单位" })[field as "unit"] ?? field,
      joinLine: (lineName, field) => `${lineName} 的${field}`,
    });
    expect(joinFieldNames(names, "zh")).toBe("提交给、材料 1、材料 1 的规格、材料 2 的单位、备注");
    expect(joinFieldNames(["a", "b"], "en")).toBe("a, b");
  });

  it("a box changed loses its message; changing the lines clears every line's", () => {
    expect(Object.keys(withoutRequestErrors(errors, ["assignedReviewer"]))).not.toContain("assigned_reviewer");
    expect(Object.keys(withoutRequestErrors(errors, ["lines"])).filter((key) => key.startsWith("lines"))).toEqual([]);
    expect(withoutRequestErrors(errors, ["remark"])).toHaveProperty("assigned_reviewer");
  });
});

describe("the lines editor shows what the server said", () => {
  function render(lines: MaterialLineDraft[], serverErrors: Parameters<typeof MaterialLinesEditor>[0]["serverErrors"]) {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
    client.setQueryData(["material-units", "active"], []);
    client.setQueryData(["material-units", "all"], []);
    const catalogue: MaterialCatalogue = {
      materials: materials as unknown as MaterialCatalogue["materials"],
      units: [{ code: "LITER", label: "Liter" }],
      can_manage_categories: false,
    } as MaterialCatalogue;
    client.setQueryData(["material-catalogue", "p1", ""], catalogue);
    return renderToStaticMarkup(
      <QueryClientProvider client={client}>
        <NextIntlClientProvider locale="zh" messages={zh} timeZone="Asia/Kuala_Lumpur">
          <MaterialLinesEditor project="p1" lines={lines} onChange={() => {}} serverErrors={serverErrors} typedWordsOptional />
        </NextIntlClientProvider>
      </QueryClientProvider>,
    );
  }

  it("under the box it names, marked for the scroll; typed words read 选填", () => {
    const html = render(
      [
        line({ category: "mat-rebar", spec_category: "rebar-other", quantity: "5" }),
        line({ category: "mat-paint", quantity: "3" }),
      ],
      { 0: { unit: "请选单位。" }, 1: { "": "这一项材料的资料不完整，请删掉这一项再重新加。" } },
    );
    expect(html).toContain("请选单位。");
    expect(html).toContain("这一项材料的资料不完整，请删掉这一项再重新加。");
    expect(html.match(/data-field-error/g)?.length).toBe(2);
    expect(html).toContain("(选填)");
  });
});

describe("the forms", () => {
  const form = read("components/material-requests/request-form.tsx");
  const edit = read("components/material-requests/material-request-edit.tsx");

  it("submit silently and say the refusal themselves: beside each field, scrolled, toasted with names", () => {
    expect(form).toContain("{ silent: true }");
    expect(form).toContain('jb("fixFields"');
    expect(form).toContain("toast.error(sentence)");
    expect(form).toContain('querySelector("[data-field-error]")');
    expect(form).toContain("serverErrors={lineErrors}");
    expect(form).toContain("typedWordsOptional");
    for (const field of ["project", "requestType", "assignedReviewer", "manufacturer", "remark", "attachments", "unit", "quantity"]) {
      expect(form).toContain(`said("${field}")`);
    }
  });

  it("修改 shows the reasons too", () => {
    expect(edit).toContain("error={lineError(index)}");
    expect(edit).toContain('requestFieldError(refused, "remark")');
  });

  it("the api client words every field code from the catalogue", () => {
    expect(read("services/api-client.ts")).toContain("...MATERIAL_REQUEST_FIELD_CODES");
  });
});

describe("words in all four languages", () => {
  it.each([
    ["zh", zh],
    ["zh-TW", zhTW],
    ["en", en],
    ["ms", ms],
  ])("%s", (_name, messages) => {
    const all = messages as unknown as {
      errors: { api: Record<string, string>; field: Record<string, string> };
      jb367b: Record<string, string>;
    };
    expect(all.errors.api.material_request_incomplete).toBeTruthy();
    for (const code of MATERIAL_REQUEST_FIELD_CODES) expect(all.errors.field[code], code).toBeTruthy();
    expect(all.jb367b.fixFields).toContain("{fields}");
    expect(all.jb367b.lineField).toContain("{line}");
  });

  it("no English sentence on a Chinese screen, and 你 never 您", () => {
    for (const code of MATERIAL_REQUEST_FIELD_CODES) {
      expect(zh.errors.field[code as keyof typeof zh.errors.field]).toMatch(/[一-鿿]/);
    }
    expect(JSON.stringify(zh.jb367b)).not.toContain("您");
  });
});
