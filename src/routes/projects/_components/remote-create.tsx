import { useQueryClient } from "@tanstack/react-query";
import { FolderPlus, GitBranch, Info, Loader2, TriangleAlert } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/workspace/ui";
import { api } from "@/lib/api";
import { parseRemoteUrl, RemoteProjectInfo } from "@/shared/remote-projects.mts";
export function RemoteProjectCreate({
  onClose,
  onLocal,
  onExisting,
}: {
  onClose: () => void;
  onLocal: () => void;
  onExisting: (id: string) => void;
}) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const [gitSettings, setGitSettings] = useState(false);
  const [retry, setRetry] = useState(0);
  const [url, setUrl] = useState("");
  const [name, setName] = useState("");
  const [branch, setBranch] = useState("");
  const [info, setInfo] = useState<RemoteProjectInfo | null>(null);
  const [error, setError] = useState("");
  const [reading, setReading] = useState(false);
  const [saving, setSaving] = useState(false);
  const manualName = useRef(false);
  const current = useRef(url);
  current.current = url;
  const key = useRef(crypto.randomUUID());
  useEffect(() => {
    setInfo(null);
    setError("");
    setReading(false);
    key.current = crypto.randomUUID();
    if (!url.trim()) return;
    let parsed: ReturnType<typeof parseRemoteUrl>;
    try {
      parsed = parseRemoteUrl(url);
    } catch (cause) {
      setError((cause as Error).message);
      return;
    }
    if (!manualName.current) setName(parsed.name);
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setReading(true);
      try {
        const value = RemoteProjectInfo.parse(
          await api("/api/projects/remote/inspect", { url: parsed.url }, controller.signal),
        );
        if (controller.signal.aborted || current.current !== url) return;
        setInfo(value);
        setBranch(value.branch);
        if (!manualName.current) setName(value.name);
      } catch (cause) {
        if (!controller.signal.aborted && current.current === url)
          setError((cause as Error).message);
      } finally {
        if (!controller.signal.aborted) setReading(false);
      }
    }, 450);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [url, retry]);
  async function clone() {
    if (!info || reading || saving) return;
    if (info.existingProject) {
      onExisting(info.existingProject.id);
      return;
    }
    setSaving(true);
    setError("");
    try {
      await api("/api/projects/remote/clone", {
        url: info.url,
        name,
        branch,
        idempotencyKey: key.current,
      });
      await client.invalidateQueries({ queryKey: ["remote-project-jobs"] });
      onClose();
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setSaving(false);
    }
  }
  return (
    <>
      <form
        className="grid gap-[14px] p-[22px]"
        onSubmit={(event) => {
          event.preventDefault();
          void clone();
        }}
      >
        <header className="flex items-center gap-[12px]">
          <span className="grid size-[34px] place-items-center rounded-[9px] bg-accent-tint text-accent-text">
            <FolderPlus size={17} />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="text-[19px] font-semibold leading-tight">
              {t("pages.projects.add.title")}
            </h2>
            <p className="mt-[3px] text-[11.5px] text-subtle-foreground">
              {t("app.remote.subtitle")}
            </p>
          </div>
          <Button
            type="button"
            aria-label={t("common.dialog.closeDialog")}
            className="h-[17px] px-[5px] font-mono text-[8.5px]"
            onClick={onClose}
          >
            esc
          </Button>
        </header>
        <section className="space-y-[7px]">
          <h3 className="font-mono text-[8.5px] text-muted-foreground">{t("app.remote.source")}</h3>
          <div className="flex h-[34px] gap-[3px] rounded-[8px] border border-input bg-card p-[3px]">
            <Button
              type="button"
              className="h-auto flex-1 border-0 bg-transparent text-[11px] text-muted-foreground"
              onClick={onLocal}
            >
              {t("app.remote.local")}
            </Button>
            <Button
              type="button"
              aria-pressed="true"
              className="h-auto flex-1 rounded-[6px] bg-secondary text-[11px]"
            >
              {t("app.remote.git")}
            </Button>
          </div>
        </section>
        <label className="m-0 grid gap-[7px]">
          <span className="font-mono text-[8.5px] text-muted-foreground">
            {t("app.remote.url")}
          </span>
          <div className="flex h-[34px] items-center gap-[8px] rounded-[6px] border border-input bg-secondary px-[10px] focus-within:ring-2 focus-within:ring-ring">
            <GitBranch className="size-[13px] shrink-0 text-muted-foreground" />
            <Input
              aria-label={t("app.remote.url")}
              placeholder="github.com/team/platform-api"
              value={url}
              autoComplete="off"
              spellCheck={false}
              className="m-0 h-full min-h-0 flex-1 border-0 bg-transparent p-0 font-mono text-[10px] shadow-none focus-visible:ring-0 focus-visible:[outline:none]"
              onChange={(event) => setUrl(event.target.value)}
            />
            <span className="shrink-0 text-[8px] text-muted-foreground">
              {reading ? (
                <Loader2 size={12} className="animate-spin" />
              ) : info ? (
                t(`app.remote.${info.visibility}`)
              ) : (
                ""
              )}
            </span>
          </div>
        </label>
        {info && !info.existingProject && (
          <div className="grid grid-cols-2 gap-[12px]">
            <label className="m-0 grid gap-[7px]">
              <span className="font-mono text-[8.5px] text-muted-foreground">
                {t("app.remote.name")}
              </span>
              <Input
                value={name}
                aria-label={t("app.remote.name")}
                className="h-[34px] text-[11px]"
                onChange={(event) => {
                  manualName.current = true;
                  setName(event.target.value);
                  key.current = crypto.randomUUID();
                }}
              />
            </label>
            <label className="m-0 grid gap-[7px]">
              <span className="font-mono text-[8.5px] text-muted-foreground">
                {t("app.remote.branch")}
              </span>
              <Input
                value={branch}
                aria-label={t("app.remote.branch")}
                placeholder={t("app.remote.default")}
                className="h-[34px] font-mono text-[10px]"
                list="remote-branches"
                onChange={(event) => {
                  setBranch(event.target.value);
                  key.current = crypto.randomUUID();
                }}
              />
              <datalist id="remote-branches">
                {info.branches.map((value) => (
                  <option key={value} value={value} />
                ))}
              </datalist>
            </label>
          </div>
        )}
        {info?.existingProject && (
          <p
            role="alert"
            className="rounded-[7px] border border-review-tint-line bg-review-tint p-[10px] text-[10px] text-warning-foreground"
          >
            {t("app.remote.duplicate", { name: info.existingProject.name })}
          </p>
        )}
        {error ? (
          <div
            role="alert"
            className="rounded-[7px] border border-fail-btn-line bg-fail-tint p-[10px] text-[10px] text-destructive-foreground"
          >
            <p className="flex gap-[8px]">
              <TriangleAlert size={13} />
              {error}
            </p>
            <p className="mt-[7px] text-[9px]">{t("app.remote.errorHint")}</p>
          </div>
        ) : (
          <div className="flex gap-[8px] rounded-[7px] border border-border bg-card px-[11px] py-[9px] text-[10px] leading-[1.5] text-subtle-foreground">
            <Info size={13} className="shrink-0" />
            <p>{info?.empty ? t("app.remote.empty") : t("app.remote.note")}</p>
          </div>
        )}
        <footer className="flex items-center justify-between gap-[12px] border-t border-border pt-[13px]">
          <span className="font-mono text-[8.5px] text-muted-foreground">
            {error ? t("app.remote.nothingCloned") : t("app.remote.keys")}
          </span>
          <div className="flex gap-[8px]">
            <Button
              type="button"
              className="h-[30px] text-[11px]"
              disabled={saving}
              onClick={onClose}
            >
              {t("app.shell.cancel")}
            </Button>
            {error && !info ? (
              <Button
                type="button"
                variant="primary"
                className="h-[30px] text-[11px]"
                onClick={() => setGitSettings(true)}
              >
                {t("app.remote.settings")}
              </Button>
            ) : (
              <Button
                type="submit"
                variant="primary"
                className="h-[30px] text-[11px]"
                disabled={!info || !name.trim() || reading || saving}
              >
                {saving
                  ? t("app.remote.starting")
                  : info?.existingProject
                    ? t("app.remote.openExisting")
                    : t("app.remote.clone")}
              </Button>
            )}
          </div>
        </footer>
      </form>
      {gitSettings && (
        <Modal title={t("app.remote.settings")} onClose={() => setGitSettings(false)}>
          <div className="space-y-[14px] p-[22px]">
            <p className="text-[11.5px] leading-[1.7] text-subtle-foreground">
              {t("app.remote.credentials")}
            </p>
            <Button
              variant="primary"
              onClick={() => {
                setGitSettings(false);
                setRetry((value) => value + 1);
              }}
            >
              {t("app.remote.retry")}
            </Button>
          </div>
        </Modal>
      )}
    </>
  );
}
