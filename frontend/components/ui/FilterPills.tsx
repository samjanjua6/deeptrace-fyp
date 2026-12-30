import React from "react";
import { cn } from "@/lib/utils";

interface FilterPillsProps<T extends string> {
  label: string;
  options: { id: T; label: string; count?: number }[];
  value: T;
  onChange: (id: T) => void;
}

/** A row of filter buttons, one of them on. */
export function FilterPills<T extends string>({ label, options, value, onChange }: FilterPillsProps<T>) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap items-center gap-2">
      {options.map((option) => {
        const active = option.id === value;
        return (
          <button
            key={option.id}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(option.id)}
            className={cn(
              "h-10 px-4 rounded-xl border text-sm font-semibold transition-colors cursor-pointer inline-flex items-center gap-2",
              active
                ? "bg-accent-600 border-accent-600 text-paper-0 shadow-sm"
                : "bg-paper-0 border-rule text-ink-800 hover:border-accent-300 hover:bg-accent-50"
            )}
          >
            {option.label}
            {option.count !== undefined && (
              <span className={cn("tabular-nums font-medium", active ? "text-accent-100" : "text-ink-500")}>
                {option.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
