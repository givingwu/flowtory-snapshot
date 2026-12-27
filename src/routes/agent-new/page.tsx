import { useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { useWorkspace } from "@/hooks/use-workspace-context";
import { AgentEditor } from "@/routes/agents/[id]/edit/page";
import { AgentEditorDraft } from "@/shared/editor-drafts.mts";
import { useWorkspaceUiStore } from "@/stores/workspace-ui";

const initialKey = "flowtory.agent-new.initial.v1";
/** Preserve the draft identity across refresh without ever borrowing an existing agent. */
export default function Page() {
  const { agentDraft, setAgentDraft } = useWorkspaceUiStore(
    useShallow((s) => ({ agentDraft: s.agentDraft, setAgentDraft: s.setAgentDraft })),
  );
  const { store, saveAgent, nav } = useWorkspace();
  const [initial] = useState(() => {
    let recovered: unknown;
    try {
      recovered = JSON.parse(sessionStorage.getItem(initialKey) || "null");
    } catch {
      /* Storage is optional; the editor reports unavailable draft storage. */
    }
    const parsed = AgentEditorDraft.safeParse(recovered);
    const draft =
      agentDraft?.version === 0
        ? agentDraft
        : parsed.success && parsed.data.version === 0
          ? parsed.data
          : AgentEditorDraft.parse({
              id: crypto.randomUUID(),
              name: "",
              purpose: "",
              version: 0,
              tools: [],
              allowlist: [],
              context: "isolated",
              timeout: 10,
              writes: "none",
              skills: [],
              archived: false,
              runtime: "codex",
              model: "",
              mcpBindings: [],
            });
    try {
      sessionStorage.setItem(initialKey, JSON.stringify(draft));
    } catch {
      /* The in-memory draft remains usable. */
    }
    return draft;
  });
  function clearInitial() {
    try {
      sessionStorage.removeItem(initialKey);
    } catch {
      /* Storage is optional. */
    }
    setAgentDraft(null);
  }
  return (
    <AgentEditor
      agent={initial}
      agents={store.agents}
      onSave={async (agent) => {
        const saved = await saveAgent(agent);
        if (saved) clearInitial();
        return saved;
      }}
      onCancel={() => {
        clearInitial();
        nav("agents");
      }}
    />
  );
}
