import { Plus, X } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

/** Uncommitted token text stays local; only an explicit Enter/add updates the draft contract. */
export function AgentTokens({
  label,
  values,
  onChange,
}: {
  label: string;
  values: string[];
  onChange: (values: string[]) => void;
}) {
  const { t } = useTranslation();
  const [input, setInput] = useState("");
  const [editing, setEditing] = useState(false);
  function add() {
    const tokens = input
      .split(",")
      .map((value) => value.trim())
      .filter(Boolean);
    if (tokens.length) onChange([...new Set([...values, ...tokens])]);
    setInput("");
    setEditing(false);
  }
  return (
    <div className="grid grid-cols-[110px_minmax(0,1fr)] items-center gap-3 px-[14px] py-2 max-[760px]:grid-cols-[70px_minmax(0,1fr)]">
      <span className="font-mono text-[9px] text-muted-foreground">{label}</span>
      <div className="flex min-w-0 flex-wrap items-center gap-1.5">
        {values.map((value, index) => (
          <span
            key={value}
            className="group/token inline-flex max-w-full items-center gap-1 rounded-[5px] border border-border bg-secondary px-2 py-[3px] font-mono text-[10px] leading-[13px]"
          >
            <span className="break-all">{value}</span>
            <Button
              variant="workspaceIcon"
              className="size-3! min-h-0! p-0! opacity-0 group-hover/token:opacity-100 group-focus-within/token:opacity-100 max-[760px]:opacity-100"
              aria-label={t("pages.agents.editor.removeToken", { value })}
              onClick={() => onChange(values.filter((_, i) => i !== index))}
            >
              <X className="size-[10px]" />
            </Button>
          </span>
        ))}
        {editing && (
          <Input
            autoFocus
            className="m-0 h-[23px] min-h-0 w-36 max-w-full px-2 py-0 font-mono text-[10px] md:text-[10px]"
            aria-label={label}
            value={input}
            onChange={(event) => setInput(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                add();
              }
              if (event.key === "Escape") {
                event.preventDefault();
                setInput("");
                setEditing(false);
              }
            }}
          />
        )}
        <Button
          variant="workspaceText"
          className="gap-1 rounded-[5px] border border-dashed border-border px-2 py-[3px] font-mono text-[9px] leading-[13px] text-accent-label"
          onClick={() => (editing ? add() : setEditing(true))}
          aria-label={t("pages.agents.editor.addToken", { label })}
        >
          <Plus className="size-[10px]" />
          {t("pages.agents.editor.add")}
        </Button>
      </div>
    </div>
  );
}
