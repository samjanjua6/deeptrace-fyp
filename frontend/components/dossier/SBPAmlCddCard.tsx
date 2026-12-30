"use client";

import React from "react";
import { AlertTriangle, CheckCircle } from "lucide-react";
import { EvidenceItem, formatRecommendation } from "@/lib/types/forensics";

interface MatchedEntity {
  list_type: string;
  entity_name: string;
  candidate_name: string;
  match_score: number;
  match_type: string;
  category?: string;
  role?: string;
  public_office?: string;
  statutory_reference?: string;
  action_directive: string;
  risk_points: number;
  severity: string;
  unsc_id?: string;
}

interface NarrationRedFlag {
  row_number?: number;
  page_number?: number;
  narration: string;
  matched_term: string;
  category: string;
  description: string;
  amount?: string | number;
  date?: string;
}

interface AmlCddScreeningData {
  overall_status?: "PROSCRIBED_MATCH" | "SANCTIONS_MATCH" | "PEP_DETECTED" | "HIGH_RISK_NARRATION" | "CLEARED";
  account_title?: string | null;
  cnic?: string | null;
  nacta_match?: boolean;
  unsc_match?: boolean;
  pep_detected?: boolean;
  high_risk_narration_count?: number;
  matched_entities?: MatchedEntity[];
  narration_red_flags?: NarrationRedFlag[];
}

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
    screening?.narration_red_flags || (wordsEv?.technicalDetails as any)?.red_flags || [];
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
    (nactaEv?.technicalDetails as any)?.candidate_name ||
    (pepEv?.technicalDetails as any)?.candidate_name ||
    (clearedEv?.technicalDetails as any)?.account_title ||
    null;
  const cnic = screening?.cnic || (clearedEv?.technicalDetails as any)?.cnic || null;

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
