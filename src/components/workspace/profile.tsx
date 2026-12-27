import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Pill } from "@/components/workspace/ui";
import type { Store } from "@/lib/workflow-model";
export function Profile({
  profile,
  onSave,
}: {
  profile: Store["profile"];
  onSave: (p: Store["profile"]) => void;
}) {
  const { t } = useTranslation();

  const [draft, setDraft] = useState(profile);
  return (
    <div className="group/workspace-modal-content p-[20px_24px_24px] [&_>_p]:text-[11px] [&_>_p]:text-subtle-foreground [&_>_p]:leading-[1.85] [&_>_p]:mb-[17px] [&_label:first-child]:mt-[0] [&_>_[class~='group/workspace-panel']]:m-[17px_0] [&_[class~='group/workspace-form']]:p-[0] max-[760px]:p-[18px] max-[760px]:[&_>_p]:text-[11px]">
      <Pill>{t("modules.profile.localProfileNoCloudAuthentication")}</Pill>
      <p>{t("modules.profile.thisProfileStaysOnThisDeviceItRecordsThe")}</p>
      <label>
        {t("modules.profile.name")}
        <Input
          value={draft.name}
          onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))}
        />
      </label>
      <label>
        {t("modules.profile.emailOptional")}
        <Input
          type="email"
          value={draft.email}
          onChange={(e) => setDraft((d) => ({ ...d, email: e.target.value }))}
        />
      </label>
      <div className="group/workspace-form-actions flex items-center gap-[8px] p-[18px_0_0] flex-wrap [&_>_div:empty]:[flex:1] [&_button]:text-[11px]">
        <div />
        <Button variant="primary" disabled={!draft.name.trim()} onClick={() => onSave(draft)}>
          {t("modules.profile.saveLocalProfile")}
        </Button>
      </div>
    </div>
  );
}
