import { create } from "zustand";
import type { Agent, FlowStep, Project } from "@/lib/workflow-model";

/** Cross-page UI intent only. Server entities and editable form contents stay with their owners. */
interface WorkspaceUiState {
  drawer: FlowStep | null;
  dialog: string;
  notice: string;
  error: string;
  mobile: boolean;
  account: boolean;
  chosenFlow: string;
  chosenProject: string;
  agentDraft: Agent | null;
  projectDraft: Project | null;
}
const initialState = (): WorkspaceUiState => ({
  drawer: null,
  dialog: "",
  notice: "",
  error: "",
  mobile: false,
  account: false,
  chosenFlow: "bugfix",
  chosenProject: "",
  agentDraft: null,
  projectDraft: null,
});
interface WorkspaceUiActions {
  setDrawer: (drawer: FlowStep | null) => void;
  setDialog: (dialog: string) => void;
  setNotice: (notice: string) => void;
  setError: (error: string) => void;
  setMobile: (mobile: boolean) => void;
  setAccount: (account: boolean) => void;
  setChosenFlow: (chosenFlow: string) => void;
  setChosenProject: (chosenProject: string) => void;
  setAgentDraft: (agentDraft: Agent | null) => void;
  setProjectDraft: (projectDraft: Project | null) => void;
  reconcileSelections: (flowIds: string[], projectIds: string[]) => void;
  resetNavigation: () => void;
  resetTransient: () => void;
}
export const createWorkspaceUiStore = () =>
  create<WorkspaceUiState & WorkspaceUiActions>()((set) => ({
    ...initialState(),
    setDrawer: (drawer) => set({ drawer }),
    setDialog: (dialog) => set({ dialog }),
    setNotice: (notice) => set({ notice }),
    setError: (error) => set({ error }),
    setMobile: (mobile) => set({ mobile }),
    setAccount: (account) => set({ account }),
    setChosenFlow: (chosenFlow) => set({ chosenFlow }),
    setChosenProject: (chosenProject) => set({ chosenProject }),
    setAgentDraft: (agentDraft) => set({ agentDraft }),
    setProjectDraft: (projectDraft) => set({ projectDraft }),
    reconcileSelections: (flowIds, projectIds) =>
      set((state) => {
        const chosenFlow = flowIds.includes(state.chosenFlow) ? state.chosenFlow : flowIds[0] || "";
        const chosenProject = projectIds.includes(state.chosenProject) ? state.chosenProject : "";
        return chosenFlow === state.chosenFlow && chosenProject === state.chosenProject
          ? state
          : { chosenFlow, chosenProject };
      }),
    resetNavigation: () =>
      set({ mobile: false, account: false, error: "", drawer: null, dialog: "" }),
    resetTransient: () => set(initialState()),
  }));
export const useWorkspaceUiStore = createWorkspaceUiStore();
