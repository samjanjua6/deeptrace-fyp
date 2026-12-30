import React, { forwardRef } from "react";
import { cn } from "@/lib/utils";

export interface SelectProps
  extends React.SelectHTMLAttributes<HTMLSelectElement> {
  isError?: boolean;
}

export const Select = forwardRef<HTMLSelectElement, SelectProps>(
  ({ className, isError = false, children, ...props }, ref) => {
    return (
      <select
        ref={ref}
        className={cn(
          "w-full h-11 bg-paper-0 border px-3 text-ink-900 font-sans text-sm focus:outline-none focus:ring-4 focus:ring-accent-100 transition-shadow disabled:opacity-50 disabled:cursor-not-allowed rounded-xl",
          isError
            ? "border-forensic-red focus:border-forensic-red"
            : "border-rule-dark focus:border-accent-500",
          className
        )}
        {...props}
      >
        {children}
      </select>
    );
  }
);

Select.displayName = "Select";
