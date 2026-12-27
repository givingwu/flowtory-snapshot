import type { CheckDraft, ConditionDraft } from "@/components/workspace/acceptance-editor";

/** Coverage describes a confirmed plan, not successful execution or collected evidence. */
export function summarizeVerification(conditions: ConditionDraft[], checks: CheckDraft[]) {
  const criteria = conditions.filter((c) => c.selected && c.scope === "task");
  const project = conditions.filter((c) => c.selected && c.scope === "project");
  const activeChecks = checks.filter((check) =>
    check.criterionIds.some((id) => criteria.some((c) => c.id === id)),
  );
  const automatic = ["command", "e2e", "api", "unit", "integration"];
  const isCovered = (criterion: ConditionDraft) => {
    if (!criterion.description.trim()) return false;
    const linked =
      criterion.command.length > 0 ||
      activeChecks.some((check) => check.criterionIds.includes(criterion.id));
    const human = criterion.methods.some((method) =>
      ["manual", "screenshot", "review"].includes(method),
    );
    return linked || (human && !criterion.methods.some((method) => automatic.includes(method)));
  };
  const covered = criteria.filter(isCovered);
  const manual = criteria.filter((c) =>
    c.methods.some((method) => method === "manual" || method === "screenshot"),
  );
  const legacyCommands = criteria.filter((c) => c.command.length > 0).length;
  return {
    criteria,
    project,
    activeChecks,
    covered,
    manual,
    isCovered,
    uncovered: criteria.length - covered.length,
    verificationCommands: activeChecks.length + legacyCommands,
    commandCount: activeChecks.length + legacyCommands + project.length,
  };
}

/** Relative script cost is a heuristic. Never present it as measured execution time. */
export function scriptProfile(name: string) {
  if (/^(typecheck|check:types|tsc)$/.test(name))
    return { reason: "types", cost: "fast", recommended: true } as const;
  if (/auth|session|login|unit/.test(name))
    return { reason: "focused", cost: "fast", recommended: true } as const;
  if (/e2e|browser|system/.test(name))
    return { reason: "broader", cost: "slower", recommended: true } as const;
  if (/^build($|:)/.test(name))
    return { reason: "build", cost: "slower", recommended: true } as const;
  return { reason: "available", cost: "unknown", recommended: false } as const;
}
