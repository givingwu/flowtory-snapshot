import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/utils";

export function PageHeading({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "group/workspace-title mb-[18px] grid min-w-0 gap-[6px] [&_h1]:m-0 [&_h1]:flex [&_h1]:flex-wrap [&_h1]:items-center [&_h1]:gap-[10px] [&_h1]:text-[24px] [&_h1]:font-semibold [&_h1]:leading-[29px] [&_h1]:tracking-[-0.3px] [&_h1_[class~='group/workspace-pill']]:text-[9.5px] [&_h1_[class~='group/workspace-pill']]:font-normal [&_h1_[class~='group/workspace-pill']]:tracking-normal [&_>_p]:m-0 [&_>_p]:max-w-[720px] [&_>_p]:text-[12.5px] [&_>_p]:leading-[19px] [&_>_p]:text-subtle-foreground max-[760px]:[&_h1]:text-[22px] max-[760px]:[&_h1]:leading-[28px]",
        className,
      )}
      {...props}
    />
  );
}

export function WorkspaceColumns({
  variant = "detail",
  className,
  ...props
}: ComponentProps<"div"> & { variant?: "detail" | "form" | "approval" }) {
  return (
    <div
      className={cn(
        "group/workspace-columns grid min-w-0 grid-cols-[minmax(0,760fr)_minmax(285px,344fr)] gap-[32px] [&_>_div]:min-w-0 [&_>_aside]:min-w-0 max-[1200px]:grid-cols-[minmax(0,1fr)_280px] max-[1200px]:gap-[20px] max-[1000px]:grid-cols-1",
        variant === "form" &&
          "min-[1201px]:grid-cols-[minmax(0,784fr)_minmax(285px,312fr)] min-[1201px]:gap-[40px]",
        variant === "approval" &&
          "min-[1201px]:grid-cols-[minmax(0,732fr)_minmax(285px,368fr)] min-[1201px]:gap-[36px]",
        className,
      )}
      {...props}
    />
  );
}

export function SideColumn({ className, ...props }: ComponentProps<"aside">) {
  return (
    <aside
      className={cn(
        "group/workspace-right flex min-w-0 flex-col gap-[14px] [&_>_[class~='group/workspace-panel']_+_[class~='group/workspace-panel']]:mt-0 [&_>_[class~='group/workspace-danger-link']]:mx-[15px] max-[1000px]:grid max-[1000px]:grid-cols-2 max-[1000px]:items-start max-[1000px]:[&_>_[class~='group/workspace-primary']]:col-span-full max-[1000px]:[&_>_[class~='group/workspace-consent']]:col-span-full max-[1000px]:[&_>_[class~='group/workspace-start-note']]:col-span-full max-[760px]:flex max-[760px]:flex-col max-[760px]:[&_>_*]:w-full",
        className,
      )}
      {...props}
    />
  );
}

export function WorkspaceTable({ className, ...props }: ComponentProps<"table">) {
  return (
    <table
      className={cn(
        "group/workspace-table w-full border-collapse text-left whitespace-nowrap [&_th]:h-[31px] [&_th]:border-b [&_th]:border-border [&_th]:px-[16px] [&_th]:py-[8px] [&_th]:font-mono [&_th]:text-[9.5px] [&_th]:font-normal [&_th]:leading-[13px] [&_th]:tracking-[0.7px] [&_th]:text-muted-foreground [&_td]:border-b [&_td]:border-border [&_td]:px-[16px] [&_td]:py-[12px] [&_td]:text-[11px] [&_td]:leading-[15px] [&_tr:last-child_td]:border-0 [&_tbody_tr:hover]:bg-secondary [[data-mono-numerals=true]_&]:tabular-nums max-[760px]:[&_th]:px-[13px] max-[760px]:[&_td]:px-[13px]",
        className,
      )}
      {...props}
    />
  );
}

export function DefinitionList({ className, ...props }: ComponentProps<"dl">) {
  return (
    <dl
      className={cn(
        "mx-[15px] mt-[4px] mb-[14px] grid grid-cols-[auto_minmax(0,1fr)] items-start gap-[10px_12px] text-[11.5px] leading-[15px] [&_dt]:text-muted-foreground [&_dd]:m-0 [&_dd]:font-mono [&_dd]:text-[10.5px] [&_dd]:leading-[15px] [&_dd]:text-subtle-foreground [&_dd]:[overflow-wrap:anywhere]",
        className,
      )}
      {...props}
    />
  );
}

export function FormSection({
  title,
  meta,
  action,
  className,
  children,
}: {
  title: ReactNode;
  meta?: ReactNode;
  action?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section className={cn("mb-[22px] grid min-w-0 gap-[8px]", className)}>
      <div className="flex min-h-[14px] min-w-0 flex-wrap items-center gap-[8px]">
        <h2 className="text-[11.5px] font-medium leading-[14px]">{title}</h2>
        {meta && (
          <span className="font-mono text-[9px] leading-[13px] text-muted-foreground">{meta}</span>
        )}
        {action && (
          <div className="ml-auto flex items-center [&_button]:h-auto [&_button]:text-[10px]">
            {action}
          </div>
        )}
      </div>
      {children}
    </section>
  );
}
