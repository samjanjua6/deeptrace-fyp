import React from "react";
import type { LucideIcon } from "lucide-react";

interface EmptyStateProps {
  icon: LucideIcon;
  title: string;
  description?: string;
  /** The way out, such as a button */
  action?: React.ReactNode;
}

/** Shown in place of a list that has nothing in it. */
export function EmptyState({ icon: Icon, title, description, action }: EmptyStateProps) {
  return (
    <div className="py-14 px-6 flex flex-col items-center text-center">
      <span className="w-20 h-20 rounded-full bg-accent-100/80 text-accent-600 flex items-center justify-center">
        <Icon className="w-9 h-9" strokeWidth={1.6} aria-hidden="true" />
      </span>
      <p className="mt-4 text-base font-semibold text-ink-900">{title}</p>
      {description && <p className="mt-1 text-sm text-ink-600 max-w-md">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
