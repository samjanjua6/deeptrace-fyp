"use client";

import React, { useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { formatRecommendation } from "@/lib/types/forensics";
import { plainTier } from "@/lib/plain";

interface AnalystOverrideModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentScore: number;
  authenticityScore?: number;
  transactionRiskScore?: number;
  onSave: (newScore: number, reason: string) => Promise<void>;
}

export function AnalystOverrideModal({
  isOpen,
  onClose,
  currentScore,
  authenticityScore,
  transactionRiskScore,
  onSave,
}: AnalystOverrideModalProps) {
  const [score, setScore] = useState<number>(currentScore);
  const [reason, setReason] = useState<string>("");
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const getProjectedTier = (s: number): string => {
    if (s <= 20) return "LOW";
    if (s <= 40) return "MODERATE";
    if (s <= 60) return "ELEVATED";
    if (s <= 80) return "HIGH";
    return "CRITICAL";
  };

  const projectedTier = getProjectedTier(score);
  const projectedDirective =
    score >= 81
      ? "IMMEDIATE_REJECTION"
      : score >= 61
      ? "ESCALATION_REQUIRED"
      : score >= 41
      ? "HUMAN_REVIEW"
      : score >= 21
      ? "SECONDARY_SCAN"
      : "STRAIGHT_THROUGH_APPROVAL";
  const projectedRecommendation = formatRecommendation(projectedDirective, projectedTier);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (reason.trim().length < 10) {
      setError(
        "Please give a reason of at least 10 characters."
      );
      return;
    }
    setError(null);
    setIsSubmitting(true);
    try {
      await onSave(score, reason.trim());
      onClose();
    } catch (err: any) {
      setError(err.message || "The new score could not be saved");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Change the fraud risk score"
      maxWidth="lg"
    >
      <form onSubmit={handleSubmit} className="space-y-4 text-xs font-sans">
        <div className="grid grid-cols-2 gap-2 p-2.5 bg-paper-1 border border-rule rounded-lg">
          <div>
            <span className="text-xs text-ink-600 block">
              Signs of tampering
            </span>
            <span className="font-mono text-sm font-bold text-ink-900">
              {authenticityScore !== undefined ? 100 - authenticityScore : currentScore} / 100
            </span>
          </div>
          <div>
            <span className="text-xs text-ink-600 block">
              Risky transactions
            </span>
            <span className="font-mono text-sm font-bold text-ink-900">
              {transactionRiskScore ?? 0} / 100
            </span>
          </div>
        </div>

        <div>
          <label htmlFor="override-score" className="block text-ink-800 mb-1 font-semibold">
            New score (0 to 100)
          </label>

          <div className="flex items-center gap-3">
            <Input
              id="override-score"
              type="number"
              min={0}
              max={100}
              value={score}
              onChange={(e) => setScore(Math.min(100, Math.max(0, parseInt(e.target.value) || 0)))}
              className="w-24 text-base font-bold tabular-nums"
            />
            <span className="text-[11px] text-ink-500">
              Automatic score:{" "}
              <span className="font-bold text-ink-900">{currentScore}</span>
            </span>
          </div>

          <div className="mt-2 p-2 bg-paper-1 border border-rule flex items-center justify-between gap-3 text-xs rounded-lg">
            <span className="text-ink-600">This means:</span>
            <span className="font-bold text-ink-900">{plainTier(projectedTier).label}. {projectedRecommendation}</span>
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between mb-1">
            <label htmlFor="override-reason" className="block text-ink-800 font-semibold">
              Reason (required)
            </label>
            <span className={`text-[11px] ${reason.trim().length >= 10 ? "text-forensic-green" : "text-ink-400"}`}>
              {reason.trim().length} of at least 10 characters
            </span>
          </div>
          <textarea
            id="override-reason"
            rows={3}
            required
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="For example: the branch confirmed the cash deposit."
            className="w-full bg-paper-1 border border-rule p-2.5 text-ink-900 placeholder:text-ink-500 text-xs focus:outline-none focus:border-accent-500 focus:bg-paper-0 transition-colors rounded-lg"
          />
        </div>

        {error && (
          <div className="bg-forensic-red/10 border border-forensic-red/40 p-2 text-forensic-red text-[11px] rounded-lg">
            {error}
          </div>
        )}

        <div className="pt-3 border-t border-rule flex items-center justify-end gap-3">
          <Button
            type="button"
            variant="secondary"
            onClick={onClose}
          >
            Cancel
          </Button>
          <Button
            type="submit"
            variant="primary"
            isLoading={isSubmitting}
            disabled={reason.trim().length < 10}
          >
            Save new score
          </Button>
        </div>
      </form>
    </Modal>
  );
}
