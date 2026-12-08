"use client";

/**
 * 「人员所属雇主」 (JB379 / JB380, 客户 12-07 事项32, 33 - was JB295's 「所属公司」
 * on 编辑用户): whose worker a phone account is, so 人工费用 and 人工月结单
 * can go by it. 「建议统一放在「现场人员管理」，不要混在后台用户账号管理中」: it lives
 * in 现场人员管理 now, never on the back-office account pages.
 *
 * 「下拉菜单只显示本公司及相关劳务分包商，不应混入材料供应商、设备供应商等无关公司」:
 * the list is 本公司 and the suppliers marked 劳务分包商
 * (`getEmployerOptions`). A name typed in when it is not on the list; both
 * empty is 本公司. 「仅用于人员归属及人工费用统计，不影响用户的账号归属和数据隔离」.
 *
 * The value sent is `employer_company_key`: `""` (本公司), `<supplier uuid>`
 * or `note:<text>` - the 人员名单 convention.
 */

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { OptionCombobox } from "@/components/material-requests/option-combobox";
import { FieldWrapper, QueryFailedNote } from "@/components/shared/page-primitives";
import { Input } from "@/components/ui/input";
import { useDebounce } from "@/hooks/use-debounce";
import { getEmployerOptions } from "@/services/field-access.service";

const SELF = "__self__";
export const NOTE_PREFIX = "note:";

/** What the two boxes hold: a company from the list, or a typed name. */
export interface EmployerDraft {
  supplier: string;
  supplierName: string;
  note: string;
}

/** The boxes as they open, from the saved key and name. */
export function employerDraftOf(key: string | null | undefined, name: string | null | undefined): EmployerDraft {
  const value = (key ?? "").trim();
  if (!value) return { supplier: "", supplierName: "", note: "" };
  if (value.startsWith(NOTE_PREFIX)) return { supplier: "", supplierName: "", note: value.slice(NOTE_PREFIX.length) };
  return { supplier: value, supplierName: name ?? "", note: "" };
}

/** The key the server is sent: a listed company wins over a typed name; both empty = 本公司. */
export function employerKeyOf(draft: EmployerDraft): string {
  if (draft.supplier) return draft.supplier;
  const typed = draft.note.trim();
  return typed ? `${NOTE_PREFIX}${typed}` : "";
}

/** The name a card shows: the company, the typed name, or 本公司. */
export function employerNameOf(key: string | null | undefined, name: string | null | undefined, self: string): string {
  const value = (key ?? "").trim();
  if (!value) return self;
  return (name ?? "").trim() || value.replace(NOTE_PREFIX, "");
}

export function EmployerCompanyField({
  draft,
  onChange,
  disabled,
  error,
  company,
}: {
  draft: EmployerDraft;
  onChange: (next: EmployerDraft) => void;
  disabled?: boolean;
  /** The server's refusal, under the box (`employer_not_labour`). */
  error?: string;
  /** MSE managing a customer's phone account: whose list. */
  company?: string;
}) {
  const t = useTranslations("jb379.employer");
  const old = useTranslations("jb295.employer");
  const common = useTranslations("common");
  const [term, setTerm] = useState("");
  const search = useDebounce(term.trim(), 300);
  const companies = useQuery({
    queryKey: ["field-access", "employer-options", company ?? "", search],
    queryFn: () =>
      getEmployerOptions({ ...(search ? { search } : {}), ...(company ? { company } : {}) }),
    placeholderData: keepPreviousData,
    staleTime: 60_000,
  });
  const options = [
    { value: SELF, label: old("self") },
    ...(companies.data ?? []).map((option) => ({ value: option.value, label: option.label })),
  ];
  return (
    <div className="space-y-3 sm:col-span-2" data-slot="employer-company">
      <FieldWrapper label={t("label")} optional={common("optional")} hint={`${t("hint")} ${t("listHint")}`} error={error}>
        <OptionCombobox
          value={draft.supplier || SELF}
          onChange={(value) => {
            const picked = options.find((option) => option.value === value);
            onChange({
              ...draft,
              supplier: value === SELF ? "" : value,
              supplierName: value === SELF ? "" : (picked?.label ?? ""),
            });
          }}
          options={options}
          onSearch={setTerm}
          selectedLabel={draft.supplier ? draft.supplierName : old("self")}
          placeholder={old("pick")}
          searchPlaceholder={old("search")}
          emptyLabel={t("noMatch")}
          ariaLabel={t("label")}
          disabled={disabled}
        />
        <QueryFailedNote query={companies} what={old("what")} />
      </FieldWrapper>
      {!draft.supplier ? (
        <FieldWrapper label={t("noteLabel")} optional={common("optional")} hint={t("noteHint")}>
          <Input
            value={draft.note}
            maxLength={200}
            disabled={disabled}
            onChange={(event) => onChange({ ...draft, note: event.target.value })}
          />
        </FieldWrapper>
      ) : null}
    </div>
  );
}
