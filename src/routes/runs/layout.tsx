import { Outlet } from "react-router";
import { useWorkspace } from "@/hooks/use-workspace-context";
export default function Layout() {
  return <Outlet context={useWorkspace()} />;
}
