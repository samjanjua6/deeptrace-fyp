"use client";

import React, { useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { formatRecommendation } from "@/lib/types/forensics";
import { plainTier } from "@/lib/plain";
import { errorMessage } from "@/lib/api/wire";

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
    } catch (err) {
      setError(errorMessage(err, "The new score could not be saved"));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Change the Fraud Risk Score"
      maxWidth="lg"
    >
      <form onSubmit={handleSubmit} className="space-y-5 text-sm">
        <div className="grid grid-cols-2 gap-3 p-4 bg-paper-1 border border-rule rounded-xl">
          <div>
            <span className="text-xs text-ink-600 block">
              Signs of tampering
            </span>
            <span className="text-base font-bold text-ink-900 tabular-nums">
              {authenticityScore !== undefined ? 100 - authenticityScore : currentScore} / 100
            </span>
          </div>
          <div>
            <span className="text-xs text-ink-600 block">
              Risky transactions
            </span>
            <span className="text-base font-bold text-ink-900 tabular-nums">
              {transactionRiskScore ?? 0} / 100
            </span>
          </div>
        </div>

        <div>
          <label htmlFor="override-score" className="block text-ink-800 mb-1.5 font-semibold">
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
            <span className="text-xs text-ink-500">
              Automatic score:{" "}
              <span className="font-bold text-ink-900">{currentScore}</span>
            </span>
          </div>

          <div className="mt-3 p-3 bg-accent-50 flex items-center justify-between gap-3 rounded-xl">
            <span className="text-ink-600">This means:</span>
            <span className="font-bold text-ink-900">{plainTier(projectedTier).label}. {projectedRecommendation}</span>
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between mb-1">
            <label htmlFor="override-reason" className="block text-ink-800 font-semibold">
              Reason (required)
            </label>
            <span className={`text-xs ${reason.trim().length >= 10 ? "text-forensic-green" : "text-ink-400"}`}>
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
            className="w-full bg-paper-0 border border-rule-dark p-3 text-ink-900 placeholder:text-ink-400 text-sm focus:outline-none focus:border-accent-500 focus:ring-4 focus:ring-accent-100 transition-shadow rounded-xl"
          />
        </div>

        {error && (
          <div className="bg-red-50 p-3 text-red-900 text-sm rounded-xl">
            {error}
          </div>
        )}

        <div className="flex items-center justify-end gap-3">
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
            Save New Score
          </Button>
        </div>
      </form>
    </Modal>
  );
}
