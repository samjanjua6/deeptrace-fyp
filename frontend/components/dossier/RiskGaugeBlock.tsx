"use client";

import React from "react";
import { ChevronRight } from "lucide-react";
import { EvidenceItem, RiskAssessment, formatRecommendation } from "@/lib/types/forensics";
import {
  Tone,
  TONE_BAR,
  TONE_CARD,
  TONE_TEXT,
  getVerdict,
  plainFinding,
  plainTier,
} from "@/lib/plain";

interface RiskGaugeBlockProps {
  assessment?: RiskAssessment;
  /** Findings that count against the document, worst first */
  findings?: EvidenceItem[];
  onSelectFinding?: (id: string) => void;
  onOpenOverride?: () => void;
  isCalculating?: boolean;
  /** A statement was uploaded, but no transaction table could be read from it */
  tableMissing?: boolean;
}

const TOP_REASONS = 3;

function ScoreBar({ label, value, tone, note }: { label: string; value: number; tone: Tone; note: string }) {
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3 text-xs">
        <span className="text-ink-700">{label}</span>
        <span className="font-semibold text-ink-900 tabular-nums">{note}</span>
      </div>
      <div className="mt-1.5 h-1.5 w-full rounded-full bg-paper-2 overflow-hidden">
        <div
          className={`h-full rounded-full ${TONE_BAR[tone]}`}
          style={{ width: `${Math.min(100, Math.max(0, value))}%` }}
        />
      </div>
    </div>
  );
}

const barTone = (score: number): Tone => (score >= 61 ? "red" : score >= 21 ? "amber" : "green");

/** The answer for this case: one headline, one score, the main reasons and what to do next. */
export function RiskGaugeBlock({
  assessment,
  findings = [],
  onSelectFinding,
  onOpenOverride,
  isCalculating = false,
  tableMissing = false,
}: RiskGaugeBlockProps) {
  const verdict = getVerdict({ risk: assessment, isRunning: isCalculating, tableMissing });

  const autoScore = assessment?.overallScore ?? 0;
  const isOverridden = assessment?.overriddenScore !== undefined && assessment?.overriddenScore !== null;
  const score = isOverridden ? assessment!.overriddenScore! : autoScore;
  const tier = isOverridden ? assessment!.overriddenTier ?? assessment!.riskTier : assessment?.riskTier;

  const tamperScore = assessment?.tamperScore ?? autoScore;
  const transactionScore = assessment?.transactionRiskScore ?? 0;
  const reasons = findings.slice(0, TOP_REASONS);

  const nextStep = tableMissing && verdict.tone === "amber" && !isOverridden
    ? "Have a person check the balances against the original"
    : formatRecommendation(assessment?.actionDirective, tier);

  return (
    <section
      aria-label="Result"
      className={`border rounded-2xl p-5 sm:p-6 font-sans shadow-sm ${TONE_CARD[verdict.tone]}`}
    >
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className={`font-serif text-2xl sm:text-3xl leading-tight tracking-tight ${TONE_TEXT[verdict.tone]}`}>
            {verdict.headline}
          </h1>
          <p className="mt-1.5 text-sm text-ink-700 leading-relaxed">{verdict.detail}</p>
        </div>

        {verdict.hasScore && (
          <div className="shrink-0 text-right">
            <div className="text-xs text-ink-600">Fraud risk score</div>
            <div className="font-serif text-4xl leading-none mt-1 text-ink-900 tabular-nums whitespace-nowrap">
              {score}
              <span className="text-base text-ink-500"> / 100</span>
            </div>
            <div className={`mt-1 text-xs font-semibold ${TONE_TEXT[plainTier(tier).tone]}`}>
              {plainTier(tier).label}
            </div>
          </div>
        )}
      </div>

      {verdict.hasScore && isOverridden && (
        <div className="mt-4 rounded-lg border border-rule bg-paper-0 p-3 text-xs text-ink-700 leading-relaxed">
          <p>
            Automatic score: <strong className="tabular-nums">{autoScore} / 100</strong> (
            {plainTier(assessment?.riskTier).label.toLowerCase()}). Changed
            {assessment?.overriddenAt ? ` on ${new Date(assessment.overriddenAt).toLocaleString("en-GB")}` : ""}.
          </p>
          {assessment?.overrideReason && (
            <p className="mt-1 break-words">
              Reason given: <span className="text-ink-900">&ldquo;{assessment.overrideReason}&rdquo;</span>
            </p>
          )}
        </div>
      )}

      {verdict.hasScore && reasons.length > 0 && (
        <div className="mt-5">
          <h2 className="text-xs font-semibold text-ink-700">Main reasons</h2>
          <ul className="mt-2 divide-y divide-rule rounded-lg border border-rule bg-paper-0">
            {reasons.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => onSelectFinding?.(item.id)}
                  className="w-full flex items-center gap-3 px-3 py-2.5 text-left text-sm text-ink-900 hover:bg-paper-1 transition-colors cursor-pointer"
                >
                  <span
                    className={`w-2 h-2 rounded-full shrink-0 ${
                      item.severity === "CRITICAL" ? "bg-forensic-red" : "bg-amber-500"
                    }`}
                  />
                  <span className="flex-1 min-w-0">{plainFinding(item).title}</span>
                  {item.pageNumber ? (
                    <span className="text-xs text-ink-500 whitespace-nowrap">Page {item.pageNumber}</span>
                  ) : null}
                  <ChevronRight className="w-4 h-4 text-ink-400 shrink-0" />
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {verdict.hasScore && (
        <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-4">
          <ScoreBar
            label="Signs of tampering"
            value={tamperScore}
            tone={barTone(tamperScore)}
            note={`${tamperScore} / 100`}
          />
          <ScoreBar
            label="Risky transactions"
            value={transactionScore}
            tone={barTone(transactionScore)}
            note={tableMissing ? "Not checked" : `${transactionScore} / 100`}
          />
        </div>
      )}

      {(verdict.hasScore || onOpenOverride) && !isCalculating && (
        <div className="mt-5 pt-4 border-t border-rule flex flex-wrap items-center justify-between gap-3">
          {verdict.hasScore ? (
            <p className="text-sm text-ink-900">
              <span className="text-ink-600">{isOverridden ? "Automatic suggestion: " : "Suggested next step: "}</span>
              <strong className="font-semibold">{nextStep}</strong>
            </p>
          ) : (
            <span />
          )}
          {onOpenOverride && verdict.hasScore && (
            <button
              type="button"
              onClick={onOpenOverride}
              className="h-9 px-3.5 bg-paper-0 hover:bg-accent-50 border border-rule-dark hover:border-accent-300 text-ink-900 text-sm font-semibold transition-colors rounded-xl cursor-pointer"
            >
              {isOverridden ? "Edit Changed Score" : "Change Score"}
            </button>
          )}
        </div>
      )}
    </section>
  );
}
