import {
  ChevronDown,
  ChevronRight,
  CircleHelp,
  Clock3,
  Plus,
  Sparkles,
  Terminal,
  Trash2,
  TriangleAlert,
} from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { z } from "zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { FormSection } from "@/components/workspace/page";
import { Panel } from "@/components/workspace/ui";
import { scriptProfile, summarizeVerification } from "@/lib/verification-plan";
import { suggestFromTask } from "@/shared/acceptance.mts";
import type { Criterion, PlannedCheck } from "@/shared/contracts.mts";
import type { ProjectScripts } from "@/shared/project-scripts.mts";

export type ConditionDraft = z.infer<typeof Criterion> & { selected: boolean };
export type CheckDraft = z.infer<typeof PlannedCheck>;
export const newCondition = (): ConditionDraft => ({
  id: crypto.randomUUID(),
  selected: true,
  description: "",
  command: [],
  kind: "command",
  reports: [],
  required: true,
  scope: "task",
  category: "general",
  methods: ["manual"],
  origin: "user",
});
const methods = [
  "e2e",
  "screenshot",
  "api",
  "unit",
  "integration",
  "review",
  "manual",
  "command",
] as const;
const tinyButton = "h-[26px]! min-h-[26px] gap-[5px] rounded-[7px] px-[10px] text-[11.5px]!";
const countChip =
  "rounded-[4px] bg-muted px-[6px] py-[2px] font-mono text-[9.5px] text-muted-foreground";
const footerButton =
  "h-auto min-h-[34px] w-full justify-start gap-[7px] rounded-none border-0 border-t border-border bg-secondary px-[14px] py-[9px] text-left text-[11.5px] font-normal text-muted-foreground whitespace-normal";

/** Planning edits only change a draft; the parent invalidates preview whenever this draft changes. */
export function AcceptanceEditor({
  task,
  conditions,
  checks,
  scripts,
  loading,
  error,
  onConditions,
  onChecks,
}: {
  task: string;
  conditions: ConditionDraft[];
  checks: CheckDraft[];
  scripts: ProjectScripts["scripts"];
  loading: boolean;
  error: string;
  onConditions: (value: ConditionDraft[]) => void;
  onChecks: (value: CheckDraft[]) => void;
}) {
  const { t, i18n } = useTranslation();
  const tr = (key: string, values?: Record<string, number | string>) =>
    t(`pages.runs.planUi.${key}`, values || {});
  const old = (key: string) => t(`pages.runs.verificationPlan.${key}`);
  const [suggested, setSuggested] = useState(false);
  const [risk, setRisk] = useState("normal");
  const [addingCheck, setAddingCheck] = useState<string | null>(null);
  const [customCommand, setCustomCommand] = useState("");
  const [commandError, setCommandError] = useState("");
  const [editingCheck, setEditingCheck] = useState<string | null>(null);
  const [expandedScripts, setExpandedScripts] = useState<string[]>([]);
  const plan = summarizeVerification(conditions, checks);
  const taskRows = conditions.filter((c) => c.scope === "task");
  const projectRows = conditions.filter((c) => c.scope === "project");
  const update = (id: string, patch: Partial<ConditionDraft>) =>
    onConditions(conditions.map((c) => (c.id === id ? { ...c, ...patch } : c)));
  const remove = (id: string) => {
    onConditions(conditions.filter((c) => c.id !== id));
    onChecks(
      checks
        .map((c) => ({ ...c, criterionIds: c.criterionIds.filter((ref) => ref !== id) }))
        .filter((c) => c.criterionIds.length),
    );
  };
  const suggest = () => {
    const suggestion = suggestFromTask(task, scripts, i18n.language);
    const ids = new Map(suggestion.criteria.map((c) => [c.id, crypto.randomUUID()]));
    const previous = taskRows.filter((c) => c.origin === "task_suggestion");
    const additions = suggestion.criteria
      .filter(
        (c) => !previous.some((old, index) => (old.suggestionSlot ?? index) === c.suggestionSlot),
      )
      .slice(0, Math.max(0, 40 - conditions.filter((c) => c.selected).length));
    const addedIds = new Set(additions.map((c) => c.id));
    onConditions([
      ...conditions.map((c) =>
        !suggested &&
        c.scope === "project" &&
        (/^(typecheck|lint)$/.test(c.description) ||
          (suggestion.risk === "elevated" && /^(test|check|build)$/.test(c.description)))
          ? { ...c, selected: true }
          : c,
      ),
      ...additions.map((c) => ({ ...c, id: ids.get(c.id)!, selected: true })),
    ]);
    onChecks(
      [
        ...checks,
        ...suggestion.checks
          .map((c) => ({
            ...c,
            id: crypto.randomUUID(),
            criterionIds: c.criterionIds.filter((id) => addedIds.has(id)).map((id) => ids.get(id)!),
          }))
          .filter((c) => c.criterionIds.length),
      ].slice(0, 80),
    );
    setRisk(suggestion.risk);
    setSuggested(true);
  };
  const addCondition = () => onConditions([...conditions, newCondition()]);
  const atLimit = conditions.filter((c) => c.selected).length >= 40;
  const idLabel = (id: string) =>
    `AC-${String(taskRows.findIndex((c) => c.id === id) + 1).padStart(2, "0")}`;
  const emptyPanel = (type: "criteria" | "checks") => (
    <div className="flex flex-col items-center gap-[10px] px-5 py-[26px] text-center">
      <span className="grid size-8 place-items-center rounded-[8px] bg-muted text-muted-foreground">
        {type === "criteria" ? <Sparkles size={15} /> : <Terminal size={15} />}
      </span>
      <p className="text-[12.5px] text-foreground">{tr(`${type}EmptyTitle`)}</p>
      <p className="max-w-[400px] text-[11px] leading-[17px] text-muted-foreground">
        {tr(`${type}EmptyDescription`)}
      </p>
    </div>
  );
  const renderProject = (c: ConditionDraft) => {
    const profile = scriptProfile(c.description);
    return (
      <div key={c.id} className="border-t border-border first:border-0">
        <div className="flex min-h-[36px] items-center gap-[10px] px-[14px] py-[8px]">
          <label className="m-0 flex min-w-0 flex-1 flex-wrap items-center gap-x-[10px] gap-y-1 text-[12px] font-normal text-foreground">
            <Input
              type="checkbox"
              checked={c.selected}
              disabled={!c.selected && atLimit}
              aria-label={`${c.description} ${JSON.stringify(c.command)}`}
              onChange={(e) => update(c.id, { selected: e.target.checked })}
            />
            <span className="break-all">{c.description}</span>
            <span className="text-[11px] text-muted-foreground">
              {tr(`reasons.${profile.reason}`)}
            </span>
          </label>
          <span
            title={tr("costHint")}
            className={`inline-flex shrink-0 items-center gap-1 rounded-[4px] px-[6px] py-[3px] text-[9px] ${profile.cost === "slower" ? "bg-warn-tint text-warning-foreground" : "bg-muted text-muted-foreground"}`}
          >
            <Clock3 size={9} />
            {tr(`costs.${profile.cost}`)}
          </span>
          <Button
            variant="workspaceIcon"
            className="size-[16px] min-h-0 shrink-0 p-0"
            aria-label={`${tr("viewCommand")} ${c.description}`}
            aria-expanded={expandedScripts.includes(c.id)}
            onClick={() =>
              setExpandedScripts((ids) =>
                ids.includes(c.id) ? ids.filter((id) => id !== c.id) : [...ids, c.id],
              )
            }
          >
            <ChevronRight size={12} className={expandedScripts.includes(c.id) ? "rotate-90" : ""} />
          </Button>
        </div>
        {expandedScripts.includes(c.id) && (
          <div className="bg-secondary px-[14px] py-[7px] pl-[38px]">
            <code className="block overflow-x-auto rounded-[6px] bg-code-bg p-[5px_9px] text-[10.5px] text-foreground">
              {JSON.stringify(c.command)}
            </code>
          </div>
        )}
      </div>
    );
  };
  const renderCheck = (check: CheckDraft, i: number, ownerId: string) => (
    <details
      key={check.id}
      open={editingCheck === check.id || undefined}
      data-testid="verification-check"
      className="group/check min-w-0"
      onToggle={(e) => {
        if (!e.currentTarget.open && editingCheck === check.id) setEditingCheck(null);
      }}
    >
      <summary className="flex min-w-0 cursor-pointer list-none items-center gap-[6px] py-[2px] text-[10px] text-muted-foreground [&::-webkit-details-marker]:hidden">
        <ChevronRight size={10} className="shrink-0 group-open/check:rotate-90" />
        <Terminal size={10} className="shrink-0" />
        <code
          className="min-w-0 truncate rounded-[4px] bg-code-bg px-[6px] py-[3px] text-[10px] text-foreground"
          title={JSON.stringify(check.command)}
        >
          {check.command.join(" ")}
        </code>
      </summary>
      <div className="space-y-[9px] border-t border-border bg-secondary px-[14px] py-[11px] text-[10.5px]">
        {check.criterionIds.length > 1 && (
          <p className="text-[10px] text-muted-foreground">
            {tr("sharedCommand", { criteria: check.criterionIds.map(idLabel).join(", ") })}
          </p>
        )}
        <label className="m-0 grid grid-cols-[60px_minmax(0,1fr)] items-center gap-2 text-[10px] text-muted-foreground">
          {tr("command")}
          <Input
            key={JSON.stringify(check.command)}
            aria-label={t("pages.runs.create.commandLabel", { number: i + 1 })}
            defaultValue={JSON.stringify(check.command)}
            className="mt-0 min-h-[26px] bg-code-bg font-mono text-[10.5px]"
            onBlur={(e) => {
              try {
                const command: unknown = JSON.parse(e.target.value);
                if (
                  !Array.isArray(command) ||
                  !command.length ||
                  command.some((v) => typeof v !== "string")
                )
                  throw Error();
                onChecks(checks.map((c) => (c.id === check.id ? { ...c, command } : c)));
                setCommandError("");
              } catch {
                e.target.value = JSON.stringify(check.command);
                setCommandError(old("invalidCommand"));
              }
            }}
          />
        </label>
        <label className="m-0 grid grid-cols-[60px_minmax(0,1fr)] items-center gap-2 text-[10px] text-muted-foreground">
          {tr("reports")}
          <Input
            aria-label={`${old("reports")} ${i + 1}`}
            placeholder={t("pages.runs.create.reportPaths")}
            value={check.reports.map((r) => r.path).join(", ")}
            onChange={(e) =>
              onChecks(
                checks.map((c) =>
                  c.id === check.id
                    ? {
                        ...c,
                        reports: e.target.value
                          .split(",")
                          .map((p) => p.trim())
                          .filter(Boolean)
                          .map((path) => ({
                            path,
                            format: path.endsWith(".xml")
                              ? "junit"
                              : path.endsWith(".json")
                                ? "json"
                                : path.endsWith(".info")
                                  ? "lcov"
                                  : "text",
                          })),
                      }
                    : c,
                ),
              )
            }
          />
        </label>
        <details className="space-y-2">
          <summary className="cursor-pointer text-[10px] text-muted-foreground">
            {tr("editDetails")}
          </summary>
          <div className="grid grid-cols-[60px_minmax(0,1fr)] gap-2">
            <span className="text-muted-foreground">{tr("covers")}</span>
            <fieldset className="flex flex-wrap gap-2">
              <legend className="sr-only">{old("coverage")}</legend>
              {plan.criteria.map((c) => (
                <label key={c.id} className="m-0 flex items-center gap-1 text-[10px]">
                  <Input
                    type="checkbox"
                    checked={check.criterionIds.includes(c.id)}
                    onChange={(e) =>
                      onChecks(
                        checks.map((old) =>
                          old.id === check.id
                            ? {
                                ...old,
                                criterionIds: e.target.checked
                                  ? [...old.criterionIds, c.id]
                                  : old.criterionIds.filter((id) => id !== c.id),
                              }
                            : old,
                        ),
                      )
                    }
                  />
                  {idLabel(c.id)}
                </label>
              ))}
            </fieldset>
          </div>
          <label className="m-0 grid grid-cols-[60px_minmax(0,1fr)] items-center gap-2 text-[10px] text-muted-foreground">
            {tr("name")}
            <Input
              value={check.title || ""}
              aria-label={`${tr("name")} ${i + 1}`}
              onChange={(e) =>
                onChecks(
                  checks.map((c) => (c.id === check.id ? { ...c, title: e.target.value } : c)),
                )
              }
            />
          </label>
          <label className="m-0 grid grid-cols-[60px_minmax(0,1fr)] items-center gap-2 text-[10px] text-muted-foreground">
            {old("checkKind")}
            <NativeSelect
              aria-label={`${old("checkKind")} ${i + 1}`}
              value={check.kind}
              onChange={(e) =>
                onChecks(
                  checks.map((c) =>
                    c.id === check.id ? { ...c, kind: e.target.value as CheckDraft["kind"] } : c,
                  ),
                )
              }
            >
              {[
                "command",
                "unit",
                "integration",
                "system",
                "e2e",
                "accessibility",
                "security",
                "performance",
              ].map((kind) => (
                <option key={kind}>{kind}</option>
              ))}
            </NativeSelect>
          </label>
          <Button
            variant="workspaceText"
            className="min-h-0 gap-1 text-[10px]"
            onClick={() => {
              setAddingCheck(ownerId);
              setCustomCommand("");
            }}
          >
            <Plus size={10} />
            {tr("addCommand")}
          </Button>
          <Button
            variant="workspaceText"
            className="min-h-0 gap-1 text-[10px]"
            aria-label={`${old("removeCheck")} ${i + 1}`}
            onClick={() =>
              onChecks(
                checks.flatMap((c) => {
                  if (c.id !== check.id) return [c];
                  const criterionIds = c.criterionIds.filter((id) => id !== ownerId);
                  return criterionIds.length ? [{ ...c, criterionIds }] : [];
                }),
              )
            }
          >
            <Trash2 size={11} />
            {old("removeCheck")}
          </Button>
        </details>
      </div>
    </details>
  );
  return (
    <>
      <FormSection
        title={
          <span className="flex items-center gap-2">
            {tr("criteria")}
            <span className={countChip}>{plan.criteria.length}</span>
          </span>
        }
        action={
          <div className="flex flex-wrap gap-2">
            <Button className={tinyButton} disabled={atLimit} onClick={addCondition}>
              <Plus size={11} />
              {t("pages.runs.create.addCondition")}
            </Button>
            <Button
              className={`${tinyButton} border-accent-tint bg-accent-tint text-accent-label`}
              disabled={!task.trim() || loading || taskRows.length >= 30}
              onClick={suggest}
            >
              <Sparkles size={12} />
              {taskRows.some((c) => c.origin === "task_suggestion")
                ? tr("resuggest")
                : old("suggest")}
            </Button>
          </div>
        }
      >
        <Panel>
          {!taskRows.length && emptyPanel("criteria")}
          {taskRows.map((c, i) => {
            const linked = checks.filter((check) => check.criterionIds.includes(c.id));
            const covered = plan.isCovered(c);
            return (
              <article
                key={c.id}
                data-testid="acceptance-card"
                data-covered={covered}
                className={`space-y-[7px] border-t border-border px-[14px] py-[11px] first:border-0 ${!c.selected ? "opacity-60" : ""}`}
              >
                <div className="flex items-start gap-[10px] max-[480px]:flex-wrap max-[480px]:gap-y-[7px]">
                  <label title={tr("includeCondition")} className="m-0 shrink-0 cursor-pointer">
                    <Input
                      type="checkbox"
                      className="peer sr-only"
                      aria-label={t("app.taskEditor.selectCondition", { number: i + 1 })}
                      checked={c.selected}
                      onChange={(e) => update(c.id, { selected: e.target.checked })}
                    />
                    <span className="block rounded-[4px] border border-border bg-muted px-[5px] py-[2px] font-mono text-[9px] text-muted-foreground peer-focus-visible:outline-2 peer-focus-visible:outline-primary">
                      {idLabel(c.id)}
                    </span>
                  </label>
                  <Textarea
                    rows={1}
                    aria-label={t("pages.runs.create.conditionLabel", { number: i + 1 })}
                    placeholder={t("pages.runs.create.whatMustBeTrue")}
                    value={c.description}
                    onChange={(e) => update(c.id, { description: e.target.value })}
                    className="m-0 min-h-[18px] max-[480px]:order-4 max-[480px]:w-full max-[480px]:basis-full resize-none rounded-[3px] border-0 bg-transparent p-0 text-[12.5px] leading-[18px] shadow-none focus-visible:border-input focus-visible:ring-0"
                  />
                  <label className="m-0 flex shrink-0 items-center gap-[5px] max-[480px]:ml-auto text-[9.5px] font-normal text-muted-foreground">
                    <Switch
                      size="sm"
                      className="p-0"
                      aria-label={`${old("required")} ${idLabel(c.id)}`}
                      checked={c.required}
                      onCheckedChange={(required) => update(c.id, { required })}
                    />
                    <span>{tr("mustPass")}</span>
                  </label>
                  <Button
                    variant="workspaceIcon"
                    className="size-[15px] min-h-0 shrink-0 p-0"
                    aria-label={t("pages.runs.create.removeCondition") + (i + 1)}
                    onClick={() => remove(c.id)}
                  >
                    <Trash2 size={11} />
                  </Button>
                </div>
                <div className="flex flex-wrap items-center gap-[5px] pl-[48px] max-[480px]:pl-0">
                  <span className="rounded-[4px] bg-muted px-[6px] py-[2px] text-[9.5px] text-muted-foreground">
                    {old(`categories.${c.category}`)}
                  </span>
                  <span className="flex items-center gap-1 rounded-[4px] bg-accent-tint px-[6px] py-[2px] text-[9.5px] text-accent-label">
                    {c.origin === "task_suggestion" && <Sparkles size={9} />}{" "}
                    {c.origin === "task_suggestion" ? tr("fromTask") : old(`origins.${c.origin}`)}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-[5px]">
                  <span className="mr-1 text-[10px] italic text-muted-foreground">
                    {tr("methods")}
                  </span>
                  {methods
                    .filter((method) => method !== "command" || c.methods.includes("command"))
                    .map((method) => (
                      <Button
                        key={method}
                        aria-pressed={c.methods.includes(method)}
                        onClick={() =>
                          update(c.id, {
                            methods: c.methods.includes(method)
                              ? c.methods.filter((m) => m !== method)
                              : [...c.methods, method],
                          })
                        }
                        className={`h-auto min-h-[20px] rounded-[4px] border px-[6px] py-[2px] text-[9.5px] font-normal leading-[13px] ${c.methods.includes(method) ? "border-accent-tint bg-accent-tint text-accent-label" : "border-border bg-transparent text-muted-foreground"}`}
                      >
                        {tr(`methodLabels.${method}`)}
                      </Button>
                    ))}
                </div>
                <div className="min-w-0 space-y-[5px]" data-testid="criterion-commands">
                  {linked.map((check) =>
                    renderCheck(
                      check,
                      checks.findIndex((c) => c.id === check.id),
                      c.id,
                    ),
                  )}
                  {c.command.length > 0 && (
                    <code className="block overflow-x-auto rounded-[4px] bg-code-bg px-[6px] py-[3px] text-[10px]">
                      {JSON.stringify(c.command)}
                    </code>
                  )}
                  {!linked.length && !c.command.length && (
                    <p
                      className={`flex items-center gap-[5px] text-[10.5px] ${covered ? "text-muted-foreground" : "text-warning-foreground"}`}
                    >
                      {covered ? <CircleHelp size={11} /> : <TriangleAlert size={11} />}{" "}
                      {covered ? tr("humanPlanned") : tr("noLinkedCheck")}
                    </p>
                  )}
                  {(!linked.length || addingCheck === c.id) && (
                    <Button
                      variant="workspaceText"
                      className="h-auto min-h-0 gap-1 px-0 py-[2px] text-[10px] text-muted-foreground"
                      onClick={() => {
                        setAddingCheck(addingCheck === c.id ? null : c.id);
                        setCustomCommand("");
                      }}
                    >
                      <Plus size={10} />
                      {tr("addCommand")}
                    </Button>
                  )}
                  {addingCheck === c.id && (
                    <div className="space-y-2 rounded-[6px] border border-border bg-secondary p-[10px]">
                      <Input
                        aria-label={old("customCommand")}
                        placeholder='["npm", "test"]'
                        value={customCommand}
                        onChange={(e) => setCustomCommand(e.target.value)}
                      />
                      <Button
                        disabled={!c.selected || checks.length >= 80}
                        onClick={() => {
                          try {
                            const command: unknown = JSON.parse(customCommand);
                            if (
                              !Array.isArray(command) ||
                              !command.length ||
                              command.some((v) => typeof v !== "string")
                            )
                              throw Error();
                            const id = crypto.randomUUID();
                            onChecks([
                              ...checks,
                              { id, command, criterionIds: [c.id], kind: "command", reports: [] },
                            ]);
                            setEditingCheck(id);
                            setAddingCheck(null);
                            setCommandError("");
                          } catch {
                            setCommandError(old("invalidCommand"));
                          }
                        }}
                      >
                        {old("addCheck")}
                      </Button>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
          <Button className={footerButton} disabled={atLimit} onClick={addCondition}>
            <Plus size={12} />
            {tr("addCriterionFooter")}
          </Button>
        </Panel>
        {suggested && (
          <p role="status" className="text-[10px] text-muted-foreground">
            {old("ruleBased")} · {old(risk === "elevated" ? "elevatedRisk" : "normalRisk")}
          </p>
        )}
      </FormSection>
      {commandError && (
        <p role="alert" className="mb-[16px] text-[11px] text-destructive-foreground">
          {commandError}
        </p>
      )}
      <FormSection
        title={
          <span className="flex items-center gap-2">
            {old("projectChecks")}
            <span className={countChip}>{tr("selectedCount", { count: plan.project.length })}</span>
          </span>
        }
        meta={tr("projectHint")}
      >
        <Panel>
          <p
            role="status"
            className="flex flex-wrap gap-2 px-[14px] pb-1 pt-[10px] text-[10px] text-muted-foreground"
          >
            {loading
              ? t("pages.runs.create.loadingScripts")
              : error || (
                  <>
                    <span>{tr("recommended")}</span>
                    <span>{tr("ranked")}</span>
                  </>
                )}
          </p>
          {projectRows
            .filter((c) => c.selected || scriptProfile(c.description).recommended)
            .map(renderProject)}
          <details>
            <summary className="flex cursor-pointer list-none flex-wrap items-center gap-2 border-t border-border bg-secondary px-[14px] py-[10px] text-[11.5px] text-muted-foreground">
              <ChevronDown size={12} />
              {tr("otherChecks")}
              <span className="ml-auto font-mono text-[9.5px]">
                {
                  projectRows.filter(
                    (c) => !c.selected && !scriptProfile(c.description).recommended,
                  ).length
                }{" "}
                {tr("items")}
              </span>
            </summary>
            {projectRows
              .filter((c) => !c.selected && !scriptProfile(c.description).recommended)
              .map(renderProject)}
          </details>
          {!projectRows.length && !loading && (
            <p className="px-[14px] py-3 text-[11px] text-muted-foreground">{tr("noScripts")}</p>
          )}
        </Panel>
      </FormSection>
      <div
        data-testid="planned-commands"
        className={`flex items-start gap-[9px] rounded-[9px] border p-[11px_14px] text-[11.5px] leading-[17px] ${plan.commandCount ? "border-warn-bar-line bg-warn-tint text-warning-foreground" : "border-info-tint-line bg-info-tint text-muted-foreground"}`}
      >
        {plan.commandCount ? (
          <TriangleAlert size={14} className="mt-1 shrink-0" />
        ) : (
          <Terminal size={14} className="mt-1 shrink-0" />
        )}
        <p>
          {plan.commandCount
            ? tr("commandBanner", {
                count: plan.commandCount,
                checks: plan.verificationCommands,
                scripts: plan.project.length,
              })
            : tr("emptyBanner")}
        </p>
      </div>
    </>
  );
}
