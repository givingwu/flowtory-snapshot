import { EnvironmentSettings } from "@/components/workspace/environment-settings";
import { useWorkspace } from "@/hooks/use-workspace-context";
export default function Page() {
  const { store, setStore } = useWorkspace();
  return <EnvironmentSettings store={store} setStore={setStore} />;
}
