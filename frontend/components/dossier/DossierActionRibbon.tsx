"use client";

import React from "react";
import { MessageCircleQuestion, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/utils";

interface DossierActionRibbonProps {
  activeTab: string;
  onSelectTab: (tab: string) => void;
  evidenceCount: number;
  isFinancial: boolean;
  onOpenChat: () => void;
  isSample: boolean;
  isAnalyzing: boolean;
  onReanalyze: () => void;
}

export function DossierActionRibbon({
  activeTab,
  onSelectTab,
  evidenceCount,
  isFinancial,
  onOpenChat,
  isSample,
  isAnalyzing,
  onReanalyze,
}: DossierActionRibbonProps) {
  const tabs: { id: string; label: string; count?: number }[] = [
    { id: "findings", label: "Findings", count: evidenceCount },
    ...(isFinancial
      ? [
          { id: "ledger", label: "Balances" },
          { id: "iban", label: "IBAN and names" },
        ]
      : []),
    { id: "custody", label: "File history" },
  ];

  return (
    <div className="font-sans space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-serif text-2xl text-ink-900 tracking-tight">Details</h2>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            onClick={onOpenChat}
            leftIcon={<MessageCircleQuestion className="w-3.5 h-3.5" />}
            className="whitespace-nowrap"
          >
            Ask a Question
          </Button>
          {!isSample && (
            <Button
              variant="secondary"
              size="sm"
              onClick={onReanalyze}
              isLoading={isAnalyzing}
              leftIcon={!isAnalyzing ? <RefreshCw className="w-3.5 h-3.5" /> : undefined}
              className="whitespace-nowrap"
            >
              Check Again
            </Button>
          )}
        </div>
      </div>

      <div role="tablist" aria-label="Case details" className="flex items-center gap-1 border-b border-rule overflow-x-auto no-scrollbar">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={activeTab === tab.id}
            onClick={() => onSelectTab(tab.id)}
            className={cn(
              "px-3 py-2 -mb-px border-b-2 text-sm transition-colors flex items-center gap-1.5 cursor-pointer select-none whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/40 rounded-t-md",
              activeTab === tab.id
                ? "border-accent-600 text-accent-700 font-semibold"
                : "border-transparent text-ink-600 hover:text-ink-900 hover:border-rule-dark"
            )}
          >
            {tab.label}
            {tab.count !== undefined && (
              <span className="px-1.5 py-0.5 text-xs font-semibold tabular-nums leading-none rounded-full bg-accent-100 text-accent-700">
                {tab.count}
              </span>
            )}
          </button>
        ))}
      </div>
    </div>
  );
}
