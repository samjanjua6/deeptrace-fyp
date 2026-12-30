"use client";

import React, { useState, useEffect } from "react";
import { QRCodeSVG } from "qrcode.react";
import { useAuth } from "@/context/AuthContext";
import { setupMfa, enableMfa, disableMfa } from "@/lib/api/client";
import {
  ShieldCheck,
  ShieldAlert,
  X,
  Copy,
  Check,
  RefreshCw,
  KeyRound,
  AlertTriangle,
  Smartphone,
} from "lucide-react";
import { useFocusTrap } from "@/lib/hooks/useFocusTrap";
import { useScrollLock } from "@/lib/hooks/useScrollLock";
import { errorMessage } from "@/lib/api/wire";

interface TwoFactorSetupModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function TwoFactorSetupModal({ isOpen, onClose }: TwoFactorSetupModalProps) {
  const { user, refreshProfile } = useAuth();

  const [step, setStep] = useState<"initial" | "enroll" | "disable">("initial");
  const [setupData, setSetupData] = useState<{ secret: string; otpauth_uri: string } | null>(null);
  const [confirmationCode, setConfirmationCode] = useState<string>("");
  const [disablePassword, setDisablePassword] = useState<string>("");
  const [disableCode, setDisableCode] = useState<string>("");
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [copied, setCopied] = useState<boolean>(false);

  const containerRef = useFocusTrap<HTMLDivElement>(isOpen);
  useScrollLock(isOpen);

  // Escape key to close
  useEffect(() => {
    if (!isOpen) return;
    const handler = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [isOpen, onClose]);

  if (!isOpen || !user) return null;

  const isEnabled = user.mfa_enabled;

  const handleStartEnrollment = async () => {
    setError(null);
    setLoading(true);
    try {
      const data = await setupMfa();
      setSetupData(data);
      setStep("enroll");
    } catch (err) {
      setError(errorMessage(err, "Failed to initialize 2FA pairing."));
    } finally {
      setLoading(false);
    }
  };

  const handleCopySecret = () => {
    if (!setupData) return;
    navigator.clipboard.writeText(setupData.secret);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleActivate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!setupData || confirmationCode.length !== 6) {
      setError("Please enter the 6-digit verification code from your phone.");
      return;
    }
    setError(null);
    setLoading(true);
    try {
      await enableMfa(setupData.secret, confirmationCode);
      await refreshProfile();
      setSuccess("Two-Factor Authentication is now active on your account.");
      setStep("initial");
    } catch (err) {
      setError(errorMessage(err, "Invalid authenticator code. Please check your phone app."));
    } finally {
      setLoading(false);
    }
  };

  const handleDisable = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!disablePassword || disableCode.length !== 6) {
      setError("Enter your password and the 6-digit code.");
      return;
    }
    setError(null);
    setLoading(true);
    try {
      await disableMfa(disablePassword, disableCode);
      await refreshProfile();
      setSuccess("Two-Factor Authentication has been removed from your account.");
      setStep("initial");
    } catch (err) {
      setError(errorMessage(err, "Failed to disable 2FA. Verify password and current code."));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      ref={containerRef}
      role="dialog"
      aria-modal="true"
      aria-label="Two-Factor Authentication"
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink-950/40 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl bg-paper-0 border border-rule shadow-2xl p-6 sm:p-8 font-sans rounded-2xl max-h-[92vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between border-b border-rule pb-4 mb-5">
          <div className="flex items-center gap-3">
            <span className="w-12 h-12 rounded-full bg-accent-100 text-accent-600 flex items-center justify-center shrink-0">
              <KeyRound className="w-5 h-5" />
            </span>
            <div>
              <div className="text-xs font-medium text-ink-500">Your account</div>
              <h2 className="font-serif text-2xl text-ink-900 font-normal">
                Two-Factor Sign-In (2FA)
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="p-2 text-ink-500 hover:text-ink-900 hover:bg-accent-50 transition-colors rounded-lg cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Alerts */}
        {error && (
          <div className="mb-4 p-3.5 bg-red-50 rounded-xl text-sm text-red-900 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-forensic-red shrink-0 mt-0.5" />
            <div>{error}</div>
          </div>
        )}

        {success && (
          <div className="mb-4 p-3.5 bg-emerald-50 rounded-xl text-sm text-emerald-900 flex items-start gap-2">
            <ShieldCheck className="w-4 h-4 text-forensic-green shrink-0 mt-0.5" />
            <div>{success}</div>
          </div>
        )}

        {/* View 1: Status Screen */}
        {step === "initial" && (
          <div className="space-y-5">
            <div className="p-4 border border-rule bg-paper-1 flex items-start justify-between gap-4 rounded-lg">
              <div>
                <div className="text-sm font-semibold text-ink-700 mb-1">
                  Status
                </div>
                <div className="flex items-center gap-2">
                  {isEnabled ? (
                    <>
                      <span className="w-2.5 h-2.5 rounded-full bg-forensic-green inline-block animate-pulse" />
                      <span className="text-sm font-semibold text-forensic-green">
                        On
                      </span>
                    </>
                  ) : (
                    <>
                      <span className="w-2.5 h-2.5 rounded-full bg-amber-500 inline-block" />
                      <span className="text-sm font-semibold text-ink-700">
                        Off
                      </span>
                    </>
                  )}
                </div>
                <p className="text-sm text-ink-600 mt-2">
                  {isEnabled
                    ? "You need a code from your authenticator app each time you sign in."
                    : "Add a code from an authenticator app, such as Google Authenticator, to protect your account."}
                </p>
              </div>
            </div>

            <div className="pt-2 flex items-center gap-3">
              {!isEnabled ? (
                <button
                  type="button"
                  onClick={handleStartEnrollment}
                  disabled={loading}
                  className="px-5 h-10 bg-accent-600 hover:bg-accent-700 text-paper-0 text-sm font-semibold flex items-center gap-2 transition-colors cursor-pointer disabled:opacity-50 rounded-xl"
                >
                  {loading ? (
                    <>
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      <span>Getting ready…</span>
                    </>
                  ) : (
                    <>
                      <Smartphone className="w-3.5 h-3.5" />
                      <span>Set Up 2FA</span>
                    </>
                  )}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setStep("disable")}
                  className="px-4 h-10 border border-rule hover:border-forensic-red text-ink-700 hover:text-forensic-red text-sm font-semibold transition-colors cursor-pointer rounded-xl"
                >
                  Turn Off 2FA
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="px-4 h-10 text-ink-600 hover:text-ink-900 text-sm font-semibold transition-colors"
              >
                Close
              </button>
            </div>
          </div>
        )}

        {/* View 2: QR Enrollment Screen */}
        {step === "enroll" && setupData && (
          <form onSubmit={handleActivate} className="space-y-5">
            <div className="text-sm text-ink-700 leading-relaxed">
              Scan this code with your authenticator app:
            </div>

            {/* QR Display */}
            <div className="flex flex-col sm:flex-row items-center sm:items-start gap-5 p-4 sm:p-5 bg-paper-1 border border-rule rounded-lg">
              <div className="bg-white p-3 border border-rule-dark shrink-0 shadow-xs rounded-lg">
                <QRCodeSVG
                  value={setupData.otpauth_uri}
                  size={144}
                  level="M"
                  includeMargin={false}
                />
              </div>
              <div className="flex-1 min-w-0 w-full space-y-3 text-sm">
                <div>
                  <span className="text-xs font-medium text-ink-500 block mb-0.5">
                    Account
                  </span>
                  <span className="font-semibold text-ink-900 truncate block" title={user.email}>
                    {user.email}
                  </span>
                </div>
                <div>
                  <span className="text-xs font-medium text-ink-500 block mb-1">
                    Key
                  </span>
                  <div className="flex items-center gap-1.5 p-1.5 bg-paper-0 border border-rule w-full rounded-lg">
                    <code className="px-1.5 py-0.5 text-ink-900 font-mono font-bold text-[11px] tracking-wider break-all select-all flex-1 min-w-0">
                      {setupData.secret}
                    </code>
                    <button
                      type="button"
                      onClick={handleCopySecret}
                      className="px-2 py-1 border border-rule hover:border-accent-400 bg-paper-1 text-ink-700 hover:text-ink-900 transition-colors shrink-0 flex items-center gap-1 text-xs font-medium cursor-pointer rounded-md"
                      title="Copy secret key"
                    >
                      {copied ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-forensic-green" />
                          <span className="text-forensic-green font-semibold">Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>Copy</span>
                        </>
                      )}
                    </button>
                  </div>
                  <span className="text-[11px] text-ink-500 block mt-1 font-sans">
                    Type this key if you cannot scan the code.
                  </span>
                </div>
              </div>
            </div>

            {/* Confirmation input */}
            <div>
              <label className="block text-sm font-semibold text-ink-800 mb-1.5">
                Enter the 6-digit code from the app
              </label>
              <input
                type="text"
                required
                inputMode="numeric"
                maxLength={6}
                value={confirmationCode}
                onChange={(e) => setConfirmationCode(e.target.value.replace(/\D/g, ""))}
                placeholder="123456"
                className="w-full bg-paper-0 border border-rule-dark px-3 py-2 text-center text-lg font-mono font-bold tracking-widest text-ink-900 focus:outline-none focus:border-accent-500 focus:ring-4 focus:ring-accent-100 rounded-xl"
              />
            </div>

            <div className="flex items-center gap-3 pt-2">
              <button
                type="submit"
                disabled={loading || confirmationCode.length !== 6}
                className="px-5 h-10 bg-accent-600 hover:bg-accent-700 text-paper-0 text-sm font-semibold flex items-center gap-2 transition-colors cursor-pointer disabled:opacity-50 rounded-xl"
              >
                {loading ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>Turning on…</span>
                  </>
                ) : (
                  <>
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>Turn On 2FA</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => setStep("initial")}
                className="px-4 h-10 border border-rule hover:border-accent-400 text-ink-600 hover:text-ink-900 text-sm font-semibold transition-colors rounded-xl"
              >
                Cancel
              </button>
            </div>
          </form>
        )}

        {/* View 3: Disable Screen */}
        {step === "disable" && (
          <form onSubmit={handleDisable} className="space-y-4">
            <div className="p-3.5 bg-red-50 rounded-xl text-sm text-red-900">
              Without 2FA, your password alone is enough to sign in. Enter your password to confirm.
            </div>

            <div>
              <label className="block text-sm font-semibold text-ink-800 mb-1">
                Password
              </label>
              <input
                type="password"
                required
                value={disablePassword}
                onChange={(e) => setDisablePassword(e.target.value)}
                placeholder="••••••••••••"
                className="w-full bg-paper-0 border border-rule-dark px-3.5 h-11 text-sm text-ink-900 focus:outline-none focus:border-accent-500 focus:ring-4 focus:ring-accent-100 rounded-xl"
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-ink-800 mb-1">
                6-digit code from the app
              </label>
              <input
                type="text"
                required
                inputMode="numeric"
                maxLength={6}
                value={disableCode}
                onChange={(e) => setDisableCode(e.target.value.replace(/\D/g, ""))}
                placeholder="000000"
                className="w-full bg-paper-0 border border-rule-dark px-3 py-2 text-center text-base font-mono font-bold tracking-widest text-ink-900 focus:outline-none focus:border-accent-500 focus:ring-4 focus:ring-accent-100 rounded-xl"
              />
            </div>

            <div className="flex items-center gap-3 pt-2">
              <button
                type="submit"
                disabled={loading || !disablePassword || disableCode.length !== 6}
                className="px-5 h-10 bg-forensic-red hover:bg-red-800 text-white text-sm font-semibold flex items-center gap-2 transition-colors cursor-pointer disabled:opacity-50 rounded-xl"
              >
                {loading ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <ShieldAlert className="w-3.5 h-3.5" />}
                <span>Turn Off 2FA</span>
              </button>
              <button
                type="button"
                onClick={() => setStep("initial")}
                className="px-4 h-10 border border-rule text-ink-600 hover:text-ink-900 text-sm font-semibold transition-colors rounded-xl"
              >
                Cancel
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
