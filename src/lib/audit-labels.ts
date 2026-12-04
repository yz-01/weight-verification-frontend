/**
 * How an audit row names what was done and what it was done to (10-28).
 *
 * The server logs codes - `receipt_records_queried`, `archive.confirm`,
 * `SignOffAssistant` - and the words live here, in the message catalogue.
 * Until 10-28 a code without words was turned into English by replacing its
 * underscores (「Receipt records queried」「Archive.confirm」), which a Chinese
 * reader cannot use. Now:
 *
 * - `audit.operation.<code>` words an operation;
 * - a code with a dot is a PIN-signed operation (`core.step_up.ACTIONS`),
 *   worded where the PIN dialog words it, `signOff.action.<code, dots as _>`;
 * - `audit.objectType.<Model>` words what the row is about;
 * - a code with no words shows nothing extra in Chinese or Malay (the row's
 *   action badge and object still say what happened); English readers see
 *   the code made readable, as before.
 */

interface Translate {
  (key: string): string;
  has: (key: string) => boolean;
}

function readable(code: string): string {
  return code
    .replaceAll("_", " ")
    .replaceAll(".", " ")
    .toLowerCase()
    .replace(/^./, (character) => character.toUpperCase());
}

export function auditOperationLabel(operation: unknown, t: Translate, locale: string): string | null {
  if (typeof operation !== "string" || !operation.trim()) return null;
  const code = operation.trim();
  if (code.includes(".")) {
    const key = `signOff.action.${code.replaceAll(".", "_")}`;
    if (t.has(key)) return t(key);
  } else {
    const key = `audit.operation.${code}`;
    if (t.has(key)) return t(key);
  }
  return locale === "en" ? readable(code) : null;
}

export function auditObjectTypeLabel(objectType: unknown, t: Translate, locale: string): string | null {
  if (typeof objectType !== "string" || !objectType.trim()) return null;
  const key = `audit.objectType.${objectType.trim()}`;
  if (!objectType.includes(".") && t.has(key)) return t(key);
  return locale === "en" ? objectType : null;
}

/**
 * JB346c (客户 12-03 事项 24 「双向追溯」): the page an audit row's record
 * opens on, where the row names one and this portal has that page. ``null``
 * when there is no page to open (the row then stays text).
 */
const TENANT_RECORD_PAGES: Record<string, string> = {
  User: "/users",
  Role: "/roles",
  Project: "/projects",
  MaterialReceipt: "/receipts",
  ConsultantApplication: "/consultant-applications",
  WasteDispatch: "/dispatches",
  DriverTask: "/tasks",
  Settlement: "/settlements",
  WeighSession: "/weighing",
};

const PLATFORM_RECORD_PAGES: Record<string, string> = {
  Company: "/companies",
};

export function auditRecordHref(
  objectType: unknown,
  objectId: unknown,
  portal: string | undefined,
): string | null {
  if (typeof objectType !== "string" || typeof objectId !== "string" || !objectId.trim()) return null;
  const pages = portal === "MSE_ADMIN" ? PLATFORM_RECORD_PAGES : TENANT_RECORD_PAGES;
  const base = pages[objectType.trim()];
  return base ? `${base}/${encodeURIComponent(objectId.trim())}` : null;
}

/**
 * Words for one key of an audit row's 附加信息 (`context`) or 变更内容
 * (`changes`) - JB347 (Lucas 12-04 「不能有空壳功能和不能用的功能」).
 *
 * The keys are the server's field names (`module`, `project_id`,
 * `archive_rules.lock_after_archive`). Words come from what already names the
 * thing - `audit.field.<key>` (原因, 结果), the 系统设置 rows'
 * `adminSystemSettings.field.<key, dots as _>` - then `jb347.auditField`.
 * `null` when nothing names it: the dialog then shows the key as it is to MSE
 * staff and leaves the line out for everyone else.
 */
export function auditFieldLabel(key: string, t: Translate): string | null {
  const name = key.trim().replaceAll(".", "_");
  if (!name) return null;
  for (const candidate of [
    `audit.field.${name}`,
    `jb347.auditField.${name}`,
    `adminSystemSettings.field.${name}`,
  ]) {
    if (t.has(candidate)) return t(candidate);
  }
  return null;
}

/** Words for a `module` code (`CONTRACTOR_DASHBOARD` → 仪表板), or `null`. */
export function auditModuleLabel(module: unknown, t: Translate): string | null {
  if (typeof module !== "string" || !module.trim() || module.includes(".")) return null;
  const code = module.trim();
  for (const candidate of [`audit.category.${code}`, `jb347.auditModule.${code}`]) {
    if (t.has(candidate)) return t(candidate);
  }
  return null;
}

/**
 * One 附加信息 / 变更内容 value in the reader's words where it is a code the
 * product already words: the module, the operation, yes / no. Anything else
 * is the value itself. `null` when it is a code with no words - the line is
 * then shown only to MSE staff, as its key would be.
 */
export function auditValueWords(
  key: string,
  value: unknown,
  t: Translate,
  locale: string,
): string | null | undefined {
  if (key === "module") return auditModuleLabel(value, t);
  if (key === "operation") return auditOperationLabel(value, t, locale);
  if (typeof value === "boolean") {
    return t(value ? "contractorReports.value.yes" : "contractorReports.value.no");
  }
  return undefined;
}
