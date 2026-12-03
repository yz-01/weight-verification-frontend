"use client";

/**
 * 中文名称 / 英文名称 of any category (JB323, 客户 12-03 事项 1: 「请检查所有模块的
 * 分类管理…确保分类名称能够随系统语言正确切换」).
 *
 * The two boxes a material has had since JB293, for every kind of category,
 * specification and sub-category, the recyclable waste categories and the
 * document categories and sub-categories. At least one is filled in; the
 * server keeps the code, the id and every record as they are and shows the
 * name for the reader's language.
 */

import { useTranslations } from "next-intl";

import { FieldWrapper } from "@/components/shared/page-primitives";
import { Input } from "@/components/ui/input";

/** 汉字, as the server's `material_names.has_han` reads them. */
const HAN = /[㐀-䶿一-鿿豈-﫿]/;

/** The parts of a row the two boxes are filled from. */
export interface TwoNamesRow {
  name?: string | null;
  name_zh?: string | null;
  name_en?: string | null;
}

/**
 * The two boxes for `row`: its stored two names, or - a row that still has
 * only its one name - that name in the box its characters say. Empty for a
 * new row.
 */
export function namesOf(row?: TwoNamesRow | null): { zh: string; en: string } {
  if (!row) return { zh: "", en: "" };
  const zh = (row.name_zh ?? "").trim();
  const en = (row.name_en ?? "").trim();
  if (zh || en) return { zh, en };
  const name = (row.name ?? "").trim();
  return HAN.test(name) ? { zh: name, en: "" } : { zh: "", en: name };
}

/** What a form sends: both names, and `name` for an older reader. */
export function namesPayload(zh: string, en: string) {
  const nameZh = zh.trim();
  const nameEn = en.trim();
  return { name: nameZh || nameEn, name_zh: nameZh, name_en: nameEn };
}

/** Whether at least one of the two names is filled in. */
export const hasAName = (zh: string, en: string) => Boolean(zh.trim() || en.trim());

export function CategoryNameFields({
  zh,
  en,
  onZhChange,
  onEnChange,
  material = false,
  className,
}: {
  zh: string;
  en: string;
  onZhChange: (value: string) => void;
  onEnChange: (value: string) => void;
  /** A material keeps JB293's words (its search by either name or code). */
  material?: boolean;
  className?: string;
}) {
  const t = useTranslations();
  const group = material ? "jb293" : "jb323";
  return (
    // Either name is enough: required as a group, said in words (JB293).
    <FieldWrapper
      label={t("jb293.anyName")}
      required="quiet"
      hint={t(`${group}.namesHint`)}
      className={className}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <FieldWrapper label={t("jb293.nameZh")}>
          <Input
            value={zh}
            maxLength={150}
            placeholder={t(`${group}.nameZhPlaceholder`)}
            onChange={(event) => onZhChange(event.target.value)}
          />
        </FieldWrapper>
        <FieldWrapper label={t("jb293.nameEn")}>
          <Input
            value={en}
            maxLength={150}
            placeholder={t(`${group}.nameEnPlaceholder`)}
            onChange={(event) => onEnChange(event.target.value)}
          />
        </FieldWrapper>
      </div>
    </FieldWrapper>
  );
}
