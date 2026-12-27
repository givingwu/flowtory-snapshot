import { Pencil, Plus, Server } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Empty, Modal, Panel, Pill } from "@/components/workspace/ui";
import type { WorkspaceContext } from "@/hooks/use-workspace";
import { displayValue } from "@/i18n";
import { Environment, type EnvironmentDef } from "@/shared/delivery.mts";

const operations = [
  "remote.job",
  "deployment.apply",
  "release.apply",
  "observation.check",
] as const;
export function EnvironmentSettings({
  store,
  setStore,
}: Pick<WorkspaceContext, "store" | "setStore">) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState<EnvironmentDef | null>(null),
    [error, setError] = useState(""),
    [saving, setSaving] = useState(false);
  function create() {
    setDraft({
      id: "",
      name: "",
      revision: 1,
      kind: "remote",
      target: "",
      allowedOperations: [...operations],
      enabled: true,
      envNames: [],
    });
    setError("");
  }
  return (
    <>
      <div className="group/workspace-title mb-[18px] [&_h1]:flex [&_h1]:items-center [&_h1]:gap-[9px] [&_h1_[class~='group/workspace-pill']]:text-[8px] [&_h1_[class~='group/workspace-pill']]:[letter-spacing:0] [&_h1_[class~='group/workspace-pill']]:font-normal [&_>_p]:text-[12px] [&_>_p]:text-subtle-foreground [&_>_p]:leading-[1.7] [&_>_p]:mt-[8px] [&_>_p]:max-w-[830px] max-[1000px]:[&_h1]:text-[22px] max-[760px]:mb-[18px] max-[760px]:[&_h1]:text-[21px] max-[760px]:[&_h1]:flex-wrap max-[760px]:[&_h1]:gap-[7px] max-[760px]:[&_>_p]:text-[11px]">
        <h1>{t("pages.environments.title")}</h1>
        <p>{t("pages.environments.description")}</p>
      </div>
      <Button variant="primary" onClick={create}>
        <Plus size={14} />
        {t("pages.environments.new")}
      </Button>
      <div className="group/workspace-project-grid grid grid-cols-[1fr_1fr] gap-[18px] [&_>_[class~='group/workspace-panel']_+_[class~='group/workspace-panel']]:mt-[0] max-[1000px]:grid-cols-[1fr]">
        {store.environments.map((env) => (
          <Panel
            key={env.id}
            title={env.name}
            meta={`${displayValue(env.kind, t)} · v${env.revision}`}
            action={
              <Button
                aria-label={t("pages.environments.edit", { name: env.name })}
                onClick={() => {
                  setDraft(structuredClone(env));
                  setError("");
                }}
              >
                <Pencil size={13} />
              </Button>
            }
          >
            <div
              className={
                "group/workspace-form p-[3px_15px_16px] [&_[class~='group/workspace-note']]:p-[10px_0_0] [&_label]:mt-[13px] [&_label]:text-[11.5px] [&_label]:leading-[14px]"
              }
            >
              <p>
                <Server size={14} /> {env.target}
              </p>
              <Pill tone={env.enabled ? "pass" : "review"}>
                {env.enabled ? t("pages.environments.enabled") : t("pages.environments.disabled")}
              </Pill>
              <p
                className={
                  "group/workspace-note px-[15px] pt-[7px] pb-[14px] text-[11px] leading-[18px] text-muted-foreground"
                }
              >
                {env.allowedOperations.map((value) => displayValue(value, t)).join(" · ")}
              </p>
              <p
                className={
                  "group/workspace-note px-[15px] pt-[7px] pb-[14px] text-[11px] leading-[18px] text-muted-foreground"
                }
              >
                {env.envNames.join(", ") || t("pages.environments.noCredentials")}
              </p>
            </div>
          </Panel>
        ))}
      </div>
      {!store.environments.length && (
        <Empty
          title={t("pages.environments.empty")}
          description={t("pages.environments.description")}
          action={<Button onClick={create}>{t("pages.environments.new")}</Button>}
        />
      )}
      {draft && (
        <Modal
          title={t("pages.environments.title")}
          onClose={() => {
            if (!saving) setDraft(null);
          }}
        >
          <div className="group/workspace-modal-content p-[20px_24px_24px] [&_>_p]:text-[11px] [&_>_p]:text-subtle-foreground [&_>_p]:leading-[1.85] [&_>_p]:mb-[17px] [&_label:first-child]:mt-[0] [&_>_[class~='group/workspace-panel']]:m-[17px_0] [&_[class~='group/workspace-form']]:p-[0] max-[760px]:p-[18px] max-[760px]:[&_>_p]:text-[11px]">
            <label>
              {t("pages.environments.id")}
              <Input
                value={draft.id}
                disabled={store.environments.some((e) => e.id === draft.id)}
                onChange={(e) => setDraft({ ...draft, id: e.target.value })}
              />
            </label>
            <label>
              {t("pages.environments.name")}
              <Input
                value={draft.name}
                onChange={(e) => setDraft({ ...draft, name: e.target.value })}
              />
            </label>
            <label>
              {t("pages.environments.kind")}
              <NativeSelect
                value={draft.kind}
                onChange={(e) => setDraft({ ...draft, kind: e.target.value as "local" | "remote" })}
              >
                <option value="local">{t("pages.environments.localCli")}</option>
                <option value="remote">{t("pages.environments.remoteCli")}</option>
              </NativeSelect>
            </label>
            <label>
              {t("pages.environments.target")}
              <Input
                placeholder={t("pages.environments.targetPlaceholder")}
                value={draft.target}
                onChange={(e) => setDraft({ ...draft, target: e.target.value })}
              />
            </label>
            <label>
              {t("pages.environments.credentials")}
              <Input
                value={draft.envNames.join(", ")}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    envNames: e.target.value
                      .split(",")
                      .map((v) => v.trim())
                      .filter(Boolean),
                  })
                }
              />
            </label>
            {operations.map((op) => (
              <label
                className="group/workspace-check flex items-center gap-[8px] text-[10px] font-normal leading-[1.7] [&_input]:w-[13px] [&_input]:h-[13px] [&_input]:[accent-color:var(--accent)] [&_input]:p-[0] [&_input]:m-[0] [&_input]:shrink-0 [&_[data-slot=input]]:min-h-[0]"
                key={op}
              >
                <Input
                  type="checkbox"
                  checked={draft.allowedOperations.includes(op)}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      allowedOperations: e.target.checked
                        ? [...draft.allowedOperations, op]
                        : draft.allowedOperations.filter((v) => v !== op),
                    })
                  }
                />
                {displayValue(op, t)}
              </label>
            ))}
            <label className="group/workspace-check flex items-center gap-[8px] text-[10px] font-normal leading-[1.7] [&_input]:w-[13px] [&_input]:h-[13px] [&_input]:[accent-color:var(--accent)] [&_input]:p-[0] [&_input]:m-[0] [&_input]:shrink-0 [&_[data-slot=input]]:min-h-[0]">
              <Input
                type="checkbox"
                checked={draft.enabled}
                onChange={(e) => setDraft({ ...draft, enabled: e.target.checked })}
              />
              {t("pages.environments.enabled")}
            </label>
            {error && (
              <p
                role="alert"
                className="group/workspace-error flex items-center gap-[8px] p-[13px_15px] [border:1px_solid_var(--fail-btn-line)] [background:var(--fail-tint-2)] [color:var(--fail-ink)] rounded-[7px] text-[11px] leading-[1.7] mb-[18px] [overflow-wrap:anywhere] whitespace-pre-wrap [&_>_[class~='group/workspace-icon']]:ml-[auto] [&_>_[class~='group/workspace-icon']]:[color:var(--fail-ink)] [[data-theme=light]_&]:[background:var(--fail-tint-2)] [[data-theme=light]_&]:[color:var(--fail-ink)] [[data-theme=light]_&]:[border-color:var(--fail-btn-line)]"
              >
                {error}
              </p>
            )}
            <div className="group/workspace-form-actions flex items-center gap-[8px] p-[18px_0_0] flex-wrap [&_>_div:empty]:[flex:1] [&_button]:text-[11px]">
              <Button onClick={() => setDraft(null)} disabled={saving}>
                {t("pages.environments.cancel")}
              </Button>
              <div />
              <Button
                variant="primary"
                disabled={saving}
                onClick={async () => {
                  try {
                    const existing = store.environments.find((e) => e.id === draft.id),
                      value = Environment.parse({
                        ...draft,
                        revision: existing ? existing.revision + 1 : 1,
                      });
                    setSaving(true);
                    await setStore((current) => ({
                      ...current,
                      environments: [
                        ...current.environments.filter((e) => e.id !== value.id),
                        value,
                      ],
                    }));
                    setDraft(null);
                  } catch (e) {
                    setError((e as Error).message);
                  } finally {
                    setSaving(false);
                  }
                }}
              >
                {t("pages.environments.save")}
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}
