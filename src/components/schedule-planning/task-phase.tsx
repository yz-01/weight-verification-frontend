"use client";

/**
 * A schedule task's 施工分类 (JB412, 客户 12-14 事项 1).
 *
 * 项目进度摘要 draws one curve per 施工分类 (「根据施工分类自动生成各组进度曲线图」),
 * so each task says which one it is under: chosen on the task, or its
 * parent's, or the one its linked site records share - else 「未归类」. The
 * 施工分类 is a label, not a planned figure: a confirmed version takes it
 * too, through 【施工分类】 in the row (only it changes).
 */

import { useMutation, useQuery } from "@tanstack/react-query";
import { Save } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { FieldWrapper, QueryFailedNote } from "@/components/shared/page-primitives";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { ScheduleTask } from "@/interfaces/schedule-planning";
import { getConstructionPhases } from "@/services/contractor-ops.service";
import { setScheduleTaskPhase } from "@/services/schedule-planning.service";

const NONE = "none";

/** The project's 施工分类, as the other 施工分类 pickers read them. */
export function usePhaseOptions(project: string | null | undefined) {
  return useQuery({
    queryKey: ["construction-phases", project],
    queryFn: () => getConstructionPhases({ project: project || undefined, page_size: 200 }),
    enabled: Boolean(project),
  });
}

export function PhaseSelect({
  project,
  value,
  onChange,
}: {
  project: string;
  value: string | null | undefined;
  onChange: (value: string | null) => void;
}) {
  const t = useTranslations("jb412");
  const phases = usePhaseOptions(project);
  // JB429 (客户 12-17 事项 2 「雨天记录不得参与…Package进度」): rain is no Package;
  // a task that has it already keeps showing it.
  const rows = (phases.data?.results ?? []).filter((phase) => !phase.is_rain || phase.id === value);
  return (
    <>
    <QueryFailedNote query={phases} what={t("field")} />
    <Select value={value || NONE} onValueChange={(next) => onChange(next === NONE ? null : next)}>
      <SelectTrigger className="w-full" data-slot="task-phase-select">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={NONE}>{t("noPhase")}</SelectItem>
        {rows.map((phase) => (
          <SelectItem key={phase.id} value={phase.id}>
            {phase.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
    </>
  );
}

/** 「施工分类：结构工程（跟上一层）」 under the task's name. */
export function TaskPhaseLine({ task }: { task: ScheduleTask }) {
  const t = useTranslations("jb412");
  // An older backend sends neither field: say nothing.
  if (task.grouped_phase === undefined) return null;
  const grouped = task.grouped_phase;
  const text = grouped
    ? grouped.source === "OWN"
      ? t("lineOwn", { name: grouped.name })
      : grouped.source === "PARENT"
        ? t("lineParent", { name: grouped.name })
        : t("lineRecords", { name: grouped.name })
    : t("lineNone");
  return (
    <p className="max-w-72 truncate text-xs text-muted-foreground" title={text} data-slot="task-phase-line">
      {text}
    </p>
  );
}

/** 【施工分类】 on a confirmed version's task: only the 施工分类 changes. */
export function TaskPhaseDialog({
  task,
  onClose,
  onSaved,
}: {
  task: ScheduleTask;
  onClose: () => void;
  onSaved: () => void;
}) {
  const t = useTranslations("jb412");
  const common = useTranslations("schedulePlanning");
  const [phase, setPhase] = useState<string | null>(task.phase ?? null);
  const save = useMutation({ mutationFn: () => setScheduleTaskPhase(task.id, phase), onSuccess: onSaved });
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t("dialogTitle")}</DialogTitle>
          <DialogDescription>
            {task.wbs_code} - {task.name}. {t("dialogHelp")}
          </DialogDescription>
        </DialogHeader>
        <FieldWrapper label={t("field")} hint={t("fieldHint")}>
          <PhaseSelect project={task.project} value={phase} onChange={setPhase} />
        </FieldWrapper>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>{common("action.cancel")}</Button>
          <Button disabled={save.isPending} onClick={() => save.mutate()}>
            <Save />{common("action.save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
