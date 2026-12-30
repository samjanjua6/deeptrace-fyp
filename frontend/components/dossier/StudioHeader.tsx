"use client";

import React from "react";
import { Masthead } from "@/components/editorial/Masthead";
import { AlertTriangle, Columns, FileText } from "lucide-react";
import { cn } from "@/lib/utils";

interface StudioHeaderProps {
  caseNumber: string;
  caseTitle: string;
  documentType: string;
  isSample: boolean;
  isFinancial: boolean;
  viewMode: "split" | "dossier";
  onViewModeChange: (mode: "split" | "dossier") => void;
}

export function StudioHeader({
  caseNumber,
  caseTitle,
  documentType,
  isSample,
  isFinancial,
  viewMode,
  onViewModeChange,
}: StudioHeaderProps) {
  return (
    <header className="shrink-0">
      <Masthead
        documentType={documentType}
        showDocketBanner={false}
      />

      {/* Persistent Demonstration Banner for Sample Exhibit */}
      {isSample && (
        <div className="bg-amber-100 border-b border-rule px-4 py-2 font-mono text-xs text-ink-900 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="w-4 h-4 text-amber-800 shrink-0" />
            <span className="text-[11px]">
              <strong>Example case.</strong> The document, the amounts and the score are made up, to
              show how a case looks.
            </span>
          </div>
        </div>
      )}

      {/* Case number, title and view switch */}
      <div className="bg-paper-1 border-b border-rule px-4 py-1.5 flex items-center justify-between flex-wrap gap-2 font-sans text-xs select-none min-h-[38px]">
        <div className="flex items-center gap-2.5 min-w-0 flex-wrap">
          <div className="flex items-center gap-1.5 shrink-0">
            <span className="text-xs text-ink-600">Case</span>
            <span className="font-bold text-ink-900 bg-paper-0 px-2 py-0.5 border border-rule text-xs rounded-md">
              {caseNumber}
            </span>
          </div>

          {caseTitle && (
            <span
              className="text-ink-700 text-sm hidden sm:inline border-l border-rule pl-2.5 truncate max-w-[200px] md:max-w-xs lg:max-w-md"
              title={caseTitle}
            >
              {caseTitle}
            </span>
          )}
        </div>

        {/* Right: View Mode Toggle Controls */}
        <div className="flex items-center gap-1 bg-paper-0 border border-rule p-0.5 shrink-0 rounded-lg">
          {isFinancial && (
            <button
              onClick={() => onViewModeChange("split")}
              className={cn(
                "flex items-center gap-1.5 px-3 py-1 text-xs font-semibold transition-all select-none cursor-pointer rounded-md",
                viewMode === "split"
                  ? "bg-accent-600 text-paper-0 shadow-sm"
                  : "text-ink-600 hover:text-ink-900 hover:bg-paper-1"
              )}
              title="Show the balance table beside the document"
            >
              <Columns className="w-3.5 h-3.5" />
              <span>Balance table</span>
            </button>
          )}
          <button
            onClick={() => onViewModeChange("dossier")}
            className={cn(
              "flex items-center gap-1.5 px-3 py-1 text-xs font-semibold transition-all select-none cursor-pointer rounded-md",
              viewMode === "dossier" || !isFinancial
                ? "bg-accent-600 text-paper-0 shadow-sm"
                : "text-ink-600 hover:text-ink-900 hover:bg-paper-1"
            )}
            title="Show the result and the findings beside the document"
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Result</span>
          </button>
        </div>
      </div>
    </header>
  );
}
