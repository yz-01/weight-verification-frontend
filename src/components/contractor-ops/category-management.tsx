"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  CircleHelp,
  FolderPlus,
  ChevronDown,
  ChevronUp,
  Inbox,
  ListTree,
  Loader2,
  MapPin,
  Pencil,
  Plus,
  Ruler,
  Save,
  Tag,
  Trash2,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { companyModulesOff } from "@/lib/company-modules";
import { recordKindKey } from "@/lib/record-kind";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";

import { PhotoStrip, recordKindIcon, recordPhotos } from "@/components/shared/photo-thumb";
import { StripFillsWidth } from "@/components/shared/inside-row-control";
import { ColumnSummary, PageNumbers, StageTabs } from "@/components/contractor-ops/column-records";
import { CategoryDialog, EquipmentDialog } from "@/components/contractor-ops/operations-workspaces";
import { equipmentClassTree } from "@/components/contractor-ops/equipment-classes";
import { MaterialUnitsDialog } from "@/components/contractor-ops/material-units-dialog";
import { MaterialPriceDialog, PriceLine } from "@/components/contractor-ops/material-prices";
import { RequestTypesDialog } from "@/components/material-requests/request-types-dialog";
import { ManufacturerCell } from "@/components/shared/manufacturer-picker";
import { RecordSheet } from "@/components/contractor-ops/archive-queue";
import { CompanyCategories } from "@/components/contractor-ops/company-categories";
import { WasteCategoryDialog } from "@/components/contractor-ops/waste-category-dialog";
import { MachineRecordDialog } from "@/components/contractor-ops/office-module-lists";
import { InPlaceRecord, opensInPlace } from "@/components/shared/in-place-record";
import { Shell } from "@/components/contractor-ops/package-shell";
import { useAuth } from "@/components/providers/auth-provider";
import { RecordNo } from "@/components/shared/record-no";
import { SpecFilterSelect } from "@/components/shared/spec-filter";
import {
  SupplierDateFilter,
  type SupplierDateValue,
} from "@/components/shared/supplier-date-filter";
import {
  EmptyState,
  FieldWrapper,
  ListHeader,
  QueryFailedNote,
  StatusBadge,
} from "@/components/shared/page-primitives";
import { ProjectPicker } from "@/components/site-operations/project-picker";
import { useCurrentProject, usePageProject } from "@/components/providers/current-project-provider";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { PERMIT_COLUMN_CODE } from "@/lib/hazard-columns";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { ApiError } from "@/interfaces/api";
import type {
  CategoryGroup,
  CategoryGroupModule,
  ArchiveQueueRow,
  CategoryRecordKind,
  CategoryRecordStage,
  ColumnQuantity,
  ProjectCategory,
  ProjectCategoryKind,
  SiteEquipment,
} from "@/interfaces/contractor-ops";
import type { WasteCategory } from "@/interfaces/waste-outgoing";
import {
  isCategoryModuleKey,
  registerMachineCategory,
  type CategoryModuleKey,
} from "@/lib/category-modules";
import { useDateFormat } from "@/lib/dates";
import { categoryTree } from "@/lib/category-tree";
import { useUnitName } from "@/hooks/use-material-units";
import { materialLineLabel } from "@/lib/material-totals";
import { percentText } from "@/lib/mr-tolerance";
import { recordStatusLabel } from "@/lib/record-status";
import {
  createCategoryGroup,
  deleteCategoryGroup,
  deleteProjectCategory,
  getCategoryGroups,
  updateCategoryGroup,
  getCategoryRecord,
  getCategoryRecords,
  getProjectCategories,
  getSiteEquipmentItem,
  reorderProjectCategories,
} from "@/services/contractor-ops.service";
import { deleteWasteCategory, getWasteCategories } from "@/services/waste-outgoing.service";
import { clickOpensRow } from "@/components/shared/inside-row-control";

/**
 * One screen for every module's categories, chosen from the left (D-125) -
 * and, since 2026-09-25, the only screen where they are made, changed and
 * removed (D-263, D-264).
 *
 * 客户 2026-09-11 asked for 「左侧分类导航、右侧列表」 and 「用户先选择所属模块，
 * 再看到该模块下面的栏目」. Lucas 2026-09-25 then took away the jumping:
 * 「全部栏目都可以直接在同个页面新增，不需要跳转到其他页面，就是会有弹窗表格，
 * 也不需要打开该模块，不然页面一直跳来跳去太乱了」. Four of the nine modules used
 * to send the reader to another screen to create anything, every row's Edit was
 * a link, and the material columns could not be deleted anywhere (F-465). Now
 * every module opens its own dialog here, and there is no "open the module"
 * button left to press.
 *
 * 2026-10 B1 (Q5, X5): four groups only - 材料、设备、隐患整改、环保材料出场,
 * the four the client uses. 文件分类 is managed on 文档档案 and 施工阶段 on
 * 施工进度; progress, clearance, consultant and sundry records file under no
 * category any more. The four lists come from two tables in two scopes, on
 * purpose (F-338, D-126): recyclable waste is company-wide, the project
 * columns are per project, and real records point at each. So each brings its
 * own editor - the column dialog, the waste category dialog.
 *
 * 隐患整改分类 are added, renamed, switched off and removed here like the
 * others since H18 (IB7: this note used to say read-only). Since I11 the left
 * is the project's 分类组 - one per module made by the system, and the ones
 * the project adds - each with its categories and sub-categories.
 *
 * Deleting follows the server: a category that still holds records is
 * refused with a sentence saying so, and that sentence is shown here as it is.
 */

type Scope = "project" | "company" | "platform";

/** One category, however its own table spells it. */
interface Row {
  id: string;
  name: string;
  code: string;
  isActive: boolean;
  recordCount: number;
  /**
   * Equipment's two levels (2026-10 B2, X1): 0 for a major class, 1 for a
   * sub class, listed under it. Every other module is flat (0).
   */
  depth?: number;
  /** The category a sub-category sits under (I11), for 「上移/下移」 among siblings. */
  parentId?: string | null;
  /** The source row, for the editor that module opens. */
  column?: ProjectCategory;
  waste?: WasteCategory;
}

interface Module {
  key: CategoryModuleKey;
  scope: Scope;
  /**
   * The permission that may create, edit, reorder and delete here. Each
   * table has its own, and the buttons follow it: a button the server would
   * refuse is a dead end with a label on it.
   */
  manage: string;
  /**
   * Set on the modules whose categories are `ProjectCategory` rows. They
   * share one editor, one reorder and one delete; what the kind decides is
   * which list a new column joins.
   */
  columnKind?: ProjectCategoryKind;
  /** Whether a row takes 「+ 子分类」 here (I11): a material's are its specifications. */
  subCategories: boolean;
  fetch: (project: string, group: CategoryGroup | null) => Promise<Row[]>;
  remove: (id: string) => Promise<void>;
}

const columnRows =
  (kind: ProjectCategoryKind) => async (project: string, group: CategoryGroup | null) => {
    const page = await getProjectCategories({
      project,
      kind: kind,
      page_size: 200,
      sort_by: "sort_order",
      sort_order: "asc",
      // One 分类组's categories (I11).
      ...(group ? { group: group.id } : {}),
    });
    // 分类 → 子分类 (I11, ID3; equipment's 大类 → 小类 since B2): each
    // category, then its sub-categories.
    return categoryTree(page.results).flatMap((tree) =>
      tree.entries.map(({ row, depth }) => ({
        id: row.id,
        name: row.name,
        code: row.code,
        isActive: row.is_active,
        recordCount: row.record_count,
        depth,
        parentId: row.parent,
        column: row,
      })),
    );
  };

/**
 * 施工准证申请 (H18, HD4) and 「其他材料」 (I19, ID43): renamed, never switched
 * off or removed.
 */
const isSystemColumn = (row: Row) =>
  (row.column?.kind === "EHS" && row.code === PERMIT_COLUMN_CODE) || Boolean(row.column?.is_fixed);

/**
 * Why a row's bin is dead, or null when it can be armed (I35, ID78): the
 * permit category, a fixed 「其他」, or records filed under it (it can only be
 * switched off). The server refuses the same three.
 */
const removeBlock = (row: Row): "permit" | "fixed" | "records" | null => {
  if (row.column?.kind === "EHS" && row.code === PERMIT_COLUMN_CODE) return "permit";
  if (row.column?.is_fixed || row.waste?.is_other) return "fixed";
  return row.recordCount > 0 ? "records" : null;
};

/** The project-column modules share everything except the kind. */
const columnModule = (
  key: CategoryModuleKey,
  kind: ProjectCategoryKind,
): Module => ({
  key,
  scope: "project",
  manage: "category.manage",
  columnKind: kind,
  subCategories: kind !== "MATERIAL",
  fetch: columnRows(kind),
  remove: deleteProjectCategory,
});

const MODULES: Module[] = [
  // The material columns used to live on /material-columns, which had no
  // create and no delete at all (F-465). They are an ordinary column module
  // now, with their money shown in the table and edited in the dialog.
  columnModule("material", "MATERIAL"),
  // No equipment classes since JB96 (客户 11-03 第 1 点 「取消目前的『设备大类』
  // 和『设备小类』，统一只保留『设备名称』」): machines are named from the
  // company's 「设备名称」 list on the register itself. The classes already
  // made stay in the database - old machines and reports keep them - but none
  // is offered here to be made or filed under.
  // Added, renamed, switched off and removed here since H18 (HD4, over
  // B1's read-only); the server makes the code and keeps 施工准证申请.
  columnModule("ehs", "EHS"),
  {
    key: "recycle",
    scope: "company",
    manage: "waste_outgoing.config",
    subCategories: true,
    // Every row, switched-off ones included: a category that vanished when
    // it was turned off could never be turned back on (F-465). The system
    // group is the company-wide list (ID2); a project's own group, its own.
    fetch: async (project, group) => {
      const page = await getWasteCategories({
        page_size: 200,
        ...(project ? { project } : {}),
        ...(group ? { group: group.id } : {}),
      });
      const tree = categoryTree(
        page.results.map((row) => ({ ...row, name: row.label, group: null })),
      );
      return tree.flatMap((part) =>
        part.entries.map(({ row, depth }) => ({
          id: row.id,
          // A system preset in the reader's language (2026-10-09); the editor
          // still edits `row.waste.name`, what is stored.
          name: row.label,
          code: row.code,
          isActive: row.is_active,
          recordCount: row.record_count,
          depth,
          parentId: row.parent ?? null,
          waste: page.results.find((item) => item.id === row.id),
        })),
      );
    },
    remove: deleteWasteCategory,
  },
  // Progress Claim (I10, ID6): the project's own claim categories.
  columnModule("claim", "CLAIM"),
  // No 文件分类 (managed on 文档档案) and no 施工阶段 (managed on 施工进度),
  // Q5; no progress, clearance, consultant or sundry categories, X5.
];

/** The module each 分类组 shows (I11). 申请类型 opens its own dialog (I16). */
const GROUP_MODULE: Record<Exclude<CategoryGroupModule, "REQUEST_TYPE">, CategoryModuleKey> = {
  MATERIAL: "material",
  EQUIPMENT: "equipment",
  EHS: "ehs",
  RECYCLE: "recycle",
  CLAIM: "claim",
};

const moduleOfGroup = (group: CategoryGroup | null | undefined) => {
  if (!group || group.module === "REQUEST_TYPE") return null;
  const key = GROUP_MODULE[group.module];
  return MODULES.find((entry) => entry.key === key) ?? null;
};

export function CategoryManagement() {
  const t = useTranslations("categoryManagement");
  const ops = useTranslations("contractorOps");
  const waste = useTranslations("wasteOutgoing");
  const common = useTranslations("common");
  const root = useTranslations();
  const { can, user } = useAuth();
  const qc = useQueryClient();
  const searchParams = useSearchParams();
  /*
   * `?project=…&module=…&create=1` - where the retired /material-columns and
   * /project-categories addresses, and the dashboard's "new column" shortcut,
   * land (D-263).
   */
  const requestedModule = searchParams.get("module")?.trim() ?? "";
  // 「公司通用分类」 first (JB103): the office sets the company's list up before
  // any project exists. An address that names a project or a module - the
  // old column pages, the dashboard's 「新增栏目」 - is about one project.
  const [chosenTab, setTab] = useState<"company" | "project">(
    searchParams.get("project") || searchParams.get("module") || searchParams.get("create")
      ? "project"
      : "company",
  );
  const initialModule =
    MODULES.find((module) => module.key === requestedModule) ?? MODULES[0];
  const initialProject = searchParams.get("project")?.trim() ?? "";
  // The 分类组 open on the right (I11); until one is clicked, the first
  // group of the module the address asked for.
  const [selectedGroup, setSelectedGroup] = useState<string>("");
  const [groupEditing, setGroupEditing] = useState<CategoryGroup | "new" | null>(null);
  const [helpOpen, setHelpOpen] = useState(false);
  // The top bar's 「当前项目」 when it is in force (B13); `?project=` moves it.
  const topBar = useCurrentProject();
  // 「项目已有『项目专属分类』，项目端就不需要再显示『公司通用分类』」 (JB181,
  // 客户 11-12 追加 5 第 6 点): the company's list is head office's, on
  // 「全部项目」. With one project in force, or for a project's own account,
  // the page is that project's categories only, with no tabs.
  const headOffice = can("project.view_all");
  // JB216 audit F7: an address that asks for a company list by name
  // (`?company=…`, the e-permit's 「管理施工类别」) opens it even with one
  // project in the top bar - it is the list the person came for.
  const askedCompany = Boolean(searchParams.get("company"));
  const showsCompany = headOffice && (askedCompany || !(topBar.active && topBar.projectId));
  const tab = showsCompany ? chosenTab : "project";
  const [project, setProject] = usePageProject(initialProject);
  const [editing, setEditing] = useState<Row | "new" | { parent: Row } | null>(
    searchParams.get("create") === "1" &&
      can(initialModule.manage) &&
      (initialModule.scope !== "project" || Boolean(project))
      ? "new"
      : null,
  );
  // The row whose 删除 is armed (rule 8: a switch, not a confirm dialog).
  const [armed, setArmed] = useState<string | null>(null);
  // 登记设备 (I38): the same dialog as 设备清单; a sub class row starts it in its class.
  const [registering, setRegistering] = useState<{ category: string | null } | null>(null);
  const [unitsOpen, setUnitsOpen] = useState(false);
  // 「申请类型」 (I16, ID36): the MR / Other Request types, in the same dialog
  // the MR page opens.
  const [requestTypesOpen, setRequestTypesOpen] = useState(false);
  // JB406 (客户 12-12 事项11): not with MR／其他申请 switched off for the company.
  const canRequestTypes =
    !companyModulesOff(user).has("material_requests") && (can("material_request.config") || can("category.manage"));
  /** The column whose records are open in the dialog (T-396). */
  const [viewing, setViewing] = useState<Row | null>(null);
  // 单价 (JB167): the material whose prices are open.
  const [pricing, setPricing] = useState<Row | null>(null);
  const [refusal, setRefusal] = useState<{ name: string; reason: string } | null>(
    null,
  );
  const groupsQuery = useQuery({
    queryKey: ["category-groups", project],
    queryFn: () => getCategoryGroups({ project }),
    enabled: Boolean(project),
  });
  const groups = groupsQuery.data?.results ?? [];
  const wantedModule = isCategoryModuleKey(requestedModule) ? requestedModule : MODULES[0].key;
  const group =
    groups.find((row) => row.id === selectedGroup) ??
    groups.find((row) => moduleOfGroup(row)?.key === wantedModule) ??
    groups.find((row) => moduleOfGroup(row) !== null) ??
    null;
  const active = moduleOfGroup(group) ?? MODULES.find((module) => module.key === wantedModule) ?? MODULES[0];
  // Every group is a project's (ID2) - the recyclable system group lists the
  // company-wide categories, said beside its name.
  const needsProject = true;
  const canManage = can(active.manage);
  const canManageGroups = can("category.manage") || can("waste_outgoing.config");
  const isMaterial = active.key === "material";
  // A nameless group is called by its own module - never by 「申请类型」 unless
  // it is that one: the equipment group used to borrow the word, and 图 9
  // showed two 「申请类型」 (JB102, 客户 11-05 事项 7).
  const moduleName = (module: CategoryGroupModule) =>
    module === "REQUEST_TYPE" ? t("requestTypes") : t(`module.${GROUP_MODULE[module]}`);
  const groupLabel = (row: CategoryGroup) => row.name || moduleName(row.module);
  const scope: Scope = active.key === "recycle" && (group?.is_system ?? true) ? "company" : "project";

  const rows = useQuery({
    queryKey: ["category-management", active.key, project, group?.id ?? ""],
    queryFn: () => active.fetch(project, group),
    enabled: Boolean(project) && Boolean(group),
  });
  const list = rows.data ?? [];

  /** Every list that shows these categories somewhere else, not just this one. */
  const refresh = () => {
    for (const queryKey of [
      ["category-management"],
      ["category-groups"],
      ["project-categories"],
      ["construction-phases"],
      ["documents", "categories"],
      ["waste-outgoing", "options"],
    ]) {
      void qc.invalidateQueries({ queryKey });
    }
  };
  const removal = useMutation({
    mutationFn: (row: Row) => active.remove(row.id),
    onSuccess: () => {
      setArmed(null);
      setRefusal(null);
      refresh();
    },
    // The server says which records are still filed there; that sentence is
    // the answer, so it is shown as it is and stays until the next action.
    onError: (reason, row) => {
      setArmed(null);
      setRefusal({
        name: row.name,
        reason: reason instanceof ApiError ? reason.message : t("saveFailed"),
      });
    },
  });
  const reorder = useMutation({
    mutationFn: reorderProjectCategories,
    onSuccess: refresh,
  });
  // Only within one project: across projects the row above belongs to a
  // different list, so "move up" would have nothing to swap with. Not in the
  // equipment tree (B2): the row above may be another level.
  const canReorder = Boolean(active.columnKind) && canManage && Boolean(project);
  /**
   * Swap a category with its neighbour among the rows at its level - its
   * sibling categories, or its sibling sub-categories (I11) - sending both
   * places at once.
   */
  const siblingsOf = (row: Row) =>
    list.filter((other) => (other.parentId ?? null) === (row.parentId ?? null));
  const move = (row: Row, delta: number) => {
    const siblings = siblingsOf(row);
    const index = siblings.findIndex((other) => other.id === row.id);
    const target = index + delta;
    if (index < 0 || target < 0 || target >= siblings.length) return;
    reorder.mutate([
      { id: siblings[index].id, sort_order: target },
      { id: siblings[target].id, sort_order: index },
    ]);
  };
  const groupOrder = useMutation({
    mutationFn: async (delta: number) => {
      const index = groups.findIndex((row) => row.id === group?.id);
      const other = groups[index + delta];
      if (!group || !other) return;
      await updateCategoryGroup(group.id, { sort_order: other.sort_order }, { quiet: true });
      await updateCategoryGroup(other.id, { sort_order: group.sort_order === other.sort_order ? group.sort_order + delta : group.sort_order }, { quiet: true });
    },
    onSuccess: refresh,
  });

  const chooseGroup = (row: CategoryGroup) => {
    if (row.module === "REQUEST_TYPE") {
      // 申请类型 (I16): its own dialog, shared with the MR page.
      setRequestTypesOpen(true);
      return;
    }
    setSelectedGroup(row.id);
    setEditing(null);
    setArmed(null);
    setViewing(null);
    setRefusal(null);
  };
  const saved = () => {
    setEditing(null);
    setRefusal(null);
    refresh();
  };

  const createButton = canManage && (
    <Button
      variant={active.key === "equipment" ? "outline" : undefined}
      requires={needsProject ? [[project, ops("field.project")]] : []}
      onClick={() => {
        setRefusal(null);
        setEditing("new");
      }}
    >
      <Plus />
      {t(active.key === "equipment" ? "equipment.addKind" : "create")}
    </Button>
  );
  // 设备分类 (I38, ID81): the primary button registers a machine, the old
  // "new category" becomes the secondary 「新增种类」.
  const registerButton = active.key === "equipment" && can("equipment.manage") && (
    <Button
      requires={[[project, ops("field.project")]]}
      onClick={() => setRegistering({ category: null })}
    >
      <Plus />
      {ops("equipment.createTitle")}
    </Button>
  );

  return (
    <div className="flex flex-col gap-4">
      <ListHeader title={t("title")} subtitle={t("subtitle")} />
      {/* 「分类管理分为『公司通用分类』及『项目专属分类』」 (JB103, 客户 11-05 事项 8
          第 2 点): the company's list needs no project at all (第 1 点). */}
      {showsCompany && (
      <div role="tablist" aria-label={t("tabs.label")} className="flex gap-1 overflow-x-auto border-b">
        {(["company", "project"] as const).map((key) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            onClick={() => setTab(key)}
            className={`-mb-px shrink-0 border-b-2 px-3 py-2 text-sm transition ${
              tab === key
                ? "border-primary font-semibold text-primary"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            {t(`tabs.${key}`)}
          </button>
        ))}
      </div>
      )}
      {tab === "company" ? (
        <CompanyCategories />
      ) : (
      <>
      {/* 第 4 点: 「项目负责人可以根据实际需要，为自己的项目继续增加专属分类，
          不影响其他项目」. */}
      <p className="text-sm text-muted-foreground">{t("tabs.projectIntro")}</p>
      {/* Head office on one project: where the company's list is (JB181 做法 15). */}
      {headOffice && !showsCompany && (
        <p className="text-xs text-muted-foreground">{t("tabs.companyWhere")}</p>
      )}
      {/* The project filter, and for a project-scoped module the project a new
          column is created in - so it wears the star the create button asks for. */}
      {/* With the top bar's project in force there is no second box: on one
          project it is that project; on 全部项目 a project-scoped module asks
          once, and the answer moves the top bar (B13). */}
      {(!topBar.active || (needsProject && !project)) && (
      <FieldWrapper label={ops("field.project")} required={needsProject} className="surface-panel rounded-xl px-4 py-3 sm:px-6 sm:py-4">
        <ProjectPicker
          value={project}
          onValueChange={(next) => setProject(next === "all" ? "" : next)}
          placeholder={ops("field.selectProject")}
          allowAll={!topBar.active}
          allLabel={ops("field.allProjects")}
          className="w-full sm:w-72"
          scope={topBar.active ? "page" : "filter"}
        />
      </FieldWrapper>
      )}
      <div className="grid gap-4 lg:grid-cols-[14rem_1fr]">
        {/* The left-hand module list the customer asked for. Buttons rather
            than links: the table beside it is the page. */}
        <nav aria-label={t("modules")} className="flex flex-col gap-1">
          {/* 「+ 新增分类组」 (I11): the groups are the project's, not fixed. */}
          {canManageGroups && (
            <Button
              variant="outline"
              className="justify-start"
              requires={[[project, ops("field.project")]]}
              onClick={() => setGroupEditing("new")}
            >
              <FolderPlus />
              {t("groups.create")}
            </Button>
          )}
          {!project ? (
            <p className="px-1 py-2 text-xs text-muted-foreground">{t("groups.chooseProject")}</p>
          ) : groupsQuery.isLoading ? (
            <p className="px-1 py-2 text-xs text-muted-foreground">{t("loading")}</p>
          ) : null}
          <QueryFailedNote query={groupsQuery} what={t("groups.what")} />
          {groups
            // 申请类型 opens its dialog, for whoever may keep the types (I16).
            .filter((row) => row.module !== "REQUEST_TYPE" || canRequestTypes)
            // No equipment groups since JB102: the server lists none, and an
            // older answer must not bring one back.
            .filter((row) => row.module !== "EQUIPMENT")
            .map((row) => {
            const current = row.id === group?.id;
            return (
              <button
                key={row.id}
                type="button"
                onClick={() => chooseGroup(row)}
                aria-current={current ? "true" : undefined}
                className={`flex min-h-10 items-center gap-2 rounded-lg border px-3 py-2 text-left text-sm transition-colors ${
                  current
                    ? "border-primary/40 bg-primary/12 font-semibold text-primary"
                    : "border-border bg-card text-muted-foreground hover:text-foreground"
                }`}
              >
                <ListTree className="size-4 shrink-0" />
                {/* JB202 (Lucas 11-16 「字被裁掉了」): the group's name and its
                    module wrap instead of 「Environmental material o…」. */}
                <span className="min-w-0 flex-1">
                  <span className="block break-words">{groupLabel(row)}</span>
                  {/* A group the project made says which module it belongs to. */}
                  {!row.is_system && (
                    <span className="block break-words text-xs font-normal text-muted-foreground">
                      {moduleName(row.module)}
                    </span>
                  )}
                </span>
                {!row.is_active && <StatusBadge label={t("inactive")} tone="neutral" />}
              </button>
            );
          })}
        </nav>
        {requestTypesOpen && (
          <RequestTypesDialog initialProject={project} onClose={() => setRequestTypesOpen(false)} />
        )}

        <section className="surface-panel min-w-0 rounded-xl p-4 sm:p-6">
          <header className="mb-3 flex flex-wrap items-center gap-2">
            <h2 className="panel-title">{group ? groupLabel(group) : t(`module.${active.key}`)}</h2>
            {/* Said out loud, not left to be discovered. */}
            <StatusBadge label={t(`scope.${scope}`)} tone="neutral" />
            {group && canManageGroups && (
              <>
                <Button
                  size="icon-sm"
                  variant="ghost"
                  title={t("groups.edit")}
                  onClick={() => setGroupEditing(group)}
                >
                  <Pencil />
                </Button>
                <Button
                  size="icon-sm"
                  variant="ghost"
                  title={t("groups.moveUp")}
                  disabledReason={groups[0]?.id === group.id ? common("alreadyFirst") : undefined}
                  disabled={groups[0]?.id === group.id || groupOrder.isPending}
                  onClick={() => groupOrder.mutate(-1)}
                >
                  <ChevronUp />
                </Button>
                <Button
                  size="icon-sm"
                  variant="ghost"
                  title={t("groups.moveDown")}
                  disabledReason={groups.at(-1)?.id === group.id ? common("alreadyLast") : undefined}
                  disabled={groups.at(-1)?.id === group.id || groupOrder.isPending}
                  onClick={() => groupOrder.mutate(1)}
                >
                  <ChevronDown />
                </Button>
              </>
            )}
            <div className="ml-auto flex flex-wrap items-center gap-2">
              {/* 操作说明 (I11): how groups, categories and sub-categories are made. */}
              <Button variant="ghost" size="icon-sm" title={t("help.title")} onClick={() => setHelpOpen(true)}>
                <CircleHelp />
              </Button>
              {/* 「单位管理」 (2026-10 A4): the units a material category is
                  measured in, kept here beside the categories that use them. */}
              {isMaterial && can("category.manage") && (
                <Button variant="outline" onClick={() => setUnitsOpen(true)}>
                  <Ruler />
                  {t("units.open")}
                </Button>
              )}
              {registerButton}
              {createButton}
            </div>
          </header>
          {active.key === "equipment" && (
            <p className="mb-2 rounded-lg border border-panel-border bg-muted/40 p-3 text-sm">
              {t("equipment.pageNote", {
                menu: root("nav.submodule.siteEquipment"),
                tab: root("moduleTable.equipmentView.register"),
              })}
            </p>
          )}
          {unitsOpen && <MaterialUnitsDialog onClose={() => setUnitsOpen(false)} />}
          <p className="mb-1 text-xs text-muted-foreground">
            {t(`moduleHelp.${active.key}`)}
          </p>
          {/* Where this module's records come from, and whether the phone can
              file into it (D-173). */}
          <p className="mb-3 text-xs text-muted-foreground">
            {t(`moduleSource.${active.key}`)}
          </p>
          {/* JB262 (客户 11-26 事项 3): where the statistics and the budget went. */}
          {isMaterial && <MaterialBasicsNote />}
          {refusal && (
            <p
              role="alert"
              className="mb-3 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive"
            >
              {t("removeFailed", refusal)}
            </p>
          )}

          {group && !group.is_active && (
            <p className="mb-3 rounded-lg border border-panel-border bg-muted/40 p-3 text-xs text-muted-foreground">
              {t("groups.offNote")}
            </p>
          )}
          {needsProject && !project ? (
            <p className="rounded-xl border border-dashed border-panel-border p-6 text-center text-sm text-muted-foreground">
              {t("chooseProject")}
            </p>
          ) : rows.isLoading ? (
            <p className="text-sm text-muted-foreground">{t("loading")}</p>
          ) : rows.isError ? (
            <p role="alert" className="text-sm text-destructive">
              {t("failed")}
            </p>
          ) : !list.length ? (
            <EmptyState title={t("empty")} action={canManage ? createButton : undefined} />
          ) : (
            <div className="overflow-hidden rounded-lg border">
              <Table className="min-w-[36rem]">
                <TableHeader>
                  <TableRow>
                    <TableHead>{t("column.name")}</TableHead>
                    <TableHead>{t("column.code")}</TableHead>
                    {/* 材料分类 is basic data only (JB262, 客户 11-26 事项 3): its
                        记录数量、已归档送货、花费／预算、累计数量 are on 材料进场's
                        「材料统计」 now. The other modules keep their count. */}
                    {!isMaterial && (
                      <TableHead className="text-right">
                        {t("column.records")}
                      </TableHead>
                    )}
                    <TableHead>{t("column.status")}</TableHead>
                    <TableHead>{t("column.action")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {list.map((row) => (
                    <TableRow
                      key={row.id}
                      className="cursor-pointer"
                      onClick={(event) => {
                        if (clickOpensRow(event)) setViewing(row);
                      }}
                    >
                      <TableCell className="font-medium">
                        {/* The name opens what is filed in it, on this page
                            (T-396): 「点一个栏目，同一页弹出这个栏目里的全部
                            记录」. */}
                        {/* Never squeezed to a word a line (Lucas 10-27 图2); the
                            fitted table's cells give up their own minimum. */}
                        <span className={row.depth ? "flex min-w-36 items-center gap-1 pl-5" : "flex min-w-36 items-center gap-1"}>
                          {row.depth ? <span aria-hidden className="text-muted-foreground">└</span> : null}
                          <button
                            type="button"
                            onClick={() => setViewing(row)}
                            className="text-left text-primary underline-offset-4 hover:underline"
                          >
                            {row.name}
                          </button>
                          {/* A pre-X6 preset: on old records only (2026-10-09). */}
                          {row.waste?.is_retired && (
                            <span
                              className="text-xs font-normal text-muted-foreground"
                              title={waste("category.retiredHelp")}
                            >
                              {waste("category.retired")}
                            </span>
                          )}
                          {/* 施工准证申请: the permit module's own (HD4). */}
                          {isSystemColumn(row) && (
                            <span title={t("systemHelp")}>
                              <StatusBadge label={t("system")} tone="neutral" />
                            </span>
                          )}
                          {/* 大类 / 小类 (B2), said rather than left to the indent. */}
                          {active.key === "equipment" && (
                            <span className="text-xs font-normal text-muted-foreground">
                              {t(row.depth ? "equipment.subClass" : "equipment.majorClass")}
                              {row.depth ? ` · ${t("equipment.onSite", { count: row.recordCount })}` : ""}
                            </span>
                          )}
                        </span>
                        {/* A material's specifications (I19, ID45), set in its dialog. */}
                        {isMaterial && row.column?.specs?.length ? (
                          <p className="mt-0.5 text-xs font-normal text-muted-foreground">
                            {t("material.specsLine", {
                              specs: row.column.specs
                                .filter((spec) => spec.is_active)
                                .map((spec) => spec.name)
                                .join(" · "),
                            })}
                          </p>
                        ) : null}
                        {/* 允许偏差 (JB349, 客户 12-07 事项 2): set in the material's dialog. */}
                        {isMaterial && row.column && !row.column.parent && (
                          <p className="mt-0.5 text-xs font-normal text-muted-foreground" data-slot="material-tolerance-line">
                            {root("jb349.toleranceLine", { percent: percentText(row.column.tolerance_percent) })}
                          </p>
                        )}
                        {/* 单价 (JB167): the price now, and one set for a later day. */}
                        {isMaterial && (
                          <PriceLine
                            price={row.column?.price}
                            unit={row.column?.default_unit}
                            unitLabel={row.column?.default_unit_label}
                          />
                        )}
                      </TableCell>
                      <TableCell className="font-mono text-xs text-muted-foreground">
                        {row.code}
                      </TableCell>
                      {!isMaterial && (
                        <TableCell className="text-right tabular-nums">
                          {row.recordCount}
                        </TableCell>
                      )}
                      <TableCell>
                        <StatusBadge
                          label={t(row.isActive ? "active" : "inactive")}
                          tone={row.isActive ? "positive" : "neutral"}
                        />
                      </TableCell>
                      <TableCell>
                        {/* JB215B-6 (jb202 #36): the row's buttons may wrap. In
                            English they and three columns slid off the right
                            of the table on a desktop; where they fit on one
                            line (Chinese) nothing moves. */}
                        <div className="flex flex-wrap items-center gap-1" data-slot="category-row-actions">
                        {/* For every reader, not only a manager: looking at
                            what is filed is not managing the column. */}
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => setViewing(row)}
                        >
                          {t("viewRecords")}
                        </Button>
                        {/* 单价 (JB167): for whoever may see amounts; setting
                            one is checked again in the dialog. Not on
                            「其他材料」, whose price is typed on each record. */}
                        {isMaterial && row.column?.price && !row.column.is_other && !row.column.is_fixed && (
                          <Button size="sm" variant="outline" onClick={() => setPricing(row)}>
                            <Tag />
                            {t("price.button")}
                          </Button>
                        )}
                        {/* Fixed slots, so every row's buttons stand in the same
                            columns (Lucas 10-30: 「不要歪歪的」): one add
                            button - 登记设备 on a class, + 子分类 on a group -
                            then the arrows, 编辑, and the switch with the bin. */}
                        {(active.key === "equipment" || (canManage && active.subCategories)) && (
                        <div className="flex w-28 shrink-0 items-center">
                          {/* 登记设备 needs equipment.manage, not category.manage (I38). */}
                          {active.key === "equipment" && registerMachineCategory(row) && can("equipment.manage") && (
                            <Button
                              size="sm"
                              variant="ghost"
                              disabled={!row.isActive}
                              disabledReason={row.isActive ? undefined : t("equipment.offClass")}
                              onClick={() => setRegistering({ category: registerMachineCategory(row) })}
                            >
                              <Plus />
                              {ops("equipment.createTitle")}
                            </Button>
                          )}
                          {/* 「+ 子分类」 (I11, ID3): one level down, never two. */}
                          {canManage && active.subCategories && !row.depth && (
                            <Button
                              size="sm"
                              variant="ghost"
                              title={t("subCategory.add")}
                              disabled={!row.isActive}
                              disabledReason={row.isActive ? undefined : t("subCategory.offParent")}
                              onClick={() => {
                                setRefusal(null);
                                setEditing({ parent: row });
                              }}
                            >
                              <Plus />
                              {t("subCategory.short")}
                            </Button>
                          )}
                        </div>
                        )}
                        {canManage && (
                          <div className="flex flex-wrap items-center gap-1">
                            {canReorder && (
                              <>
                                <Button
                                  size="icon-sm"
                                  variant="ghost"
                                  title={ops("categories.moveUp")}
                                  disabledReason={
                                    siblingsOf(row)[0]?.id === row.id ? common("alreadyFirst") : undefined
                                  }
                                  disabled={siblingsOf(row)[0]?.id === row.id || reorder.isPending}
                                  onClick={() => move(row, -1)}
                                >
                                  <ChevronUp />
                                </Button>
                                <Button
                                  size="icon-sm"
                                  variant="ghost"
                                  title={ops("categories.moveDown")}
                                  disabledReason={
                                    siblingsOf(row).at(-1)?.id === row.id
                                      ? common("alreadyLast")
                                      : undefined
                                  }
                                  disabled={
                                    siblingsOf(row).at(-1)?.id === row.id || reorder.isPending
                                  }
                                  onClick={() => move(row, 1)}
                                >
                                  <ChevronDown />
                                </Button>
                              </>
                            )}
                            <Button
                              size="icon-sm"
                              variant="ghost"
                              title={t("edit")}
                              onClick={() => {
                                setRefusal(null);
                                setEditing(row);
                              }}
                            >
                              <Pencil />
                            </Button>
                            <div className="flex items-center gap-1">
                            {/* Removing is armed by the row's switch, then
                                the bin acts at once (rule 8, HD4). Any category
                                with no records can go, a preset too (I35); one
                                with records, the fixed 「其他」 and 施工准证申请
                                offer no switch and the bin says why (F-129). */}
                            {removeBlock(row) ? (
                              // Holds the switch's place, so the bin stays in line.
                              <span aria-hidden className="w-11 shrink-0" />
                            ) : (
                              <Switch
                                checked={armed === row.id}
                                onCheckedChange={(next) => {
                                  setRefusal(null);
                                  setArmed(next ? row.id : null);
                                }}
                                aria-label={t("armRemove", { name: row.name })}
                                title={ops("categories.removeBody")}
                              />
                            )}
                            <Button
                              size="icon-sm"
                              variant="ghost"
                              className="text-destructive"
                              title={ops("action.remove")}
                              disabledReason={
                                removeBlock(row) === "permit"
                                  ? t("systemHelp")
                                  : removeBlock(row) === "fixed"
                                    ? t("fixedOtherHelp")
                                    : removeBlock(row) === "records"
                                      ? t("hasRecordsHelp", { count: row.recordCount })
                                      : armed !== row.id
                                        ? t("armFirst")
                                        : undefined
                              }
                              disabled={removeBlock(row) !== null || armed !== row.id || removal.isPending}
                              onClick={() => removal.mutate(row)}
                            >
                              {removal.isPending && armed === row.id ? (
                                <Loader2 className="animate-spin" />
                              ) : (
                                <Trash2 />
                              )}
                            </Button>
                            </div>
                          </div>
                        )}
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </section>
      </div>
      </>
      )}

      {registering && (
        <EquipmentDialog
          project={project}
          onClose={() => setRegistering(null)}
          onSaved={() => {
            setRegistering(null);
            refresh();
            void qc.invalidateQueries({ queryKey: ["category-records"] });
          }}
        />
      )}
      {editing && (
        <CategoryEditor
          module={active}
          project={project}
          group={group}
          row={editing === "new" || "parent" in editing ? null : editing}
          parent={editing !== "new" && "parent" in editing ? editing.parent : null}
          nextSortOrder={list.length}
          onClose={() => setEditing(null)}
          onSaved={saved}
        />
      )}
      {groupEditing && (
        <GroupDialog
          project={project}
          row={groupEditing === "new" ? null : groupEditing}
          label={groupEditing === "new" ? "" : groupLabel(groupEditing)}
          onClose={() => setGroupEditing(null)}
          onSaved={(saved) => {
            setGroupEditing(null);
            if (saved) setSelectedGroup(saved.id);
            refresh();
          }}
        />
      )}
      {helpOpen && <CategoryHelpDialog onClose={() => setHelpOpen(false)} />}
      {pricing && (
        <MaterialPriceDialog
          materialId={pricing.id}
          materialName={pricing.name}
          onClose={() => setPricing(null)}
        />
      )}
      {viewing && (
        <ColumnRecordsDialog
          moduleKey={active.key}
          column={viewing}
          onClose={() => setViewing(null)}
        />
      )}
    </div>
  );
}

/**
 * The editor this module owns, opened in place (D-264).
 *
 * One switch rather than one generic form: each table has fields the other
 * does not - a column's access and budget, a waste category's dispatch type -
 * and a form that pretended otherwise would either drop them or show fields
 * that do nothing.
 */
function CategoryEditor({
  module,
  project,
  group,
  row,
  parent,
  nextSortOrder,
  onClose,
  onSaved,
}: {
  module: Module;
  project: string;
  group: CategoryGroup | null;
  row: Row | null;
  /** 「+ 子分类」: the category the new one goes under (I11). */
  parent: Row | null;
  nextSortOrder: number;
  onClose: () => void;
  onSaved: () => void;
}) {
  if (module.columnKind) {
    return (
      <CategoryDialog
        project={row?.column?.project ?? project}
        defaultKind={module.columnKind}
        row={row?.column ?? null}
        group={group?.id ?? null}
        parent={parent?.id ?? null}
        nextSortOrder={nextSortOrder}
        onClose={onClose}
        onSaved={onSaved}
      />
    );
  }
  return (
    <WasteCategoryDialog
      category={row?.waste ?? null}
      // The system group is the company-wide list (ID2): nothing to send.
      group={group && !group.is_system ? group.id : null}
      parent={parent?.waste ?? null}
      onClose={onClose}
      onSaved={onSaved}
    />
  );
}

/**
 * Add or change one 分类组 (I11). New: a name and its business module, which
 * never changes afterwards. Existing: rename; a group the project made can be
 * switched off, or removed while it holds nothing (armed by its switch).
 */
function GroupDialog({
  project,
  row,
  label,
  onClose,
  onSaved,
}: {
  project: string;
  row: CategoryGroup | null;
  label: string;
  onClose: () => void;
  onSaved: (saved: CategoryGroup | null) => void;
}) {
  const t = useTranslations("categoryManagement");
  const ops = useTranslations("contractorOps");
  const { can } = useAuth();
  const [name, setName] = useState(row?.name ?? "");
  const [chosenModule, setChosenModule] = useState<CategoryGroupModule | "">(row?.module ?? "");
  const [isActive, setIsActive] = useState(row?.is_active ?? true);
  const [armed, setArmed] = useState(false);
  const [error, setError] = useState("");
  // ID4: material, EHS and claims by category.manage; the recyclable module
  // by waste_outgoing.config. No equipment since JB96 (客户 11-03 第 1 点): a
  // group already made keeps its module when renamed.
  const modules: CategoryGroupModule[] = [
    ...(can("category.manage") ? (["MATERIAL", "EHS", "CLAIM"] as const) : []),
    ...(can("waste_outgoing.config") ? (["RECYCLE"] as const) : []),
  ];
  const fail = (reason: unknown) =>
    setError(reason instanceof ApiError ? reason.message : t("saveFailed"));
  const save = useMutation({
    mutationFn: () =>
      row
        ? updateCategoryGroup(row.id, {
            name: name.trim(),
            ...(row.is_system ? {} : { is_active: isActive }),
          })
        : createCategoryGroup({ project, name: name.trim(), module: chosenModule as CategoryGroupModule }),
    onSuccess: (saved) => onSaved(saved),
    onError: fail,
  });
  const removal = useMutation({
    mutationFn: () => deleteCategoryGroup(row!.id),
    onSuccess: () => onSaved(null),
    onError: fail,
  });
  const moduleName = (value: CategoryGroupModule) =>
    value === "REQUEST_TYPE"
      ? t("requestTypes")
      : t(`module.${GROUP_MODULE[value]}`);
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{row ? t("groups.editTitle", { name: label }) : t("groups.create")}</DialogTitle>
          <DialogDescription>{t(row?.is_system ? "groups.systemHelp" : "groups.help")}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4">
          <FieldWrapper
            label={t("groups.name")}
            required={!row?.is_system}
            hint={row?.is_system ? t("groups.systemNameHint") : undefined}
          >
            <Input
              value={name}
              placeholder={row?.is_system ? label : t("groups.namePlaceholder")}
              onChange={(event) => setName(event.target.value)}
            />
          </FieldWrapper>
          <FieldWrapper
            label={t("groups.module")}
            required={!row}
            hint={row ? t("groups.moduleFixed") : t("groups.moduleHint")}
          >
            <Select
              value={chosenModule || undefined}
              onValueChange={(value) => setChosenModule(value as CategoryGroupModule)}
              disabled={Boolean(row)}
            >
              <SelectTrigger className="w-full" aria-label={t("groups.module")}>
                <SelectValue placeholder={t("groups.chooseModule")} />
              </SelectTrigger>
              <SelectContent>
                {(row ? [row.module] : modules).map((value) => (
                  <SelectItem key={value} value={value}>
                    {moduleName(value)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FieldWrapper>
          {row && !row.is_system && (
            <label className="flex min-h-10 items-center justify-between gap-3 rounded-lg border px-3 py-2 text-sm">
              <span>
                {t("groups.active")}
                <span className="block text-xs text-muted-foreground">{t("groups.activeHint")}</span>
              </span>
              <Switch checked={isActive} onCheckedChange={setIsActive} aria-label={t("groups.active")} />
            </label>
          )}
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
        </div>
        <DialogFooter className="gap-2 sm:justify-between">
          {row && !row.is_system ? (
            <div className="flex items-center gap-2">
              <Switch
                checked={armed}
                onCheckedChange={setArmed}
                aria-label={t("groups.armRemove", { name: label })}
              />
              <Button
                variant="ghost"
                className="text-destructive"
                disabled={!armed || removal.isPending}
                disabledReason={armed ? undefined : t("armFirst")}
                onClick={() => removal.mutate()}
              >
                <Trash2 />
                {t("groups.remove")}
              </Button>
            </div>
          ) : (
            <span />
          )}
          <div className="flex gap-2">
            <Button variant="outline" onClick={onClose}>
              {ops("action.cancel")}
            </Button>
            <Button
              requires={[
                ...(row?.is_system ? [] : ([[name.trim(), t("groups.name")]] as [string, string][])),
                ...(row ? [] : ([[chosenModule, t("groups.module")]] as [string, string][])),
              ]}
              disabled={save.isPending}
              onClick={() => save.mutate()}
            >
              {save.isPending ? <Loader2 className="animate-spin" /> : <Save />}
              {ops("action.save")}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * 操作说明 (I11-12): 「请……告诉我们实际操作方式」 - the steps, on the screen
 * they are done on.
 */
function CategoryHelpDialog({ onClose }: { onClose: () => void }) {
  const t = useTranslations("categoryManagement");
  const steps = ["group", "category", "sub", "off", "where", "other"] as const;
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t("help.title")}</DialogTitle>
          <DialogDescription>{t("help.intro")}</DialogDescription>
        </DialogHeader>
        <ol className="grid list-decimal gap-3 pl-5 text-sm">
          {steps.map((step) => (
            <li key={step}>
              <p className="font-medium">{t(`help.${step}.title`)}</p>
              <p className="text-muted-foreground">{t(`help.${step}.body`)}</p>
            </li>
          ))}
        </ol>
      </DialogContent>
    </Dialog>
  );
}

const RECORDS_PAGE_SIZE = 20;

/**
 * Everything filed in one column, in a dialog on this page (T-396, D-276).
 *
 * Lucas: 「栏目管理里点一个栏目，同一页弹出这个栏目里的全部记录，点一笔就在弹窗
 * 里看详情，不跳页」. One list for all twelve modules, from the one endpoint that
 * knows where each module's records live; a click opens the archive queue's
 * own detail sheet on top (「与总栏目同一个详情」), fed from this list's door
 * because a column holds unfinished records the queue's door will not open.
 */
/**
 * Received quantities, one line per unit (D-281, F-481).
 *
 * The column used to show tonnes only, so a category of concrete - measured in
 * cubic metres - read 0.000 with four deliveries in it.
 */
export function QuantityCell({
  quantities,
  inline = false,
}: {
  quantities: readonly ColumnQuantity[];
  inline?: boolean;
}) {
  const t = useTranslations("categoryManagement");
  // 「另有 x 吨待验收」 - P3's words on 申请累计 (JB346 Q1).
  const tPending = useTranslations("jb337.totals");
  // Built-in codes translated, a unit the company added by its own label (A4).
  const unitName = useUnitName();
  if (quantities.length === 0) {
    return <span className="text-muted-foreground">0</span>;
  }
  return (
    <span className={inline ? "inline" : "block space-y-0.5"}>
      {/* One line per material, specification and unit (J7-4, J7-6, JB232):
          never 「件」 and 「吨」 in one figure, never two specifications or two
          materials added up. */}
      {quantities.map((quantity) => {
        const label = materialLineLabel({
          material_name: quantity.material_name ?? "",
          material_specification: quantity.material_specification,
        });
        return (
        <span
          key={`${quantity.material_name ?? ""}|${quantity.material_specification ?? ""}|${quantity.unit}`}
          className={inline ? "inline" : "block"}
        >
          {/* Inline, the line beside it already names the material. */}
          {label && !inline ? (
            <span className="text-muted-foreground">{label}: </span>
          ) : null}
          {quantity.received} {unitName(quantity.unit)}
          {/* In the column, 退场 on a line of its own: beside the figure it
              made one line twice as wide (Lucas 10-27 图2). */}
          {Number(quantity.returned) > 0 && (
            <span className={inline ? "text-xs text-muted-foreground" : "block text-xs text-muted-foreground"}>
              {inline ? " · " : null}
              {t("quantityReturned", {
                quantity: `${quantity.returned} ${unitName(quantity.unit)}`,
              })}
            </span>
          )}
          {/* JB346 Q1 (Lucas 12-04 「也只算已验收」): 待验收 apart, not in the figure. */}
          {Number(quantity.pending ?? 0) > 0 && (
            <span
              data-slot="quantity-pending"
              className={inline ? "text-xs text-muted-foreground" : "block text-xs text-muted-foreground"}
            >
              {inline ? " · " : null}
              {tPending("pending", { quantity: quantity.pending ?? "", unit: unitName(quantity.unit) })}
            </span>
          )}
        </span>
        );
      })}
    </span>
  );
}

/**
 * The modules whose records can come from a supplier (2026-10 B16): a
 * delivery, a delivery note, a return, a machine and its movements. The
 * others - a hazard, a recyclable load - are offered dates only.
 */
const SUPPLIER_MODULES: ReadonlySet<CategoryModuleKey> = new Set<CategoryModuleKey>([
  "material",
  "equipment",
]);

/**
 * What the records window needs of a category: its id, its name, and - for a
 * material - the row with its specifications (the 规格 filter). 材料进场's
 * 「按材料查询」 (JB260) opens the same window from a category it fetched itself.
 */
export type RecordsColumn = Pick<Row, "id" | "name" | "column">;

export function ColumnRecordsDialog({
  moduleKey,
  column,
  onClose,
}: {
  moduleKey: CategoryModuleKey;
  column: RecordsColumn;
  onClose: () => void;
}) {
  const t = useTranslations("categoryManagement");
  const queue = useTranslations("archiveQueue");
  const root = useTranslations();
  const formatter = useDateFormat();
  const qc = useQueryClient();
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<ArchiveQueueRow<CategoryRecordKind> | null>(
    null,
  );
  // An equipment class lists machine profiles (2026-10 B2). One opens its
  // original record - the register's own window - on this page (Lucas 10-30:
  // 「打开每个事项的原记录，可是不要跳转页面」); 编辑 there opens its profile,
  // for whoever may edit machines.
  const [machine, setMachine] = useState<SiteEquipment | null>(null);
  const [editingMachine, setEditingMachine] = useState<SiteEquipment | null>(null);
  const [machineError, setMachineError] = useState("");
  const isEquipment = moduleKey === "equipment";
  // Every other record opens its module's own window - 验收, 确认归档, 更正,
  // 沟通 - on this page (Lucas 10-30: 「我的原记录是指可以归档验收那些」);
  // a kind with no such window yet, the record sheet.
  const [inPlace, setInPlace] = useState<{ kind: string; id: string } | null>(null);
  const openRow = (row: ArchiveQueueRow<CategoryRecordKind>) => {
    if (opensInPlace(row.kind)) {
      setInPlace({ kind: row.kind, id: row.id });
      return;
    }
    if (!isEquipment || row.kind !== "SITE_EQUIPMENT") {
      setOpen(row);
      return;
    }
    setMachineError("");
    getSiteEquipmentItem(row.id).then(setMachine, () => setMachineError(queue("failed")));
  };
  const machineChanged = () => {
    void qc.invalidateQueries({ queryKey: ["category-records"] });
    void qc.invalidateQueries({ queryKey: ["category-management"] });
  };
  // Supplier, dates and a search box (2026-10 B3, B16): 「点『钢筋』→ 选供应商
  // + 日期 → 只剩对应记录」. Any change goes back to the first page.
  const [filters, setFilters] = useState<SupplierDateValue>({});
  // 只选材料 → 全部规格各自累计；再选规格 → 只看这个规格 (J7-4, J7-5, Q7-3).
  const [spec, setSpec] = useState<string | undefined>(undefined);
  // 图 6's tabs (J34-6): 全部 / 待处理 / 已完成 / 已退回.
  const [stage, setStage] = useState<CategoryRecordStage | undefined>(undefined);
  const [typed, setTyped] = useState("");
  const [search, setSearch] = useState("");
  useEffect(() => {
    // One request when the typing stops, not one per key.
    const timer = setTimeout(() => {
      setSearch(typed.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [typed]);

  const records = useQuery({
    queryKey: ["category-records", moduleKey, column.id, page, filters, search, spec, stage],
    queryFn: () =>
      getCategoryRecords({
        module: moduleKey,
        category: column.id,
        page,
        page_size: RECORDS_PAGE_SIZE,
        ...filters,
        search: search || undefined,
        spec_category: spec,
        stage,
      }),
  });
  // Whether the records of this module come from a supplier at all: the
  // server says once it has answered; until then, the modules that do.
  const supplierFilter =
    records.data?.supplier_filter ?? SUPPLIER_MODULES.has(moduleKey);
  // By whose make too (2026-10 D1): material only.
  const manufacturerFilter = records.data?.manufacturer_filter ?? moduleKey === "material";
  const filtered = Boolean(
    filters.supplier || filters.manufacturer || filters.date_from || filters.date_to || search || spec || stage,
  );
  const rows = records.data?.results ?? [];
  const total = records.data?.count ?? 0;
  const groups = records.data?.groups ?? [];
  const hasQuantity = rows.some((row) => row.quantity);
  const unitName = useUnitName();

  return (
    <>
      <Shell wide title={t("records.title", { name: column.name })} onClose={onClose}>
        <div className="flex-1 space-y-3 overflow-y-auto p-4">
          {/* 图 6: the figures, then the tabs, then the filters (J34-6). */}
          <ColumnSummary moduleKey={moduleKey} column={column.id} />
          {records.data?.tabs ? (
            <StageTabs
              moduleKey={moduleKey}
              tabs={records.data.tabs}
              value={stage}
              onChange={(next) => {
                setStage(next);
                setPage(1);
              }}
            />
          ) : null}
          <p className="text-xs text-muted-foreground">{t("records.help")}</p>
          <div className="flex flex-wrap items-center gap-2">
            <Input
              type="search"
              value={typed}
              onChange={(event) => setTyped(event.target.value)}
              placeholder={t("records.search")}
              aria-label={t("records.search")}
              className="w-full sm:w-50"
            />
            <SupplierDateFilter
              value={filters}
              showSupplier={supplierFilter}
              showManufacturer={manufacturerFilter}
              onChange={(next) => {
                setFilters((current) => ({ ...current, ...next }));
                setPage(1);
              }}
            />
            {moduleKey === "material" && (column.column?.specs ?? []).length > 0 && (
              <SpecFilterSelect
                material={column.column}
                value={spec}
                onChange={(next) => {
                  setSpec(next);
                  setPage(1);
                }}
              />
            )}
          </div>
          {records.isLoading ? (
            <p className="text-sm text-muted-foreground">{queue("loading")}</p>
          ) : records.isError ? (
            <p role="alert" className="text-sm text-destructive">
              {queue("failed")}
            </p>
          ) : rows.length === 0 ? (
            <EmptyState
              icon={Inbox}
              title={filtered ? t("records.emptyFiltered") : t("records.empty")}
            />
          ) : (
            <>
              {/* Each material on its own line with its own total (D-281):
                  「之前的混凝土和今天的混凝土混在一起了，不会分开」. */}
              {groups.length > 0 && (
                <div className="rounded-lg border">
                  <p className="border-b bg-muted/30 px-3 py-2 text-xs font-semibold">
                    {t("records.byMaterial")}
                  </p>
                  <ul className="divide-y">
                    {groups.map((group) => (
                      <li
                        key={`${group.material_name}|${group.material_specification}|${group.unit}`}
                        className="flex items-center justify-between gap-3 px-3 py-2 text-sm"
                      >
                        <span className="min-w-0 truncate">
                          {group.material_name}
                          {group.material_specification
                            ? ` · ${group.material_specification}`
                            : ""}
                        </span>
                        <span className="shrink-0 text-right text-xs tabular-nums text-muted-foreground">
                          {t("records.groupCount", { count: group.deliveries })}
                          {" · "}
                          <QuantityCell quantities={[group]} inline />
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {/* 图 6 (J34-6, J34-7): the photographs on the left, by the
                  menu; the record in two lines, then supplier and plate,
                  time, quantity, location, state and 查看. A phone reads
                  each record as a card, its photographs underneath. */}
              <div className="hidden overflow-x-auto rounded-lg border sm:block">
                <Table className="min-w-[60rem]">
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-12">{t("records.table.index")}</TableHead>
                      <TableHead>{t("records.table.photos")}</TableHead>
                      <TableHead>{t("records.table.record")}</TableHead>
                      {supplierFilter && <TableHead>{t("records.table.supplier")}</TableHead>}
                      <TableHead>{t("records.table.time")}</TableHead>
                      {hasQuantity && <TableHead className="text-right">{t("records.table.quantity")}</TableHead>}
                      <TableHead>{t("records.table.location")}</TableHead>
                      <TableHead>{t("records.table.status")}</TableHead>
                      <TableHead className="text-right">{t("records.table.actions")}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {rows.map((row, index) => (
                      <TableRow
                        key={`${row.kind}:${row.id}`}
                        data-column-record={row.reference}
                        className="cursor-pointer"
                        onClick={(event) => {
                          if (clickOpensRow(event)) openRow(row);
                        }}
                      >
                        <TableCell className="tabular-nums text-muted-foreground">
                          {(page - 1) * RECORDS_PAGE_SIZE + index + 1}
                        </TableCell>
                        <TableCell>
                          <ColumnRecordPhotos row={row} />
                        </TableCell>
                        <TableCell className="max-w-72">
                          <ColumnRecordInfo row={row} isEquipment={isEquipment} />
                        </TableCell>
                        {supplierFilter && (
                          <TableCell className="max-w-48">
                            <span className="block truncate">{row.supplier_name || "—"}</span>
                            {row.vehicle_plate ? (
                              <span className="mt-1 inline-block rounded bg-muted px-1.5 py-0.5 text-xs">
                                {row.vehicle_plate}
                              </span>
                            ) : null}
                          </TableCell>
                        )}
                        <TableCell className="whitespace-nowrap text-xs">
                          {formatter.dateTime(row.submitted_at)}
                        </TableCell>
                        {hasQuantity && (
                          <TableCell className="whitespace-nowrap text-right font-medium tabular-nums">
                            {row.quantity ? `${row.quantity} ${unitName(row.unit ?? "")}` : "—"}
                            {/* A DO of several materials (J35): this column's line, and how many. */}
                            {(row.line_count ?? 1) > 1 && (
                              <span className="block text-2xs font-normal text-muted-foreground">
                                {root("materialLines.count", { count: row.line_count ?? 1 })}
                              </span>
                            )}
                          </TableCell>
                        )}
                        <TableCell>
                          <GpsMark has={Boolean(row.has_gps)} />
                        </TableCell>
                        <TableCell>
                          <ColumnRecordState row={row} />
                        </TableCell>
                        <TableCell className="text-right">
                          <Button size="sm" variant="ghost" onClick={() => openRow(row)}>
                            {t("records.table.view")}
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              <ul className="space-y-2 sm:hidden">
                {rows.map((row) => (
                  <li key={`${row.kind}:${row.id}`} className="space-y-2 rounded-lg border p-3">
                    <div className="flex items-start justify-between gap-2">
                      <ColumnRecordInfo row={row} isEquipment={isEquipment} />
                      <ColumnRecordState row={row} />
                    </div>
                    <p className="truncate text-xs text-muted-foreground">
                      {[
                        row.supplier_name,
                        row.vehicle_plate,
                        row.quantity ? `${row.quantity} ${unitName(row.unit ?? "")}` : "",
                        formatter.dateTime(row.submitted_at),
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                    <StripFillsWidth.Provider value>
                      <ColumnRecordPhotos row={row} />
                    </StripFillsWidth.Provider>
                    <Button size="sm" variant="outline" className="w-full" onClick={() => openRow(row)}>
                      {t("records.table.view")}
                    </Button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
        {total > 0 && (
          <PageNumbers page={page} pageSize={RECORDS_PAGE_SIZE} total={total} onPage={setPage} />
        )}
      </Shell>
      {machineError && (
        <p role="alert" className="text-sm text-destructive">
          {machineError}
        </p>
      )}
      {machine && !editingMachine && (
        <MachineRecordDialog
          machine={machine}
          onClose={() => setMachine(null)}
          onEdit={setEditingMachine}
          onChanged={(fresh) => {
            setMachine(fresh);
            machineChanged();
          }}
        />
      )}
      {editingMachine && (
        <EquipmentDialog
          project={editingMachine.project}
          equipment={editingMachine}
          onClose={() => setEditingMachine(null)}
          onSaved={() => {
            setEditingMachine(null);
            machineChanged();
            // Back to its record, as it now reads.
            getSiteEquipmentItem(editingMachine.id).then(setMachine, () => setMachine(null));
          }}
        />
      )}
      {inPlace && (
        <InPlaceRecord
          kind={inPlace.kind}
          id={inPlace.id}
          onClose={() => {
            setInPlace(null);
            void qc.invalidateQueries({ queryKey: ["category-records"] });
          }}
        />
      )}
      {open && (
        <RecordSheet
          row={open}
          fetchRecord={getCategoryRecord}
          // 分类里不做验收 (2026-10 B4): read here, decided in the module.
          onClose={() => {
            setOpen(null);
            void qc.invalidateQueries({ queryKey: ["category-records"] });
          }}
        />
      )}
    </>
  );
}

type ColumnRow = ArchiveQueueRow<CategoryRecordKind>;

/** A row's photographs as the strip (J34-2), each opening the viewer. */
function ColumnRecordPhotos({ row }: { row: ColumnRow }) {
  return (
    <PhotoStrip
      thumbs={row.photo_thumbs}
      coverUrl={row.cover_photo_url}
      count={row.photo_count}
      icon={recordKindIcon(row.kind)}
      reference={row.reference}
      photos={recordPhotos(row.kind, row.id, row.reference)}
    />
  );
}

/** The record in two lines (图 6): its number, then what it is; the note and receiver small. */
function ColumnRecordInfo({ row, isEquipment }: { row: ColumnRow; isEquipment: boolean }) {
  const t = useTranslations("categoryManagement");
  const queue = useTranslations("archiveQueue");
  const what = [
    row.delivery_note_no ? `${t("records.deliveryNoteNo")} ${row.delivery_note_no}` : "",
    row.detail,
    row.specification,
  ].filter(Boolean);
  return (
    <span className="block min-w-0 space-y-0.5">
      {/* The short number big, the project small (D4). */}
      <RecordNo value={row.reference} projectCode={row.project_code} />
      <span className="block truncate text-xs text-muted-foreground">
        {what.length > 0 ? what.join(" · ") : queue(`kind.${recordKindKey(row)}` as never)}
      </span>
      {row.note ? (
        <span className="block truncate text-xs text-muted-foreground">
          {t("records.table.note", { note: row.note })}
        </span>
      ) : null}
      {row.received_by ? (
        <span className="inline-block rounded bg-primary/10 px-1.5 py-0.5 text-2xs text-primary">
          {t("records.table.receivedBy", { name: row.received_by })}
        </span>
      ) : null}
      {/* A machine's plate and paperwork dates (B2). */}
      {isEquipment && row.kind === "SITE_EQUIPMENT" && (
        <MachineProfileLine row={row as EquipmentProfileRow} />
      )}
      {/* Whose make (D1), orange when not designated. */}
      {row.manufacturer_name && (
        <span className="block text-xs">
          <ManufacturerCell name={row.manufacturer_name} offList={row.manufacturer_off_list} />
        </span>
      )}
    </span>
  );
}

/** The record's state, and who archived it and when (T-391). */
function ColumnRecordState({ row }: { row: ColumnRow }) {
  const queue = useTranslations("archiveQueue");
  const root = useTranslations();
  const formatter = useDateFormat();
  return (
    <span className="flex shrink-0 flex-col items-start gap-1 text-xs">
      <StatusBadge label={recordStatusLabel(root, row)} tone="neutral" />
      {!row.archivable ? (
        <span className="text-muted-foreground">{queue("closure.notApplicable")}</span>
      ) : row.archived ? (
        <span>
          <span className="font-medium text-success">{queue("closure.closed")}</span>
          <span className="block text-muted-foreground">
            {row.archived.by}
            {row.archived.at ? ` · ${formatter.dateTime(row.archived.at)}` : ""}
          </span>
        </span>
      ) : (
        <span className="text-warning">{queue("closure.open")}</span>
      )}
    </span>
  );
}

/** Whether the record carries GPS; the coordinates are in the record and the viewer. */
function GpsMark({ has }: { has: boolean }) {
  const t = useTranslations("categoryManagement.records.table");
  return has ? (
    <span className="inline-flex items-center gap-1 text-xs text-success">
      <MapPin className="size-3.5" aria-hidden />
      {t("gps")}
    </span>
  ) : (
    <span className="text-xs text-muted-foreground">{t("noGps")}</span>
  );
}

/** A machine row of the equipment records list (2026-10 B2). */
type EquipmentProfileRow = ArchiveQueueRow<CategoryRecordKind> & {
  registration_no?: string;
  needs_profile?: boolean;
  expiry?: Partial<Record<string, string>>;
};

const EXPIRY_LABELS: Record<string, string> = {
  road_tax_expires_on: "field.roadTaxExpiresOn",
  certificate_expires_on: "field.certificateExpiresOn",
  insurance_expires_on: "field.insuranceExpiresOn",
  pma_expires_on: "field.pmaExpiresOn",
  permit_expires_on: "field.permitExpiresOn",
};

/** The plate and each expiry date the profile has, on one line. */
function MachineProfileLine({ row }: { row: EquipmentProfileRow }) {
  const ops = useTranslations("contractorOps");
  const formatter = useDateFormat();
  const dates = Object.entries(row.expiry ?? {}).filter(([field, value]) => value && EXPIRY_LABELS[field]);
  return (
    <span className="block text-xs">
      <span className="font-medium">
        {ops("field.plateNo")} {row.registration_no || "—"}
      </span>
      {dates.map(([field, value]) => (
        <span key={field} className="text-muted-foreground">
          {" · "}
          {ops(EXPIRY_LABELS[field])} {formatter.date(value as string)}
        </span>
      ))}
      {row.needs_profile && <span className="text-warning">{" · "}{ops("equipment.needsProfile")}</span>}
    </span>
  );
}

/**
 * Money spent against the budget, with a bar.
 *
 * Over budget is its own state, not "100% and a bit": the bar stops at full
 * so the number, not the bar, says how far past it went.
 */
/**
 * 「23600.00」 → 「23,600.00」: the same grouping the 材料成本报表 prints, so the
 * two figures read alike side by side (browser check 11-11, JB167 第 6 点).
 */
export function groupMoney(value: string | number | null | undefined): string {
  const text = String(value ?? "");
  const match = /^(-?)(\d+)(\.\d+)?$/.exec(text);
  if (!match) return text;
  return `${match[1]}${match[2].replace(/\B(?=(\d{3})+(?!\d))/g, ",")}${match[3] ?? ""}`;
}

export function SpendCell({ column }: { column: ProjectCategory }) {
  const t = useTranslations("categoryManagement");
  const unitName = useUnitName();
  const percent = column.budget_used_percent;
  // Quantity mode (2026-10 A6): the total is the quantity in the category's
  // unit, and the loads in another unit are what it could not count.
  const quantityMode = column.budget_mode === "QUANTITY";
  const uncounted = quantityMode
    ? (column.quantity_uncounted_deliveries ?? 0)
    : (column.spend_uncounted_deliveries ?? 0);
  const hasBudget = quantityMode ? Boolean(column.budget_quantity) : Boolean(column.budget_amount);
  const barWidth = percent === null ? 0 : Math.min(percent, 100);
  const barTone =
    percent === null
      ? "bg-muted-foreground/30"
      : percent >= 100
        ? "bg-destructive"
        : percent >= 80
          ? "bg-warning"
          : "bg-primary";
  return (
    <div className="min-w-40 space-y-1">
      {column.tracks_spend && hasBudget ? (
        <>
          <p
            className={`text-xs tabular-nums ${
              percent !== null && percent >= 100 ? "font-semibold text-destructive" : ""
            }`}
          >
            {quantityMode
              ? t("budget.quantityUsed", {
                  used: column.quantity_used ?? "0",
                  budget: column.budget_quantity ?? "",
                  unit: unitName(column.default_unit, column.default_unit_label),
                })
              : `RM ${groupMoney(column.spend_amount)} / RM ${groupMoney(column.budget_amount)}`}
            {percent !== null && ` (${percent}%)`}
          </p>
          <div className="h-1.5 overflow-hidden rounded-full bg-muted">
            <div
              className={`h-full rounded-full ${barTone}`}
              style={{ width: `${barWidth}%` }}
            />
          </div>
        </>
      ) : (
        <>
          {/* 实际花费 without a budget too (JB167): the cost report's figure. */}
          {!quantityMode && column.spend_amount != null && (
            <p className="text-xs tabular-nums">{t("budget.spentOnly", { spent: groupMoney(column.spend_amount) })}</p>
          )}
          <p className="text-xs text-muted-foreground">{t("budget.none")}</p>
        </>
      )}
      {uncounted > 0 && (
        // Said out loud: a total that quietly skipped these reads as under
        // budget exactly when prices were missing (JB167: no unit price).
        <p className="flex items-start gap-1 text-xs text-warning">
          <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
          {t("budget.uncounted", { count: uncounted })}
        </p>
      )}
    </div>
  );
}

/**
 * 「材料分类负责基础设置，材料进场负责记录、查询及统计，材料目标负责数量与预算控制」
 * (JB262, 客户 11-26 事项 3): one line on 材料分类 saying where each went. Words,
 * not links: this page sends nobody to another page (D-264).
 */
function MaterialBasicsNote() {
  const t = useTranslations("jb262");
  return (
    <p
      className="mb-3 rounded-lg border border-panel-border bg-muted/40 px-3 py-2 text-xs"
      data-slot="material-basics-note"
    >
      {t("categoryNote")}
    </p>
  );
}
