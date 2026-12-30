"use client";

import React from "react";
import { AlertTriangle, CheckCircle } from "lucide-react";
import {
  AmlCddScreeningData,
  EvidenceItem,
  NarrationRedFlag,
  formatRecommendation,
} from "@/lib/types/forensics";

interface SBPAmlCddCardProps {
  screening?: AmlCddScreeningData | null;
  evidence?: EvidenceItem[];
  onFocusCanvas?: (pageNumber: number) => void;
}

/** Account holder name and payment descriptions, compared with the lists stored in the project. */
export function SBPAmlCddCard({ screening, evidence, onFocusCanvas }: SBPAmlCddCardProps) {
  const byRule = (part: string) => evidence?.find((e) => (e.ruleId || "").includes(part));
  const nactaEv = byRule("AML_NACTA");
  const unscEv = byRule("AML_UNSC");
  const pepEv = byRule("AML_PEP");
  const wordsEv = byRule("AML_HIGH_RISK");
  const clearedEv = byRule("AML_CDD_CLEARED");

  const flags: NarrationRedFlag[] =
    screening?.narration_red_flags || wordsEv?.technicalDetails?.red_flags || [];
  const entities = screening?.matched_entities || [];

  const checks = [
    { label: "Banned groups and people (NACTA)", hit: Boolean(screening?.nacta_match || nactaEv) },
    { label: "UN sanctions", hit: Boolean(screening?.unsc_match || unscEv) },
    { label: "Public officials", hit: Boolean(screening?.pep_detected || pepEv) },
    {
      label: "High-risk words in payments",
      hit: Boolean((screening?.high_risk_narration_count ?? 0) > 0 || wordsEv),
    },
  ];
  const wasChecked = Boolean(screening || nactaEv || unscEv || pepEv || wordsEv || clearedEv);
  const hasHit = checks.some((c) => c.hit);

  const name =
    screening?.account_title ||
    nactaEv?.technicalDetails?.candidate_name ||
    pepEv?.technicalDetails?.candidate_name ||
    clearedEv?.technicalDetails?.account_title ||
    null;
  const cnic = screening?.cnic || clearedEv?.technicalDetails?.cnic || null;

  if (!wasChecked) {
    return (
      <section className="bg-paper-0 border border-rule p-4 font-sans rounded-lg">
        <h3 className="text-sm font-semibold text-ink-900">Names and payment descriptions</h3>
        <p className="mt-1 text-sm text-ink-700">These were not checked for this file.</p>
      </section>
    );
  }

  return (
    <section
      className={`bg-paper-0 border p-4 font-sans space-y-3 rounded-lg ${
        hasHit ? "border-forensic-red/60" : "border-rule"
      }`}
    >
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-sm font-semibold text-ink-900">Names and payment descriptions</h3>
        <span
          className={`text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap ${
            hasHit ? "text-forensic-red" : "text-forensic-green"
          }`}
        >
          {hasHit ? <AlertTriangle className="w-4 h-4" /> : <CheckCircle className="w-4 h-4" />}
          {hasHit ? "Match found" : "No match"}
        </span>
      </div>

      <p className="text-xs text-ink-700">
        Account holder: <strong className="text-ink-900">{name || "not read from the file"}</strong>
        {cnic && <span className="tabular-nums"> (CNIC {cnic})</span>}
      </p>

      <ul className="divide-y divide-rule border border-rule rounded-lg text-sm">
        {checks.map((c) => (
          <li key={c.label} className="flex items-center justify-between gap-3 px-3 py-2">
            <span className="text-ink-800">{c.label}</span>
            <span
              className={`text-xs font-semibold whitespace-nowrap ${
                c.hit ? "text-forensic-red" : "text-ink-600"
              }`}
            >
              {c.hit ? "Match" : "No match"}
            </span>
          </li>
        ))}
      </ul>

      {entities.map((m, idx) => (
        <div key={idx} className="p-3 border border-forensic-red/40 bg-forensic-red/5 text-xs space-y-1 rounded-lg">
          <div className="flex flex-wrap justify-between gap-2">
            <strong className="text-ink-900">{m.entity_name}</strong>
            <span className="text-ink-700">{Math.round(m.match_score * 100)}% name match</span>
          </div>
          {(m.role || m.public_office) && (
            <p className="text-ink-700">{[m.role, m.public_office].filter(Boolean).join(", ")}</p>
          )}
          <p className="text-ink-700">
            Suggested next step: <strong className="text-ink-900">{formatRecommendation(m.action_directive)}</strong>
          </p>
        </div>
      ))}

      {flags.length > 0 && (
        <ul className="border border-rule divide-y divide-rule rounded-lg max-h-64 overflow-y-auto">
          {flags.slice(0, 10).map((n, idx) => (
            <li key={idx} className="p-2.5 text-xs flex justify-between items-start gap-3">
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-ink-900 break-words">{n.narration}</p>
                <p className="text-ink-700 mt-0.5">Word found: &ldquo;{n.matched_term}&rdquo;</p>
              </div>
              <div className="text-right shrink-0 space-y-1">
                {n.amount && <p className="font-semibold text-ink-900 tabular-nums">PKR {n.amount}</p>}
                {n.page_number && (
                  <button
                    type="button"
                    onClick={() => onFocusCanvas?.(n.page_number!)}
                    className="px-2 py-0.5 border border-accent-600/40 text-accent-700 bg-accent-50 hover:bg-accent-100 font-semibold cursor-pointer rounded-md"
                  >
                    Show page {n.page_number}
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      <p className="text-xs text-ink-700 leading-relaxed">
        The names come from a small sample list stored in this project, not from the official NACTA, UN or
        public-official lists. Check the official lists before you rely on this.
      </p>
    </section>
  );
}
