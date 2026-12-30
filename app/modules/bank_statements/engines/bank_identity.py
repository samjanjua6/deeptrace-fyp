"""
Module 3 (Bank Statements): Which bank issued a statement. Pure functions, no DB.

Used on upload, to warn when someone who works in one bank opens a statement of another bank.
"""
from __future__ import annotations

from dataclasses import dataclass
import re
from typing import Any, Optional

from app.modules.bank_statements.engines.table_parser import cluster_words_into_lines


@dataclass(frozen=True)
class Bank:
    key: str
    name: str
    # Bank code in the IBAN: the first four letters of the SWIFT code (some banks appear with an older one)
    iban_codes: tuple[str, ...]
    # The way the bank writes its own name
    name_regex: str
    # Internet addresses, for statements where the name is only in the logo
    domains: tuple[str, ...] = ()


# A longer name comes before a shorter one that is part of it ("MCB Islamic" before "MCB")
BANKS: tuple[Bank, ...] = (
    Bank("MEEZAN", "Meezan Bank", ("MEZN",), r"Meezan\s+Bank", ("meezanbank.com",)),
    Bank("HABIBMETRO", "Habib Metropolitan Bank", ("MPBL",), r"Habib\s*Metro(?:politan)?(?:\s+Bank)?", ("habibmetro.com",)),
    Bank("ALHABIB", "Bank AL Habib", ("BAHL",), r"Bank\s+AL[\s-]*Habib", ("bankalhabib.com",)),
    Bank("HBL", "HBL", ("HABB",), r"Habib\s+Bank(?!\s+AG)|HBL", ("hbl.com",)),
    Bank("UBL", "UBL", ("UNIL",), r"United\s+Bank|UBL", ("ubldigital.com", "ubl.com.pk")),
    Bank("MCBISLAMIC", "MCB Islamic Bank", ("MCIB",), r"MCB\s+Islamic(?:\s+Bank)?", ("mcbislamicbank.com",)),
    Bank("MCB", "MCB Bank", ("MUCB",), r"MCB\s+Bank|Muslim\s+Commercial\s+Bank|MCB", ("mcb.com.pk",)),
    Bank("ALLIED", "Allied Bank", ("ABPA",), r"Allied\s+Bank", ("abl.com",)),
    Bank("ALFALAH", "Bank Alfalah", ("ALFH",), r"Bank\s+Al[\s-]?falah", ("bankalfalah.com",)),
    Bank("SCB", "Standard Chartered", ("SCBL",), r"Standard\s+Chartered", ("sc.com",)),
    Bank("FAYSAL", "Faysal Bank", ("FAYS",), r"Faysal\s+Bank", ("faysalbank.com",)),
    Bank("DUBAIISLAMIC", "Dubai Islamic Bank", ("DUIB", "DIBK"), r"Dubai\s+Islamic\s+Bank", ("dibpak.com",)),
    Bank("BANKISLAMI", "BankIslami", ("BKIP", "BIPL"), r"Bank\s?Islami\b", ("bankislami.com.pk",)),
    Bank("NBP", "National Bank of Pakistan", ("NBPA",), r"National\s+Bank\s+of\s+Pakistan", ("nbp.com.pk",)),
    Bank("BOP", "The Bank of Punjab", ("BPUN", "BOPK"), r"Bank\s+of\s+Punjab", ("bop.com.pk",)),
    Bank("BOK", "The Bank of Khyber", ("KHYB", "BOKP"), r"Bank\s+of\s+Khyber", ("bok.com.pk",)),
    Bank("ASKARI", "Askari Bank", ("ASCM", "ASKA"), r"Askari\s+Bank", ("askaribank.com",)),
    Bank("SONERI", "Soneri Bank", ("SONE",), r"Soneri\s+Bank", ("soneribank.com",)),
    Bank("JS", "JS Bank", ("JSBL",), r"JS\s+Bank", ("jsbl.com",)),
    Bank("SINDH", "Sindh Bank", ("SIND",), r"Sindh\s+Bank", ("sindhbank.com.pk",)),
)

_BY_KEY = {bank.key: bank for bank in BANKS}
_BY_IBAN_CODE = {code: bank for bank in BANKS for code in bank.iban_codes}
_NAME_REGEX = re.compile(
    "|".join(f"(?P<{bank.key}>\\b(?:{bank.name_regex})\\b)" for bank in BANKS), re.IGNORECASE
)
_DOMAIN_REGEX = re.compile(
    r"(?:www\.|@|//)(?:[a-z0-9-]+\.)*(" + "|".join(re.escape(d) for bank in BANKS for d in bank.domains) + r")\b",
    re.IGNORECASE,
)
_IBAN_REGEX = re.compile(r"\bPK\s?\d{2}\s?([A-Z]{4})\s?[0-9A-Z]{4}", re.IGNORECASE)

_TABLE_HEADING_WORDS = ("balance", "credit", "debit", "withdrawal", "deposit")
_AMOUNT_REGEX = re.compile(r"\d\.\d{2}\b")


def _names_in(text: str) -> set[str]:
    return {m.lastgroup for m in _NAME_REGEX.finditer(text) if m.lastgroup}


def bank_of_organization(name: str | None) -> Optional[Bank]:
    """The bank an organisation in DeepTrace stands for, or None (for example for the State Bank)."""
    names = _names_in(name or "")
    return _BY_KEY[names.pop()] if len(names) == 1 else None


def statement_header_text(page: Any) -> str:
    """
    Text of a page above the transaction table. The names of other banks in the transactions
    ("IBFT to HBL") say nothing about who issued the statement.
    """
    lines = []
    for _, words in cluster_words_into_lines(page.get_text("words")):
        text = " ".join(w[4] for w in sorted(words, key=lambda w: w[0]))
        low = text.lower()
        if "date" in low and sum(1 for k in _TABLE_HEADING_WORDS if k in low) >= 2:
            return "\n".join(lines)
        lines.append(text)
    # No table heading: a transaction has a date and an amount, so stop at the first line like that
    header = []
    for text in lines:
        if re.match(r"\s*\d{1,2}[\s/.-]\w{2,9}[\s/.-]\d{2,4}", text) and _AMOUNT_REGEX.search(text):
            break
        header.append(text)
    return "\n".join(header)


def banks_named(header: str, first_page: str = "") -> tuple[Optional[Bank], set[str]]:
    """
    The bank that issued the statement, and the keys of all banks its header names.
    The bank is None when the text does not say it, or names more than one.
    """
    by_iban = {_BY_IBAN_CODE[c.upper()].key for c in _IBAN_REGEX.findall(header) if c.upper() in _BY_IBAN_CODE}
    by_name = _names_in(header)
    by_domain = {
        bank.key for d in _DOMAIN_REGEX.findall(first_page or header) for bank in BANKS if d.lower() in bank.domains
    }
    issuer = next((_BY_KEY[next(iter(found))] for found in (by_iban, by_name, by_domain) if len(found) == 1), None)
    return issuer, by_iban | by_name | by_domain


def find_other_bank(page: Any, organization_name: str | None) -> Optional[tuple[Bank, Bank]]:
    """
    (bank of the statement, bank of the organisation) when a statement clearly belongs to another bank.
    None when they are the same, or when it is not certain (a scan without text, a header that names both).
    """
    own = bank_of_organization(organization_name)
    if own is None:
        return None
    issuer, named = banks_named(statement_header_text(page), page.get_text("text"))
    if issuer is None or own.key in named:
        return None
    return issuer, own
