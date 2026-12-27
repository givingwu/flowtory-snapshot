import type { ComponentProps } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function WorkspaceNavItem({
  active,
  className,
  ...props
}: ComponentProps<typeof Button> & { active: boolean }) {
  return (
    <Button
      className={cn(
        'group/workspace-nav-item flex w-full h-[34px] items-center justify-start gap-[11px] [border:0] [background:transparent] rounded-[6px] p-[0_12px] m-[1px_0] text-subtle-foreground text-[12.5px] relative [&.active]:bg-secondary [&.active]:text-foreground [&.active:before]:[content:""] [&.active:before]:absolute [&.active:before]:left-[10px] [&.active:before]:w-[2px] [&.active:before]:h-[14px] [&.active:before]:bg-primary [&.active:before]:rounded-[1px] [&.active_>_svg]:ml-[10px] [&:not(.active)_>_svg]:ml-[10px] [&_small]:ml-[auto] [&_small]:bg-accent [&_small]:font-mono [&_small]:text-[9px] [&_small]:text-muted-foreground [&_small]:p-[1px_5px] [&_small]:rounded-[4px] [&.active_small]:[background:var(--accent-tint-2)] [&.active_small]:text-accent-label [[data-theme=light]_&.active_small]:[background:var(--accent-tint)] [&[data-slot=button]]:h-[34px]',
        active && "active",
        "[[data-density=compact]_&]:h-[28px] [[data-density=compact]_&]:min-h-[28px] [[data-density=airy]_&]:h-[40px] [[data-density=airy]_&]:min-h-[40px]",
        className,
      )}
      {...props}
    />
  );
}
