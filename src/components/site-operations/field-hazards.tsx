"use client";

/**
 * One hazard's conversation, on the phone.
 *
 * This used to be a list page with one button on it. The customer asked for
 * the list to go - 「图3也可以移除，是隐患的那部分，当工作人员按隐患后可以直接
 * 上报，不需要跳两个页面」 - so pressing 隐患 now opens the reporting form in
 * one tap, and this component is only the room you land in afterwards (T-211).
 *
 * It is still the same room the 事故 tab used to hold. The customer folded
 * that feature in here: 「报告事故的聊天室是结合进去隐患整改的，然后报告事故
 * 移除掉」.
 *
 * Where past hazards are read now that the list is gone: 「我提交过的」 on the
 * home screen, whose hazard rows open this component (T-210). That ordering
 * was deliberate - T-211 depends on T-209 and T-210 precisely so there is
 * never a build where a worker can report a hazard and then not find it
 * again. Nothing would have errored; the way back would simply have been
 * missing.
 *
 * Built for somebody who cannot comfortably read (D-094): the header says
 * which hazard this is in the words the reporter typed themselves, and
 * everything else on the screen is the conversation.
 */

import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Camera, CheckCircle2, FileSignature } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { useAuth } from "@/components/providers/auth-provider";
import { HazardConversationPanel } from "@/components/site-operations/hazard-conversation";
import {
  confirmerLabel,
  HazardAcceptancePhotoDialog,
  isPermit,
  SafetyReviewDialog,
  SafetySubmitDialog,
  waitsForRectifier,
} from "@/components/site-operations/safety";
import { hazardStage, STAGE_TONE } from "@/lib/task-stages";
import { StatusBadge } from "@/components/shared/page-primitives";
import { Button } from "@/components/ui/button";
import type { SafetyIncident } from "@/interfaces/site-operations";
import { openFieldHref } from "@/lib/field-notification";
import { getSafetyIncident } from "@/services/site-operations.service";

export function FieldHazardsPanel({
  hazard,
  onBack,
}: {
  /**
   * The hazard whose room this is.
   *
   * Narrowed from `SafetyIncident` to the three fields actually read here
   * (T-210): the caller may only hold a history row, and widening that into a
   * whole incident would have meant a second fetch to satisfy a type rather
   * than a need. The room itself is keyed by `id`.
   */
  hazard: Pick<SafetyIncident, "id" | "title" | "incident_no">;
  onBack: () => void;
}) {
  const t = useTranslations();
  const te = useTranslations("ehs");
  const { user } = useAuth();
  const router = useRouter();
  const [submitting, setSubmitting] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [photographing, setPhotographing] = useState(false);
  /*
   * The item's own state, for the two things the room alone cannot offer:
   * the rectifier's 【提交整改】 and the confirmer's 【确认完成】 (B21). A
   * notification lands here, so the button has to be here too - and only the
   * one confirmer the server names gets it. A worker who is only in the
   * conversation reads it; the list endpoint refuses them, so no bar.
   */
  // query-failure: a participant who is neither rectifier nor confirmer is refused this read by design; the conversation below shows its own failure
  const item = useQuery({
    queryKey: ["safety", "field-hazard", hazard.id],
    // Silent: somebody who is only in the conversation is refused the item
    // itself, and that is not an error to show them.
    queryFn: () => getSafetyIncident(hazard.id, { silent: true }),
    retry: false,
  });
  const incident = item.data;
  const canSubmit =
    incident !== undefined &&
    incident.responsible_person === user?.id &&
    !isPermit(incident) &&
    ["ASSIGNED", "RETURNED"].includes(incident.status);
  return (
    <section className="space-y-4">
      <div className="flex items-center gap-3">
        <Button
          size="icon"
          variant="outline"
          className="shrink-0"
          title={t("common.back")}
          onClick={onBack}
        >
          <ArrowLeft />
        </Button>
        <div className="min-w-0">
          <h2 className="truncate text-base font-semibold text-foreground">{hazard.title}</h2>
          <p className="truncate text-sm text-muted-foreground">
            {hazard.incident_no}
          </p>
        </div>
      </div>
      {incident && (
        <div className="surface-panel space-y-3 rounded-xl p-4" data-testid="field-hazard-state">
          <div className="flex flex-wrap items-center gap-2">
            {isPermit(incident) && <StatusBadge label={te("permit.badge")} tone="info" />}
            <StatusBadge
              label={t(`taskFlow.stage.${hazardStage(incident.status)}`)}
              tone={STAGE_TONE[hazardStage(incident.status)]}
            />
          </div>
          {/* 「需要继续整改」 (ID11): what the verifier said is still wrong. */}
          {incident.status === "RETURNED" && incident.review_note && !isPermit(incident) && (
            <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">
              <p className="font-semibold">{t("taskFlow.work.moreWork")}</p>
              <p className="mt-1 whitespace-pre-wrap">{incident.review_note}</p>
            </div>
          )}
          <div className="grid gap-1 text-sm">
            {incident.responsible_person_name && (
              <p>{te("phone.rectifierLine", { name: incident.responsible_person_name })}</p>
            )}
            <p>{te("phone.confirmerLine", { name: confirmerLabel(incident, te) })}</p>
          </div>
          {canSubmit && (
            <Button className="w-full min-h-11" onClick={() => setSubmitting(true)}>
              <Camera />
              {t("safetyRectification.action.submit")}
            </Button>
          )}
          {/* A permit is read and decided under 施工准证 now (2026-10-10);
              an older notice still lands here, so it points the way. */}
          {isPermit(incident) ? (
            <Button
              className="w-full min-h-11"
              variant="outline"
              onClick={() =>
                openFieldHref(
                  `/field-staff?tab=records&record=permit&permit=${incident.id}`,
                  router.push,
                )
              }
            >
              <FileSignature />
              {t("permits.openInModule")}
            </Button>
          ) : (
            incident.can_confirm && (
              /* JB388 (客户 12-09 事项 5): 「原发起人的手机端缺少「整改后拍照」及
                 「确认整改完成」按钮」 - both here, while it waits for him. */
              <div className="grid gap-2" data-testid="hazard-acceptance-actions">
                <Button variant="outline" className="w-full min-h-11" onClick={() => setPhotographing(true)}>
                  <Camera />
                  {t("jb388.takePhotos")}
                </Button>
                <Button className="w-full min-h-11" onClick={() => setConfirming(true)}>
                  <CheckCircle2 />
                  {t("jb388.confirm")}
                </Button>
              </div>
            )
          )}
          {!incident.can_confirm && waitsForRectifier(incident, user?.id) && (
            <p className="text-sm text-muted-foreground" data-testid="hazard-acceptance-wait">
              {t("jb388.waitHint")}
            </p>
          )}
        </div>
      )}
      <HazardConversationPanel incidentId={hazard.id} />
      {submitting && incident && (
        <SafetySubmitDialog incident={incident} onClose={() => setSubmitting(false)} />
      )}
      {confirming && incident && (
        <SafetyReviewDialog incident={incident} onClose={() => setConfirming(false)} />
      )}
      {photographing && incident && (
        <HazardAcceptancePhotoDialog incident={incident} onClose={() => setPhotographing(false)} />
      )}
    </section>
  );
}
