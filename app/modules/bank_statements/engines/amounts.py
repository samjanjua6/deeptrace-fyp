"""
Module 3 (Bank Statements): Lakh/Crore amount parsing and statement header summary extraction. Pure functions, no DB.
"""
from __future__ import annotations

import logging
import re
from decimal import Decimal, InvalidOperation

logger = logging.getLogger(__name__)


# Regex to match transaction date formats (e.g. 12/04/2024, 12-04-2024, 12-Apr-2024, 12/Apr/24, 11 Jun 2026)
DATE_REGEX = re.compile(
    r"\b(\d{1,2}[\/\-\.\s](?:\d{1,2}|Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[\/\-\.\s]\d{2,4})\b",
    re.IGNORECASE,
)


# Regex to extract amount strings (handles both Western 1,234,567.89 and South Asian 12,34,567.89)
AMOUNT_REGEX = re.compile(
    r"(?:PKR|Rs\.?|₨)?\s*\(?([\d]{1,3}(?:[,\s]\d{2,3})*(?:\.\d{1,2})?)\)?",
    re.IGNORECASE,
)


SUMMARY_PATTERNS = {
    "opening_balance": re.compile(
        r"\b(?:Opening\s+Balance|Start(?:ing)?\s+Balance|Op\.?\s*Bal\.?)\b",
        re.IGNORECASE,
    ),
    "closing_balance": re.compile(
        r"\b(?:Closing\s+Balance|Ending\s+Balance|Cl\.?\s*Bal\.?)\b",
        re.IGNORECASE,
    ),
    "total_credits": re.compile(
        r"\b(?:Total\s+Credits?(?:\s+Amount)?|Credits?\s+Total|Total\s+Deposits?(?:\s+Amount)?|Deposits?\s+Total)\b",
        re.IGNORECASE,
    ),
    "total_debits": re.compile(
        r"\b(?:Total\s+Debits?(?:\s+Amount)?|Debits?\s+Total|Total\s+Withdrawals?(?:\s+Amount)?|Withdrawals?\s+Total)\b",
        re.IGNORECASE,
    ),
}


def parse_pakistani_amount(raw_str: str) -> Decimal | None:
    """
    Parse monetary amounts formatted in Western or South Asian (Lakh/Crore) notation.
    Handles currency prefixes without requiring word boundary (e.g. 'PKR120.00', 'PKR0.00'),
    signed indicators (+, -, ()), commas, and spaces.
    Examples:
        '1,50,000.00'   -> Decimal('150000.00')  (1.5 Lakh)
        '10,00,000.00'  -> Decimal('1000000.00') (10 Lakh / 1 Million)
        '1,00,00,000.00'-> Decimal('10000000.00')(1 Crore)
        '(25,000.50)'   -> Decimal('-25000.50')  (Negative)
        '+ PKR3,000.00' -> Decimal('3000.00')
        '- PKR120.00'   -> Decimal('-120.00')
    """
    if not raw_str or not isinstance(raw_str, str):
        return None

    cleaned = raw_str.strip()
    is_negative = False
    if cleaned.startswith("(") and cleaned.endswith(")"):
        is_negative = True
        cleaned = cleaned[1:-1].strip()
    elif cleaned.startswith("-") or cleaned.endswith("-"):
        is_negative = True
        cleaned = cleaned.replace("-", "").strip()
    elif cleaned.startswith("+"):
        cleaned = cleaned.lstrip("+").strip()

    # Remove currency text (with or without space/boundary)
    cleaned = re.sub(r"(?i)(?:PKR|Rs\.?|₨|USD|EUR)\s*", "", cleaned).strip()
    # Remove commas and spaces
    cleaned = cleaned.replace(",", "").replace(" ", "")

    try:
        val = Decimal(cleaned)
        return -val if is_negative else val
    except (InvalidOperation, ValueError):
        return None


def extract_financial_summary(text: str) -> dict[str, Decimal | None]:
    """
    Extract stated Opening Balance, Closing Balance, Total Credits, and Total Debits
    from Pakistani bank statement summary headers and key-value sections.
    """
    result: dict[str, Decimal | None] = {
        "opening_balance": None,
        "closing_balance": None,
        "total_credits": None,
        "total_debits": None,
    }
    lines = [line.strip() for line in text.splitlines() if line.strip()]

    # Pass 1: Direct key-value matching on line
    for key, rx in SUMMARY_PATTERNS.items():
        for i, line in enumerate(lines):
            m = rx.search(line)
            if not m:
                continue
            remainder = line[m.end():]
            cleaned = re.sub(r"\b\d{1,2}[\/\-\.](?:\d{1,2}|[A-Za-z]{3,})[\/\-\.]\d{2,4}\b", " ", remainder)
            cleaned = re.sub(r"\b\d{1,2}:\d{2}(?::\d{2})?\b", " ", cleaned)
            cleaned = re.sub(r"\(PKR\)", " ", cleaned, flags=re.IGNORECASE)
            amt_matches = re.findall(
                r"(?:PKR|Rs\.?|₨)?\s*\(?([0-9]{1,3}(?:[,\s][0-9]{2,3})*(?:\.[0-9]{1,2})?|[0-9]+(?:\.[0-9]{1,2})?)\)?",
                cleaned,
                re.IGNORECASE,
            )
            valid_amts = []
            for a in amt_matches:
                ca = a.replace(",", "").replace(" ", "")
                try:
                    valid_amts.append(Decimal(ca))
                except Exception:
                    pass
            if valid_amts:
                result[key] = valid_amts[0]
                break

            # Lookahead: next line if current line only had label
            if i + 1 < len(lines):
                next_line = lines[i + 1]
                next_cleaned = re.sub(r"\b\d{1,2}[\/\-\.](?:\d{1,2}|[A-Za-z]{3,})[\/\-\.]\d{2,4}\b", " ", next_line)
                next_amts = re.findall(
                    r"(?:PKR|Rs\.?|₨)?\s*\(?([0-9]{1,3}(?:[,\s][0-9]{2,3})*(?:\.[0-9]{1,2})?|[0-9]+(?:\.[0-9]{1,2})?)\)?",
                    next_cleaned,
                    re.IGNORECASE,
                )
                valid_next = []
                for a in next_amts:
                    ca = a.replace(",", "").replace(" ", "")
                    try:
                        valid_next.append(Decimal(ca))
                    except Exception:
                        pass
                if len(valid_next) == 1:
                    result[key] = valid_next[0]
                    break

    # Pass 2: Tabular multi-column summary
    if not all(result.values()):
        for i, line in enumerate(lines):
            matches_in_line = []
            for key, rx in SUMMARY_PATTERNS.items():
                m = rx.search(line)
                if m:
                    matches_in_line.append((m.start(), key))
            if len(matches_in_line) >= 2 and i + 1 < len(lines):
                matches_in_line.sort(key=lambda x: x[0])
                next_line = lines[i + 1]
                next_cleaned = re.sub(r"\b\d{1,2}[\/\-\.](?:\d{1,2}|[A-Za-z]{3,})[\/\-\.]\d{2,4}\b", " ", next_line)
                next_amts = re.findall(
                    r"(?:PKR|Rs\.?|₨)?\s*\(?([0-9]{1,3}(?:[,\s][0-9]{2,3})*(?:\.[0-9]{1,2})?|[0-9]+(?:\.[0-9]{1,2})?)\)?",
                    next_cleaned,
                    re.IGNORECASE,
                )
                parsed_amts = []
                for a in next_amts:
                    ca = a.replace(",", "").replace(" ", "")
                    try:
                        parsed_amts.append(Decimal(ca))
                    except Exception:
                        pass
                if len(parsed_amts) == len(matches_in_line):
                    for idx, (_, k) in enumerate(matches_in_line):
                        if result[k] is None:
                            result[k] = parsed_amts[idx]

    return result
