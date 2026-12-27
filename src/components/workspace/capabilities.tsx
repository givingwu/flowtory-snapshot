// Page/module copy uses semantic i18n keypaths; user-authored contracts and run evidence remain unchanged.
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import type { AgentDef } from "@/shared/contracts.mts";
/** Render json editor with localized page/module copy. */
export function JsonEditor({
  label,
  value,
  onChange,
  onValidityChange,
}: {
  label: string;
  value: unknown;
  onChange: (v: unknown) => void;
  onValidityChange?: (valid: boolean) => void;
}) {
  const { t } = useTranslation();

  const [text, setText] = useState(JSON.stringify(value, null, 2)),
    [error, setError] = useState("");
  return (
    <label>
      {label}
      <Textarea
        rows={5}
        className="group/workspace-mono font-mono"
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          try {
            onChange(JSON.parse(e.target.value));
            setError("");
            onValidityChange?.(true);
          } catch {
            setError(t("modules.capabilities.enterValidJson"));
            onValidityChange?.(false);
          }
        }}
      />
      {error && (
        <span role="alert" className="group/workspace-yellow text-warning-foreground">
          {error}
        </span>
      )}
    </label>
  );
}
/** Render skill execution editor with localized page/module copy. */
export function SkillExecutionEditor({
  skill,
  onChange,
}: {
  skill: AgentDef["skills"][number];
  onChange: (s: AgentDef["skills"][number]) => void;
}) {
  const { t } = useTranslation();

  const execution = skill.execution;
  return (
    <div
      className={
        "group/workspace-form p-[3px_15px_16px] [&_[class~='group/workspace-note']]:p-[10px_0_0] [&_label]:mt-[13px] [&_label]:text-[11.5px] [&_label]:leading-[14px]"
      }
    >
      <label>
        {t("modules.skills.editor.execution")}
        <NativeSelect
          aria-label={t("modules.skills.editor.execution")}
          value={execution?.kind || "instructions"}
          onChange={(e) => {
            const kind = e.target.value;
            onChange({
              ...skill,
              execution:
                kind === "file"
                  ? { kind, path: "" }
                  : kind === "command"
                    ? { kind, argv: ["node", "--version"] }
                    : kind === "mcp"
                      ? { kind, serverId: "", tool: "", arguments: {} }
                      : {
                          kind: "instructions",
                          text:
                            skill.description ||
                            t("modules.capabilities.followTheStepInstructions"),
                        },
            });
          }}
        >
          <option value="instructions">{t("modules.skills.editor.instructions")}</option>
          <option value="file">{t("modules.skills.editor.skillMdFileFrozenWhenPreviewed")}</option>
          <option value="command">
            {t("modules.skills.editor.executableCommandApprovalRequired")}
          </option>
          <option value="mcp">{t("modules.skills.editor.mcpTool")}</option>
        </NativeSelect>
      </label>
      {execution?.kind === "file" ? (
        <label>
          {t("modules.skills.editor.absoluteSkillMdPath")}
          <Input
            value={execution.path}
            onChange={(e) =>
              onChange({ ...skill, execution: { ...execution, path: e.target.value } })
            }
          />
        </label>
      ) : execution?.kind === "command" ? (
        <JsonEditor
          label={t("modules.skills.editor.commandJsonArgumentArray")}
          value={execution.argv}
          onChange={(v) => {
            if (!Array.isArray(v) || !v.every((x) => typeof x === "string") || !v.length)
              throw Error();
            onChange({ ...skill, execution: { ...execution, argv: v as string[] } });
          }}
        />
      ) : execution?.kind === "mcp" ? (
        <>
          <label>
            {t("modules.skills.editor.mcpServerId")}
            <Input
              value={execution.serverId}
              onChange={(e) =>
                onChange({ ...skill, execution: { ...execution, serverId: e.target.value } })
              }
            />
          </label>
          <label>
            {t("modules.skills.editor.toolName")}
            <Input
              value={execution.tool}
              onChange={(e) =>
                onChange({ ...skill, execution: { ...execution, tool: e.target.value } })
              }
            />
          </label>
          <JsonEditor
            label={t("modules.skills.editor.toolArgumentsJsonObject")}
            value={execution.arguments}
            onChange={(v) => {
              if (!v || Array.isArray(v) || typeof v !== "object") throw Error();
              onChange({
                ...skill,
                execution: { ...execution, arguments: v as Record<string, unknown> },
              });
            }}
          />
        </>
      ) : (
        <label>
          {t("modules.skills.editor.instructions")}
          <Textarea
            rows={3}
            value={execution?.kind === "instructions" ? execution.text : skill.description}
            onChange={(e) =>
              onChange({ ...skill, execution: { kind: "instructions", text: e.target.value } })
            }
          />
        </label>
      )}
    </div>
  );
}
