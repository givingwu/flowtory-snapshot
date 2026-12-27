import { useMutation, useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate } from "react-router";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { useWorkspace } from "@/hooks/use-workspace-context";
import { api } from "@/lib/api";
import { executionProject } from "@/lib/project-execution";
import { compile } from "@/lib/workflow-model";
import type { BatchPreview, BatchView } from "@/shared/batches.mts";

export default function Page() {
  const { t } = useTranslation(),
    { store } = useWorkspace(),
    nav = useNavigate();
  const [name, setName] = useState(""),
    [task, setTask] = useState(""),
    [workflowId, setWorkflowId] = useState(store.flows[0]?.id || "");
  const [selected, setSelected] = useState<Record<string, string>>({}),
    [preview, setPreview] = useState<BatchPreview | null>(null),
    [confirmed, setConfirmed] = useState(false);
  const revision = useRef(0),
    startKey = useRef(crypto.randomUUID());
  useEffect(() => {
    revision.current++;
    setPreview(null);
    setConfirmed(false);
  }, [store.projects, store.flows, store.agents]);
  const batches = useQuery({
    queryKey: ["batches"],
    queryFn: () => api<{ batches: BatchView[] }>("/api/v1/batches"),
    refetchInterval: 3000,
  });
  function changed(update: () => void) {
    update();
    revision.current++;
    setPreview(null);
    setConfirmed(false);
  }
  const inspect = useMutation({
    mutationFn: async () => {
      const workflow = store.flows.find((flow) => flow.id === workflowId);
      if (!workflow) throw Error(t("app.batches.chooseWorkflow"));
      const requestRevision = revision.current;
      const value = await api<BatchPreview>("/api/v1/batches/preview", {
        name,
        items: Object.entries(selected).map(([id, command]) => ({
          project: (() => {
            const project = store.projects.find(
              (project) => project.id === id && !project.archived,
            );
            if (!project) throw Error(t("pages.runs.create.chooseAProjectAndWorkflow"));
            return executionProject(project);
          })(),
          task,
          workflow: compile(workflow, store.agents, store.skills),
          criteria: [
            {
              id: "AC-1",
              description: t("app.batches.acceptance"),
              command: JSON.parse(command),
              required: true,
            },
          ],
          userId: store.profile.name,
          humanMinutes: null,
        })),
      });
      return { value, requestRevision };
    },
    onSuccess: ({ value, requestRevision }) => {
      if (revision.current !== requestRevision) return;
      startKey.current = crypto.randomUUID();
      setPreview(value);
      setConfirmed(false);
    },
  });
  const start = useMutation({
    mutationFn: () =>
      api<{ id: string }>("/api/v1/batches", {
        preflightToken: preview?.preflightToken,
        confirmed,
        idempotencyKey: startKey.current,
      }),
    onSuccess: (value) => nav("/batches/" + value.id),
  });
  return (
    <div className="mx-auto max-w-5xl space-y-6 p-6">
      <header>
        <h1 className="text-2xl font-semibold">{t("app.batches.title")}</h1>
        <p className="mt-2 text-muted-foreground">{t("app.batches.description")}</p>
      </header>
      <Card>
        <CardHeader>
          <CardTitle>{t("app.batches.create")}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <label className="block space-y-2">
            {t("app.batches.name")}
            <Input value={name} onChange={(event) => changed(() => setName(event.target.value))} />
          </label>
          <label className="block space-y-2">
            {t("app.batches.task")}
            <Textarea
              value={task}
              onChange={(event) => changed(() => setTask(event.target.value))}
            />
          </label>
          <label className="block space-y-2">
            {t("app.batches.workflow")}
            <NativeSelect
              value={workflowId}
              onChange={(event) => changed(() => setWorkflowId(event.target.value))}
            >
              {store.flows
                .filter((flow) => !flow.archived)
                .map((flow) => (
                  <option key={flow.id} value={flow.id}>
                    {flow.name}
                  </option>
                ))}
            </NativeSelect>
          </label>
          <fieldset className="space-y-3">
            <legend className="mb-3 font-medium">{t("app.batches.projects")}</legend>
            {store.projects
              .filter((project) => !project.archived)
              .map((project) => (
                <div key={project.id} className="space-y-2 rounded-md border p-3">
                  <label className="flex items-center gap-3">
                    <Checkbox
                      checked={selected[project.id] !== undefined}
                      onCheckedChange={(checked) =>
                        changed(() =>
                          setSelected((current) => {
                            const next = { ...current };
                            if (checked) next[project.id] = '["npm","test"]';
                            else delete next[project.id];
                            return next;
                          }),
                        )
                      }
                    />
                    {project.name}
                  </label>
                  {selected[project.id] !== undefined && (
                    <Input
                      aria-label={t("app.batches.command", { name: project.name })}
                      value={selected[project.id]}
                      onChange={(event) =>
                        changed(() =>
                          setSelected((current) => ({
                            ...current,
                            [project.id]: event.target.value,
                          })),
                        )
                      }
                    />
                  )}
                </div>
              ))}
          </fieldset>
          <p className="text-sm text-muted-foreground">{t("app.batches.limit")}</p>
          <Button
            disabled={
              !name ||
              !task ||
              Object.keys(selected).length < 2 ||
              Object.keys(selected).length > 8 ||
              inspect.isPending
            }
            onClick={() => inspect.mutate()}
          >
            {t("app.batches.preview")}
          </Button>
          {preview && (
            <div className="space-y-3 rounded-md border p-4">
              {preview.projects.map((project) => (
                <p key={project.id} className="break-all font-mono text-xs">
                  {project.name} · {project.baseCommit} · {project.task} ·{" "}
                  {JSON.stringify(project.commands)}
                </p>
              ))}
              <label className="flex items-center gap-3">
                <Checkbox
                  checked={confirmed}
                  onCheckedChange={(value) => setConfirmed(value === true)}
                />
                {t("app.batches.confirm")}
              </label>
              <Button disabled={!confirmed || start.isPending} onClick={() => start.mutate()}>
                {t("app.batches.start")}
              </Button>
            </div>
          )}
          {(inspect.error || start.error) && (
            <p role="alert" className="text-destructive-foreground">
              {(inspect.error || start.error)?.message}
            </p>
          )}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>{t("app.batches.history")}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {batches.data?.batches.map((batch) => (
            <Link
              className="block rounded-md border p-3 hover:bg-accent"
              key={batch.id}
              to={"/batches/" + batch.id}
            >
              {batch.name} · {batch.status} · {batch.items.length}
            </Link>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
