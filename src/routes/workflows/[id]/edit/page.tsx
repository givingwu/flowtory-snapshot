import {
  ArrowDown,
  ArrowUp,
  ArrowUpRight,
  Check,
  FileCode,
  FileText,
  GripVertical,
  LockKeyhole,
  Plus,
  ShieldCheck,
  Trash2,
  TriangleAlert,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { useShallow } from "zustand/react/shallow";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { JsonEditor } from "@/components/workspace/capabilities";
import { DraftNotice } from "@/components/workspace/draft-guard";
import { Pill } from "@/components/workspace/ui";
import { useSessionDraft } from "@/hooks/use-session-draft";
import { useWorkspace } from "@/hooks/use-workspace-context";
import { displayValue } from "@/i18n";
import { type Agent, compile, type Flow, type FlowStep } from "@/lib/workflow-model";
import { FlowEditorDraft } from "@/shared/editor-drafts.mts";
import { useWorkspaceUiStore } from "@/stores/workspace-ui";
export function FlowEditor({
  flow,
  agents,
  librarySkills = [],
  onSave,
  onCancel,
  onStep,
  isNew = false,
}: {
  flow: Flow;
  isNew?: boolean;
  agents: Agent[];
  librarySkills?: Agent["skills"];
  onSave: (f: Flow) => unknown;
  onCancel: () => void;
  onStep: (s: FlowStep) => void;
}) {
  const { t } = useTranslation();

  const [invalidConfigs, setInvalidConfigs] = useState<Record<string, boolean>>({});
  const session = useSessionDraft(`flow:${flow.id}:${flow.version}`, flow, FlowEditorDraft, {
    extraDirty: Object.values(invalidConfigs).some(Boolean),
  });
  const { draft, setDraft } = session;
  const [selected, setSelected] = useState(0),
    [saveError, setSaveError] = useState("");
  const [actionsHost, setActionsHost] = useState<HTMLElement | null>(null);
  useEffect(() => {
    setActionsHost(document.getElementById("workspace-editor-actions"));
  }, []);
  const current = draft.steps[selected];
  const boundAgent = agents.find((agent) => agent.id === current.agentId);
  function patch(value: Partial<FlowStep>) {
    setSaveError("");
    setDraft((d) => ({
      ...d,
      steps: d.steps.map((s, i) => (i === selected ? { ...s, ...value } : s)),
    }));
  }
  function move(direction: number) {
    const target = selected + direction;
    if (target < 0 || target >= draft.steps.length) return;
    setDraft((d) => {
      const next = [...d.steps];
      [next[selected], next[target]] = [next[target], next[selected]];
      return { ...d, steps: next };
    });
    setSelected(target);
  }
  const editorActions = (
    <div className="flex flex-wrap items-center gap-[8px]">
      <span className="flex h-[22px] items-center gap-[5px] rounded-[4px] bg-review-tint px-[8px] font-mono text-[9px] text-warning-foreground max-[760px]:hidden">
        <i className="size-[5px] rounded-full bg-current" />
        {t("pages.workflows.editor.unsavedDraftOfV1")}
        {isNew ? 1 : flow.version + 1}
      </span>
      <Button
        onClick={() => {
          session.clear();
          onCancel();
        }}
      >
        {t("pages.workflows.editor.discard")}
      </Button>
      <Button
        data-shortcut="save"
        variant="primary"
        disabled={!draft.react && draft.steps.some((step) => invalidConfigs[step.id])}
        onClick={() => {
          try {
            const next = {
              ...draft,
              executionTemplate: undefined,
              lifecycle: draft.lifecycle ? ("draft" as const) : undefined,
              version: isNew ? 1 : flow.version + 1,
            };
            compile(
              { ...next, lifecycle: "promoted", detourPolicy: next.detourPolicy },
              agents,
              librarySkills,
            );
            void session
              .save(() => onSave(next))
              .catch((error: Error) => setSaveError(error.message));
          } catch (error) {
            setSaveError((error as Error).message);
          }
        }}
      >
        {t("pages.workflows.editor.saveAsV1")}
        {isNew ? 1 : flow.version + 1}
      </Button>
    </div>
  );
  const [inputOpen, setInputOpen] = useState(false);
  const [inputText, setInputText] = useState("");
  useEffect(() => {
    setInputOpen(false);
    setInputText("");
  }, [current.id]);
  const dragged = useRef<string | null>(null);
  const [crumbHost, setCrumbHost] = useState<HTMLElement | null>(null);
  useEffect(() => setCrumbHost(document.getElementById("workspace-editor-crumb")), []);
  const verification = ["testgen", "verification"].includes(current.operation);
  const gateBefore = ["testgen", "ci", "deploy", "release"].includes(current.operation);
  const earlier = draft.steps.slice(0, selected);
  const addInput = (value: string) => {
    const next = value.trim();
    if (next && !current.inputs.includes(next)) patch({ inputs: [...current.inputs, next] });
    setInputText("");
    setInputOpen(false);
  };
  function reorder(from: number, target: number) {
    if (from < 0 || target < 0 || from === target) return;
    const selectedId = current.id;
    const steps = [...draft.steps];
    const [item] = steps.splice(from, 1);
    steps.splice(target, 0, item);
    setDraft((d) => ({ ...d, steps }));
    setSelected(steps.findIndex((s) => s.id === selectedId));
  }
  const formField =
    "m-0 grid min-w-0 gap-[4px] font-mono text-[8.5px] font-normal leading-[11px] tracking-[0.3px] text-muted-foreground [&_input]:m-0 [&_input]:h-[30px] [&_input]:min-h-0 [&_input]:text-[10px] [&_select]:m-0 [&_select]:h-[30px] [&_select]:min-h-0 [&_select]:text-[10px]";
  const card = "min-w-0 rounded-[10px] bg-card px-[14px] py-[13px] ring-1 ring-inset ring-border";
  const modeSwitch = !draft.adoptedFromRunId && !draft.detourPolicy && (
    <div className="mt-4 border-t border-border pt-3">
      <label className="flex items-center justify-between gap-2 text-xs font-medium">
        {t("pages.workflows.editor.react")}
        <Switch
          size="sm"
          checked={!!draft.react}
          onCheckedChange={(checked) => {
            setSaveError("");
            setDraft((d) => ({ ...d, react: checked || undefined }));
          }}
        />
      </label>
      <p className="mt-2 text-[11px] leading-4 text-muted-foreground">
        {t("pages.workflows.editor.reactDescription")}
      </p>
    </div>
  );
  if (draft.react)
    return (
      <section data-testid="workflow-editor" className="mx-auto grid max-w-3xl gap-4">
        <DraftNotice
          restored={session.restored}
          unavailable={session.unavailable}
          onDiscard={session.discard}
        />
        {modeSwitch}
        <div className="grid gap-3" data-testid="bot-roster">
          <h1 className="text-lg font-semibold">{t("pages.workflows.editor.react")}</h1>
          {agents
            .filter((a) => !a.archived)
            .map((a) => (
              <section key={a.id} className={card}>
                <h2 className="text-sm font-semibold">{a.name}</h2>
                <p className="my-1 text-sm">{a.purpose}</p>
                <p className="text-xs text-muted-foreground">
                  {[
                    ...a.skills.filter((s) => s.enabled !== false).map((s) => s.name),
                    ...a.mcpBindings.flatMap((b) => b.tools),
                  ].join(" · ")}
                </p>
              </section>
            ))}
        </div>
        {saveError && <p role="alert">{saveError}</p>}
        {actionsHost ? createPortal(editorActions, actionsHost) : editorActions}
      </section>
    );
  return (
    <div
      data-testid="workflow-editor"
      className="group/workspace-editor-layout -mx-[28px] -mt-[24px] grid grid-cols-[288px_minmax(0,1fr)] max-[1200px]:-mx-[22px] max-[1200px]:-mt-[22px] max-[1200px]:grid-cols-[240px_minmax(0,1fr)] max-[760px]:-mx-[16px] max-[760px]:-mt-[20px] max-[760px]:grid-cols-1"
    >
      <aside
        data-testid="workflow-step-rail"
        className="sticky top-[56px] h-[calc(100dvh-56px)] min-w-0 self-start overflow-auto border-r border-border bg-card px-[12px] py-[14px] max-[760px]:static max-[760px]:h-auto max-[760px]:border-r-0 max-[760px]:border-b"
      >
        <header className="flex h-[23px] items-start gap-[8px] px-[4px] pb-[8px]">
          <h2 className="text-[12px] leading-[15px]">{t("pages.workflows.editor.steps")}</h2>
          <span className="font-mono text-[9px] leading-[12px] text-muted-foreground">
            {draft.steps.length}
          </span>
        </header>
        <div className="group/workspace-edit-step-list grid gap-[2px]">
          {draft.steps.map((step, i) => (
            <fieldset
              key={step.id}
              aria-label={step.name}
              data-editor-step={step.id}
              data-selected={selected === i}
              onDragOver={(event) => event.preventDefault()}
              onDrop={(event) => {
                event.preventDefault();
                const from = draft.steps.findIndex((s) => s.id === dragged.current);
                reorder(from, i);
                dragged.current = null;
              }}
              className={`m-0 flex h-[44px] min-w-0 border-0 items-center gap-[8px] rounded-[5px] p-[8px] ${selected === i ? "bg-secondary" : "hover:bg-secondary/60"}`}
            >
              <span
                className={`h-[16px] w-[2px] shrink-0 rounded-[1px] ${selected === i ? "bg-primary" : "bg-transparent"}`}
              />
              <Button
                aria-pressed={selected === i}
                onClick={() => setSelected(i)}
                className="h-auto min-w-0 flex-1 justify-start gap-[8px] rounded-none border-0 bg-transparent p-0 text-left"
              >
                <span
                  className={`shrink-0 font-mono text-[9px] ${selected === i ? "text-accent-text" : "text-muted-foreground"}`}
                >
                  {String(i + 1).padStart(2, "0")}
                </span>
                <span className="min-w-0 flex-1">
                  <b
                    className={`block truncate text-[11.5px] font-normal leading-[14px] ${selected === i ? "text-foreground" : "text-subtle-foreground"}`}
                  >
                    {step.name}
                  </b>
                  <small className="mt-[2px] block truncate font-mono text-[8.5px] leading-[12px] text-muted-foreground">
                    {agents.find((a) => a.id === step.agentId)?.name ||
                      t("pages.workflows.editor.missingAgent")}
                  </small>
                </span>
              </Button>
              {step.gate && (
                <TriangleAlert
                  className="size-[11px] shrink-0 text-warning-foreground"
                  aria-label={t("pages.workflows.designEditor.humanGate")}
                />
              )}
              <Button
                draggable
                onDragStart={(event) => {
                  dragged.current = step.id;
                  event.dataTransfer.effectAllowed = "move";
                  event.dataTransfer.setData("text/plain", step.id);
                }}
                onDragEnd={() => {
                  dragged.current = null;
                }}
                onKeyDown={(event) => {
                  if (!["ArrowUp", "ArrowDown"].includes(event.key)) return;
                  event.preventDefault();
                  const target = i + (event.key === "ArrowUp" ? -1 : 1);
                  if (target >= 0 && target < draft.steps.length) reorder(i, target);
                }}
                aria-label={t("pages.workflows.designEditor.reorder", {
                  name: t("pages.workflows.designEditor.sourceStep", {
                    number: String(i + 1).padStart(2, "0"),
                  }),
                })}
                className="h-[20px] w-[11px] cursor-grab border-0 bg-transparent p-0 text-muted-foreground active:cursor-grabbing"
              >
                <GripVertical className="size-[11px]" />
              </Button>
            </fieldset>
          ))}
        </div>
        <Button
          data-shortcut="add"
          className="mt-[2px] h-[33px] w-full justify-start gap-[7px] rounded-none border-0 bg-transparent px-[8px] py-[9px] text-[12px] font-normal text-subtle-foreground"
          onClick={() => {
            setDraft((d) => ({
              ...d,
              steps: [
                ...d.steps,
                {
                  ...d.steps[0],
                  id: crypto.randomUUID(),
                  name: t("pages.workflows.editor.newStep"),
                  gate: false,
                  parallel: false,
                  operation: "summary",
                  config: {},
                  description: "",
                  inputs: [],
                  produces: "summary.md",
                  conditionMapped: true,
                },
              ],
            }));
            setSelected(draft.steps.length);
          }}
        >
          <Plus size={12} />
          {t("pages.workflows.editor.addStep")}
        </Button>
        <p className="mt-[2px] text-[10px] leading-[14px] text-muted-foreground">
          {t("pages.workflows.designEditor.reorderHint")}
        </p>
        {modeSwitch}
      </aside>
      <section className="min-w-0 px-[26px] py-[20px] max-[760px]:px-[16px]">
        <DraftNotice
          restored={session.restored}
          unavailable={session.unavailable}
          onDiscard={session.discard}
        />
        <header
          data-testid="workflow-editor-heading"
          className="mb-[14px] flex min-h-[59px] items-center gap-[12px]"
        >
          <span className="grid size-[36px] shrink-0 place-items-center rounded-[9px] bg-pass-tint text-success-foreground">
            {verification ? <ShieldCheck size={17} /> : <FileText size={17} />}
          </span>
          <div className="min-w-0 flex-1">
            <h1 className="flex flex-wrap items-center gap-[8px] text-[18px] font-semibold leading-[22px] tracking-[-0.2px] [&_[data-slot=badge]]:h-[20px] [&_[data-slot=badge]]:py-0 [&_[data-slot=badge]]:text-[9px]">
              <span className="sr-only">{t("pages.workflows.editor.editWorkflow")} · </span>
              {current.name}
              <Pill>{displayValue(current.operation, t)}</Pill>
              <Pill tone="accent">{t("pages.workflows.editor.required")}</Pill>
            </h1>
            <p className="mt-[3px] max-w-[560px] text-[11.5px] leading-[1.45] text-subtle-foreground">
              {current.description}
            </p>
          </div>
          <label
            title={t("pages.workflows.designEditor.requiredNote")}
            className="m-0 flex shrink-0 items-center gap-[8px] font-mono text-[9.5px] text-muted-foreground max-[760px]:hidden"
          >
            {t("pages.workflows.designEditor.enabled")}
            <Switch checked disabled aria-label={t("pages.workflows.designEditor.enabled")} />
          </label>
        </header>
        <div className="grid gap-[14px]">
          <section data-testid="workflow-agent-card" className={`${card} grid gap-[11px]`}>
            <h2 className="text-[11.5px] font-semibold leading-[14px]">
              {t("pages.workflows.designEditor.agentRuntime")}
            </h2>
            <div className="grid grid-cols-4 gap-[10px] max-[1200px]:grid-cols-2 max-[760px]:grid-cols-1">
              <label className={formField}>
                {t("pages.workflows.editor.agent")}
                <NativeSelect
                  value={current.agentId}
                  onChange={(e) => patch({ agentId: e.target.value })}
                >
                  {agents
                    .filter((a) => !a.archived)
                    .map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                </NativeSelect>
              </label>
              {[
                [
                  t("pages.workflows.editor.runtime"),
                  boundAgent
                    ? boundAgent.runtime === "claude"
                      ? "Claude Code CLI"
                      : "Codex CLI"
                    : "—",
                ],
                [
                  t("pages.workflows.editor.model"),
                  boundAgent?.model || t("pages.agents.editor.localDefault"),
                ],
              ].map(([label, value]) => (
                <div key={label} className={formField}>
                  <span>{label}</span>
                  <p
                    className="flex h-[30px] min-w-0 items-center gap-[6px] rounded-[6px] border border-border bg-secondary px-[8px] font-mono text-[10px] tracking-normal text-foreground"
                    title={
                      boundAgent
                        ? t("pages.workflows.editor.fromAgent", {
                            name: boundAgent.name,
                            version: boundAgent.version,
                          })
                        : ""
                    }
                  >
                    <LockKeyhole className="size-[11px] shrink-0 text-muted-foreground" />
                    <span className="truncate">
                      {value}
                      {boundAgent &&
                        ` · ${t("pages.workflows.editor.fromAgent", { name: boundAgent.name, version: boundAgent.version })}`}
                    </span>
                  </p>
                </div>
              ))}
              <label className={formField}>
                {t("pages.workflows.editor.timeout")}
                <Input
                  aria-label={t("pages.workflows.editor.timeout")}
                  type="number"
                  min={0.1}
                  max={60}
                  step={0.1}
                  value={current.budget}
                  onChange={(e) => patch({ budget: Number(e.target.value) })}
                />
              </label>
            </div>
            <div className="flex min-h-[28px] items-center gap-[9px] text-[10.5px] leading-[14px] text-subtle-foreground">
              <LockKeyhole className="size-[14px] shrink-0 text-muted-foreground" />
              <p>{boundAgent?.context || "—"}</p>
            </div>
            <p className="text-[8.5px] leading-[10px] text-muted-foreground">
              {t("pages.workflows.editor.agentContractNote", { name: boundAgent?.name || "—" })}{" "}
              {boundAgent &&
                t("pages.workflows.designEditor.agentLimit", { minutes: boundAgent.timeout })}
            </p>
          </section>
          <section className={card}>
            <header className="mb-[9px] flex flex-wrap items-center gap-[8px]">
              <h2 className="text-[11.5px] font-semibold leading-[14px]">
                {t("pages.workflows.designEditor.inputs")}
              </h2>
              <span className="font-mono text-[8.5px] leading-[11px] text-muted-foreground">
                {t("pages.workflows.designEditor.inputsHint")}
              </span>
            </header>
            <div className="flex flex-wrap items-center gap-[7px]">
              {[...new Set(current.inputs)].map((input) => {
                const source = earlier.findIndex((step) =>
                  step.produces
                    .split(/[·,]/)
                    .map((x) => x.trim())
                    .includes(input),
                );
                return (
                  <span
                    key={input}
                    className="flex h-[24px] max-w-full items-center gap-[6px] rounded-[5px] border border-border bg-secondary px-[8px] font-mono"
                  >
                    <FileCode className="size-[10px] shrink-0 text-muted-foreground" />
                    <span className="truncate text-[9.5px]">{input}</span>
                    {source >= 0 && (
                      <small className="shrink-0 text-[8.5px] text-muted-foreground">
                        {t("pages.workflows.designEditor.sourceStep", {
                          number: String(source + 1).padStart(2, "0"),
                        })}
                      </small>
                    )}
                    <Button
                      aria-label={t("pages.workflows.designEditor.removeInput", { name: input })}
                      onClick={() =>
                        patch({ inputs: current.inputs.filter((value) => value !== input) })
                      }
                      className="h-[14px] w-[12px] shrink-0 border-0 bg-transparent p-0 text-muted-foreground"
                    >
                      <X className="size-[9px]" />
                    </Button>
                  </span>
                );
              })}
              <Button
                aria-expanded={inputOpen}
                onClick={() => setInputOpen(!inputOpen)}
                className="h-[24px] gap-[6px] rounded-[5px] border border-dashed border-input bg-transparent px-[8px] py-0 font-mono text-[9px] font-normal text-muted-foreground"
              >
                <Plus className="size-[10px]" />
                {t("pages.workflows.designEditor.addInput")}
              </Button>
            </div>
            {inputOpen && (
              <div className="mt-[9px] flex flex-wrap gap-[7px]">
                <Input
                  aria-label={t("pages.workflows.designEditor.inputName")}
                  list={`inputs-${current.id}`}
                  value={inputText}
                  onChange={(e) => setInputText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      addInput(inputText);
                    }
                  }}
                  className="h-[28px] min-h-0 min-w-0 flex-1 text-[10px]"
                />
                <datalist id={`inputs-${current.id}`}>
                  {earlier.map((step) => (
                    <option key={step.id} value={step.produces}>
                      {step.name}
                    </option>
                  ))}
                </datalist>
                <Button
                  onClick={() => addInput(inputText)}
                  disabled={!inputText.trim()}
                  className="h-[28px] text-[10px]"
                >
                  {t("pages.workflows.designEditor.addInput")}
                </Button>
              </div>
            )}
          </section>
          {[
            "mcp",
            "skill",
            "command",
            "ci",
            "deploy",
            "release",
            "observe",
            "branch",
            "repeat",
            "parallel-analysis",
          ].includes(current.operation) && (
            <section className={card}>
              <h2 className="mb-[9px] text-[11.5px] font-semibold">
                {t("pages.workflows.editor.operation")}
              </h2>
              {current.operation === "skill" && (
                <NativeSelect
                  aria-label={t("pages.agents.list.skillLibrary")}
                  value={String(current.config.skillId || "")}
                  onChange={(e) =>
                    patch({ config: { ...current.config, skillId: e.target.value } })
                  }
                >
                  <option value="">—</option>
                  {[...(boundAgent?.skills || []), ...librarySkills].map((skill) => (
                    <option key={skill.id} value={skill.id}>
                      {skill.name}
                    </option>
                  ))}
                </NativeSelect>
              )}
              <JsonEditor
                key={current.id + current.operation}
                label={
                  ["branch", "repeat", "parallel-analysis"].includes(current.operation)
                    ? t("pages.workflows.editor.controlConfig")
                    : current.operation === "mcp"
                      ? t("pages.workflows.editor.configServeridToolArguments")
                      : current.operation === "skill"
                        ? t("pages.workflows.editor.configSkillid")
                        : t("pages.workflows.editor.configArgvCommandArgEnvironmentid")
                }
                value={current.config}
                onValidityChange={(valid) =>
                  setInvalidConfigs((previous) => ({ ...previous, [current.id]: !valid }))
                }
                onChange={(value) => {
                  if (!value || typeof value !== "object" || Array.isArray(value)) throw Error();
                  patch({ config: value as Record<string, unknown> });
                }}
              />
            </section>
          )}
          {verification && (
            <section className={card}>
              <h2 className="mb-[9px] text-[11.5px] font-semibold leading-[14px]">
                {t("pages.workflows.editor.verificationRules")}
              </h2>
              <ul className="m-0 grid list-none gap-[9px] p-0 text-[10.5px] leading-[16px] text-subtle-foreground">
                {["fresh", "match", "condition", "unavailable"].map((rule) => (
                  <li key={rule} className="flex items-center gap-[9px]">
                    <span className="grid size-[14px] shrink-0 place-items-center rounded-[3px] bg-accent-tint text-accent-text">
                      <Check className="size-[10px]" />
                    </span>
                    {t(`pages.workflows.editor.rules.${rule}`)}
                  </li>
                ))}
              </ul>
              <p className="mt-[9px] flex gap-[7px] rounded-[5px] bg-review-tint px-[9px] py-[7px] text-[9.5px] leading-[14px] text-warning-foreground">
                <TriangleAlert className="size-[11px] shrink-0" />
                {t("pages.workflows.editor.rules.note")}
              </p>
            </section>
          )}
          <section className={card}>
            <header className="mb-[9px] flex items-center gap-[8px] [&_[data-slot=badge]]:h-[20px] [&_[data-slot=badge]]:py-0 [&_[data-slot=badge]]:text-[9px]">
              <h2 className="text-[11.5px] font-semibold leading-[14px]">
                {t("pages.workflows.designEditor.humanGate")}
              </h2>
              {current.gate && (
                <Pill tone="review">{t("pages.workflows.designEditor.stopsRun")}</Pill>
              )}
            </header>
            <fieldset
              className="m-0 grid min-w-0 gap-[9px] border-0 p-0"
              aria-label={t("pages.workflows.designEditor.humanGate")}
            >
              {([true, "conditional", false] as const).map((value) => (
                <label
                  key={String(value)}
                  title={
                    value === "conditional"
                      ? t("pages.workflows.designEditor.conditionalUnavailable")
                      : undefined
                  }
                  className={`m-0 flex min-h-[28px] items-center gap-[9px] rounded-[6px] border px-[8px] py-[6px] text-[11px] font-normal leading-[14px] ${current.gate === value ? "border-input bg-secondary text-foreground" : "border-transparent text-subtle-foreground"} ${value === "conditional" ? "opacity-50" : ""}`}
                >
                  <input
                    className="m-0 size-[14px] shrink-0 accent-primary"
                    type="radio"
                    name={`gate-${current.id}`}
                    checked={current.gate === value}
                    disabled={value === "conditional"}
                    onChange={() => {
                      if (typeof value === "boolean") patch({ gate: value });
                    }}
                  />
                  <span>
                    {value === true
                      ? t(
                          gateBefore
                            ? "pages.workflows.designEditor.alwaysBefore"
                            : "pages.workflows.designEditor.alwaysAfter",
                        )
                      : t(
                          value === "conditional"
                            ? "pages.workflows.designEditor.conditional"
                            : "pages.workflows.designEditor.never",
                        )}
                  </span>
                  <small className="font-mono text-[8.5px] text-muted-foreground max-[1200px]:hidden">
                    {t(
                      value === true
                        ? "pages.workflows.designEditor.gateEveryTime"
                        : value === "conditional"
                          ? "pages.workflows.designEditor.conditionalUnavailable"
                          : "pages.workflows.designEditor.evidenceRequired",
                    )}
                  </small>
                </label>
              ))}
            </fieldset>
            <div className="mt-[9px] flex flex-wrap items-center gap-[10px] pt-[6px] shadow-[inset_0_1px_0_var(--line)] [&_[data-slot=native-select-wrapper]]:w-auto">
              <span className="font-mono text-[9px] text-muted-foreground">
                {t("pages.workflows.designEditor.onFailure")}
              </span>
              <NativeSelect
                aria-label={t("pages.workflows.designEditor.onFailure")}
                value="stop"
                disabled
                className="h-[28px] min-h-0 w-auto text-[9.5px]"
              >
                <option value="stop">{t("pages.workflows.designEditor.noRetry")}</option>
              </NativeSelect>
              <span className="font-mono text-[8.5px] text-muted-foreground">
                {t("pages.workflows.designEditor.retryNote")}
              </span>
            </div>
          </section>
          <section className={card}>
            <header className="mb-[8px] flex items-center gap-[8px]">
              <h2 className="text-[11.5px] font-semibold leading-[14px]">
                {t("pages.workflows.designEditor.output")}
              </h2>
              <span className="font-mono text-[8.5px] text-muted-foreground">
                {t("pages.workflows.designEditor.outputHint")}
              </span>
            </header>
            <pre className="m-0 overflow-auto rounded-[7px] px-[11px] py-[9px] ring-1 ring-inset ring-border font-mono text-[9.5px] leading-[15px] text-subtle-foreground">
              {verification
                ? "evidence[]: { criterionId, argv, exitCode, collectedAt, artifactIds }\nassessments[]: { criterionId, outcome, evidenceIds, reason }\nlimitations[]: scope of what these checks cover"
                : t("pages.workflows.editor.outputNote")}
            </pre>
          </section>
          <details
            key={current.id}
            open={isNew || selected === 0}
            className="rounded-[10px] border border-border bg-card"
          >
            <summary className="cursor-pointer px-[14px] py-[10px] text-[11px] font-medium">
              {t("pages.workflows.editor.identity")}
            </summary>
            <div className="grid gap-[12px] px-[14px] pb-[14px] min-[1100px]:grid-cols-2">
              <label className={formField}>
                {t("pages.workflows.editor.workflowName")}
                <Input
                  value={draft.name}
                  onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))}
                />
              </label>
              <label className={formField}>
                {t("pages.workflows.editor.stepId")}
                <Input readOnly value={current.id} />
              </label>
              <label className={formField}>
                {t("pages.workflows.editor.stepName")}
                <Input value={current.name} onChange={(e) => patch({ name: e.target.value })} />
              </label>
              <label className={formField}>
                {t("pages.workflows.editor.operation")}
                <NativeSelect
                  value={current.operation}
                  onChange={(e) =>
                    patch({ operation: e.target.value as FlowStep["operation"], config: {} })
                  }
                >
                  {[
                    "approval",
                    "analysis",
                    "planning",
                    "implementation",
                    "testgen",
                    "verification",
                    "summary",
                    "mcp",
                    "skill",
                    "command",
                    "ci",
                    "deploy",
                    "release",
                    "observe",
                    "branch",
                    "repeat",
                    "parallel-analysis",
                  ].map((op) => (
                    <option key={op} value={op}>
                      {displayValue(op, t)}
                    </option>
                  ))}
                </NativeSelect>
              </label>
              <label className={formField}>
                {t("pages.workflows.editor.produces")}
                <Input
                  value={current.produces}
                  onChange={(e) => patch({ produces: e.target.value })}
                />
              </label>
              <label className={`${formField} col-span-full`}>
                {t("pages.workflows.editor.description")}
                <Textarea
                  rows={3}
                  value={current.description}
                  onChange={(e) => patch({ description: e.target.value })}
                />
              </label>
              <label className={`${formField} col-span-full`}>
                {t("pages.workflows.editor.inputsCommaSeparated")}
                <Input
                  value={current.inputs.join(", ")}
                  onChange={(e) =>
                    patch({
                      inputs: e.target.value
                        .split(",")
                        .map((x) => x.trim())
                        .filter(Boolean),
                    })
                  }
                />
              </label>
              <label className="m-0 flex items-center gap-[8px] text-[10px]">
                <Checkbox
                  checked={current.parallel}
                  onCheckedChange={(value) => patch({ parallel: value === true })}
                />
                {t("pages.workflows.editor.parallelAcceptanceChecksUpTo4ConcurrentProcesses")}
              </label>
              <label className="m-0 flex items-center gap-[8px] text-[10px]">
                <Checkbox
                  checked={current.conditionMapped}
                  onCheckedChange={(value) => patch({ conditionMapped: value === true })}
                />
                {t("pages.workflows.editor.outputMappedToAnAcceptanceCondition")}
              </label>
              <div className="col-span-full flex flex-wrap gap-[6px]">
                <Button
                  aria-label={t("pages.workflows.editor.moveStepUp")}
                  disabled={selected === 0}
                  onClick={() => move(-1)}
                >
                  <ArrowUp size={13} />
                </Button>
                <Button
                  aria-label={t("pages.workflows.editor.moveStepDown")}
                  disabled={selected === draft.steps.length - 1}
                  onClick={() => move(1)}
                >
                  <ArrowDown size={13} />
                </Button>
                <Button
                  variant="workspaceDangerLink"
                  data-shortcut="delete"
                  aria-label={t("pages.workflows.editor.removeStep")}
                  disabled={draft.steps.length === 1}
                  onClick={() => {
                    setDraft((d) => ({ ...d, steps: d.steps.filter((_, i) => i !== selected) }));
                    setSelected(Math.max(0, selected - 1));
                  }}
                >
                  <Trash2 size={13} />
                </Button>
                <Button onClick={() => onStep(current)}>
                  <ArrowUpRight size={13} />
                  {t("pages.workflows.editor.inspectContract")}
                </Button>
              </div>
            </div>
          </details>
        </div>
        {saveError && (
          <p role="alert" className="mt-[14px] text-warning-foreground">
            {saveError}
          </p>
        )}
        {actionsHost ? (
          createPortal(editorActions, actionsHost)
        ) : (
          <div className="mt-[14px]">{editorActions}</div>
        )}
        {crumbHost &&
          createPortal(
            <span className="font-mono text-[12px]">
              {t("pages.workflows.designEditor.sourceStep", {
                number: String(selected + 1).padStart(2, "0"),
              })}
            </span>,
            crumbHost,
          )}
      </section>
    </div>
  );
}

export default function Page() {
  const { setDrawer } = useWorkspaceUiStore(useShallow((s) => ({ setDrawer: s.setDrawer })));

  const { id, selected, store, saveFlow, nav, flowDraft, discardFlowDraft } = useWorkspace();
  return (
    <FlowEditor
      key={id}
      flow={selected}
      isNew={flowDraft?.id === id}
      agents={store.agents}
      librarySkills={store.skills}
      onSave={saveFlow}
      onCancel={() => (flowDraft?.id === id ? discardFlowDraft() : nav("workflows/" + id))}
      onStep={setDrawer}
    />
  );
}
