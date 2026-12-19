"use client";

import React from "react";
import { EvidenceItem } from "@/lib/types/forensics";
import { IBANChecksumCard } from "@/components/dossier/IBANChecksumCard";
import { SBPAmlCddCard } from "@/components/dossier/SBPAmlCddCard";

interface RegulatoryTabProps {
  activeTab: string;
  financialData: any;
  evidence: EvidenceItem[];
  onFocusCanvas?: (pageNumber: number) => void;
}

export function RegulatoryTab({
  activeTab,
  financialData,
  evidence,
  onFocusCanvas,
}: RegulatoryTabProps) {
  if (activeTab === "iban") {
    return (
      <div className="space-y-4">
        <IBANChecksumCard
          iban={financialData?.iban?.raw_iban}
          bankName={financialData?.iban?.bank_name}
          isValid={financialData?.iban?.is_valid}
          accountNo={financialData?.iban?.account_number}
          checkDigits={financialData?.iban?.check_digits}
          bankCode={financialData?.iban?.bank_code}
          validationReason={financialData?.iban?.validation_reason}
          evidence={evidence}
        />
        <SBPAmlCddCard
          screening={financialData?.aml_cdd_screening}
          evidence={evidence}
          onFocusCanvas={onFocusCanvas}
        />
      </div>
    );
  }

  return null;
}
