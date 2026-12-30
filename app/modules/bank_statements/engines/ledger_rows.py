"""
Module 3 (Bank Statements): Turns the text lines of a statement into ledger rows. Pure functions, no DB.

Banks lay out the same table in different ways. This module reads the common ones, so that the balance
check sees the rows a person sees:
  - the newest transaction first, or the oldest first,
  - the date printed only on the first transaction of a day,
  - the amounts printed one line below the date,
and it notes where pages of a longer statement are missing.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from datetime import date
from decimal import Decimal
import re
from typing import Any, Optional

from app.modules.bank_statements.engines.amounts import DATE_REGEX, parse_pakistani_amount
from app.modules.bank_statements.engines.pk_calendar import parse_transaction_date
from app.modules.bank_statements.engines.table_parser import merge_line_words

BROUGHT_FORWARD_REGEX = re.compile(
    r"\b(?:Balance\s+Brought\s+Forward|Brought\s+Forward|Balance\s+B\/F|Total\s+B\/F|B\/F)\b",
    re.IGNORECASE,
)

CARRIED_FORWARD_REGEX = re.compile(
    r"\b(?:Balance\s+Carried\s+Forward|Carried\s+Forward|Balance\s+C\/F|Total\s+C\/F|C\/F)\b",
    re.IGNORECASE,
)

OPENING_ROW_REGEX = re.compile(
    r"\b(?:Opening\s+Balance|Start(?:ing)?\s+Balance|Op\.?\s*Bal\.?)\b",
    re.IGNORECASE,
)

HEADER_LINE_REGEX = re.compile(
    r"\b(?:From\s+Date|To\s+Date|Statement\s+Period|Date\s+Range|Generated\s+On|Account\s+Number|Account\s+Title|IBAN)\b",
    re.IGNORECASE,
)

SUMMARY_LINE_REGEX = re.compile(
    r"\b(?:Total\s+Credits?|Total\s+Debits?|Total\s+Deposits?|Total\s+Withdrawals?|Closing\s+Balance)\b",
    re.IGNORECASE,
)

# A line without a date that holds totals is not a transaction
TOTAL_LINE_REGEX = re.compile(r"\b(?:Total|Sub-?total)\b", re.IGNORECASE)

PAGE_LABEL_REGEX = re.compile(
    r"\bPage\s*(?:No\.?)?\s*[:#]?\s*(\d{1,4})(?:\s*(?:of|/)\s*(\d{1,4}))?\b", re.IGNORECASE
)

_PERIOD_DATE = r"(\d{1,2}[\/\-\.\s](?:\d{1,2}|Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[\/\-\.\s]\d{2,4})"
PERIOD_START_REGEX = re.compile(
    r"\b(?:From\s*Date|Statement\s*From|Start\s*Date|Statement\s*Period|Period\s*From|Period|From)\s*[:\-]?\s*"
    r"(?:From\s*)?" + _PERIOD_DATE,
    re.IGNORECASE,
)

# How far (in points) an amount may sit from the heading of its column
COLUMN_REACH = 45.0

# This many days without a row, at the edge of a statement or between two pages, count as a hole in it
GAP_DAYS = 45


@dataclass
class LedgerLine:
    """One row of the table, with everything the checks need to know about it."""
    page_num: int
    words: list[Any]
    text: str
    # (value, box, text as printed), from left to right
    amounts: list[tuple[Decimal, tuple[float, float, float, float], str]]
    kind: str  # "OPENING" | "BROUGHT_FORWARD" | "CARRIED_FORWARD" | "TRANSACTION"
    date_str: str = ""
    # Column of the amount when the row has one amount and a balance: "debit", "credit" or None (not clear)
    side: Optional[str] = None


def new_column_geometry() -> dict[str, Any]:
    """Column positions before any table heading was read."""
    return {
        "financial_x_min": 250.0,
        "cheque_col_bounds": None,
        "debit_col_bounds": None,
        "credit_col_bounds": None,
        "balance_col_bounds": None,
        "date_col_max_x": 160.0,
        # Exact boxes (x0, x1) of the headings
        "headings": {},
    }


def read_table_heading(sorted_lines: list[tuple[float, list[Any]]], geometry: dict[str, Any]) -> Optional[float]:
    """Find the table heading on a page, store its column positions and return its y position."""
    for line_y, l_words in sorted_lines:
        line_txt = " ".join([w[4] for w in l_words]).lower()
        if "date" in line_txt and any(
            k in line_txt
            for k in ["description", "particulars", "narration", "balance", "credit", "debit", "withdrawal", "deposit"]
        ):
            headings: dict[str, tuple[float, float]] = {}
            for w in l_words:
                w_low = w[4].lower()
                if any(h in w_low for h in ["credit", "deposit"]) or w_low.strip(".") == "cr":
                    geometry["credit_col_bounds"] = (w[0] - 15, w[2] + 25)
                    geometry["financial_x_min"] = min(geometry["financial_x_min"], w[0] - 15)
                    headings["credit"] = (w[0], w[2])
                elif any(h in w_low for h in ["debit", "withdrawal"]) or w_low.strip(".") == "dr":
                    geometry["debit_col_bounds"] = (w[0] - 15, w[2] + 25)
                    geometry["financial_x_min"] = min(geometry["financial_x_min"], w[0] - 15)
                    headings["debit"] = (w[0], w[2])
                elif "balance" in w_low:
                    geometry["balance_col_bounds"] = (w[0] - 20, w[2] + 120)
                    headings["balance"] = (w[0], w[2])
                elif any(h in w_low for h in ["cheque", "chq", "instrument", "ref"]):
                    geometry["cheque_col_bounds"] = (w[0] - 15, w[2] + 25)
                    headings["cheque"] = (w[0], w[2])
                elif any(h in w_low for h in ["description", "particulars", "narration"]):
                    geometry["date_col_max_x"] = max(geometry["date_col_max_x"], w[0] - 10)
            geometry["headings"] = headings
            return line_y
    return None


def column_of(box: tuple[float, float, float, float], geometry: dict[str, Any]) -> Optional[str]:
    """Column an amount belongs to: the heading whose left edge, right edge or middle is nearest."""
    best, best_dist = None, COLUMN_REACH
    for name, (hx0, hx1) in geometry["headings"].items():
        dist = min(abs(box[0] - hx0), abs(box[2] - hx1), abs((box[0] + box[2]) / 2 - (hx0 + hx1) / 2))
        if dist < best_dist:
            best, best_dist = name, dist
    return best


def _read_amounts(line_words: list[Any], geometry: dict[str, Any]) -> list[tuple[Decimal, tuple, str]]:
    """Amounts of a line, without the date, description and cheque columns."""
    amounts = []
    for w in merge_line_words(line_words):
        if w[0] < geometry["financial_x_min"]:
            continue
        if geometry["cheque_col_bounds"]:
            chq_x0, chq_x1 = geometry["cheque_col_bounds"]
            if chq_x0 <= w[0] <= chq_x1:
                continue
        # Skip isolated date tokens (day <= 31 or year 1990-2035 without decimal)
        w_str = w[4].strip()
        if "." not in w_str and w_str.isdigit():
            int_val = int(w_str)
            if int_val <= 31 or (1990 <= int_val <= 2035):
                continue
        amt = parse_pakistani_amount(w_str)
        if amt is not None:
            amounts.append((amt, (w[0], w[1], w[2], w[3]), w_str))

    # Numbers that stand in no money column belong to the description
    placed = [a for a in amounts if column_of(a[1], geometry) in ("debit", "credit", "balance")]
    return placed if _in_columns(placed, geometry) else amounts


def _primary_date(line_words: list[Any], line_text: str, geometry: dict[str, Any]) -> str:
    """The date in the date column, or "" (a date inside the description does not count)."""
    date_match = DATE_REGEX.search(line_text)
    if not date_match:
        return ""
    date_str = date_match.group(1)
    for w in line_words:
        if (date_str in w[4] or w[4] in date_str) and w[0] <= geometry["date_col_max_x"] + 20:
            return date_str
    return ""


def _in_columns(amounts: list[tuple], geometry: dict[str, Any]) -> bool:
    """True when the amounts are one transaction by position: one balance, after a debit, a credit or both."""
    columns = [column_of(a[1], geometry) for a in amounts]
    return (
        len(columns) >= 2
        and columns[-1] == "balance"
        and set(columns[:-1]) <= {"debit", "credit"}
        and len(set(columns)) == len(columns)
    )


def _side(amounts: list[tuple], geometry: dict[str, Any]) -> Optional[str]:
    if len(amounts) != 2:
        return None
    column = column_of(amounts[0][1], geometry)
    return column if column in ("debit", "credit") else None


def read_page_rows(
    page_num: int,
    sorted_lines: list[tuple[float, list[Any]]],
    geometry: dict[str, Any],
    last_date: str = "",
) -> list[LedgerLine]:
    """
    Read the ledger rows of one page, top to bottom.
    last_date is the date of the last row on the page before, for banks that print a date once per day.
    """
    rows: list[LedgerLine] = []
    heading_y = read_table_heading(sorted_lines, geometry)
    # A row that starts with a date, whose amounts have not been seen yet
    waiting: Optional[LedgerLine] = None
    # The last line without a date and without amounts: the description of the amounts one line below
    description: Optional[list[Any]] = None

    for line_y, words in sorted_lines:
        if heading_y is not None and line_y <= heading_y:
            continue

        line_words = sorted(words, key=lambda w: w[0])
        line_text = " ".join([w[4] for w in line_words])
        if HEADER_LINE_REGEX.search(line_text) or SUMMARY_LINE_REGEX.search(line_text):
            continue

        amounts = _read_amounts(line_words, geometry)

        kind = "TRANSACTION"
        if amounts and OPENING_ROW_REGEX.search(line_text):
            kind = "OPENING"
        elif amounts and page_num > 1 and BROUGHT_FORWARD_REGEX.search(line_text):
            kind = "BROUGHT_FORWARD"
        elif amounts and CARRIED_FORWARD_REGEX.search(line_text):
            kind = "CARRIED_FORWARD"
        if kind != "TRANSACTION":
            rows.append(LedgerLine(page_num, line_words, line_text, amounts, kind))
            waiting = None
            continue

        date_str = _primary_date(line_words, line_text, geometry)
        if date_str:
            last_date, description = date_str, None
            row = LedgerLine(page_num, line_words, line_text, amounts, kind, date_str, _side(amounts, geometry))
            rows.append(row)
            waiting = row if len(amounts) < 2 else None
            continue

        if TOTAL_LINE_REGEX.search(line_text):
            continue
        if not amounts:
            description = line_words
            continue

        # The amounts of the row above, printed one line lower
        if waiting is not None:
            joined = sorted([*waiting.amounts, *amounts], key=lambda a: a[1][0])
            if _in_columns(joined, geometry):
                waiting.words = [*waiting.words, *line_words]
                waiting.text = f"{waiting.text} {line_text}"
                waiting.amounts = joined
                waiting.side = _side(joined, geometry)
                waiting = None
                continue

        # Another transaction of the same day, printed without repeating the date
        if last_date and _in_columns(amounts, geometry):
            if description and not re.search(r"[A-Za-z]{3}", line_text):
                line_words = [*description, *line_words]
                line_text = " ".join([w[4] for w in line_words])
            description = None
            rows.append(
                LedgerLine(page_num, line_words, line_text, amounts, kind, last_date, _side(amounts, geometry))
            )

    return rows


def _follows(earlier: LedgerLine, later: LedgerLine) -> bool:
    """True when the balance of `later` is the balance of `earlier` plus or minus the amount of `later`."""
    step = abs(later.amounts[-1][0] - earlier.amounts[-1][0])
    return any(abs(step - abs(a[0])) <= Decimal("0.01") for a in later.amounts[:-1])


def is_newest_first(rows: list[LedgerLine]) -> bool:
    """True when the statement lists the newest transaction at the top."""
    txns = [r for r in rows if r.kind == "TRANSACTION" and len(r.amounts) >= 2]
    dates = [d for d in (parse_transaction_date(r.date_str) for r in txns) if d is not None]
    later = sum(1 for a, b in zip(dates, dates[1:]) if b > a)
    earlier = sum(1 for a, b in zip(dates, dates[1:]) if b < a)
    if later != earlier:
        return earlier > later
    # Every row has the same date: the balances tell the direction
    down = sum(1 for a, b in zip(txns, txns[1:]) if _follows(a, b))
    up = sum(1 for a, b in zip(txns, txns[1:]) if _follows(b, a))
    return up > down


def oldest_first(rows: list[LedgerLine]) -> list[LedgerLine]:
    """
    Put the rows of a newest-first statement in the order in which they happened.
    Carried and brought forward lines are left out: they only make sense from top to bottom.
    """
    opening = [r for r in rows if r.kind == "OPENING"]
    return [*opening, *(r for r in reversed(rows) if r.kind == "TRANSACTION")]


def read_page_label(text: str) -> Optional[tuple[int, Optional[int]]]:
    """The printed page number and page count, for example (2, 6) for "Page 2 of 6"."""
    matches = PAGE_LABEL_REGEX.findall(text or "")
    if not matches:
        return None
    # With a count it is surely a page number; else take the last one (page numbers mostly stand at the bottom)
    number, total = next((m for m in matches if m[1]), matches[-1])
    return int(number), int(total) if total else None


@dataclass
class StatementCoverage:
    """
    Which part of the full statement was uploaded. People often hand in three or six months of a longer
    statement. The balances cannot match across the missing part, and that is not tampering.
    The printed page numbers decide. The dates are only used on statements without page numbers: when every
    page is there, a long time without transactions is no excuse for a balance that does not match.
    """
    page_labels: dict[int, tuple[int, Optional[int]]] = field(default_factory=dict)
    page_dates: dict[int, tuple[date, date]] = field(default_factory=dict)
    period_start: Optional[date] = None
    period_end: Optional[date] = None

    @classmethod
    def read(
        cls,
        page_texts: list[str],
        rows: list[LedgerLine],
        period_start: Optional[date] = None,
        period_end: Optional[date] = None,
    ) -> "StatementCoverage":
        labels = {i + 1: label for i, text in enumerate(page_texts) if (label := read_page_label(text))}
        dates: dict[int, tuple[date, date]] = {}
        for row in rows:
            day = parse_transaction_date(row.date_str) if row.kind == "TRANSACTION" else None
            if day is not None:
                low, high = dates.get(row.page_num, (day, day))
                dates[row.page_num] = (min(low, day), max(high, day))
        return cls(labels, dates, period_start, period_end)

    def missing_before(self) -> Optional[str]:
        """Why the first transactions of the statement are not in this file, or None."""
        if self.page_labels:
            page = min(self.page_labels)
            printed, _ = self.page_labels[page]
            return f"The first page in the file is printed as page {printed}." if printed > page else None
        if self.period_start and self.page_dates:
            first_day = min(low for low, _ in self.page_dates.values())
            if (first_day - self.period_start).days > GAP_DAYS:
                return (
                    f"The statement starts on {self.period_start:%d-%b-%Y}, "
                    f"but its first transaction is on {first_day:%d-%b-%Y}."
                )
        return None

    def missing_after(self, page_count: int) -> Optional[str]:
        """Why the last transactions of the statement are not in this file, or None."""
        if self.page_labels:
            page = max(self.page_labels)
            printed, total = self.page_labels[page]
            if total:
                missing = printed + (page_count - page) < total
                return f"The last page in the file is printed as page {printed} of {total}." if missing else None
        if self.period_end and self.page_dates:
            last_day = max(high for _, high in self.page_dates.values())
            if (self.period_end - last_day).days > GAP_DAYS:
                return (
                    f"The statement runs to {self.period_end:%d-%b-%Y}, "
                    f"but its last transaction is on {last_day:%d-%b-%Y}."
                )
        return None

    def missing_between(self, page_a: int, page_b: int) -> Optional[str]:
        """Why pages are missing between two pages of this file, or None."""
        first, second = sorted((page_a, page_b))
        label_a, label_b = self.page_labels.get(first), self.page_labels.get(second)
        if label_a and label_b:
            if label_b[0] - label_a[0] > second - first:
                return f"Page {first} of the file is printed as page {label_a[0]}, but page {second} as page {label_b[0]}."
            return None
        dates_a, dates_b = self.page_dates.get(first), self.page_dates.get(second)
        if dates_a and dates_b:
            earlier, later = sorted((dates_a, dates_b))
            if (later[0] - earlier[1]).days > GAP_DAYS:
                return (
                    f"There are no transactions between {earlier[1]:%d-%b-%Y} (page {first if earlier is dates_a else second}) "
                    f"and {later[0]:%d-%b-%Y}."
                )
        return None
