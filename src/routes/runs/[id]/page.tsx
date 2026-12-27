import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  ArrowUpRight,
  Check,
  ChevronRight,
  Copy,
  FileDiff,
  FileText,
  MousePointerClick,
  Package,
  ShieldCheck,
  SquareTerminal,
  Terminal,
  TriangleAlert,
} from "lucide-react";
import { type CSSProperties, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate, useSearchParams } from "react-router";
import { useShallow } from "zustand/react/shallow";
import { Button } from "@/components/ui/button";
import { HumanAcceptance } from "@/components/workspace/human-acceptance";
import { DefinitionList, SideColumn, WorkspaceColumns } from "@/components/workspace/page";
import { StepInspector } from "@/components/workspace/step-inspector";
import { MarkdownBody, taskTitle } from "@/components/workspace/task-editor";
import { Empty, Modal, Panel, Pill, Verdict } from "@/components/workspace/ui";
import { useWorkspace } from "@/hooks/use-workspace-context";
import { displayValue } from "@/i18n";
import { api } from "@/lib/api";
import { recordedDetours } from "@/lib/detours";
import { criterionEvidence } from "@/lib/run-process";
import type { RunRow } from "@/lib/run-types";
import type { Flow, FlowStep } from "@/lib/workflow-model";
import { EffortPanel } from "@/routes/runs/[id]/_components/effort";
import { Timeline } from "@/routes/runs/[id]/_components/timeline";
import { useWorkspaceUiStore } from "@/stores/workspace-ui";
import type { RunDetail } from "@/types";
export function RunView({
  run,
  flow,
  detail,
  onApprove,
  onRerun,
  onTrace,
  onStop,
  busy,
}: {
  run: RunRow;
  flow: Flow;
  detail?: RunDetail | null;
  onApprove: () => void;
  onRerun: () => void;
  onTrace: () => void;
  onStop: () => void;
  busy: boolean;
}) {
  const { t } = useTranslation();

  const detours = recordedDetours(detail);
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const selectedEvent = detail?.events.find((event) => String(event.seq) === params.get("event"));
  const selectedApproval = detail?.approvals.find(
    (approval) => approval.id === params.get("approval"),
  );
  const [taskOpen, setTaskOpen] = useState(false);
  const [inspectorWidth, setInspectorWidth] = useState(460);
  const [selectedStep, setSelectedStep] = useState<FlowStep | null>(null);
  const onStep = setSelectedStep;
  const openArtifact = (id: string) => navigate(`/runs/${run.id}/artifacts/${id}`);
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (
        event.key === "Escape" &&
        !event.defaultPrevented &&
        !taskOpen &&
        !document.querySelector('[role="dialog"]')
      )
        setSelectedStep(null);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [taskOpen]);
  const client = useQueryClient();
  const reconciliation = useMutation({
    mutationFn: (operationId: string) =>
      api("/api/v1/runs/" + run.id + "/operations/" + operationId + "/reconcile", {
        expectedRevision: detail?.revision,
        actor: "local-operator",
        idempotencyKey: crypto.randomUUID(),
      }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ["studio", "run", run.id] });
      void client.invalidateQueries({ queryKey: ["studio", "runs"] });
    },
  });
  const waiting = run.state === "awaiting_approval";
  const approvalEvent = detail?.events
    .filter((event) => event.type === "approval.requested")
    .at(-1);
  const approvalPayload = approvalEvent?.payload as { spec?: unknown } | undefined;
  const artifactKind: Record<string, { icon: typeof FileText; pill: string; chip: string }> = {
    runtime: {
      icon: SquareTerminal,
      pill: "running",
      chip: "bg-info-tint [border:1px_solid_var(--info-tint-line)] text-info",
    },
    report: {
      icon: FileText,
      pill: "accent",
      chip: "bg-accent-tint text-accent-label",
    },
    diff: {
      icon: FileDiff,
      pill: "review",
      chip: "bg-review-tint text-warning-foreground",
    },
    command: {
      icon: Terminal,
      pill: "muted",
      chip: "bg-secondary text-muted-foreground",
    },
    delivery: {
      icon: Package,
      pill: "pass",
      chip: "bg-pass-tint text-success-foreground",
    },
  };
  const formatSize = (bytes: number) => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1048576) return `${(bytes / 1024).toFixed(bytes < 10240 ? 1 : 0)} KB`;
    return `${(bytes / 1048576).toFixed(1)} MB`;
  };
  const approvalPanels = (
    <>
      <Panel
        title={t("pages.runs.detail.thisRunNeedsYourDecision")}
        meta={detail?.pendingStep?.title}
        className="group/workspace-gate-panel [border-color:var(--review-tint-line)]"
      >
        <div className="group/workspace-gate-body p-[7px_16px_16px] [&_h3]:text-[15px] [&_h3]:text-warning-foreground [&_h3]:mb-[10px]">
          <h3>{t("pages.runs.detail.approveBeforeContinuing")}</h3>
          <div className="rounded-[8px] [border:1px_solid_var(--review-tint-line)] [background:var(--warn-tint)] p-[12px_14px]">
            <MarkdownBody
              value={detail?.plan?.plan || detail?.pendingStep?.description || ""}
              className="max-[760px]:max-h-[52vh] [max-height:420px] overflow-auto"
            />
            {!!detail?.plan?.paths?.length && (
              <div className="mt-[10px] flex flex-wrap items-center gap-[6px] [border-top:1px_solid_var(--line)] pt-[10px]">
                <span className="font-mono text-[8px] tracking-[0.5px] text-muted-foreground">
                  {t("pages.runs.detail.planPaths")}
                </span>
                {detail.plan.paths.slice(0, 8).map((path) => (
                  <code
                    key={path}
                    className="max-w-[240px] truncate rounded-[4px] bg-secondary px-[5px] py-[1px] font-mono text-[9px] text-subtle-foreground"
                  >
                    {path}
                  </code>
                ))}
              </div>
            )}
          </div>
          <p className="mt-[12px] mb-[6px] flex items-center gap-[6px] font-mono text-[8px] tracking-[0.5px] text-muted-foreground">
            <TriangleAlert size={10} />
            {t("pages.runs.detail.operationSpec")}
          </p>
          <pre
            className="group/workspace-trace text-[9.5px] leading-[1.8] whitespace-pre-wrap [overflow-wrap:anywhere] [max-height:220px] overflow-auto bg-code-bg [border:1px_solid_var(--line)] p-[14px] rounded-[7px] text-subtle-foreground m-[0]"
            data-testid="approval-operation"
          >
            {JSON.stringify(approvalPayload?.spec ?? {}, null, 2)}
          </pre>
          <div className="group/workspace-inline-note flex items-start gap-[8px] text-subtle-foreground bg-secondary [border:1px_solid_var(--line)] rounded-[7px] p-[10px] text-[10px] leading-[1.7] m-[12px_0] [&_>_svg]:shrink-0 [&_>_svg]:mt-[2px] [&_>_svg]:text-muted-foreground">
            <TriangleAlert size={14} />
            {t("pages.runs.detail.onlyApproveCommandsAndScopeThatYouUnderstand")}
          </div>
          <div className="group/workspace-form-actions flex items-center gap-[8px] p-[18px_0_0] flex-wrap [&_>_div:empty]:[flex:1] [&_button]:text-[11px]">
            <Button data-shortcut="stop" onClick={onStop}>
              {t("pages.runs.detail.stopRun")}
            </Button>
            <div />
            <Button variant="primary" disabled={busy} data-shortcut="approve" onClick={onApprove}>
              <Check size={14} />
              {t("pages.runs.detail.approveAndContinue")}
            </Button>
          </div>
        </div>
      </Panel>
      <Panel
        title={t("pages.runs.detail.exactApprovalContext")}
        meta={t("pages.runs.detail.operationDigestSnapshot")}
      >
        <pre className="group/workspace-trace text-[10px] leading-[1.9] whitespace-pre-wrap [overflow-wrap:anywhere] max-h-[220px] overflow-auto bg-background p-[20px] rounded-[5px] text-subtle-foreground m-[0]">
          {JSON.stringify(
            detail?.events.filter((e) => e.type === "approval.requested").at(-1),
            null,
            2,
          )}
        </pre>
      </Panel>
    </>
  );
  return (
    <WorkspaceColumns
      data-inspected={!!selectedStep}
      variant={waiting && !selectedStep ? "approval" : "detail"}
      className={
        "group/run-detail " +
        (selectedStep
          ? "grid-cols-[minmax(0,1fr)_var(--inspector-width)] gap-[16px] max-[1200px]:grid-cols-[minmax(0,1fr)_var(--inspector-width)] max-[1200px]:gap-[16px] max-[1100px]:grid-cols-1"
          : "px-[8px] py-[4px]")
      }
      style={{ "--inspector-width": `${inspectorWidth}px` } as CSSProperties}
    >
      <div
        className={
          selectedStep
            ? undefined
            : "flex min-w-0 flex-col gap-[18px] [&_>_header]:mb-0 [&_>_[class~='group/workspace-panel']_+_[class~='group/workspace-panel']]:mt-0"
        }
      >
        {taskOpen && (
          <Modal title={t("pages.runs.create.task")} onClose={() => setTaskOpen(false)} wide>
            <div
              className="max-h-[calc(88dvh-56px)] overflow-auto p-[24px_28px] max-[760px]:p-[18px]"
              data-testid="run-task-content"
            >
              <MarkdownBody
                value={run.task}
                className="text-[13px] leading-[1.8] [overflow-wrap:anywhere] [&_pre]:max-w-full [&_pre]:text-[12px]"
              />
            </div>
          </Modal>
        )}
        <header
          data-testid="run-identity"
          className="mb-[11px] flex min-h-[40px] items-end justify-between gap-[12px]"
        >
          <div className="min-w-0">
            <div className="flex min-w-0 items-center gap-[10px] [&_[data-slot=badge]]:h-[20px] [&_[data-slot=badge]]:py-0 [&_[data-slot=badge]]:text-[8.5px]">
              <FileText className="size-[11px] shrink-0 text-muted-foreground" aria-hidden />
              <h1
                className="min-w-0 truncate text-[13px] font-medium leading-[16px] tracking-[-0.2px] text-subtle-foreground"
                title={taskTitle(run.task)}
              >
                {taskTitle(run.task)}
              </h1>
              <Button
                className="h-[20px] shrink-0 border-0 bg-transparent p-0 text-[9.5px] font-normal text-accent-text"
                onClick={() => setTaskOpen(true)}
              >
                {t("app.timeline.viewTask")} →
              </Button>
              <Verdict value={waiting ? "gate" : run.verdict} />
            </div>
            <p
              className="mt-[7px] font-mono text-[9.5px] leading-[13px] text-muted-foreground"
              data-testid="run-identity-meta"
            >
              {detours.length > 0 && (
                <span>
                  {t("modules.runTimeline.detourMeta", {
                    number: detours.at(-1)!.number,
                    cap: detours.at(-1)!.cap,
                  })}{" "}
                  ·{" "}
                </span>
              )}
              run #{run.id.replace(/^run-/, "").slice(0, 8).toUpperCase()} ·{" "}
              <span title={flow.name}>
                {flow.id} v1.{flow.version}
              </span>{" "}
              ·{" "}
              {t("app.timeline.started", {
                time: detail?.record.startedAt
                  ? new Date(detail.record.startedAt).toLocaleTimeString([], {
                      hour12: false,
                      hour: "2-digit",
                      minute: "2-digit",
                    })
                  : "—",
              })}{" "}
              ·{" "}
              {detail?.input?.userId && detail.input.userId !== "local-user"
                ? detail.input.userId
                : t("pages.runs.detail.localUser")}{" "}
              · {detail?.baseCommit?.slice(0, 7) || "—"} → worktree
            </p>
          </div>
          <span className="flex shrink-0 items-center gap-[6px] font-mono text-[9px] text-muted-foreground max-[1350px]:hidden">
            <MousePointerClick size={11} />
            {t("app.timeline.inspectHint")}
          </span>
        </header>
        {!!detail?.operations?.length && (
          <Panel
            title={t("pages.environments.operations")}
            meta={t("pages.environments.actualResults")}
          >
            {detail.operations.map((op) => (
              <div
                className={
                  "group/workspace-form p-[3px_15px_16px] [&_[class~='group/workspace-note']]:p-[10px_0_0] [&_label]:mt-[13px] [&_label]:text-[11.5px] [&_label]:leading-[14px]"
                }
                key={op.id}
              >
                <div
                  className={
                    "group/workspace-meta flex flex-wrap items-center gap-[16px] font-mono text-[9.5px] leading-[13px] text-muted-foreground [&_>_span]:flex [&_>_span]:items-center [&_>_span]:gap-[5px]"
                  }
                >
                  <b>{displayValue(op.type, t)}</b>
                  <Verdict value={op.status} />
                  <span>
                    {op.environment.name} · v{op.environment.revision}
                  </span>
                </div>
                <p>{op.environment.target}</p>
                <code>{JSON.stringify(op.argv)}</code>
                {op.externalRef && (
                  <p>
                    {op.externalRef}
                    {op.externalUrl && (
                      <a href={op.externalUrl} target="_blank" rel="noreferrer">
                        {" "}
                        ↗
                      </a>
                    )}
                  </p>
                )}
                {op.deploymentId && (
                  <p>
                    {op.deploymentId} · {op.releasePercent ?? "—"}%
                  </p>
                )}
                {op.samples.length > 0 && (
                  <p>
                    {op.samples.length} {t("pages.environments.samples")}
                  </p>
                )}
                {op.error && (
                  <p className="group/workspace-yellow text-warning-foreground">{op.error}</p>
                )}
                {op.status === "unknown" && op.pollArgv && detail.record.endedAt && (
                  <Button
                    disabled={reconciliation.isPending}
                    onClick={() => reconciliation.mutate(op.id)}
                  >
                    {t("pages.environments.reconcile")}
                  </Button>
                )}
              </div>
            ))}
            {reconciliation.error && (
              <p
                role="alert"
                className="group/workspace-error flex items-center gap-[8px] p-[13px_15px] [border:1px_solid_var(--fail-btn-line)] [background:var(--fail-tint-2)] [color:var(--fail-ink)] rounded-[7px] text-[11px] leading-[1.7] mb-[18px] [overflow-wrap:anywhere] whitespace-pre-wrap [&_>_[class~='group/workspace-icon']]:ml-[auto] [&_>_[class~='group/workspace-icon']]:[color:var(--fail-ink)] [[data-theme=light]_&]:[background:var(--fail-tint-2)] [[data-theme=light]_&]:[color:var(--fail-ink)] [[data-theme=light]_&]:[border-color:var(--fail-btn-line)]"
              >
                {reconciliation.error.message}
              </p>
            )}
          </Panel>
        )}
        <Timeline flow={flow} detail={detail} onStep={onStep} selectedId={selectedStep?.id} />
        {(selectedEvent || selectedApproval) && (
          <Panel title={t("pages.runs.methods.recordedEvidence")}>
            <pre className="max-h-96 overflow-auto p-4 text-xs whitespace-pre-wrap break-all">
              {JSON.stringify(selectedEvent || selectedApproval, null, 2)}
            </pre>
          </Panel>
        )}
        {selectedStep && (
          <section
            data-testid="step-definition"
            className="my-[11px] rounded-[10px] border border-border bg-card px-[14px] py-[10px]"
          >
            <div className="mb-[8px] flex items-center justify-between gap-[8px]">
              <span className="flex min-w-0 items-center gap-[16px] font-mono text-[8px] tracking-[0.6px] text-muted-foreground">
                {t("app.timeline.definition", {
                  step: String(flow.steps.findIndex((s) => s.id === selectedStep.id) + 1).padStart(
                    2,
                    "0",
                  ),
                })}
                <span className="truncate font-sans text-[9px] tracking-normal max-[1200px]:hidden">
                  {t("app.timeline.definitionHint")}
                </span>
              </span>
              {!(flow.react && flow.id.startsWith("main-agent-")) && (
                <Button
                  className="h-auto border-0 bg-transparent p-0 text-[9.5px] text-accent-text"
                  onClick={() => navigate(`/workflows/${flow.id}`)}
                >
                  {t("app.timeline.openWorkflow")} →
                </Button>
              )}
            </div>
            <div className="grid grid-cols-3 gap-[16px] text-[10px] leading-[1.35] text-subtle-foreground">
              {[
                ["produces", selectedStep.produces],
                [
                  "shape",
                  `${selectedStep.operation} · ${selectedStep.parallel ? t("app.timeline.parallel") : t("app.timeline.sequential")} · ${selectedStep.gate ? t("app.timeline.gate") : t("app.timeline.noGate")}`,
                ],
                ["cap", t("app.timeline.budget", { minutes: selectedStep.budget })],
              ].map(([label, value]) => (
                <div key={label} className="min-w-0">
                  <p className="mb-[3px] font-mono text-[8px] tracking-[0.5px] text-muted-foreground">
                    {t(`app.timeline.${label}`)}
                  </p>
                  <p className="break-words">{value || "—"}</p>
                </div>
              ))}
            </div>
          </section>
        )}

        {waiting && selectedStep && approvalPanels}
        <Panel
          className="group/run-acceptance [&[data-slot=card]]:border-0 ring-1 ring-inset ring-border [&_[class~='group/workspace-panel-head']]:h-[36px] [&_[class~='group/workspace-panel-head']]:py-0 rounded-[10px]"
          title={t("pages.runs.detail.acceptanceConditions")}
          action={
            selectedStep ? (
              <span className="font-mono text-[8.5px] text-muted-foreground max-[1200px]:hidden">
                {t("app.timeline.evidenceHint")}
              </span>
            ) : undefined
          }
          meta={t("pages.runs.detail.valueRequiredConditions", {
            value0: detail?.criteria.length || 0,
          })}
        >
          {(detail?.criteria || []).map((c, i) => {
            const { check: evidence, artifactId } = criterionEvidence(detail, c.id);
            const verdict = ["changed", "unknown", "stale"].includes(detail?.freshness || "")
              ? "review"
              : detail?.verification?.assessments.find((x) => x.criterionId === c.id)?.outcome ||
                (evidence ? (evidence.passed ? "review" : "fail") : "review");
            return (
              <div key={c.id}>
                <Button
                  className="group/workspace-condition flex items-center gap-[12px] w-full [background:none] [border:0] [border-top:1px_solid_var(--line)] rounded-[0] p-[7px_14px] text-left whitespace-normal [&_>_span:nth-child(2)]:[flex:1] [&_>_span:nth-child(2)]:min-w-0 [&_>_span:last-child]:[text-align:right] [&_>_span:last-child]:shrink-0 [&_b]:text-[10.5px] [&_b]:font-normal [&_b]:leading-[13px] [&_b]:block [&_small]:flex [&_small]:items-center [&_small]:gap-[6px] [&_small]:[font:8px_/_11px_var(--mono)] [&_small]:text-muted-foreground [&_small]:mt-[5px] [&_small]:[overflow-wrap:anywhere] [&_>_span:last-child_small]:[justify-content:end] max-[760px]:p-[14px_12px] max-[760px]:gap-[9px] max-[760px]:[&_b]:text-[11px] max-[760px]:[&_small]:text-[8px] max-[760px]:[&_small]:block max-[760px]:[&_small_svg]:[display:inline] max-[760px]:[&_small_svg]:mr-[5px] [button&]:h-auto [button&]:min-h-[45px] [&_[data-slot=badge]]:h-[20px] [&_[data-slot=badge]]:min-h-[20px] [&_[data-slot=badge]]:py-0 [&_[data-slot=badge]]:text-[8.5px]"
                  key={c.id}
                  onClick={() => {
                    if (artifactId) openArtifact(artifactId);
                    else onStep(flow.steps.find((s) => s.operation === "testgen") || flow.steps[0]);
                  }}
                >
                  <span
                    className={
                      "group/workspace-micro w-[16px] shrink-0 font-mono text-[9px] font-normal leading-[12px] text-muted-foreground"
                    }
                  >
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  <span>
                    <b>{c.description}</b>
                    <small>
                      <Terminal size={10} />
                      {c.command.length
                        ? c.command.join(" ")
                        : c.methods
                            ?.map((method) =>
                              t(`pages.runs.verificationPlan.methodsList.${method}`),
                            )
                            .join(" · ")}{" "}
                      ·{" "}
                      {evidence?.output.split("\n").slice(0, 2).join(" · ") ||
                        t("pages.runs.detail.noCommandEvidenceYet")}
                    </small>
                  </span>
                  <span>
                    <Verdict value={verdict} />
                    {!selectedStep && <small>{t("pages.runs.detail.evidence")}</small>}
                  </span>
                </Button>
                <p className="px-4 pb-2 text-xs text-muted-foreground">
                  {
                    detail?.verification?.assessments.find((item) => item.criterionId === c.id)
                      ?.reason
                  }
                </p>
                {detail?.executionStatus === "completed" && c.scope !== "project" && (
                  <HumanAcceptance detail={detail} criterionId={c.id} />
                )}
              </div>
            );
          })}
          {!detail?.criteria.length && (
            <p
              className={
                "group/workspace-note px-[15px] pt-[7px] pb-[14px] text-[11px] leading-[18px] text-muted-foreground"
              }
            >
              {t("pages.runs.detail.noAcceptanceEvidenceIsAvailableYet")}
            </p>
          )}
        </Panel>
        {!!detail?.verification?.review?.findings?.length && (
          <Panel title={t("app.history.findings")} meta={t("app.history.findingsHelp")}>
            {detail.verification.review.findings.map((finding) => (
              <div key={finding.id} className="space-y-2 border-t border-border p-4">
                <strong>
                  {finding.id} · {finding.severity} · {finding.criterionId || "—"}
                </strong>
                <p>{finding.summary}</p>
                <p className="text-muted-foreground">
                  {finding.resolved ? t("app.history.resolved") : t("app.history.unresolved")}
                </p>
                <code>{finding.evidenceIds.join(", ")}</code>
              </div>
            ))}
          </Panel>
        )}
        {!selectedStep && !!detail?.artifacts.length && (
          <Panel
            className="rounded-[10px]"
            title={t("pages.runs.detail.recordedArtifacts")}
            meta={t("pages.runs.detail.sha256VerifiedOnRead")}
          >
            <div className="grid grid-cols-1 gap-[8px] p-[10px_14px_14px] min-[900px]:grid-cols-2">
              {detail.artifacts.map((a) => {
                const kind = artifactKind[a.kind] || artifactKind.command;
                const Icon = kind.icon;
                const name = a.relativePath.split(/[\\/]/).at(-1) || a.id.slice(-8);
                const at = new Date(a.createdAt).toLocaleTimeString([], {
                  hour: "2-digit",
                  minute: "2-digit",
                });
                return (
                  <button
                    type="button"
                    className="group/workspace-artifact-link flex w-full min-w-0 items-center gap-[10px] rounded-[8px] [border:1px_solid_var(--line)] bg-secondary/50 p-[9px_11px] text-left text-foreground [text-decoration:none] [transition:background_0.15s,_border-color_0.15s] [&:hover]:bg-secondary [&:hover]:[border-color:var(--line-strong)] [&:focus-visible]:[outline:2px_solid_var(--accent)] [&:focus-visible]:[outline-offset:2px]"
                    key={a.id}
                    data-shortcut={a.kind === "diff" ? "diff" : undefined}
                    onClick={(event) => {
                      event.currentTarget.focus();
                      openArtifact(a.id);
                    }}
                  >
                    <span
                      className={`flex size-[28px] shrink-0 items-center justify-center rounded-[7px] ${kind.chip}`}
                    >
                      <Icon size={14} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex min-w-0 items-center gap-[8px]">
                        <span className="truncate text-[11px] leading-[15px] text-foreground">
                          {name}
                        </span>
                        <Pill tone={kind.pill}>{displayValue(a.kind, t)}</Pill>
                      </span>
                      <span className="mt-[3px] flex items-center gap-[5px] whitespace-nowrap font-mono text-[8.5px] leading-[12px] text-muted-foreground">
                        <span>{formatSize(a.size)}</span>
                        <span>·</span>
                        <span>{a.digest.slice(0, 12)}</span>
                        <span>·</span>
                        <span>{at}</span>
                      </span>
                    </span>
                    <ChevronRight
                      size={13}
                      className="shrink-0 text-muted-foreground [transition:transform_0.15s] group-hover/workspace-artifact-link:translate-x-[2px]"
                    />
                  </button>
                );
              })}
            </div>
          </Panel>
        )}
        {!selectedStep && (
          <Panel
            title={t("pages.runs.detail.scopeOfThisEvidence")}
            meta={t("pages.runs.detail.readBeforeTrustingAPass")}
          >
            <ul>
              <li>{t("pages.runs.detail.checksApplyToTheRecordedWorktreeSnapshotNot")}</li>
              <li>{t("pages.runs.detail.aZeroExitCodeProvesTheCommandRanAs")}</li>
              <li>{t("pages.runs.detail.onlyTheExplicitlyRecordedChecksWerePerformedMissing")}</li>
            </ul>
          </Panel>
        )}
      </div>
      <SideColumn className={selectedStep ? "max-[1100px]:flex" : undefined}>
        {waiting && !selectedStep && approvalPanels}
        {selectedStep ? (
          <div className="sticky top-[74px] h-[calc(100dvh-92px)] min-h-[400px]">
            <button
              type="button"
              aria-label={t("app.viewer.resize")}
              className="absolute inset-y-0 -left-[4px] z-10 w-[8px] cursor-col-resize touch-none border-0 bg-transparent p-0 hover:bg-primary/20 max-[1100px]:hidden"
              onPointerDown={(event) => {
                event.preventDefault();
                event.currentTarget.setPointerCapture(event.pointerId);
              }}
              onPointerMove={(event) => {
                if (event.currentTarget.hasPointerCapture(event.pointerId))
                  setInspectorWidth((width) =>
                    Math.max(340, Math.min(720, window.innerWidth - 600, width - event.movementX)),
                  );
              }}
              onPointerUp={(event) => event.currentTarget.releasePointerCapture(event.pointerId)}
              onKeyDown={(event) => {
                if (["ArrowLeft", "ArrowRight"].includes(event.key)) {
                  event.preventDefault();
                  setInspectorWidth((width) =>
                    Math.max(340, Math.min(720, width + (event.key === "ArrowLeft" ? 20 : -20))),
                  );
                }
              }}
            />
            <StepInspector
              key={selectedStep.id}
              step={selectedStep}
              agent={detail?.workflow.studioSnapshot?.agents.find(
                (item) => item.id === selectedStep.agentId,
              )}
              detail={detail}
              onNavigate={onStep}
              onClose={() => setSelectedStep(null)}
              onTrace={onTrace}
              onArtifact={openArtifact}
            />
          </div>
        ) : (
          <>
            {!waiting && (
              <Panel
                title={t("pages.runs.detail.deliverySummary")}
                meta={t("pages.runs.detail.deliveryMd")}
              >
                <div className="group/workspace-delivery-list p-[0_15px_10px] [&_p]:flex [&_p]:gap-[8px] [&_p]:items-start [&_p]:text-[10px] [&_p]:text-subtle-foreground [&_p]:m-[9px_0] [&_p_svg]:shrink-0 [&_p_svg]:mt-[3px] [&_p_svg]:text-muted-foreground">
                  {[
                    t("pages.runs.detail.runState", {
                      status: displayValue(detail?.executionStatus || run.state, t),
                    }),
                    t("pages.runs.detail.executionStatus", {
                      status: displayValue(detail?.executionStatus || run.state, t),
                    }),
                    t("pages.runs.detail.valueCommandsPassedIndependentEvidenceReviewIsSeparate", {
                      value0: detail?.checks.filter((c) => c.passed).length || 0,
                    }),
                    t("pages.runs.detail.evidenceFreshnessValue", {
                      value0: displayValue(detail?.freshness || "not_available", t),
                    }),
                  ].map((t, _i) => (
                    <p key={t}>
                      <ShieldCheck size={13} />
                      {t}
                    </p>
                  ))}
                </div>
                <Button variant="primary" className="group/workspace-full w-full" onClick={onRerun}>
                  {t(
                    ["fail", "review"].includes(run.verdict) ||
                      ["failed", "interrupted"].includes(run.state)
                      ? "pages.runs.detail.repairAndRetry"
                      : "pages.runs.detail.reRunWithConfirmedInputs",
                  )}
                </Button>
              </Panel>
            )}
            <Panel title={t("pages.runs.detail.whereThingsAre")}>
              <DefinitionList>
                <dt>{t("pages.runs.detail.worktreeLabel")}</dt>
                <dd>
                  <Button
                    className="group/workspace-copy-value flex [background:none] [border:0] p-[0] text-left [font:9px_var(--mono)] text-subtle-foreground whitespace-normal [overflow-wrap:anywhere]"
                    onClick={() => navigator.clipboard.writeText(detail?.worktree || "")}
                  >
                    {detail?.worktree || t("pages.runs.detail.notCreated")}
                    <Copy size={11} />
                  </Button>
                </dd>
                <dt>{t("pages.runs.detail.baseCommit")}</dt>
                <dd>{detail?.baseCommit?.slice(0, 12) || "—"}</dd>
                <dt>{t("pages.runs.detail.eventLog")}</dt>
                <dd>
                  <Button variant="workspaceText" onClick={onTrace}>
                    {t("pages.runs.detail.run")} {run.id.slice(-8)}
                    {t("pages.runs.detail.jsonl")}
                    <ArrowUpRight size={11} />
                  </Button>
                </dd>
              </DefinitionList>
            </Panel>
            <EffortPanel detail={detail} />
            <div className="group/workspace-safety [background:var(--pass-tint-soft)] [border:1px_solid_var(--pass-tint-line)] rounded-[8px] flex items-start gap-[10px] p-[12px] mt-[13px] [&_>_svg]:shrink-0 [&_>_svg]:text-success-foreground [&_>_svg]:mt-[2px] [&_p]:text-[10px] [&_p]:text-subtle-foreground [[data-theme=light]_&]:[background:var(--pass-tint-soft)] [[data-theme=light]_&]:[border-color:var(--pass-tint-line)]">
              <ShieldCheck size={14} />
              <p>{t("pages.runs.detail.nothingWasCommittedPushedMergedOrDeployedTheWorktree")}</p>
            </div>
          </>
        )}
      </SideColumn>
    </WorkspaceColumns>
  );
}
export default function Page() {
  const { setChosenProject } = useWorkspaceUiStore(
    useShallow((s) => ({
      setChosenProject: s.setChosenProject,
    })),
  );

  const { t } = useTranslation();

  const { run, stepFlow, detail, approve, start, open, detailQuery } = useWorkspace();
  return run && detail ? (
    <RunView
      run={run}
      flow={stepFlow}
      detail={detail}
      onApprove={() => approve.mutate()}
      onRerun={() => {
        setChosenProject(run.project);
        start(run.project, stepFlow.id, detail);
      }}
      onTrace={() => open("trace")}
      onStop={() => open("stop")}
      busy={approve.isPending}
    />
  ) : detailQuery.isError ? (
    <Empty
      title={t("pages.runs.detail.unableToReadThisRun")}
      description={t("pages.runs.detail.retryToReconnect")}
      action={<Button onClick={() => detailQuery.refetch()}>{t("pages.runs.detail.retry")}</Button>}
    />
  ) : (
    <Empty
      title={t("pages.runs.detail.readingRunRecord")}
      description={t("pages.runs.detail.fetchingFrozenExecutionEvents")}
    />
  );
}
