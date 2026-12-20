"use client";

import React from "react";
import { AlertOctagon, AlertTriangle, CheckCircle, ExternalLink, ShieldAlert, ShieldCheck } from "lucide-react";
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
  action_directive?: string;
  account_title?: string | null;
  cnic?: string | null;
  nacta_match?: boolean;
  unsc_match?: boolean;
  pep_detected?: boolean;
  high_risk_narration_count?: number;
  matched_entities?: MatchedEntity[];
  narration_red_flags?: NarrationRedFlag[];
  findings?: any[];
}

interface SBPAmlCddCardProps {
  screening?: AmlCddScreeningData | null;
  evidence?: EvidenceItem[];
  onFocusCanvas?: (pageNumber: number) => void;
}

export function SBPAmlCddCard({ screening, evidence, onFocusCanvas }: SBPAmlCddCardProps) {
  // Infer screening state from evidence items if screening payload not directly present
  const nactaEv = evidence?.find((e) => (e.ruleId || "").includes("AML_NACTA"));
  const unscEv = evidence?.find((e) => (e.ruleId || "").includes("AML_UNSC"));
  const pepEv = evidence?.find((e) => (e.ruleId || "").includes("AML_PEP"));
  const hawalaEv = evidence?.find((e) => (e.ruleId || "").includes("AML_HIGH_RISK"));
  const clearedEv = evidence?.find((e) => (e.ruleId || "").includes("AML_CDD_CLEARED"));

  const hasNacta = Boolean(screening?.nacta_match || nactaEv);
  const hasUnsc = Boolean(screening?.unsc_match || unscEv);
  const hasPep = Boolean(screening?.pep_detected || pepEv);
  const hasHawala = Boolean(
    (screening?.high_risk_narration_count && screening.high_risk_narration_count > 0) || hawalaEv
  );

  let effectiveStatus = screening?.overall_status || "CLEARED";
  if (hasNacta) effectiveStatus = "PROSCRIBED_MATCH";
  else if (hasUnsc) effectiveStatus = "SANCTIONS_MATCH";
  else if (hasPep) effectiveStatus = "PEP_DETECTED";
  else if (hasHawala) effectiveStatus = "HIGH_RISK_NARRATION";

  const isClean = effectiveStatus === "CLEARED" && !hasNacta && !hasUnsc && !hasPep && !hasHawala;

  const accountTitle =
    screening?.account_title ||
    (nactaEv?.technicalDetails as any)?.candidate_name ||
    (pepEv?.technicalDetails as any)?.candidate_name ||
    (clearedEv?.technicalDetails as any)?.account_title ||
    "Statement Account Holder";

  const cnic =
    screening?.cnic ||
    (clearedEv?.technicalDetails as any)?.cnic ||
    null;

  const matchedEntities = screening?.matched_entities || [];
  const narrationFlags: NarrationRedFlag[] =
    screening?.narration_red_flags ||
    (hawalaEv?.technicalDetails as any)?.red_flags ||
    [];

  return (
    <div
      className={`bg-paper-0 border p-4 font-mono select-none space-y-3 rounded-none ${
        isClean ? "border-rule" : "border-forensic-red/60 shadow-sm"
      }`}
    >
      {/* Header */}
      <div className="flex items-center justify-between border-b border-rule pb-2 text-xs">
        <div className="flex items-center gap-2">
          {isClean ? (
            <ShieldCheck className="w-4 h-4 text-forensic-green flex-shrink-0" />
          ) : (
            <ShieldAlert className="w-4 h-4 text-forensic-red flex-shrink-0" />
          )}
          <span className="font-bold text-ink-900 uppercase tracking-wider text-[11px]">
            § 03B / SBP AML/CFT & CUSTOMER DUE DILIGENCE (CDD) AUDIT
          </span>
        </div>
        <span
          className={`px-2.5 py-1 text-xs font-bold uppercase tracking-wider border rounded-none ${
            isClean
              ? "bg-emerald-100 text-emerald-950 border-emerald-700/80"
              : effectiveStatus === "PEP_DETECTED"
              ? "bg-amber-100 text-amber-950 border-amber-700/80"
              : "bg-rose-100 text-rose-950 border-rose-700/80"
          }`}
        >
          {isClean
            ? "CDD CLEARED (PASS)"
            : effectiveStatus === "PEP_DETECTED"
            ? "PEP IDENTIFIED (EDD REQUIRED)"
            : "ADVERSE AML MATCH"}
        </span>
      </div>

      {/* Regulatory & Advisory Framework Citation */}
      <div className="text-[11px] text-ink-700 uppercase tracking-wider font-medium flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="font-semibold text-ink-900">Regulatory Framework:</span>
        <a
          href="https://www.sbp.org.pk/bprd/2020/C5.htm"
          target="_blank"
          rel="noopener noreferrer"
          className="text-ink-700 hover:text-ink-900 underline decoration-rule hover:decoration-ink-900 inline-flex items-center gap-1 cursor-pointer"
          title="State Bank of Pakistan AML/CFT/CPF Regulations (BPRD Circular No. 05 of 2020)"
        >
          <span>SBP BPRD Cir. 05/2020</span>
          <ExternalLink className="w-2.5 h-2.5 opacity-70" />
        </a>
        <span>•</span>
        <a
          href="https://www.sbp.org.pk/bprd/2018/C3.htm"
          target="_blank"
          rel="noopener noreferrer"
          className="text-ink-700 hover:text-ink-900 underline decoration-rule hover:decoration-ink-900 inline-flex items-center gap-1 cursor-pointer"
          title="State Bank of Pakistan Prohibition on Virtual Assets (BPRD Circular No. 03 of 2018)"
        >
          <span>BPRD Cir. 03/2018</span>
          <ExternalLink className="w-2.5 h-2.5 opacity-70" />
        </a>
        <span>•</span>
        <span>ATA 1997 §11EE</span>
        <span>•</span>
        <span>UNSC Act 1948</span>
      </div>

      {/* Screened Entity Banner */}
      <div className="bg-paper-1 border border-rule p-3 rounded-none">
        <div className="flex flex-wrap justify-between items-center gap-2">
          <div>
            <span className="text-[10px] text-ink-500 block uppercase tracking-wider">
              Screened Account Title / Legal Entity:
            </span>
            <span className="text-sm md:text-base font-bold text-ink-900 tracking-wider block">
              {accountTitle}
            </span>
          </div>
          {cnic && (
            <div className="text-right font-mono">
              <span className="text-[10px] text-ink-500 block uppercase tracking-wider">
                Stated CNIC Number:
              </span>
              <span className="text-xs font-bold text-ink-900 tabular-nums block">
                {cnic}
              </span>
            </div>
          )}
        </div>
      </div>

      {/* 4 Screening Vectors Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center text-[10px]">
        {/* Vector 1: NACTA 4th Schedule */}
        <div
          className={`p-2 border rounded-none ${
            hasNacta
              ? "bg-forensic-red/10 border-forensic-red/50"
              : "bg-paper-1 border-rule"
          }`}
        >
          <span className="text-ink-500 block uppercase">NACTA 4th Schedule</span>
          <span
            className={`text-xs font-bold block mt-0.5 ${
              hasNacta ? "text-forensic-red" : "text-forensic-green"
            }`}
          >
            {hasNacta ? "PROSCRIBED MATCH" : "CLEARED"}
          </span>
        </div>

        {/* Vector 2: UNSC 1267 Sanctions */}
        <div
          className={`p-2 border rounded-none ${
            hasUnsc
              ? "bg-forensic-red/10 border-forensic-red/50"
              : "bg-paper-1 border-rule"
          }`}
        >
          <span className="text-ink-500 block uppercase">UNSC 1267 Sanctions</span>
          <span
            className={`text-xs font-bold block mt-0.5 ${
              hasUnsc ? "text-forensic-red" : "text-forensic-green"
            }`}
          >
            {hasUnsc ? "SANCTIONED ENTITY" : "CLEARED"}
          </span>
        </div>

        {/* Vector 3: Politically Exposed Persons (PEPs) */}
        <div
          className={`p-2 border rounded-none ${
            hasPep
              ? "bg-amber-500/10 border-amber-500/40"
              : "bg-paper-1 border-rule"
          }`}
        >
          <span className="text-ink-500 block uppercase">PEP Registry (SBP)</span>
          <span
            className={`text-xs font-bold block mt-0.5 ${
              hasPep ? "text-amber-800" : "text-forensic-green"
            }`}
          >
            {hasPep ? "PEP IDENTIFIED" : "CLEARED"}
          </span>
        </div>

        {/* Vector 4: Hawala / Hundi Narrations */}
        <div
          className={`p-2 border rounded-none ${
            hasHawala
              ? "bg-forensic-red/10 border-forensic-red/50"
              : "bg-paper-1 border-rule"
          }`}
        >
          <span className="text-ink-500 block uppercase">Hawala / Hundi Scan</span>
          <span
            className={`text-xs font-bold block mt-0.5 ${
              hasHawala ? "text-forensic-red" : "text-forensic-green"
            }`}
          >
            {hasHawala
              ? `${screening?.high_risk_narration_count || 1} FLAGGED`
              : "0 RED FLAGS"}
          </span>
        </div>
      </div>

      {/* Detailed Matched Entities (if any adverse hit) */}
      {matchedEntities.length > 0 && (
        <div className="space-y-2 pt-1">
          <span className="text-[11px] text-ink-700 uppercase tracking-wider block font-bold">
            Matched Regulatory Sanctions / PEP Records ({matchedEntities.length}):
          </span>
          {matchedEntities.map((m, idx) => {
            const isCritical = m.severity === "CRITICAL";
            return (
              <div
                key={idx}
                className={`p-3 border text-xs space-y-2 rounded-none ${
                  isCritical
                    ? "bg-rose-50/50 border-rose-700/60 text-ink-900"
                    : "bg-amber-50/50 border-amber-600/60 text-ink-900"
                }`}
              >
                <div className="flex flex-wrap justify-between items-start gap-1.5">
                  <div className="font-bold text-ink-900 text-xs">
                    {m.list_type.replace(/_/g, " ")}: {m.entity_name}
                  </div>
                  <span
                    className={`px-2.5 py-1 text-xs font-bold uppercase rounded-none border inline-flex items-center gap-1.5 ${
                      isCritical
                        ? "bg-forensic-red text-white border-forensic-red"
                        : "bg-amber-100 text-amber-950 border-amber-600"
                    }`}
                  >
                    {isCritical ? (
                      <AlertOctagon className="w-3.5 h-3.5 text-white shrink-0 stroke-[2.5]" />
                    ) : (
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-900 shrink-0 stroke-[2.5]" />
                    )}
                    {Math.round(m.match_score * 100)}% Confidence ({m.match_type})
                  </span>
                </div>

                <div className="text-[11px] text-ink-800 space-y-0.5">
                  {m.role && <div><span className="text-ink-700 font-semibold">Designation / Role:</span> {m.role}</div>}
                  {m.public_office && <div><span className="text-ink-700 font-semibold">Public Office:</span> {m.public_office}</div>}
                  {m.statutory_reference && (
                    <div><span className="text-ink-700 font-semibold">Statutory Ground:</span> {m.statutory_reference}</div>
                  )}
                  {m.unsc_id && <div><span className="text-ink-700 font-semibold">UN Committee Reference:</span> {m.unsc_id}</div>}
                </div>

                <div className="pt-1.5 border-t border-rule/60 flex justify-between items-center text-[11px]">
                  <span className="text-ink-700 font-semibold uppercase">Forensic Recommendation:</span>
                  <span className="font-bold text-forensic-red">{formatRecommendation(m.action_directive)}</span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Informal Value Transfer & Crypto Red Flag Narrations (if any) */}
      {narrationFlags.length > 0 && (() => {
        const isCryptoOnly = narrationFlags.every((n) => n.category === "UNLICENSED_VIRTUAL_ASSETS");
        const isHawalaOnly = narrationFlags.every(
          (n) => n.category === "INFORMAL_VALUE_TRANSFER" || n.category === "UNOFFICIAL_SETTLEMENT"
        );
        const headerTitle = isCryptoOnly
          ? `Prohibited Virtual Asset / Crypto P2P Narratives (${narrationFlags.length})`
          : isHawalaOnly
          ? `Prohibited Informal Hawala / Hundi Narratives (${narrationFlags.length})`
          : `Prohibited Informal Value Transfer & Crypto Narratives (${narrationFlags.length})`;

        return (
          <div className="space-y-2 pt-1">
            <span className="text-[11px] text-ink-700 uppercase tracking-wider block font-bold">
              {headerTitle}:
            </span>
            <div className="border border-rule divide-y divide-rule rounded-none max-h-64 overflow-y-auto">
              {narrationFlags.slice(0, 10).map((n, idx) => (
                <div key={idx} className="p-2.5 bg-paper-1 text-xs flex justify-between items-center gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-semibold text-ink-900">{n.narration}</span>
                      {(n.page_number || n.row_number) && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            if (n.page_number && onFocusCanvas) {
                              onFocusCanvas(n.page_number);
                            }
                          }}
                          className="text-[11px] px-2 py-0.5 bg-paper-2 hover:bg-ink-900 hover:text-white text-ink-900 border border-rule transition-colors font-mono font-bold cursor-pointer rounded-md"
                          title={`Jump to Page ${n.page_number || 1}${n.row_number ? `, Row ${n.row_number}` : ""}`}
                        >
                          P.{n.page_number || 1}{n.row_number ? ` R.${n.row_number}` : ""} ↗
                        </button>
                      )}
                    </div>
                    <span className="text-[11px] text-forensic-red font-semibold block mt-0.5">
                      Triggered Keyword: &quot;{n.matched_term}&quot; ({n.category})
                    </span>
                  </div>
                  {n.amount && (
                    <span className="font-mono text-xs font-bold text-ink-900 flex-shrink-0">
                      PKR {n.amount}
                    </span>
                  )}
                </div>
              ))}
            </div>
          </div>
        );
      })()}

      {/* Advisory Action Summary Callout */}
      {!isClean ? (
        <div className="bg-forensic-red/10 border border-forensic-red/30 p-3 text-xs font-mono space-y-1.5 rounded-none">
          <div className="flex items-center gap-1.5 text-forensic-red font-bold uppercase text-[11px]">
            <AlertTriangle className="w-3.5 h-3.5 flex-shrink-0" />
            <span>FORENSIC ADVISORY RECOMMENDATION (DESIGNED TO SUPPORT SBP COMPLIANCE)</span>
          </div>
          <p className="text-[11px] text-ink-800 leading-relaxed">
            {hasNacta || hasUnsc
              ? "Recommended Compliance Escalation: Under SBP AML/CFT/CPF Regulations (BPRD Circular No. 05 of 2020) and Section 11EE of ATA 1997, regulated lending institutions are advised to immediately escalate for institutional review regarding freezing account balances, withholding disbursement, and filing a Suspicious Transaction Report (STR) with the Financial Monitoring Unit (FMU)."
              : hasPep
              ? "Recommended Enhanced Due Diligence (EDD): Politically Exposed Person indicator identified under SBP BPRD AML/CFT/CPF Regulations (Circular No. 05 of 2020). Establishment or continuation of facilities advised to undergo Senior Management Approval (SMA) and source-of-wealth validation."
              : "Advisory Alert — High-Risk Informal Transfer Keywords: Scanned terms align with indicators restricted under SBP BPRD Circular No. 03 of 2018. Enhanced transaction scrutiny and verification of commercial invoices recommended."}
          </p>
        </div>
      ) : (
        <div className="bg-paper-1 p-2.5 border border-rule text-[11px] space-y-1 rounded-none">
          <div className="flex items-center gap-1.5 text-forensic-green font-bold text-[10px] uppercase">
            <CheckCircle className="w-3 h-3 flex-shrink-0" />
            <span>CDD REGULATORY SCREENING CLEARED</span>
          </div>
          <p className="text-ink-600 text-[10px] leading-relaxed">
            Customer credentials cross-referenced against NACTA proscribed entities and UNSC 1267 counter-terrorism lists. No adverse PEP or Hawala/Hundi indicators identified. Customer Due Diligence (CDD) screening aligned with SBP BPRD Circular No. 05 of 2020 guidelines.
          </p>
        </div>
      )}
    </div>
  );
}
