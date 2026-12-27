import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/api";
import type { RunDetail } from "@/types";

/** Observations are explicitly declared by the operator, never presented as automated test results. */
export function HumanAcceptance({
  detail,
  criterionId,
}: {
  detail: RunDetail;
  criterionId: string;
}) {
  const { t } = useTranslation();
  const tr = (key: string) => t(`pages.runs.verificationPlan.${key}`);
  const [reason, setReason] = useState("");
  const client = useQueryClient();
  const mutation = useMutation({
    mutationFn: (outcome: "pass" | "fail") =>
      api(`/api/v1/runs/${detail.record.id}/acceptance`, {
        expectedRevision: detail.revision,
        expectedSnapshot: detail.acceptanceSnapshot,
        inputHash: detail.inputHash,
        criterionId,
        outcome,
        reason,
        actor: "local-operator",
        idempotencyKey: crypto.randomUUID(),
      }),
    onSuccess: () => {
      setReason("");
      void client.invalidateQueries({ queryKey: ["studio", "run", detail.record.id] });
      void client.invalidateQueries({ queryKey: ["studio", "runs"] });
    },
  });
  const observations = detail.manualAssessments?.filter((c) => c.criterionId === criterionId) || [];
  return (
    <details className="border-t border-border px-4 py-3 text-xs">
      <summary className="cursor-pointer">{tr("humanAcceptance")}</summary>
      <div className="mt-3 space-y-3">
        <p className="text-muted-foreground">{tr("humanHint")}</p>
        {observations.map((item) => (
          <p
            key={`${item.at}-${item.snapshotId}-${item.outcome}`}
            className="text-muted-foreground"
          >
            {item.actor} · {item.at} · {item.outcome} · {item.reason}
          </p>
        ))}
        <Textarea
          aria-label={tr("observation")}
          placeholder={tr("observationHint")}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
        <div className="flex gap-2">
          <Button
            disabled={!reason.trim() || !detail.acceptanceSnapshot || mutation.isPending}
            onClick={() => mutation.mutate("pass")}
          >
            {tr("observedPass")}
          </Button>
          <Button
            disabled={!reason.trim() || !detail.acceptanceSnapshot || mutation.isPending}
            onClick={() => mutation.mutate("fail")}
          >
            {tr("observedFail")}
          </Button>
        </div>
        {mutation.error && (
          <p role="alert" className="text-destructive">
            {mutation.error.message}
          </p>
        )}
      </div>
    </details>
  );
}
