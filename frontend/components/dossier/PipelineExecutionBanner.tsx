"use client";

import React from "react";
import { PipelineRun } from "@/lib/types/forensics";

interface PipelineExecutionBannerProps {
  isAnalyzing: boolean;
  pipelineRun: PipelineRun | null;
  investigationStatus?: string;
}

const STEPS: Record<string, string> = {
  CUSTODY_LOCK: "Saving a fingerprint of the file",
  PDF_STRUCTURE: "Looking at how the PDF was made and saved",
  FONT_GLYPH_ANALYSIS: "Checking fonts and text alignment",
  VISION_ELA: "Looking for copied or pasted areas",
  OCR_EXTRACTION: "Reading the text and the table",
  FINANCIAL_VERIFICATION: "Checking the balances, the IBAN and the watch lists",
  EVIDENCE_FUSION: "Working out the score",
  REPORT_GENERATION: "Saving the result",
};

export function PipelineExecutionBanner({
  isAnalyzing,
  pipelineRun,
  investigationStatus,
}: PipelineExecutionBannerProps) {
  const isRunning =
    isAnalyzing ||
    pipelineRun?.status === "RUNNING" ||
    investigationStatus === "PROCESSING";

  if (!isRunning) return null;

  const activeStage = pipelineRun?.stages?.find((s) => s.status === "RUNNING");

  return (
    <div role="status" className="bg-amber-50 border border-amber-600/40 px-4 py-3 text-sm text-ink-900 flex items-center gap-3 rounded-lg">
      <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse shrink-0" />
      <span className="flex-1">
        {activeStage ? STEPS[activeStage.stageType] ?? "Running a check" : "Running the checks"}…
      </span>
      {activeStage && (
        <span className="text-xs text-ink-600 tabular-nums whitespace-nowrap">
          Step {activeStage.stageOrder} of 8
        </span>
      )}
    </div>
  );
}
