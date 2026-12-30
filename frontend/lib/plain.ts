import { EvidenceItem, Investigation, RiskAssessment } from "@/lib/types/forensics";

/** Colour family for a verdict, a score or a badge. */
export type Tone = "red" | "amber" | "green" | "grey";

export const TONE_TEXT: Record<Tone, string> = {
  red: "text-forensic-red",
  amber: "text-forensic-amber",
  green: "text-forensic-green",
  grey: "text-ink-700",
};

export const TONE_BAR: Record<Tone, string> = {
  red: "bg-forensic-red",
  amber: "bg-amber-500",
  green: "bg-forensic-green",
  grey: "bg-ink-300",
};

export const TONE_CARD: Record<Tone, string> = {
  red: "border-forensic-red/40 bg-forensic-red/5",
  amber: "border-amber-600/40 bg-amber-50",
  green: "border-forensic-green/40 bg-forensic-green/5",
  grey: "border-rule bg-paper-1",
};

/** Small round label, such as the risk of a case in a list */
export const TONE_CHIP: Record<Tone, string> = {
  red: "bg-red-100 text-red-800",
  amber: "bg-amber-100 text-amber-900",
  green: "bg-emerald-100 text-emerald-900",
  grey: "bg-paper-2 text-ink-700",
};

const TIERS: Record<string, { label: string; tone: Tone }> = {
  CRITICAL: { label: "Critical risk", tone: "red" },
  HIGH: { label: "High risk", tone: "red" },
  ELEVATED: { label: "Raised risk", tone: "amber" },
  MEDIUM: { label: "Medium risk", tone: "amber" },
  MODERATE: { label: "Moderate risk", tone: "amber" },
  LOW: { label: "Low risk", tone: "green" },
};

export function plainTier(tier?: string | null): { label: string; tone: Tone } {
  return TIERS[(tier || "").toUpperCase()] ?? { label: "Not scored", tone: "grey" };
}

/** The score and tier to show for a case. A reviewer's change wins over the automatic result. */
export function caseRisk(inv: Investigation): { score: number | null; tier: string | null } {
  const ra = inv.riskAssessment;
  return {
    score: ra?.overriddenScore ?? ra?.overallScore ?? null,
    tier: ra?.overriddenTier ?? ra?.riskTier ?? null,
  };
}

export type RiskFilter = "ALL" | "CRITICAL" | "HIGH" | "MODERATE" | "LOW" | "NONE";

/** Every case belongs to exactly one filter besides "All", so the counts add up. */
export const RISK_FILTERS: { id: RiskFilter; label: string }[] = [
  { id: "ALL", label: "All" },
  { id: "CRITICAL", label: "Critical" },
  { id: "HIGH", label: "High" },
  { id: "MODERATE", label: "Moderate" },
  { id: "LOW", label: "Low" },
  { id: "NONE", label: "Not scored" },
];

export function matchesRiskFilter(tier: string | null, filter: RiskFilter): boolean {
  if (filter === "ALL") return true;
  if (filter === "NONE") return !tier;
  if (filter === "MODERATE") return tier === "MODERATE" || tier === "ELEVATED";
  return tier === filter;
}

export interface Verdict {
  headline: string;
  headlineUr: string;
  detail: string;
  tone: Tone;
  /** False when there is no real result behind the numbers, so none may be shown */
  hasScore: boolean;
}

interface VerdictInput {
  risk?: RiskAssessment;
  isRunning: boolean;
  /** The file holds a statement, but no transaction table could be read from it */
  tableMissing: boolean;
}

/** One plain sentence for the top of the case page. It never says more than the checks showed. */
export function getVerdict({ risk, isRunning, tableMissing }: VerdictInput): Verdict {
  if (isRunning) {
    return {
      headline: "Checking the document…",
      headlineUr: "دستاویز کی جانچ جاری ہے",
      detail: "The result appears here when all checks have finished.",
      tone: "grey",
      hasScore: false,
    };
  }
  // The page builds these three stand-ins itself when the server has no score
  if (!risk || risk.id === "pending") {
    return {
      headline: "Not checked yet",
      headlineUr: "ابھی جانچ نہیں ہوئی",
      detail: "Upload a statement or run the checks to get a result.",
      tone: "grey",
      hasScore: false,
    };
  }
  if (risk.id === "failed") {
    return {
      headline: "The checks did not finish",
      headlineUr: "جانچ مکمل نہیں ہوئی",
      detail: "There is no result for this document. Run the checks again.",
      tone: "amber",
      hasScore: false,
    };
  }
  if (risk.id === "clean") {
    return {
      headline: "No score was saved",
      headlineUr: "کوئی سکور محفوظ نہیں ہوا",
      detail: "The checks ended without a score. Run them again before you rely on this case.",
      tone: "amber",
      hasScore: false,
    };
  }

  const overridden = risk.overriddenScore !== undefined && risk.overriddenScore !== null;
  const tier = overridden ? risk.overriddenTier ?? risk.riskTier : risk.riskTier;
  const { tone } = plainTier(tier);
  const tamper = risk.tamperScore ?? 0;
  const transactions = risk.transactionRiskScore ?? 0;

  if (overridden) {
    return {
      headline: `Set to ${plainTier(tier).label.toLowerCase()} by a reviewer`,
      headlineUr: "جائزہ لینے والے نے سکور تبدیل کیا ہے",
      detail: "A person changed the automatic score. Their reason is below.",
      tone,
      hasScore: true,
    };
  }
  if (tone === "red") {
    return tamper >= transactions
      ? {
          headline: "Strong signs of tampering",
          headlineUr: "ردوبدل کی واضح علامات ملی ہیں",
          detail: "The document looks changed after the bank made it.",
          tone,
          hasScore: true,
        }
      : {
          headline: "High-risk transactions",
          headlineUr: "زیادہ خطرے والی ٹرانزیکشنز ملی ہیں",
          detail: "The payments or the account holder need a closer look.",
          tone,
          hasScore: true,
        };
  }
  if (tableMissing) {
    return {
      headline: "Only partly checked",
      headlineUr: "صرف جزوی جانچ ہوئی ہے",
      detail:
        "The transactions could not be read from this file, so the balances were not checked. Check them by hand.",
      tone: "amber",
      hasScore: true,
    };
  }
  if (tone === "amber") {
    return {
      headline: "Needs a closer look",
      headlineUr: "مزید جانچ کی ضرورت ہے",
      detail: "Something is unusual, but it does not prove tampering.",
      tone,
      hasScore: true,
    };
  }
  return {
    headline: "No strong signs of tampering",
    headlineUr: "ردوبدل کی کوئی واضح علامت نہیں ملی",
    detail: "The checks that ran found nothing serious.",
    tone: "green",
    hasScore: true,
  };
}

interface PlainText {
  title: string;
  titleUr?: string;
  description?: string;
  /** Hide the stored expected / actual / difference values, which overstate the check */
  hideValues?: boolean;
}

/** Plain wording for findings, by rule. The stored finding stays as it is. */
const FINDINGS: Record<string, PlainText> = {
  RULE_AML_CDD_CLEARED: {
    title: "No match in the built-in watch lists",
    description:
      "The name and the payment descriptions were compared with a small sample list stored in this project. It is not the official NACTA, UN or PEP list, so check those separately.",
    hideValues: true,
  },
  RULE_BANK_TEMPLATE_VERIFIED: {
    title: "The layout looks like this bank's statements",
    description:
      "The columns and fonts match the sample layout stored for this bank. This does not prove that the bank issued the document.",
    hideValues: true,
  },
  RULE_PDF_SIGNATURE_VALID: {
    title: "The digital signature is intact",
    description:
      "The file has not changed since it was signed. Who signed it was not checked with a certificate authority.",
    hideValues: true,
  },
  RULE_PDF_SIGNATURE_STRIPPED: {
    title: "No digital signature found",
    titleUr: "ڈیجیٹل دستخط موجود نہیں",
    description:
      "The layout matches this bank, but the file has no digital signature. This alone does not prove tampering.",
    hideValues: true,
  },
  RULE_PK_LEDGER_RECONCILIATION_FAIL: {
    title: "A running balance does not add up",
    titleUr: "بیلنس کا حساب درست نہیں",
  },
  RULE_PK_OPENING_BALANCE_MISMATCH: {
    title: "The opening balance does not match the transactions",
    titleUr: "ابتدائی بیلنس ٹرانزیکشنز سے نہیں ملتا",
  },
  RULE_PK_CLOSING_BALANCE_MISMATCH: {
    title: "The closing balance does not match the transactions",
    titleUr: "آخری بیلنس ٹرانزیکشنز سے نہیں ملتا",
  },
  RULE_PK_STATEMENT_INCOMPLETE: {
    title: "Part of the statement is missing",
    titleUr: "اسٹیٹمنٹ کا کچھ حصہ موجود نہیں",
  },
  RULE_PK_IBAN_CHECKSUM_INVALID: { title: "The IBAN is not valid", titleUr: "آئی بین نمبر درست نہیں" },
  RULE_CV_COPY_MOVE_FORGERY: {
    title: "Part of the page looks copied and pasted",
    titleUr: "صفحے کا ایک حصہ کاپی پیسٹ کیا ہوا لگتا ہے",
  },
  RULE_PDF_INCREMENTAL_REVISION_PREV: {
    title: "The file was saved again after it was made",
    titleUr: "فائل بننے کے بعد دوبارہ محفوظ کی گئی",
  },
  RULE_PDF_INCREMENTAL_SAVE: {
    title: "The file was saved again after it was made",
    titleUr: "فائل بننے کے بعد دوبارہ محفوظ کی گئی",
  },
  RULE_METADATA_TIMESTAMP_DIVERGENCE: {
    title: "The file was changed after the date it was made",
    titleUr: "فائل بننے کی تاریخ کے بعد تبدیل کی گئی",
  },
  RULE_PDF_TAMPER_PRODUCER: {
    title: "The file was made or edited with PDF editing software",
    titleUr: "فائل پی ڈی ایف ایڈیٹر سے بنائی یا تبدیل کی گئی",
  },
  RULE_INPLACE_WHITEOUT_PATCH: {
    title: "Text was covered over and replaced",
    titleUr: "اصل تحریر چھپا کر نئی تحریر لکھی گئی",
  },
  RULE_FONT_BASELINE_OFFSET: {
    title: "A number is out of line with the text around it",
    titleUr: "ایک رقم باقی تحریر کی سیدھ میں نہیں",
  },
  RULE_AML_HIGH_RISK_NARRATION: {
    title: "Payment descriptions with high-risk words",
    titleUr: "ادائیگی کی تفصیل میں زیادہ خطرے والے الفاظ",
  },
};

export function plainFinding(item: EvidenceItem): Required<PlainText> {
  const plain = FINDINGS[item.ruleId || ""];
  return {
    title: plain?.title ?? item.title,
    titleUr: plain?.titleUr ?? item.title,
    description: plain?.description ?? item.description,
    hideValues: plain?.hideValues ?? false,
  };
}

/** "CARRIED_FORWARD" becomes "Carried forward". */
export function sentenceCase(code: string): string {
  const words = code.replace(/_/g, " ").toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}
