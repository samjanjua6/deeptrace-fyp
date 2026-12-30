import React from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export type StatTone = "violet" | "blue" | "green" | "orange" | "red";

const TONES: Record<StatTone, { icon: string; wave: string }> = {
  violet: { icon: "bg-accent-100 text-accent-600", wave: "text-accent-300" },
  blue: { icon: "bg-blue-100 text-blue-700", wave: "text-blue-300" },
  green: { icon: "bg-emerald-100 text-emerald-700", wave: "text-emerald-300" },
  orange: { icon: "bg-orange-100 text-orange-700", wave: "text-orange-300" },
  red: { icon: "bg-red-100 text-red-700", wave: "text-red-300" },
};

interface StatCardProps {
  label: string;
  value: string;
  hint: string;
  icon: LucideIcon;
  tone: StatTone;
}

/** One number with its meaning. The colour groups the card; it is not a verdict. */
export function StatCard({ label, value, hint, icon: Icon, tone }: StatCardProps) {
  const t = TONES[tone];
  return (
    <div className="relative overflow-hidden bg-paper-0 border border-rule rounded-2xl p-5 shadow-sm flex items-start gap-4">
      <svg
        aria-hidden="true"
        viewBox="0 0 160 70"
        preserveAspectRatio="none"
        className={cn("absolute right-0 bottom-0 w-36 h-14 pointer-events-none", t.wave)}
      >
        <path d="M0 70 C45 66 60 40 95 38 C125 36 135 14 160 0 V70 Z" fill="currentColor" opacity="0.18" />
        <path d="M50 70 C85 66 100 54 122 48 C142 42 150 32 160 24 V70 Z" fill="currentColor" opacity="0.24" />
      </svg>

      <span className={cn("w-14 h-14 rounded-full flex items-center justify-center shrink-0", t.icon)}>
        <Icon className="w-6 h-6" strokeWidth={1.9} aria-hidden="true" />
      </span>
      <div className="relative min-w-0">
        <div className="text-sm font-semibold text-ink-700">{label}</div>
        {/* A long value, such as an amount in rupees, stays on one line */}
        <div
          className={cn(
            "mt-0.5 h-9 flex items-center font-bold tracking-tight text-ink-900 tabular-nums whitespace-nowrap",
            value.length > 8 ? "text-xl" : "text-3xl"
          )}
        >
          {value}
        </div>
        <div className="mt-1 text-sm text-ink-600">{hint}</div>
      </div>
    </div>
  );
}

/** The row of stat cards. It counts its own width, so it also fits when the sidebar opens. */
export function StatRow({ children }: { children: React.ReactNode }) {
  return (
    <section aria-label="Overview" className="@container">
      <div className="grid grid-cols-1 @lg:grid-cols-2 @5xl:grid-cols-4 gap-4">{children}</div>
    </section>
  );
}
