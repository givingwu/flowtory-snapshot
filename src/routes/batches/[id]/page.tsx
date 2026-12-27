import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Link, useParams } from "react-router";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { displayValue } from "@/i18n";
import { api } from "@/lib/api";
import type { BatchView } from "@/shared/batches.mts";

export default function Page() {
  const { id } = useParams(),
    { t } = useTranslation(),
    client = useQueryClient();
  const detail = useQuery({
    queryKey: ["batches", id],
    queryFn: () => api<BatchView>("/api/v1/batches/" + id),
    refetchInterval: 2500,
  });
  const cancel = useMutation({
    mutationFn: () =>
      api("/api/v1/batches/" + id + "/cancel", { idempotencyKey: crypto.randomUUID() }),
    onSuccess: () => client.invalidateQueries({ queryKey: ["batches"] }),
  });
  if (!detail.data)
    return (
      <p className="p-6" role={detail.error ? "alert" : "status"}>
        {detail.error?.message || t("app.batches.loading")}
      </p>
    );
  const batch = detail.data;
  return (
    <div className="mx-auto max-w-5xl space-y-6 p-6">
      <header>
        <h1 className="text-2xl font-semibold">{batch.name}</h1>
        <p className="mt-2">
          {displayValue(batch.status, t)}
          {batch.overallOutcome && " · " + displayValue(batch.overallOutcome, t)}
        </p>
      </header>
      <p className="text-muted-foreground">{t("app.batches.description")}</p>
      {batch.error && (
        <p role="alert" className="text-destructive-foreground">
          {batch.error}
        </p>
      )}
      {batch.items.map((item) => (
        <Card key={item.runId}>
          <CardHeader>
            <CardTitle>{item.projectName}</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="mb-3">
              {displayValue(item.status, t)}
              {item.outcome && " · " + displayValue(item.outcome, t)}
            </p>
            <Link className="text-accent-label underline" to={"/runs/" + item.runId}>
              {t("app.batches.openRun")}
            </Link>
          </CardContent>
        </Card>
      ))}
      {["staging", "running"].includes(batch.status) && (
        <Button variant="destructive" disabled={cancel.isPending} onClick={() => cancel.mutate()}>
          {t("app.batches.cancel")}
        </Button>
      )}
      {cancel.error && <p role="alert">{cancel.error.message}</p>}
    </div>
  );
}
