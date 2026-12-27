import type * as React from "react";
import { cn } from "@/lib/utils";

function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        "min-h-[32px] h-auto w-full min-w-0 rounded-md border border-input bg-secondary px-3 py-1 text-[12px] leading-[18px] shadow-xs transition-[color,box-shadow] outline-none accent-primary selection:bg-primary selection:text-primary-foreground file:inline-flex file:h-7 file:border-0 file:bg-secondary file:text-sm file:font-medium file:text-foreground placeholder:text-muted-foreground disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 md:text-[12px] dark:bg-input/30",
        "focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50",
        "aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40",
        (type === "checkbox" || type === "radio") && "mt-0 size-[13px] min-h-0 shrink-0 p-0",
        className,
      )}
      {...props}
    />
  );
}

export { Input };
