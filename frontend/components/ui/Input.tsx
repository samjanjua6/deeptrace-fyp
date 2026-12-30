import React, { forwardRef } from "react";
import { cn } from "@/lib/utils";

export interface InputProps
  extends React.InputHTMLAttributes<HTMLInputElement> {
  isError?: boolean;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(
  ({ className, type = "text", isError = false, ...props }, ref) => {
    return (
      <input
        type={type}
        ref={ref}
        className={cn(
          "w-full h-11 bg-paper-0 border px-3.5 text-ink-900 placeholder:text-ink-400 font-sans text-sm focus:outline-none focus:ring-4 focus:ring-accent-100 transition-shadow disabled:opacity-50 disabled:cursor-not-allowed rounded-xl",
          isError
            ? "border-forensic-red focus:border-forensic-red"
            : "border-rule-dark focus:border-accent-500",
          className
        )}
        {...props}
      />
    );
  }
);

Input.displayName = "Input";
