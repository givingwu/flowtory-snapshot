import { Component, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { RecoveryScreen } from "@/components/recovery-screen";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";

export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return <Recovery />;
  }
}

/** Keep the class error boundary while rendering its localized recovery screen with hooks. */
function Recovery() {
  const { t } = useTranslation();
  return (
    <RecoveryScreen>
      <h1>{t("common.recovery.title")}</h1>
      <p>{t("common.recovery.description")}</p>
      <Button
        onClick={async () => {
          let data: string;
          try {
            data = JSON.stringify(await api("/api/v1/state"), null, 2);
          } catch {
            data = localStorage.getItem("flowtory.studio.v2") || "{}";
          }
          const url = URL.createObjectURL(
            new Blob([data], {
              type: "application/json",
            }),
          );
          const a = document.createElement("a");
          a.href = url;
          a.download = "flowtory-workspace-backup.json";
          a.click();
          URL.revokeObjectURL(url);
        }}
      >
        {t("common.recovery.exportButton")}
      </Button>
      <Button onClick={() => location.reload()}>{t("common.recovery.reloadButton")}</Button>
    </RecoveryScreen>
  );
}
