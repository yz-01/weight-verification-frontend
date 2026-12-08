"use client";

/**
 * 测试称重 in MSE's 云端称重 › 实时称重 (JB365, 客户 12-07 事项 18: 「我们现在准备
 * 开始测试回收商后台及双方的完整业务对接流程」; Lucas 12-07 「全部按你的建议执行」).
 *
 * No weighbridge is connected yet, so nobody gets a 地磅单 and the money part
 * cannot be walked. MSE picks a recycler marked 「测试用回收商」, its weighbridge,
 * sees the order waiting at that 地磅门口, types the weight and presses
 * 【开始测试称重】. The server weighs it through the same engine a weighbridge
 * feeds; everything that follows is marked 测试 and never billed. The server
 * decides who may (MSE staff who manage 云端称重) - this page only shows it to them.
 */

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { useState } from "react";

import { useAuth } from "@/components/providers/auth-provider";
import { QueryFailedNote } from "@/components/shared/page-primitives";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { WeighSessionRow } from "@/interfaces/weighing";
import { getTestWeighingOptions, runTestWeighing } from "@/services/weighing.service";

export function TestWeighingPanel() {
  const { can, user } = useAuth();
  if (!user?.is_platform_staff || !can("scale.manage")) return null;
  return <TestWeighingForm />;
}

function TestWeighingForm() {
  const words = useTranslations("jb365.testWeighing");
  const queryClient = useQueryClient();
  const options = useQuery({ queryKey: ["admin-cwe", "test-weighing"], queryFn: getTestWeighingOptions });
  const [recyclerId, setRecyclerId] = useState("");
  const [scaleId, setScaleId] = useState("");
  const [weight, setWeight] = useState("");
  const [done, setDone] = useState<WeighSessionRow | null>(null);

  const recyclers = options.data ?? [];
  const recycler = recyclers.find((row) => row.id === recyclerId) ?? (recyclers.length === 1 ? recyclers[0] : undefined);
  const scales = recycler?.scales ?? [];
  const scale = scales.find((row) => row.id === scaleId) ?? (scales.length === 1 ? scales[0] : undefined);
  const waiting = scale?.waiting ?? null;

  const run = useMutation({
    mutationFn: () => runTestWeighing(scale!.id, weight.trim()),
    onSuccess: (row) => {
      setDone(row);
      setWeight("");
      void queryClient.invalidateQueries({ queryKey: ["admin-cwe"] });
    },
  });

  const blocked = !scale
    ? words("chooseScale")
    : !scale.is_active
      ? words("scaleOff")
      : scale.busy
        ? words("scaleBusy")
        : !waiting
          ? words("noWaiting")
          : !weight.trim()
            ? words("typeWeight")
            : null;

  return (
    <section className="surface-panel space-y-3 rounded-xl p-4" data-test-weighing="">
      <div className="space-y-1">
        <h3 className="panel-title">{words("title")}</h3>
        <p className="text-sm text-muted-foreground">{words("help")}</p>
      </div>
      <QueryFailedNote query={options} what={words("title")} />
      {options.data && recyclers.length === 0 ? (
        <p className="text-sm text-muted-foreground" data-test-weighing-none="">{words("noTestRecycler")}</p>
      ) : (
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="space-y-1 text-sm">
            <span className="font-medium">{words("recycler")}</span>
            <select className="native-control w-full" value={recycler?.id ?? ""} onChange={(event) => { setRecyclerId(event.target.value); setScaleId(""); setDone(null); }}>
              <option value="">{words("choose")}</option>
              {recyclers.map((row) => <option key={row.id} value={row.id}>{row.code} - {row.name}</option>)}
            </select>
          </label>
          <label className="space-y-1 text-sm">
            <span className="font-medium">{words("scale")}</span>
            <select className="native-control w-full" value={scale?.id ?? ""} onChange={(event) => { setScaleId(event.target.value); setDone(null); }} disabled={!recycler}>
              <option value="">{words("choose")}</option>
              {scales.map((row) => <option key={row.id} value={row.id}>{row.code} - {row.name}{row.site_name ? `（${row.site_name}）` : ""}</option>)}
            </select>
          </label>
          <label className="space-y-1 text-sm">
            <span className="font-medium">{waiting?.direction === "TARE" ? words("tareKg") : words("grossKg")}</span>
            <Input inputMode="decimal" value={weight} onChange={(event) => setWeight(event.target.value)} placeholder={words("weightPlaceholder")} />
          </label>
        </div>
      )}
      {scale && (
        <p className="text-sm" data-test-weighing-waiting={waiting ? waiting.dispatch_no : ""}>
          {waiting
            ? words("waiting", { order: waiting.dispatch_no, plate: waiting.vehicle_plate || "-", pass: waiting.direction === "TARE" ? words("passTare") : words("passGross") })
            : words("noWaiting")}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" disabledReason={blocked ?? undefined} disabled={Boolean(blocked) || run.isPending} onClick={() => run.mutate()}>
          {words("start")}
        </Button>
      </div>
      {done && (
        <p className="text-sm" data-test-weighing-done={done.session_no}>
          {words("done", { session: done.session_no })}{" "}
          <Link className="text-primary hover:underline" href={`/weighing/${done.id}`}>{words("open")}</Link>
        </p>
      )}
    </section>
  );
}
