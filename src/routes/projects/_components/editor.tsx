import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { api } from "@/lib/api";
import { type Project, ProjectSchema } from "@/lib/workflow-model";
import { FolderPicker } from "@/routes/projects/_components/folder-picker";
import type { FolderInfo } from "@/types";
export function ProjectEditor({
  project,
  onSave,
}: {
  project: Project;
  onSave: (p: Project) => void;
}) {
  const { t } = useTranslation();

  const [draft, setDraft] = useState(() => structuredClone(project));
  const [error, setError] = useState("");
  const check = useMutation({
    mutationFn: () =>
      api<FolderInfo>("/api/folders/check", {
        path: draft.source.kind === "local" ? draft.source.localPath : "",
      }),
    onSuccess: () => setError(t("pages.projects.editor.folderIsAccessibleGitAndCommitAreChecked")),
    onError: (e) => setError(e.message),
  });
  return (
    <div className="group/workspace-modal-content p-[20px_24px_24px] [&_>_p]:text-[11px] [&_>_p]:text-subtle-foreground [&_>_p]:leading-[1.85] [&_>_p]:mb-[17px] [&_label:first-child]:mt-[0] [&_>_[class~='group/workspace-panel']]:m-[17px_0] [&_[class~='group/workspace-form']]:p-[0] max-[760px]:p-[18px] max-[760px]:[&_>_p]:text-[11px]">
      <label>
        {t("pages.projects.editor.projectName")}
        <Input
          autoFocus
          value={draft.name}
          onChange={(e) => setDraft({ ...draft, name: e.target.value })}
        />
      </label>
      <label>
        {t("pages.projects.editor.source")}
        <NativeSelect
          aria-label={t("pages.projects.editor.source")}
          value={draft.source.kind}
          onChange={(e) =>
            setDraft({
              ...draft,
              source:
                e.target.value === "local"
                  ? { kind: "local", localPath: "" }
                  : { kind: "remote", remoteUrl: "", provider: "github", defaultRef: "HEAD" },
            })
          }
        >
          <option value="local">{t("pages.projects.editor.localFolder")}</option>
          <option value="remote">{t("pages.projects.editor.remoteGitRepository")}</option>
        </NativeSelect>
      </label>
      {draft.source.kind === "local" ? (
        <div>
          <label htmlFor="project-local-path">
            {t("pages.projects.editor.localFolderAbsolutePath")}
          </label>
          <div className="group/workspace-input-action flex gap-[7px] items-center mt-[7px] [&_input]:m-[0] [&_input]:[flex:1] [&_input]:min-w-0 [&_button]:h-[35px] max-[760px]:flex-wrap max-[760px]:[&_input]:[flex-basis:100%] max-[760px]:[&_button]:w-full">
            <Input
              id="project-local-path"
              placeholder={t("pages.projects.editor.usersYouCodeProject")}
              value={draft.source.localPath}
              onChange={(e) =>
                setDraft({ ...draft, source: { kind: "local", localPath: e.target.value } })
              }
            />
            <FolderPicker
              value={draft.source.localPath}
              onSelect={(localPath) =>
                setDraft((current) =>
                  current.source.kind === "local"
                    ? { ...current, source: { kind: "local", localPath } }
                    : current,
                )
              }
            />
            <Button onClick={() => check.mutate()} disabled={check.isPending}>
              {t("pages.projects.editor.checkAdd")}
            </Button>
          </div>
        </div>
      ) : (
        <>
          <label>
            {t("pages.projects.editor.provider")}
            <NativeSelect
              aria-label={t("pages.projects.editor.provider")}
              value={draft.source.provider}
              onChange={(e) => {
                if (draft.source.kind === "remote")
                  setDraft({
                    ...draft,
                    source: {
                      ...draft.source,
                      provider: e.target.value as "github" | "gitlab" | "generic",
                    },
                  });
              }}
            >
              <option value="github">{t("pages.projects.editor.github")}</option>
              <option value="gitlab">{t("pages.projects.editor.gitlabIncludingSelfHosted")}</option>
              <option value="generic">{t("pages.projects.editor.otherGit")}</option>
            </NativeSelect>
          </label>
          <label>
            {t("pages.projects.editor.repositoryUrl")}
            <Input
              placeholder={t("pages.projects.editor.httpsGithubComTeamRepositoryGit")}
              value={draft.source.remoteUrl}
              onChange={(e) => {
                if (draft.source.kind === "remote")
                  setDraft({ ...draft, source: { ...draft.source, remoteUrl: e.target.value } });
              }}
            />
          </label>
          <label>
            {t("pages.projects.editor.ref")}
            <Input
              value={draft.source.defaultRef}
              onChange={(e) => {
                if (draft.source.kind === "remote")
                  setDraft({ ...draft, source: { ...draft.source, defaultRef: e.target.value } });
              }}
            />
          </label>
          <p
            className={
              "group/workspace-note px-[15px] pt-[7px] pb-[14px] text-[11px] leading-[18px] text-muted-foreground"
            }
          >
            {t("pages.projects.editor.usesYourExistingGitCredentialsRepositoryContentIsFetched")}
          </p>
        </>
      )}
      {error && <p role="alert">{error}</p>}
      <div className="group/workspace-form-actions flex items-center gap-[8px] p-[18px_0_0] flex-wrap [&_>_div:empty]:[flex:1] [&_button]:text-[11px]">
        <Button
          variant="primary"
          onClick={() => {
            const result = ProjectSchema.safeParse(draft);
            if (result.success) onSave(result.data);
            else setError(result.error.issues[0].message);
          }}
        >
          {t("pages.projects.editor.saveProject")}
        </Button>
      </div>
    </div>
  );
}
