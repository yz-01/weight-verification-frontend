"use client";

import { useMutation } from "@tanstack/react-query";
import { Loader2, OctagonX } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { Button } from "@/components/ui/button";
import { ApiError } from "@/interfaces/api";
import { stopDriverLink } from "@/services/driver-clock.service";

/** The refusal's code: this number already belongs to another live identity. */
export const PHONE_IDENTITY_IN_USE = "phone_identity_in_use";

/**
 * Who holds the number, when a save was refused for it (JB344 F,
 * 客户 12-03 事项 22, 图 28: 「目前重新注册时，系统却提示号码仍被 asa 占用，而现有
 * 现场人员名单中也找不到 asa」).
 *
 * The server says who and where (`values`: name, kind field / driver_link,
 * project, link_id, may_stop); the words come from
 * `errors.api.phone_identity_in_use` in the reader's language, never the
 * server's English.
 */
export interface NumberHolder {
  name: string;
  kind: string;
  project: string;
  linkId: string | null;
  mayStop: boolean;
}

export function numberHolder(error: unknown): NumberHolder | null {
  if (!(error instanceof ApiError) || error.code !== PHONE_IDENTITY_IN_USE) return null;
  const values = (error.values ?? {}) as Record<string, unknown>;
  const linkId = typeof values.link_id === "string" && values.link_id ? values.link_id : null;
  return {
    name: typeof values.name === "string" ? values.name : "",
    kind: typeof values.kind === "string" ? values.kind : "",
    project: typeof values.project === "string" ? values.project : "",
    linkId,
    // A driver's clock-in link the reader may stop (设备管理, and he can open it).
    mayStop: values.may_stop === true && Boolean(linkId),
  };
}

/**
 * The 「停用这个司机打卡链接」 button under the refusal: it runs the existing
 * stop action (the same one 司机打卡链接 uses, after its own 确定) and then
 * `onStopped` saves again.
 */
export function StopDriverLinkButton({
  holder,
  onStopped,
}: {
  holder: NumberHolder;
  onStopped: () => void;
}) {
  const t = useTranslations("jb344");
  const [asking, setAsking] = useState(false);
  const [failed, setFailed] = useState("");
  const stop = useMutation({
    mutationFn: () => stopDriverLink(holder.linkId ?? ""),
    onSuccess: () => {
      setAsking(false);
      setFailed("");
      onStopped();
    },
    onError: (cause) => {
      setAsking(false);
      setFailed(cause instanceof ApiError ? cause.message : t("stopFailed"));
    },
  });
  if (!holder.mayStop) return null;
  return (
    <div className="mt-2 grid gap-1" data-testid="stop-driver-link">
      <Button
        type="button"
        size="sm"
        variant="outline-destructive"
        className="justify-self-start"
        disabled={stop.isPending}
        onClick={() => setAsking(true)}
      >
        {stop.isPending ? <Loader2 className="animate-spin" /> : <OctagonX />}
        {t("stopLink")}
      </Button>
      {failed && <p role="alert" className="text-sm text-destructive">{failed}</p>}
      {asking && (
        <ConfirmDialog
          open
          onOpenChange={(open) => !open && setAsking(false)}
          title={t("stopLink")}
          description={t("stopConfirm", { name: holder.name })}
          confirmLabel={t("stopLink")}
          isPending={stop.isPending}
          onConfirm={() => stop.mutate()}
        />
      )}
    </div>
  );
}
