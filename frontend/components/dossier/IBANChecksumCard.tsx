"use client";

import React from "react";
import { AlertTriangle, CheckCircle } from "lucide-react";
import { EvidenceItem } from "@/lib/types/forensics";

interface IBANChecksumCardProps {
  iban?: string;
  bankName?: string;
  isValid?: boolean;
  accountNo?: string;
  checkDigits?: string;
  bankCode?: string;
  evidence?: EvidenceItem[];
}

export function IBANChecksumCard({
  iban,
  bankName,
  isValid = true,
  accountNo,
  checkDigits,
  bankCode,
  evidence,
}: IBANChecksumCardProps) {
  const failure = evidence?.find(
    (e) => e.ruleId === "RULE_PK_IBAN_CHECKSUM_INVALID" || e.category === "IBAN_CHECKSUM_FAILURE"
  );
  const details = failure?.technicalDetails as any;

  const valid = failure ? false : isValid;
  const rawIban: string | undefined = iban || details?.raw_iban || details?.iban;
  const bank: string | undefined = bankName || details?.bank_name;

  if (!rawIban) {
    return (
      <section className="bg-paper-0 border border-rule p-4 font-sans rounded-lg">
        <h3 className="text-sm font-semibold text-ink-900">IBAN</h3>
        <p className="mt-1 text-sm text-ink-700">
          No IBAN was found in this file, so it was not checked.
        </p>
      </section>
    );
  }

  const clean = rawIban.replace(/\s+/g, "").toUpperCase();
  const parts = [
    { label: "Country", value: clean.substring(0, 2) },
    { label: "Check digits", value: checkDigits || clean.substring(2, 4) },
    { label: "Bank code", value: bankCode || clean.substring(4, 8) },
    { label: "Account number", value: accountNo || clean.substring(8) },
  ];

  return (
    <section
      className={`bg-paper-0 border p-4 font-sans space-y-3 rounded-lg ${
        valid ? "border-rule" : "border-forensic-red/60"
      }`}
    >
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-sm font-semibold text-ink-900">IBAN</h3>
        <span
          className={`text-xs font-semibold inline-flex items-center gap-1.5 ${
            valid ? "text-forensic-green" : "text-forensic-red"
          }`}
        >
          {valid ? <CheckCircle className="w-4 h-4" /> : <AlertTriangle className="w-4 h-4" />}
          {valid ? "Check digits are correct" : "Check digits are wrong"}
        </span>
      </div>

      <p className="text-base font-semibold text-ink-900 tabular-nums break-words">
        {clean.replace(/(.{4})/g, "$1 ").trim()}
      </p>

      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
        {parts.map((p) => (
          <div key={p.label}>
            <dt className="text-ink-600">{p.label}</dt>
            <dd className="font-semibold text-ink-900 tabular-nums break-all">{p.value}</dd>
          </div>
        ))}
        {bank && (
          <div className="col-span-2">
            <dt className="text-ink-600">Bank</dt>
            <dd className="font-semibold text-ink-900">{bank}</dd>
          </div>
        )}
      </dl>

      <p className="text-xs text-ink-700 leading-relaxed">
        {valid
          ? "This only shows that the number is well formed. It does not show that the account exists or who owns it."
          : "A real IBAN always passes this check, so the number was typed wrongly, misread or made up."}
      </p>
    </section>
  );
}
