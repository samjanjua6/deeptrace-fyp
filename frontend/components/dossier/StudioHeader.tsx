"use client";

import React from "react";
import Link from "next/link";
import { AlertTriangle, ChevronRight, Columns, FileText } from "lucide-react";
import { cn } from "@/lib/utils";

interface StudioHeaderProps {
  caseNumber: string;
  caseTitle: string;
  isSample: boolean;
  isFinancial: boolean;
  viewMode: "split" | "dossier";
  onViewModeChange: (mode: "split" | "dossier") => void;
}

export function StudioHeader({
  caseNumber,
  caseTitle,
  isSample,
  isFinancial,
  viewMode,
  onViewModeChange,
}: StudioHeaderProps) {
  return (
    <header className="shrink-0">
      {/* Persistent Demonstration Banner for Sample Exhibit */}
      {isSample && (
        <div className="bg-amber-50 border-b border-amber-200 px-4 sm:px-6 py-2.5 text-sm text-amber-950 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="w-4 h-4 text-amber-800 shrink-0" />
            <span>
              <strong>Example case.</strong> The document, the amounts and the score are made up, to
              show how a case looks.
            </span>
          </div>
        </div>
      )}

      {/* Case number, title and view switch */}
      <div className="bg-paper-0 border-b border-rule px-4 sm:px-6 py-2.5 flex items-center justify-between flex-wrap gap-x-6 gap-y-2">
        <div className="flex items-center gap-2 min-w-0 text-sm">
          <Link href="/investigations" className="text-ink-600 hover:text-accent-700 transition-colors shrink-0">
            Cases
          </Link>
          <ChevronRight className="w-3.5 h-3.5 text-ink-400 shrink-0" aria-hidden="true" />
          <span className="font-semibold text-ink-900 tabular-nums whitespace-nowrap">{caseNumber}</span>
          {caseTitle && (
            <span className="hidden sm:block text-ink-600 border-l border-rule-dark pl-3 ml-1 truncate" title={caseTitle}>
              {caseTitle}
            </span>
          )}
        </div>

        {/* Right: View Mode Toggle Controls */}
        <div className="flex items-center gap-1 bg-paper-2 p-1 shrink-0 rounded-xl">
          {isFinancial && (
            <button
              onClick={() => onViewModeChange("split")}
              className={cn(
                "flex items-center gap-2 px-3.5 h-8 text-sm font-semibold transition-colors select-none cursor-pointer rounded-lg",
                viewMode === "split"
                  ? "bg-accent-600 text-paper-0 shadow-sm"
                  : "text-ink-600 hover:text-ink-900 hover:bg-paper-0"
              )}
              title="Show the balance table beside the document"
            >
              <Columns className="w-4 h-4" />
              <span>Balance table</span>
            </button>
          )}
          <button
            onClick={() => onViewModeChange("dossier")}
            className={cn(
              "flex items-center gap-2 px-3.5 h-8 text-sm font-semibold transition-colors select-none cursor-pointer rounded-lg",
              viewMode === "dossier" || !isFinancial
                ? "bg-accent-600 text-paper-0 shadow-sm"
                : "text-ink-600 hover:text-ink-900 hover:bg-paper-0"
            )}
            title="Show the result and the findings beside the document"
          >
            <FileText className="w-4 h-4" />
            <span>Result</span>
          </button>
        </div>
      </div>
    </header>
  );
}
