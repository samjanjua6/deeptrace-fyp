import React, { forwardRef } from "react";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?:
    | "primary"
    | "secondary"
    | "destructive"
    | "outline"
    | "ghost"
    | "accent";
  size?: "sm" | "md" | "lg" | "icon";
  isLoading?: boolean;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
}

type ButtonVariant = NonNullable<ButtonProps["variant"]>;
type ButtonSize = NonNullable<ButtonProps["size"]>;

const VARIANTS: Record<ButtonVariant, string> = {
  primary: "bg-accent-600 text-paper-0 hover:bg-accent-700 border border-accent-600 hover:border-accent-700 shadow-sm",
  secondary: "bg-paper-0 hover:bg-accent-50 text-ink-900 border border-rule-dark hover:border-accent-300 shadow-sm",
  destructive: "bg-forensic-red text-paper-0 hover:bg-red-800 border border-forensic-red",
  outline: "bg-paper-0 hover:bg-accent-50 text-ink-900 border border-rule-dark hover:border-accent-300",
  ghost: "text-ink-700 hover:text-ink-900 hover:bg-accent-50 border border-transparent",
  accent: "bg-accent-100 hover:bg-accent-200 text-accent-700 border border-accent-100",
};

const SIZES: Record<ButtonSize, string> = {
  sm: "h-8 px-3 text-xs gap-1.5 rounded-lg",
  md: "h-10 px-4 text-sm gap-2 rounded-xl",
  lg: "h-11 px-5 text-sm gap-2 rounded-xl",
  icon: "h-10 w-10 rounded-xl",
};

/** The same look for a link that acts as a button. */
export function buttonClass({
  variant = "primary",
  size = "md",
  className,
}: { variant?: ButtonVariant; size?: ButtonSize; className?: string } = {}) {
  return cn(
    "inline-flex items-center justify-center font-sans font-semibold transition-colors select-none cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap shrink-0",
    VARIANTS[variant],
    SIZES[size],
    className
  );
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  (
    { className, variant, size, isLoading = false, leftIcon, rightIcon, disabled, children, ...props },
    ref
  ) => (
    <button
      ref={ref}
      disabled={disabled || isLoading}
      className={buttonClass({ variant, size, className })}
      {...props}
    >
      {isLoading ? (
        <>
          <Loader2 className="w-4 h-4 animate-spin shrink-0" />
          <span>Loading…</span>
        </>
      ) : (
        <>
          {leftIcon && <span className="shrink-0">{leftIcon}</span>}
          {children}
          {rightIcon && <span className="shrink-0">{rightIcon}</span>}
        </>
      )}
    </button>
  )
);

Button.displayName = "Button";
