"use client";

import React from "react";
import { CustodyEvent, EvidenceItem } from "@/lib/types/forensics";

interface PipelineAuditChecklistProps {
  getStageStatus: (stageType: string) => string;
  custodyEvents: CustodyEvent[];
  evidence: EvidenceItem[];
  isFinancial: boolean;
  /** No transaction rows could be read from the file */
  tableMissing: boolean;
  /** False when the checks were never started for this case */
  hasRun: boolean;
}

type Result = { text: string; tone: "good" | "warn" | "bad" | "muted" };

const TONES: Record<Result["tone"], string> = {
  good: "text-forensic-green",
  warn: "text-forensic-amber",
  bad: "text-forensic-red",
  muted: "text-ink-600",
};

/** What each step of the analysis did, in plain words. */
export function PipelineAuditChecklist({
  getStageStatus,
  custodyEvents,
  evidence,
  isFinancial,
  tableMissing,
  hasRun,
}: PipelineAuditChecklistProps) {
  if (!hasRun) {
    return <p className="text-sm text-ink-700">The checks have not been run for this case.</p>;
  }

  const adverse = evidence.filter((e) => e.severity !== "INFO");
  const count = (...words: string[]) =>
    adverse.filter((e) =>
      words.some((w) => (e.ruleId || "").includes(w) || (e.category || "").includes(w))
    ).length;

  const found = (n: number): Result =>
    n > 0
      ? { text: n === 1 ? "1 finding" : `${n} findings`, tone: "bad" }
      : { text: "Nothing found", tone: "good" };

  const hasTimeStamp = custodyEvents.some(
    (e) =>
      e.metadata?.rfc3161?.status === "SEALED" || e.payload?.rfc3161?.status === "SEALED"
  );

  const steps: { stage: string; name: string; result: Result }[] = [
    {
      stage: "CUSTODY_LOCK",
      name: "File fingerprint saved",
      result: hasTimeStamp
        ? { text: "Saved and time-stamped", tone: "good" }
        : { text: "Saved, no time stamp", tone: "muted" },
    },
    {
      stage: "PDF_STRUCTURE",
      name: "How the PDF was made and saved",
      result: found(count("PDF_", "METADATA", "WHITEOUT")),
    },
    {
      stage: "FONT_GLYPH_ANALYSIS",
      name: "Fonts and text alignment",
      result: found(count("FONT")),
    },
    {
      stage: "VISION_ELA",
      name: "Copied or pasted areas",
      result: found(count("COPY_MOVE", "ELA_", "TRUFOR", "IMAGE")),
    },
    {
      stage: "OCR_EXTRACTION",
      name: "Reading the text and the table",
      result: tableMissing
        ? { text: "Text read, no table found", tone: "warn" }
        : { text: "Done", tone: "good" },
    },
    {
      stage: "FINANCIAL_VERIFICATION",
      name: "Balances, IBAN and watch lists",
      result: !isFinancial
        ? { text: "Not needed", tone: "muted" }
        : tableMissing
        ? { text: "Balances not checked", tone: "warn" }
        : found(count("MATH", "BALANCE", "LEDGER", "HOLIDAY", "IBAN", "AML")),
    },
    {
      stage: "EVIDENCE_FUSION",
      name: "Working out the score",
      result: { text: "Done", tone: "good" },
    },
    {
      stage: "REPORT_GENERATION",
      name: "Saving the result",
      result: { text: "Done", tone: "good" },
    },
  ];

  const resultFor = (stage: string, result: Result): Result => {
    switch (getStageStatus(stage)) {
      case "PENDING":
        return { text: "Waiting", tone: "muted" };
      case "RUNNING":
        return { text: "Running…", tone: "warn" };
      case "FAILED":
        return { text: "Failed", tone: "bad" };
      case "SKIPPED":
        return { text: "Skipped", tone: "muted" };
      default:
        return result;
    }
  };

  return (
    <ol className="font-sans text-sm divide-y divide-rule border border-rule rounded-lg">
      {steps.map((step, i) => {
        const result = resultFor(step.stage, step.result);
        return (
          <li key={step.stage} className="flex items-center justify-between gap-4 px-3 py-2">
            <span className="text-ink-800">
              {i + 1}. {step.name}
            </span>
            <span className={`text-xs font-semibold text-right ${TONES[result.tone]}`}>{result.text}</span>
          </li>
        );
      })}
    </ol>
  );
}
