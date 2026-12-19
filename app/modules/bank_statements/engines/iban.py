"""
Module 3 (Bank Statements): Pakistani IBAN validation (SBP PSD Circular 02/2012, ISO 7064 MOD-97). Pure functions, no DB.
"""
from __future__ import annotations

import logging
import re

logger = logging.getLogger(__name__)


# State Bank of Pakistan (SBP) Authorized Bank Clearing Codes
SBP_BANK_CODES = {
    "MEZN": "Meezan Bank Limited",
    "HABB": "Habib Bank Limited (HBL)",
    "UNIL": "United Bank Limited (UBL)",
    "MUCB": "MCB Bank Limited",
    "MCIB": "MCB Islamic Bank",
    "ABPA": "Allied Bank Limited (ABL)",
    "ALFH": "Bank Alfalah Limited",
    "SCBL": "Standard Chartered Bank (Pakistan)",
    "FAYS": "Faysal Bank Limited",
    "BAHL": "Bank AL Habib Limited",
    "BIPL": "BankIslami Pakistan Limited",
    "JSBL": "JS Bank Limited",
    "SONA": "Samba Bank Limited",
    "SIND": "Sindh Bank Limited",
    "BOPK": "The Bank of Punjab (BOP)",
    "BOKP": "The Bank of Khyber",
    "DIBK": "Dubai Islamic Bank Pakistan",
    "ASKA": "Askari Bank Limited",
    "FWBL": "First Women Bank Limited",
    "ZTBL": "Zarai Taraqiati Bank Limited",
}


# Regex to detect Pakistani IBAN (24 alphanumeric characters starting with PK)
PK_IBAN_REGEX = re.compile(r"\b(PK\s*\d{2}\s*[A-Z]{4}\s*\d{4}\s*\d{4}\s*\d{4}\s*\d{4})\b", re.IGNORECASE)


def validate_pk_iban(iban_str: str) -> tuple[bool, str, str | None]:
    """
    Validate a Pakistani IBAN using the ISO 7064 MOD-97 checksum algorithm.
    Returns: (is_valid, reason, detected_bank_name)
    """
    cleaned = re.sub(r"\s+", "", iban_str).upper()
    if len(cleaned) != 24:
        return False, f"Invalid IBAN length: expected 24 characters, got {len(cleaned)}", None

    if not cleaned.startswith("PK"):
        return False, "Not a Pakistani IBAN: must begin with country code 'PK'", None

    bank_code = cleaned[4:8]
    bank_name = SBP_BANK_CODES.get(bank_code, f"Unknown/Unregistered Bank ({bank_code})")

    # ISO 7064 MOD-97: Move first 4 chars to the end
    rearranged = cleaned[4:] + cleaned[:4]

    # Convert letters to digits (A=10, B=11, ... Z=35)
    numeric_str = ""
    for char in rearranged:
        if char.isdigit():
            numeric_str += char
        elif char.isalpha():
            numeric_str += str(ord(char) - ord("A") + 10)
        else:
            return False, f"Invalid character '{char}' in IBAN", bank_name

    try:
        mod = int(numeric_str) % 97
        if mod == 1:
            return True, "Valid ISO 7064 MOD-97 Checksum", bank_name
        else:
            return False, f"MOD-97 checksum failed (remainder = {mod}, expected 1)", bank_name
    except Exception as exc:
        return False, f"Checksum calculation error: {exc}", bank_name
