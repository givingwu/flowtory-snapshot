import type { ReactNode } from "react";

export function RecoveryScreen({ children }: { children: ReactNode }) {
  return (
    <main
      id="workspace-main"
      tabIndex={-1}
      className="group/recovery max-w-[600px] m-[15vh_auto] p-[30px] [&_p]:text-subtle-foreground [&_p]:m-[18px_0] [&_button]:mr-[8px]"
    >
      {children}
    </main>
  );
}
