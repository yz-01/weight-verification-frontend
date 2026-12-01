"use client";

/**
 * 顾问申请's filters (JB311, 客户 11-30 事项 1, 图 1): 「请在「归档」页面支持以下查询
 * 及筛选：申请类型、申请编号、材料名称及规格、顾问名称、日期范围……无须另建页面，
 * 完善现有搜索功能即可」.
 *
 * Under the search box the page already had, on every tab but 待整理现场资料
 * (one set, so a reader who narrowed 「全部」 sees the same on 「归档」). The
 * server filters and pages (``get_applications``); every condition adds up.
 * The choices live in the address, so a tab, a page, the back button and a
 * refresh keep them, and they are kept for this person (`useKeptFilters`, as
 * JB300) when the menu opens the bare page. 【清除筛选】 empties them all.
 *
 * The date range is the archive date on 「归档」 and the application date
 * elsewhere, and the field says which.
 */

import { useQuery } from "@tanstack/react-query";
import { FilterX } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";

import { FieldWrapper, QueryFailedNote } from "@/components/shared/page-primitives";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getApplicationTypeChoices } from "@/services/consultant-workflow.service";

/** The address's names for the filters, in the order they show. */
export const APPLICATION_FILTER_KEYS = ["type", "no", "material", "consultant", "from", "to"] as const;
export type ApplicationFilterKey = (typeof APPLICATION_FILTER_KEYS)[number];
export type ApplicationFilters = Partial<Record<ApplicationFilterKey, string>>;

/** The filters an address names. */
export function filtersFrom(params: { get(name: string): string | null }): ApplicationFilters {
  const found: ApplicationFilters = {};
  for (const key of APPLICATION_FILTER_KEYS) {
    const value = params.get(key)?.trim();
    if (value) found[key] = value;
  }
  return found;
}

export function hasFilters(filters: ApplicationFilters): boolean {
  return APPLICATION_FILTER_KEYS.some((key) => Boolean(filters[key]));
}

/**
 * The server's parameters for these filters on this tab: on 「归档」 the
 * dates are the archive dates (``archived_from`` / ``archived_to``), on the
 * others the application date (``date_from`` / ``date_to``).
 */
export function filterQuery(
  stage: string,
  filters: ApplicationFilters,
): Record<string, string | undefined> {
  const archive = stage === "archive";
  return {
    application_type_code: filters.type || undefined,
    application_no: filters.no || undefined,
    material: filters.material || undefined,
    consultant_name: filters.consultant || undefined,
    [archive ? "archived_from" : "date_from"]: filters.from || undefined,
    [archive ? "archived_to" : "date_to"]: filters.to || undefined,
  };
}

/** A tab's address carrying the filters chosen (the page number is not). */
export function tabHref(stage: string, filters: ApplicationFilters, project?: string): string {
  const query = new URLSearchParams();
  if (stage !== "all") query.set("stage", stage);
  if (stage !== "inbox") {
    for (const key of APPLICATION_FILTER_KEYS) {
      const value = filters[key];
      if (value) query.set(key, value);
    }
  }
  if (project) query.set("project", project);
  const text = query.toString();
  return text ? `/consultant-applications?${text}` : "/consultant-applications";
}

/** A text box that writes to the address once the typing stops. */
function TypedFilter({
  label,
  value,
  placeholder,
  onChange,
  name,
}: {
  label: string;
  value: string;
  placeholder?: string;
  onChange: (value: string) => void;
  name: ApplicationFilterKey;
}) {
  const [draft, setDraft] = useState(value);
  const typed = useRef(value);
  // The address changed from elsewhere (【清除筛选】, back button).
  useEffect(() => {
    if (value !== typed.current) {
      typed.current = value;
      setDraft(value);
    }
  }, [value]);
  useEffect(() => {
    if (draft === typed.current) return;
    const timer = window.setTimeout(() => {
      typed.current = draft;
      onChange(draft.trim());
    }, 400);
    return () => window.clearTimeout(timer);
  }, [draft, onChange]);
  return (
    <FieldWrapper label={label} className="min-w-0 sm:w-44">
      <Input
        value={draft}
        placeholder={placeholder}
        data-application-filter={name}
        onChange={(event) => setDraft(event.target.value)}
      />
    </FieldWrapper>
  );
}

export function ApplicationFilterFields({
  stage,
  project,
  filters,
  onChange,
  onClear,
}: {
  stage: string;
  project: string;
  filters: ApplicationFilters;
  onChange: (key: ApplicationFilterKey, value: string) => void;
  onClear: () => void;
}) {
  const t = useTranslations("jb311");
  const types = useQuery({
    queryKey: ["consultant-applications", "type-choices", project],
    queryFn: () => getApplicationTypeChoices(project || undefined),
    staleTime: 5 * 60_000,
  });
  const choices = types.data?.results ?? [];
  const archive = stage === "archive";
  const chosen = filters.type ?? "";
  // A type chosen on another project's list stays named until cleared.
  const listed = chosen && !choices.some((choice) => choice.code === chosen)
    ? [...choices, { code: chosen, label: chosen }]
    : choices;

  return (
    <div className="flex w-full flex-wrap items-end gap-3" data-application-filters="">
      <FieldWrapper label={t("type")} className="min-w-0 sm:w-48">
        <select
          className="native-control"
          value={chosen}
          data-application-filter="type"
          onChange={(event) => onChange("type", event.target.value)}
        >
          <option value="">{t("allTypes")}</option>
          {listed.map((choice) => (
            <option key={choice.code} value={choice.code}>
              {choice.label}
            </option>
          ))}
        </select>
        <QueryFailedNote query={types} what={t("type")} />
      </FieldWrapper>
      <TypedFilter
        name="no"
        label={t("number")}
        placeholder={t("numberHint")}
        value={filters.no ?? ""}
        onChange={(value) => onChange("no", value)}
      />
      <TypedFilter
        name="material"
        label={t("material")}
        placeholder={t("materialHint")}
        value={filters.material ?? ""}
        onChange={(value) => onChange("material", value)}
      />
      <TypedFilter
        name="consultant"
        label={t("consultant")}
        placeholder={t("consultantHint")}
        value={filters.consultant ?? ""}
        onChange={(value) => onChange("consultant", value)}
      />
      <FieldWrapper
        label={archive ? t("fromArchived") : t("fromApplied")}
        className="min-w-0 sm:w-40"
      >
        <Input
          type="date"
          value={filters.from ?? ""}
          max={filters.to || undefined}
          data-application-filter="from"
          onChange={(event) => onChange("from", event.target.value)}
        />
      </FieldWrapper>
      <FieldWrapper label={t("to")} className="min-w-0 sm:w-40">
        <Input
          type="date"
          value={filters.to ?? ""}
          min={filters.from || undefined}
          data-application-filter="to"
          onChange={(event) => onChange("to", event.target.value)}
        />
      </FieldWrapper>
      <Button
        type="button"
        variant="outline"
        disabled={!hasFilters(filters)}
        disabledReason={!hasFilters(filters) ? t("nothingToClear") : undefined}
        onClick={onClear}
        data-application-filters-clear=""
      >
        <FilterX />
        {t("clear")}
      </Button>
      <p className="w-full text-xs text-muted-foreground" data-application-date-basis="">
        {archive ? t("byArchiveDate") : t("byApplicationDate")}
      </p>
    </div>
  );
}
