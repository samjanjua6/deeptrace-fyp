"use client";

import React, { useState, useEffect } from "react";
import { Copy, Check } from "lucide-react";
import { EvidenceItem, RiskAssessment, formatRecommendation } from "@/lib/types/forensics";
import type { LeadInvestigatorAnalysis } from "@/lib/api/client";
import { getVerdict, plainFinding, plainTier } from "@/lib/plain";

interface CreditOfficerBriefingProps {
  investigationId: string;
  assessment: RiskAssessment;
  /** Findings that count against the document, worst first */
  findings: EvidenceItem[];
  isRunning: boolean;
  tableMissing: boolean;
}

const TIER_UR: Record<string, string> = {
  CRITICAL: "انتہائی زیادہ خطرہ",
  HIGH: "زیادہ خطرہ",
  ELEVATED: "بڑھا ہوا خطرہ",
  MEDIUM: "درمیانہ خطرہ",
  MODERATE: "درمیانہ خطرہ",
  LOW: "کم خطرہ",
};

/** A short text about the result that can be copied into a memo, in English or Urdu. */
export function CreditOfficerBriefing({
  investigationId,
  assessment,
  findings,
  isRunning,
  tableMissing,
}: CreditOfficerBriefingProps) {
  const [activeLang, setActiveLang] = useState<"en" | "ur">("en");
  const [copied, setCopied] = useState(false);
  const [analysis, setAnalysis] = useState<LeadInvestigatorAnalysis | null>(null);

  useEffect(() => {
    if (!investigationId || investigationId === "sample") return;

    let isMounted = true;

    // Sent without the sign-in token, so the server refuses it and the fixed text below is shown.
    // With a token, the server would send the findings of the case to Groq, an outside AI service.
    fetch(`/api/v1/investigations/${investigationId}/analysis`)
      .then((res) => {
        if (res.ok) return res.json();
        return null;
      })
      .then((data) => {
        if (isMounted && data) {
          setAnalysis(data);
        }
      })
      .catch((err) => {
        console.warn("Could not fetch lead investigator analysis:", err);
      });

    return () => {
      isMounted = false;
    };
  }, [investigationId]);

  const verdict = getVerdict({ risk: assessment, isRunning, tableMissing });

  if (!verdict.hasScore) {
    return <p className="text-sm text-ink-700">There is no summary yet, because there is no result.</p>;
  }

  const isOverridden = assessment.overriddenScore !== undefined && assessment.overriddenScore !== null;
  const score = isOverridden ? assessment.overriddenScore! : assessment.overallScore;
  const tier = isOverridden ? assessment.overriddenTier || assessment.riskTier : assessment.riskTier;
  const top = findings[0];
  const others = findings.length - 1;

  const english = [
    `Result: ${verdict.headline}.`,
    `Fraud risk score: ${score} out of 100 (${plainTier(tier).label.toLowerCase()}).`,
    isOverridden &&
      `A reviewer changed the automatic score, which was ${assessment.overallScore}. Reason given: "${assessment.overrideReason || "none"}"`,
    top &&
      `Main finding: ${plainFinding(top).title}${top.pageNumber ? ` (page ${top.pageNumber})` : ""}${
        others > 0 ? `, and ${others} more` : ""
      }.`,
    !top && "The checks that ran found no problems. This does not prove that the bank issued the document.",
    tableMissing && "The transactions could not be read, so the balances were not checked.",
    `Suggested next step: ${formatRecommendation(assessment.actionDirective, tier)}.`,
    "This is an automatic check. A person must make the final decision.",
  ]
    .filter(Boolean)
    .join("\n");

  const urdu = [
    `نتیجہ: ${verdict.headlineUr}۔`,
    `فراڈ رسک سکور: 100 میں سے ${score} (${TIER_UR[(tier || "").toUpperCase()] || tier})۔`,
    isOverridden &&
      `خودکار سکور ${assessment.overallScore} تھا، جسے جائزہ لینے والے نے تبدیل کیا۔ وجہ: "${assessment.overrideReason || "درج نہیں"}"`,
    top &&
      `اہم نکتہ: ${plainFinding(top).titleUr}${top.pageNumber ? ` (صفحہ ${top.pageNumber})` : ""}${
        others > 0 ? `، اور مزید ${others}` : ""
      }۔`,
    !top && "جو جانچ ہوئی اس میں کوئی مسئلہ نہیں ملا۔ اس سے یہ ثابت نہیں ہوتا کہ دستاویز بینک نے جاری کی ہے۔",
    tableMissing && "ٹرانزیکشنز پڑھی نہیں جا سکیں، اس لیے بیلنس کی جانچ نہیں ہوئی۔",
    "یہ ایک خودکار جانچ ہے۔ حتمی فیصلہ مجاز افسر کرے گا۔",
  ]
    .filter(Boolean)
    .join("\n");

  const currentSummary =
    activeLang === "en" ? analysis?.english_summary || english : analysis?.urdu_summary || urdu;

  const handleCopy = () => {
    navigator.clipboard.writeText(currentSummary);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  const langButton = (lang: "en" | "ur", label: React.ReactNode) => (
    <button
      type="button"
      onClick={() => setActiveLang(lang)}
      aria-pressed={activeLang === lang}
      className={`px-3 py-1 rounded-md text-xs transition-colors cursor-pointer ${
        activeLang === lang ? "bg-accent-600 text-paper-0 font-semibold" : "text-ink-700 hover:bg-paper-2"
      }`}
    >
      {label}
    </button>
  );

  return (
    <div className="font-sans space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex items-center border border-rule p-0.5 bg-paper-0 rounded-lg">
          {langButton("en", "English")}
          {langButton("ur", <span className="urdu-label">اردو</span>)}
        </div>
        <button
          type="button"
          onClick={handleCopy}
          className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-paper-0 text-ink-900 hover:bg-paper-1 border border-rule transition-colors rounded-lg cursor-pointer"
        >
          {copied ? <Check className="w-3.5 h-3.5 text-forensic-green" /> : <Copy className="w-3.5 h-3.5" />}
          {copied ? "Copied" : "Copy text"}
        </button>
      </div>

      <div
        dir={activeLang === "ur" ? "rtl" : "ltr"}
        className={`p-4 border border-rule bg-paper-1 whitespace-pre-line rounded-lg ${
          activeLang === "ur"
            ? "urdu-text text-right text-base text-ink-900"
            : "text-sm leading-relaxed text-ink-800"
        }`}
      >
        {currentSummary}
      </div>

      <p className="text-xs text-ink-600">
        {analysis?.model_name
          ? `Written by AI (${analysis.model_name}). Check it against the findings.`
          : "Filled in from the findings by fixed rules, not written by AI."}
      </p>
    </div>
  );
}
