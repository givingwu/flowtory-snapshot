// Initialize page/module translation resources and persist only the chosen locale.
import i18n, { type TFunction } from "i18next";
import { initReactI18next } from "react-i18next";
import { en, zh } from "@/i18n/resources";

const saved = localStorage.getItem("flowtory.language");

void i18n.use(initReactI18next).init({
  resources: { en: { translation: en }, "zh-CN": { translation: zh } },
  lng: saved === "zh-CN" ? "zh-CN" : "en",
  fallbackLng: "en",
  keySeparator: ".",
  nsSeparator: false,
  interpolation: { escapeValue: false },
  returnEmptyString: false,
});

i18n.on("languageChanged", (language) => {
  document.documentElement.lang = language;
  localStorage.setItem("flowtory.language", language);
});

document.documentElement.lang = i18n.language;

export default i18n;
/** Leaf paths from the English source catalog are the stable translation API. */
type LeafPaths<T> = {
  [K in keyof T & string]: T[K] extends string ? K : `${K}.${LeafPaths<T[K]>}`;
}[keyof T & string];
/** A page/module keypath; translated copy itself must never be used as a key. */
export type TranslationKey = LeafPaths<typeof en>;
/** Translate display labels without mutating persisted operation IDs or raw evidence. */
export function displayValue(value: string, t: TFunction): string {
  const labels: Record<string, TranslationKey> = {
    remote: "common.labels.remote",
    "built-in": "common.labels.builtIn",
    "remote.job": "common.labels.ci",
    "deployment.apply": "common.labels.deploy",
    "release.apply": "common.labels.release",
    "observation.check": "common.labels.observe",
    succeeded: "common.labels.succeeded",
    waiting: "common.labels.waiting",
    not_started: "common.labels.notStarted",
    unassigned: "common.labels.unassigned",
    plan: "common.labels.plan",
    commands: "common.labels.commands",
    draft: "common.labels.draft",
    owned: "common.labels.owned",
    local: "common.labels.local",
    imported: "common.labels.imported",
    pass: "common.status.pass",
    fail: "common.status.fail",
    review: "common.status.review",
    gate: "common.status.gate",
    awaiting_approval: "common.status.gate",
    running: "common.status.running",
    starting: "common.status.starting",
    queued: "common.status.queued",
    interrupted: "common.status.interrupted",
    aborted: "common.status.interrupted",
    finished: "common.status.finished",
    completed: "common.status.finished",
    cancelled: "common.status.cancelled",
    cancelling: "common.status.cancelling",
    failed: "common.status.failed",
    none: "common.labels.none",
    unknown: "common.labels.unknown",
    current: "common.labels.current",
    changed: "common.labels.changed",
    not_applicable: "common.labels.notApplicable",
    not_available: "common.labels.notAvailable",
    example: "common.labels.example",
    "read-only": "common.labels.readOnly",
    "workspace-write": "common.labels.workspaceWrite",
    analysis: "common.labels.analysis",
    planning: "common.labels.planning",
    approval: "common.labels.approval",
    implementation: "common.labels.implementation",
    testgen: "common.labels.testgen",
    verification: "common.labels.verification",
    summary: "common.labels.summary",
    mcp: "common.labels.mcp",
    skill: "common.labels.skill",
    command: "common.labels.command",
    ci: "common.labels.ci",
    deploy: "common.labels.deploy",
    release: "common.labels.release",
    observe: "common.labels.observe",
    branch: "common.labels.branch",
    repeat: "common.labels.repeat",
    "parallel-analysis": "common.labels.parallelAnalysis",
    isolated: "common.labels.isolated",
    worktree: "common.labels.worktree",
    shared: "common.labels.shared",
    instructions: "common.labels.instructions",
    file: "common.labels.file",
    runtime: "common.labels.runtime",
    report: "common.labels.report",
    diff: "common.labels.diff",
    delivery: "common.labels.delivery",
    stale: "common.labels.stale",
    approved: "common.labels.approved",
    pending: "common.labels.pending",
    rejected: "common.labels.rejected",
  };
  return labels[value] ? t(labels[value]) : value;
}
