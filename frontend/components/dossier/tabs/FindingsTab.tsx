"use client";

import React, { useEffect } from "react";
import { EvidenceItem } from "@/lib/types/forensics";
import { AnomalyCard } from "@/components/dossier/AnomalyCard";
import { CheckCircle2 } from "lucide-react";

interface FindingsTabProps {
  evidence: EvidenceItem[];
  /** False while the checks are running, or when they gave no result */
  hasResult?: boolean;
  /** The transaction table could not be read from the file */
  tableMissing?: boolean;
  /** Findings were recorded but did not add to the risk score */
  isUnscored?: boolean;
  activeEvidenceId: string | null;
  onSelectEvidence: (id: string | null) => void;
  onFocusCanvas?: (pageNumber: number) => void;
}

export function FindingsTab({
  evidence,
  hasResult = true,
  tableMissing = false,
  isUnscored = false,
  activeEvidenceId,
  onSelectEvidence,
  onFocusCanvas,
}: FindingsTabProps) {
  const adverseFindings = evidence.filter((e) => e.severity !== "INFO");
  const passedChecks = evidence.filter((e) => e.severity === "INFO");

  useEffect(() => {
    if (activeEvidenceId) {
      const el = document.getElementById(`finding-card-${activeEvidenceId}`);
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "nearest" });
      }
    }
  }, [activeEvidenceId]);

  return (
    <div className="space-y-5 font-sans">
      {adverseFindings.length > 0 ? (
        <div className="space-y-3">
          <p className="text-xs text-ink-600">
            {isUnscored
              ? "These are weak signs and did not change the score. Check them by eye."
              : "Select a finding to see it on the document."}
          </p>
          {adverseFindings.map((item, idx) => (
            <AnomalyCard
              key={item.id}
              item={item}
              findingNumber={idx + 1}
              isSelected={activeEvidenceId === item.id}
              onSelect={onSelectEvidence}
              onFocusCanvas={onFocusCanvas}
            />
          ))}
        </div>
      ) : (
        <div className="border border-rule bg-paper-1 rounded-lg p-4 text-sm text-ink-700 leading-relaxed">
          {!hasResult
            ? "There are no findings yet."
            : tableMissing
            ? "The checks that ran found no problems, but the balances were not checked because the transactions could not be read."
            : "The checks that ran found no problems. This does not prove that the bank issued the document."}
        </div>
      )}

      {passedChecks.length > 0 && (
        <div className="space-y-3 pt-4 border-t border-rule">
          <h3 className="text-sm font-semibold text-ink-900 flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4 text-forensic-green" />
            Checks with nothing to report ({passedChecks.length})
          </h3>
          {passedChecks.map((item) => (
            <AnomalyCard
              key={item.id}
              item={item}
              isSelected={activeEvidenceId === item.id}
              onSelect={onSelectEvidence}
              onFocusCanvas={onFocusCanvas}
            />
          ))}
        </div>
      )}
    </div>
  );
}
