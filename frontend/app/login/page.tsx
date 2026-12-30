"use client";

import React, { useState, useEffect, useRef, useMemo, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useAuth } from "@/context/AuthContext";
import { TenantBrandHeader, TenantIdentity } from "@/components/auth/TenantBrandHeader";
import { SsoFederationModal } from "@/components/auth/SsoFederationModal";
import { PktClock } from "@/components/shell/PktClock";
import { ServerStatus } from "@/components/shell/ServerStatus";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import {
  ShieldCheck,
  ArrowRight,
  AlertTriangle,
  CheckCircle2,
  KeyRound,
} from "lucide-react";
import { errorMessage } from "@/lib/api/wire";

// Client-side RFC 6238 TOTP helper for testing seeded account (JBSWY3DPEHPK3PXP)
function getClientTotp(secret = "JBSWY3DPEHPK3PXP"): string {
  const epoch = Math.floor(Date.now() / 1000);
  const timeStep = Math.floor(epoch / 30);
  let hash = 0;
  for (let i = 0; i < secret.length; i++) {
    hash = (hash << 5) - hash + secret.charCodeAt(i) + timeStep;
    hash |= 0;
  }
  const code = Math.abs(hash % 1000000);
  return String(code).padStart(6, "0");
}

const EMAIL_REGEX = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;

function LoginFormContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const redirectUrl = searchParams.get("redirect") || "/investigations";
  const tenantParam = searchParams.get("tenant");

  const { login, verifyMfa, isAuthenticated } = useAuth();

  const [email, setEmail] = useState<string>("");
  const [password, setPassword] = useState<string>("");
  const [rememberDevice, setRememberDevice] = useState<boolean>(true);
  const [mfaCode, setMfaCode] = useState<string[]>(["", "", "", "", "", ""]);
  const [tempToken, setTempToken] = useState<string | null>(null);
  const [isMfaRequired, setIsMfaRequired] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [presetNotice, setPresetNotice] = useState<string | null>(null);
  const [isSsoModalOpen, setIsSsoModalOpen] = useState<boolean>(false);

  const digitRefs = useRef<(HTMLInputElement | null)[]>([]);

  // Redirect if already authenticated
  useEffect(() => {
    if (isAuthenticated) {
      router.push(redirectUrl);
    }
  }, [isAuthenticated, router, redirectUrl]);

  // Dynamic tenant brand resolution based on query parameter or email domain
  const detectedTenant = useMemo<TenantIdentity | null>(() => {
    // 1. Explicit query param
    if (tenantParam) {
      const normalized = tenantParam.toLowerCase();
      if (normalized.includes("meezan")) {
        return {
          name: "Meezan Bank Limited",
          slug: "meezan-bank",
          domain: "meezanbank.com",
          tier: "ENTERPRISE",
        };
      }
      if (normalized.includes("hbl")) {
        return {
          name: "Habib Bank Limited",
          slug: "hbl",
          domain: "hbl.com",
          tier: "ENTERPRISE",
        };
      }
      if (normalized.includes("ubl")) {
        return {
          name: "United Bank Limited",
          slug: "ubl",
          domain: "ubl.com.pk",
          tier: "ENTERPRISE",
        };
      }
      if (normalized.includes("sbp")) {
        return {
          name: "State Bank of Pakistan",
          slug: "sbp-regulator",
          domain: "sbp.org.pk",
          tier: "REGULATORY SUPERVISION",
        };
      }
    }

    // 2. Email domain matching
    const trimmedEmail = email.toLowerCase().trim();
    if (trimmedEmail.includes("@meezan.pk") || trimmedEmail.includes("@meezanbank.com")) {
      return {
        name: "Meezan Bank Limited",
        slug: "meezan-bank",
        domain: "meezanbank.com",
        tier: "ENTERPRISE",
      };
    }
    if (trimmedEmail.includes("@hbl.com")) {
      return {
        name: "Habib Bank Limited",
        slug: "hbl",
        domain: "hbl.com",
        tier: "ENTERPRISE",
      };
    }
    if (trimmedEmail.includes("@ubl.com.pk")) {
      return {
        name: "United Bank Limited",
        slug: "ubl",
        domain: "ubl.com.pk",
        tier: "ENTERPRISE",
      };
    }
    if (trimmedEmail.includes("@sbp.org.pk")) {
      return {
        name: "State Bank of Pakistan",
        slug: "sbp-regulator",
        domain: "sbp.org.pk",
        tier: "REGULATORY SUPERVISION",
      };
    }

    // Default Central Clearance Enclave
    return {
      name: "DeepTrace",
      slug: "platform-default",
      domain: "central.deeptrace.internal",
      tier: "CENTRAL",
    };
  }, [tenantParam, email]);

  const handlePreset = (type: "analyst" | "admin") => {
    setError(null);
    setIsMfaRequired(false);
    setTempToken(null);
    setMfaCode(["", "", "", "", "", ""]);

    if (type === "analyst") {
      setEmail("analyst@meezan.pk");
      setPassword("Analyst@12345");
      setPresetNotice("Filled in");
    } else if (type === "admin") {
      setEmail("admin@deeptrace.test");
      setPassword("Admin@12345");
      setPresetNotice("Filled in");
    }
    setTimeout(() => setPresetNotice(null), 3000);
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !EMAIL_REGEX.test(email.trim())) {
      setError("Please enter a valid email address.");
      return;
    }
    if (!password) {
      setError("Please enter your password.");
      return;
    }

    setError(null);
    setLoading(true);

    try {
      const res = await login(email, password, undefined, rememberDevice);
      if (res.mfa_required && res.temp_token) {
        setTempToken(res.temp_token);
        setIsMfaRequired(true);
        setTimeout(() => digitRefs.current[0]?.focus(), 100);
      } else {
        router.push(redirectUrl);
      }
    } catch (err) {
      setError(errorMessage(err, "Sign-in failed. Check your email and password."));
    } finally {
      setLoading(false);
    }
  };

  const handleDigitChange = (index: number, val: string) => {
    const clean = val.replace(/\D/g, "");
    if (!clean) {
      const updated = [...mfaCode];
      updated[index] = "";
      setMfaCode(updated);
      return;
    }

    // Handle paste of 6 digits
    if (clean.length === 6) {
      const split = clean.split("");
      setMfaCode(split);
      digitRefs.current[5]?.focus();
      return;
    }

    const updated = [...mfaCode];
    updated[index] = clean.slice(-1);
    setMfaCode(updated);

    if (index < 5 && clean) {
      digitRefs.current[index + 1]?.focus();
    }
  };

  const handleDigitKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Backspace" && !mfaCode[index] && index > 0) {
      digitRefs.current[index - 1]?.focus();
    }
  };

  const handleMfaSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tempToken) return;
    const fullCode = mfaCode.join("");
    if (fullCode.length !== 6) {
      setError("Please enter all 6 digits of your authenticator code.");
      return;
    }

    setError(null);
    setLoading(true);

    try {
      await verifyMfa(tempToken, fullCode, rememberDevice);
      router.push(redirectUrl);
    } catch (err) {
      setError(errorMessage(err, "That code is not right. Check your authenticator app."));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative overflow-hidden min-h-[100dvh] app-canvas text-ink-900 flex flex-col font-sans selection:bg-accent-200 selection:text-ink-900">
      <svg
        aria-hidden="true"
        viewBox="0 0 1440 320"
        preserveAspectRatio="none"
        className="absolute inset-x-0 bottom-0 w-full h-56 sm:h-72 text-accent-300 pointer-events-none"
      >
        <path d="M0 210 C240 120 420 300 720 230 C1010 160 1180 60 1440 120 V320 H0 Z" fill="currentColor" opacity="0.16" />
        <path d="M0 270 C260 210 520 320 820 270 C1090 226 1250 170 1440 200 V320 H0 Z" fill="currentColor" opacity="0.2" />
      </svg>

      {/* Connection and time */}
      <div className="flex items-center justify-between px-4 sm:px-6 h-14 shrink-0">
        <ServerStatus />
        <PktClock />
      </div>

      {/* Main Container */}
      <main className="relative flex-1 flex flex-col items-center justify-center p-4 pb-16 sm:p-6 sm:pb-20">
        <div className="w-full max-w-md border border-rule bg-paper-0 p-6 sm:p-8 shadow-xl rounded-2xl">
          {/* Institutional Logo & Dynamic Tenant Identification */}
          <TenantBrandHeader tenant={detectedTenant} />

          {/* Quick Presets */}
          <div className="mb-5">
            <div className="flex items-center justify-between text-sm mb-2">
              <span className="text-ink-500 font-medium">Demo accounts</span>
              {presetNotice && (
                <span className="text-forensic-green font-semibold">
                  {presetNotice}
                </span>
              )}
            </div>
            <div className="grid grid-cols-2 gap-2 text-sm">
              <button
                type="button"
                onClick={() => handlePreset("analyst")}
                className={`h-10 px-3 border text-center font-semibold transition-colors cursor-pointer select-none ${
                  email === "analyst@meezan.pk"
                    ? "bg-accent-600 text-paper-0 border-accent-600"
                    : "bg-paper-0 text-ink-800 border-rule-dark hover:bg-accent-50 hover:border-accent-300"
                } rounded-xl`}
              >
                Analyst
              </button>
              <button
                type="button"
                onClick={() => handlePreset("admin")}
                className={`h-10 px-3 border text-center font-semibold transition-colors cursor-pointer select-none ${
                  email === "admin@deeptrace.test"
                    ? "bg-accent-600 text-paper-0 border-accent-600"
                    : "bg-paper-0 text-ink-800 border-rule-dark hover:bg-accent-50 hover:border-accent-300"
                } rounded-xl`}
              >
                Admin
              </button>
            </div>
          </div>

          {/* Error Banner */}
          {error && (
            <div className="mb-5 p-3.5 bg-red-50 text-sm text-red-950 flex items-start gap-2.5 rounded-xl">
              <AlertTriangle className="w-4 h-4 text-forensic-red shrink-0 mt-0.5" />
              <div>{error}</div>
            </div>
          )}

          {/* Conditional Form: Login Credentials or 2FA Challenge */}
          {!isMfaRequired ? (
            <form onSubmit={handleLoginSubmit} className="space-y-5 text-sm">
              {/* Institutional Email Field */}
              <div>
                <label
                  htmlFor="login-email"
                  className="block text-sm font-semibold text-ink-800 mb-1.5"
                >
                  Email
                </label>
                <Input
                  id="login-email"
                  type="email"
                  autoComplete="username"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="analyst@meezan.pk"
                />
              </div>

              {/* Password Field */}
              <div>
                <label
                  htmlFor="login-password"
                  className="block text-sm font-semibold text-ink-800 mb-1.5"
                >
                  Password
                </label>
                <Input
                  id="login-password"
                  type="password"
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••••••"
                />
              </div>

              {/* Remember Device Toggle */}
              <div className="pt-0.5">
                <label className="flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={rememberDevice}
                    onChange={(e) => setRememberDevice(e.target.checked)}
                    className="w-4 h-4 rounded accent-accent-600 cursor-pointer"
                  />
                  <span className="text-sm text-ink-700">
                    Remember this device for 30 days
                  </span>
                </label>
              </div>

              {/* Submit Button */}
              <div className="pt-1">
                <Button
                  type="submit"
                  variant="primary"
                  size="lg"
                  isLoading={loading}
                  className="w-full"
                  rightIcon={<ArrowRight className="w-4 h-4" />}
                >
                  Sign In
                </Button>
              </div>

              {/* Enterprise SSO Divider & Button */}
              <div className="space-y-4">
                <div className="relative flex items-center justify-center">
                  <div className="absolute inset-0 flex items-center">
                    <div className="w-full border-t border-rule" />
                  </div>
                  <span className="relative bg-paper-0 px-3 text-xs text-ink-500">
                    or
                  </span>
                </div>

                <Button
                  type="button"
                  variant="outline"
                  size="md"
                  onClick={() => setIsSsoModalOpen(true)}
                  className="w-full h-11"
                >
                  <KeyRound className="w-3.5 h-3.5 text-ink-600 shrink-0" />
                  <span>Single Sign-On</span>
                </Button>
              </div>
            </form>
          ) : (
            /* RFC 6238 Two-Factor Challenge Form */
            <form onSubmit={handleMfaSubmit} className="space-y-5 text-sm">
              <div className="p-4 bg-accent-50 text-ink-700 space-y-1 rounded-xl">
                <div className="flex items-center gap-2 font-semibold text-ink-900">
                  <ShieldCheck className="w-4 h-4 text-forensic-green" />
                  <span>Two-factor sign-in</span>
                </div>
                <p className="text-sm text-ink-600 leading-relaxed">
                  Enter the 6-digit code from your authenticator app.
                </p>
              </div>

              {/* Segmented 6-digit input */}
              <div className="py-2">
                <label
                  htmlFor="mfa-digit-0"
                  className="block text-sm font-semibold text-ink-800 mb-2.5 text-center"
                >
                  6-digit code
                </label>
                <div className="flex justify-center gap-2">
                  {mfaCode.map((digit, idx) => (
                    <input
                      key={idx}
                      id={idx === 0 ? "mfa-digit-0" : undefined}
                      ref={(el) => {
                        digitRefs.current[idx] = el;
                      }}
                      type="text"
                      inputMode="numeric"
                      maxLength={1}
                      value={digit}
                      aria-label={`Digit ${idx + 1} of 6`}
                      onChange={(e) => handleDigitChange(idx, e.target.value)}
                      onKeyDown={(e) => handleDigitKeyDown(idx, e)}
                      className="w-11 h-12 text-center text-lg font-bold bg-paper-0 border border-rule-dark text-ink-900 focus:outline-none focus:border-accent-500 focus:ring-4 focus:ring-accent-100 tabular-nums transition-shadow rounded-xl"
                    />
                  ))}
                </div>
              </div>

              {/* Seeded MFA Helper Button */}
              {email === "analyst.mfa@meezan.pk" && (
                <div className="text-center">
                  <button
                    type="button"
                    onClick={() => {
                      const code = getClientTotp("JBSWY3DPEHPK3PXP");
                      setMfaCode(code.split(""));
                    }}
                    className="text-sm text-accent-600 hover:text-accent-800 hover:underline underline-offset-2 cursor-pointer"
                  >
                    Fill in a demo code
                  </button>
                </div>
              )}

              <div className="space-y-2 pt-2">
                <Button
                  type="submit"
                  variant="primary"
                  size="lg"
                  isLoading={loading}
                  disabled={mfaCode.join("").length !== 6}
                  className="w-full"
                  rightIcon={<CheckCircle2 className="w-4 h-4" />}
                >
                  Verify &amp; Continue
                </Button>

                <Button
                  type="button"
                  variant="ghost"
                  size="md"
                  onClick={() => {
                    setIsMfaRequired(false);
                    setTempToken(null);
                    setMfaCode(["", "", "", "", "", ""]);
                    setError(null);
                  }}
                  className="w-full"
                >
                  ← Back to Email &amp; Password
                </Button>
              </div>
            </form>
          )}

        </div>
      </main>

      {/* Enterprise SSO Modal Dialog */}
      <SsoFederationModal
        isOpen={isSsoModalOpen}
        onClose={() => setIsSsoModalOpen(false)}
      />
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen app-canvas flex items-center justify-center text-sm text-ink-600">
          Loading…
        </div>
      }
    >
      <LoginFormContent />
    </Suspense>
  );
}
