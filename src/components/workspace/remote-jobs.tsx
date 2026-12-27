import { useMutation, useQuery } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { RemoteCloneJob } from "@/shared/remote-projects.mts";
export function RemoteJobs({
  projectIds,
  onReady,
}: {
  projectIds: string[];
  onReady: (job: import("@/shared/remote-projects.mts").RemoteCloneJob) => Promise<boolean>;
}) {
  const { t } = useTranslation();
  const handled = useRef(new Set<string>());
  const query = useQuery({
    queryKey: ["remote-project-jobs"],
    queryFn: async ({ signal }) =>
      RemoteCloneJob.array().parse(await api("/api/projects/remote/jobs", undefined, signal)),
    refetchInterval: (query) =>
      query.state.data?.some((job) => job.status === "cloning") ? 1000 : false,
    retry: false,
  });
  const cancel = useMutation({
    mutationFn: (id: string) => api(`/api/projects/remote/jobs/${id}/cancel`, {}),
    onSuccess: () => {
      void query.refetch();
    },
    retry: false,
  });
  useEffect(() => {
    for (const job of query.data || []) {
      if (
        job.status !== "ready" ||
        !job.localPath ||
        projectIds.includes(job.projectId) ||
        handled.current.has(job.id)
      )
        continue;
      handled.current.add(job.id);
      void onReady(job);
    }
  }, [query.data, projectIds, onReady]);
  return (
    <div className="space-y-[6px]">
      {cancel.error && (
        <p role="alert" className="text-[9px] text-destructive-foreground">
          {cancel.error.message}
        </p>
      )}
      {query.data
        ?.filter((job) => job.status !== "ready" && job.status !== "cancelled")
        .map((job) => (
          <div key={job.id} className="rounded-[6px] border border-border p-[8px] text-[9px]">
            <p className="truncate font-mono">{job.name}</p>
            <p className="mt-[4px] text-muted-foreground">
              {job.status === "cloning" ? t("app.remote.cloning") : job.error || job.status}
            </p>
            {job.status === "cloning" && (
              <Button
                className="mt-[5px] h-[22px] px-[6px] text-[8px]"
                disabled={cancel.isPending}
                onClick={() => cancel.mutate(job.id)}
              >
                {t("app.shell.cancel")}
              </Button>
            )}
          </div>
        ))}
    </div>
  );
}
