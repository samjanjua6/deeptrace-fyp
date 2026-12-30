"""
Cross-Page Financial Ledger State Machine.

Maintains running balances seamlessly across multi-page bank statements.
Enforces the fundamental invariants:
  1. Opening / Brought Forward balance on Page N strictly equals Terminal / Carried Forward balance on Page N-1 (tol <= 0.01 PKR).
  2. Carried Forward balance on Page N-1 strictly equals the running balance after the final transaction on Page N-1.
  3. Continuous carryforward across page boundaries without explicit Brought Forward lines (seamless carryforward).
  4. Final ledger balance strictly equals stated closing balance in header.
  5. Macro summary balance identity: Stated Opening + Total Credits - Total Debits == Stated Closing.

Where pages of the statement are missing from the file, a difference is reported as an incomplete statement
instead of a manipulated balance.
"""
from dataclasses import dataclass, field
from decimal import Decimal
import logging
from typing import Any, Optional

logger = logging.getLogger(__name__)


@dataclass
class PageLedgerRecord:
    page_num: int
    opening_balance: Optional[Decimal] = None
    opening_type: str = "NONE"  # "EXPLICIT_PAGE_OPENING", "EXPLICIT_BROUGHT_FORWARD", "SEAMLESS_CARRYFORWARD", "IMPLIED_ORIGIN"
    closing_balance: Optional[Decimal] = None
    closing_type: str = "NONE"  # "EXPLICIT_CARRIED_FORWARD", "TERMINAL_TRANSACTION"
    tx_count: int = 0
    total_credits: Decimal = Decimal("0.00")
    total_debits: Decimal = Decimal("0.00")
    has_discontinuity: bool = False
    discontinuity_amount: Optional[Decimal] = None

def analyze_magnitude_pattern(expected: Decimal, detected: Decimal) -> tuple[str | None, float | None]:
    """
    Analyze discrepancy between expected (trusted ledger) and detected (document header claim)
    using digit-string comparison.
    Returns (pattern, multiplier) or (None, None).
    """
    if detected <= expected or expected <= Decimal("0"):
        return None, None

    def to_digit_str(val: Decimal) -> str:
        s = f"{val:.2f}"
        if s.endswith(".00"):
            s = s[:-3]
        elif "." in s:
            s = s.replace(".", "")
        return s.replace(",", "").replace("-", "").strip()

    exp_digits = to_digit_str(expected)
    det_digits = to_digit_str(detected)

    if not exp_digits or not det_digits:
        return None, None

    try:
        ratio = float(detected / expected)
    except Exception:
        ratio = None

    # 1. Check if det_digits starts with exp_digits
    if det_digits.startswith(exp_digits) and len(det_digits) > len(exp_digits):
        remainder = det_digits[len(exp_digits):]
        if set(remainder) == {"0"}:
            return "magnitude_power_of_ten", ratio
        else:
            return "digits_appended", ratio

    # 2. Check if exp_digits is substring within det_digits
    if exp_digits in det_digits and len(det_digits) > len(exp_digits):
        return "digits_inserted", ratio

    return None, None


# Points that put a statement with missing pages in the "needs a closer look" band (21-40) by itself
INCOMPLETE_RISK_POINTS = 75


def incomplete_statement_finding(
    reason: str, description: str, expected: Decimal, actual: Decimal, page_num: int, details: dict[str, Any]
) -> dict[str, Any]:
    """A balance that cannot be followed, because part of the statement is not in the file."""
    return {
        "category": "MATHEMATICAL_MISMATCH",
        "severity": "MEDIUM",
        "rule_id": "RULE_PK_STATEMENT_INCOMPLETE",
        "risk_points": INCOMPLETE_RISK_POINTS,
        "title": "Part of the Statement Is Missing",
        "description": f"{reason} {description} Ask for the complete statement to check this part.",
        "expected_value": f"PKR {expected:,.2f}",
        "actual_value": f"PKR {actual:,.2f}",
        "discrepancy": f"PKR {actual - expected:+,.2f}",
        "technical_details": {**details, "reason": reason, "page_number": page_num},
        "label": "Missing Part",
        "color": "#f59e0b",
        "page_number": page_num,
    }


def _origin_candidates(
    balance: Decimal, amounts: list[tuple[Decimal, Any, str]], side: Optional[str]
) -> list[tuple[Decimal, Optional[Decimal], Optional[Decimal]]]:
    """
    Every balance the account can have had before its first transaction, the likeliest first.
    Each one comes as (balance before, debit, credit).
    """
    if len(amounts) == 2:
        amount = amounts[0][0]
        debit = (balance + abs(amount), abs(amount), None)
        credit = (balance - abs(amount), None, abs(amount))
        if amount < 0:
            return [debit]
        return [debit, credit] if side == "debit" else [credit, debit]
    if len(amounts) >= 3:
        first, second = abs(amounts[-3][0]), abs(amounts[-2][0])
        candidates = [(balance - second + first, first, second)]
        if "." not in amounts[-3][2]:
            # The first number can be a cheque number
            candidates += [(balance - second, None, second), (balance + second, second, None)]
        return candidates
    return [(balance, None, None)]


class CrossPageLedgerStateMachine:
    """
    Deterministic state machine for multi-page bank statement ledger reconciliation.
    """

    def __init__(
        self,
        stated_opening: Optional[Decimal] = None,
        stated_closing: Optional[Decimal] = None,
        stated_credits: Optional[Decimal] = None,
        stated_debits: Optional[Decimal] = None,
        tolerance: Decimal = Decimal("0.01"),
    ):
        self.stated_opening = stated_opening
        self.stated_closing = stated_closing
        self.stated_credits = stated_credits
        self.stated_debits = stated_debits
        self.tolerance = tolerance

        self.current_page: Optional[int] = None
        self.running_balance: Optional[Decimal] = stated_opening
        self.last_page_closing_balance: Optional[Decimal] = None
        # The page that was read before this one (the page after it, when the newest transaction is on top)
        self.last_page_num: Optional[int] = None

        self.first_transaction_processed: bool = False
        self.page_first_row_processed: bool = False
        self.implied_opening: Optional[Decimal] = None

        self.pages: dict[int, PageLedgerRecord] = {}
        self.all_ledger_rows: list[dict[str, Any]] = []
        self.discontinuities: list[dict[str, Any]] = []

    def start_page(self, page_num: int) -> None:
        """Initialize tracking for a new page in the document."""
        self.current_page = page_num
        self.page_first_row_processed = False
        if page_num not in self.pages:
            self.pages[page_num] = PageLedgerRecord(page_num=page_num)

    def process_opening_row(
        self,
        page_num: int,
        amount: Decimal,
        raw_line: str = "",
        bbox: Any = None,
        missing_reason: Optional[str] = None,
    ) -> Optional[dict[str, Any]]:
        """
        Handle an explicit 'Opening Balance' row.
        - On Page 1 (or before first transaction): sets ledger origin and checks vs stated opening in header.
        - On Page N > 1: treated as an explicit Brought Forward row and verified against Page N-1 closing balance.
        """
        finding = None

        if not self.first_transaction_processed:
            # Document-level initial opening row (Page 1)
            self.running_balance = amount
            self.first_transaction_processed = True
            self.implied_opening = amount

            if page_num in self.pages:
                self.pages[page_num].opening_balance = amount
                self.pages[page_num].opening_type = "EXPLICIT_PAGE_OPENING"

            if self.stated_opening is not None and abs(amount - self.stated_opening) > self.tolerance:
                expected_opening = amount
                detected_opening = self.stated_opening
                discrepancy = detected_opening - expected_opening
                pattern, multiplier = analyze_magnitude_pattern(expected=expected_opening, detected=detected_opening)
                if pattern == "magnitude_power_of_ten":
                    title = f"Opening Balance Magnitude Inflation ({multiplier:g}×) (+{discrepancy:,.2f} PKR)"
                elif pattern == "digits_appended":
                    title = f"Opening Balance Digits Appended (+{discrepancy:,.2f} PKR)"
                elif pattern == "digits_inserted":
                    title = f"Opening Balance Digits Inserted (+{discrepancy:,.2f} PKR)"
                elif discrepancy > 0:
                    title = f"Opening Balance Tampering Detected (+{discrepancy:,.2f} PKR Discrepancy)"
                else:
                    title = f"Opening Balance Mismatch ({discrepancy:+,.2f} PKR)"

                finding = {
                    "category": "MATHEMATICAL_MISMATCH",
                    "severity": "CRITICAL" if abs(discrepancy) > Decimal("1000") else "HIGH",
                    "rule_id": "RULE_PK_OPENING_BALANCE_MISMATCH",
                    "risk_points": 50 if abs(discrepancy) > Decimal("1000") else 30,
                    "title": title,
                    "description": (
                        f"Document header claims Opening Balance of PKR {detected_opening:,.2f}, "
                        f"but transaction ledger establishes true origin as PKR {expected_opening:,.2f}. "
                        f"Discrepancy: PKR {discrepancy:+,.2f}. This indicates ledger origin manipulation."
                    ),
                    "expected_value": f"PKR {expected_opening:,.2f}",
                    "actual_value": f"PKR {detected_opening:,.2f}",
                    "discrepancy": f"PKR {discrepancy:+,.2f}",
                    "pattern": pattern,
                    "multiplier": multiplier,
                    "rule_version": 2,
                    "technical_details": {
                        "stated_opening": str(detected_opening),
                        "ledger_origin": str(expected_opening),
                        "table_opening": str(expected_opening),
                        "discrepancy": str(discrepancy),
                        "page_number": page_num,
                        "pattern": pattern,
                        "multiplier": multiplier,
                        "rule_version": 2,
                    },
                    "label": "Ledger Opening Row",
                    "color": "#f59e0b",
                    "page_number": page_num,
                }
                # An opening balance that is just a longer number is an edit, whatever else is missing
                if missing_reason and pattern is None:
                    finding = incomplete_statement_finding(
                        missing_reason,
                        f"The printed opening balance is PKR {detected_opening:,.2f}, "
                        f"but the table starts from PKR {expected_opening:,.2f}.",
                        expected_opening, detected_opening, page_num, finding["technical_details"],
                    )

            self.all_ledger_rows.append({
                "date": raw_line[:11].strip() if raw_line else "—",
                "particulars": "Opening Balance",
                "debit": None,
                "credit": None,
                "expectedBalance": float(amount),
                "recordedBalance": float(self.stated_opening if self.stated_opening is not None else amount),
                "discrepancy": float(discrepancy if finding is not None else 0.0),
                "isTampered": finding is not None and finding["severity"] != "MEDIUM",
                "afterGap": finding is not None and finding["severity"] == "MEDIUM",
                "pageNumber": page_num,
                "rowType": "OPENING",
            })
            return finding

        else:
            # Secondary Opening row on Page N > 1 -> Treated as Brought Forward from Page N-1
            return self.process_brought_forward(page_num, amount, raw_line=raw_line, bbox=bbox, row_label="Opening Balance", missing_reason=missing_reason)

    def process_brought_forward(
        self,
        page_num: int,
        amount: Decimal,
        raw_line: str = "",
        bbox: Any = None,
        row_label: str = "Balance Brought Forward",
        missing_reason: Optional[str] = None,
    ) -> Optional[dict[str, Any]]:
        """
        Handle a Brought Forward row at the top of Page N (N > 1).
        Enforces: BF_N == Closing_{N-1} (+- tolerance).
        missing_reason says why pages before this one are missing from the file, if they are.
        """
        finding = None
        expected = self.last_page_closing_balance
        # This row carries the balance over, so the next one is an ordinary row
        self.page_first_row_processed = True

        if expected is not None and abs(amount - expected) > self.tolerance:
            discrepancy = amount - expected
            if page_num in self.pages:
                self.pages[page_num].has_discontinuity = True
                self.pages[page_num].discontinuity_amount = discrepancy

            finding = {
                "category": "MATHEMATICAL_MISMATCH",
                "severity": "CRITICAL",
                "rule_id": "RULE_PK_PAGE_BALANCE_DISCONTINUITY",
                "risk_points": 50,
                "title": f"Multi-Page Balance Discontinuity on Page {page_num}",
                "description": (
                    f"Page {page_num - 1} concluded with a balance of PKR {expected:,.2f}, "
                    f"but Page {page_num} states Brought Forward balance of PKR {amount:,.2f}. "
                    f"Discrepancy across page boundary: PKR {discrepancy:+,.2f}. This indicates inter-page balance manipulation."
                ),
                "expected_value": f"PKR {expected:,.2f}",
                "actual_value": f"PKR {amount:,.2f}",
                "discrepancy": f"PKR {discrepancy:+,.2f}",
                "technical_details": {
                    "previous_page_closing": str(expected),
                    "brought_forward_balance": str(amount),
                    "discrepancy": str(discrepancy),
                    "page_number": page_num,
                    "row_label": row_label,
                },
                "label": "Page Discontinuity",
                "color": "#dc2626",
                "page_number": page_num,
            }
            if missing_reason:
                finding = incomplete_statement_finding(
                    missing_reason,
                    f"The balance goes from PKR {expected:,.2f} to PKR {amount:,.2f} there.",
                    expected, amount, page_num, finding["technical_details"],
                )
            self.discontinuities.append(finding)

        self.running_balance = amount
        if page_num in self.pages:
            self.pages[page_num].opening_balance = amount
            self.pages[page_num].opening_type = "EXPLICIT_BROUGHT_FORWARD"

        self.all_ledger_rows.append({
            "date": raw_line[:11].strip() if raw_line else "—",
            "particulars": row_label,
            "debit": None,
            "credit": None,
            "expectedBalance": float(expected if expected is not None else amount),
            "recordedBalance": float(amount),
            "discrepancy": float(amount - (expected or amount)),
            "isTampered": finding is not None and not missing_reason,
            "afterGap": finding is not None and bool(missing_reason),
            "pageNumber": page_num,
            "rowType": "BROUGHT_FORWARD",
        })
        return finding

    def process_carried_forward(
        self,
        page_num: int,
        amount: Decimal,
        raw_line: str = "",
        bbox: Any = None,
    ) -> Optional[dict[str, Any]]:
        """
        Handle a Carried Forward row at the bottom of Page N.
        Enforces: CF_N == running_balance (+- tolerance).
        """
        finding = None
        expected = self.running_balance

        if expected is not None and abs(amount - expected) > self.tolerance:
            discrepancy = amount - expected
            if page_num in self.pages:
                self.pages[page_num].has_discontinuity = True
                self.pages[page_num].discontinuity_amount = discrepancy

            finding = {
                "category": "MATHEMATICAL_MISMATCH",
                "severity": "CRITICAL",
                "rule_id": "RULE_PK_PAGE_BALANCE_DISCONTINUITY",
                "risk_points": 50,
                "title": f"Page Carried Forward Balance Mismatch on Page {page_num}",
                "description": (
                    f"Page {page_num} transactions left a calculated running balance of PKR {expected:,.2f}, "
                    f"but the Carried Forward total specifies PKR {amount:,.2f}. "
                    f"Discrepancy: PKR {discrepancy:+,.2f}."
                ),
                "expected_value": f"PKR {expected:,.2f}",
                "actual_value": f"PKR {amount:,.2f}",
                "discrepancy": f"PKR {discrepancy:+,.2f}",
                "technical_details": {
                    "running_balance": str(expected),
                    "carried_forward": str(amount),
                    "discrepancy": str(discrepancy),
                    "page_number": page_num,
                },
                "label": "Carryover Mismatch",
                "color": "#dc2626",
                "page_number": page_num,
            }
            self.discontinuities.append(finding)

        self.running_balance = amount
        if page_num in self.pages:
            self.pages[page_num].closing_balance = amount
            self.pages[page_num].closing_type = "EXPLICIT_CARRIED_FORWARD"

        self.all_ledger_rows.append({
            "date": raw_line[:11].strip() if raw_line else "—",
            "particulars": "Balance Carried Forward",
            "debit": None,
            "credit": None,
            "expectedBalance": float(expected if expected is not None else amount),
            "recordedBalance": float(amount),
            "discrepancy": float(amount - (expected or amount)),
            "isTampered": finding is not None,
            "pageNumber": page_num,
            "rowType": "CARRIED_FORWARD",
        })
        return finding

    def process_transaction(
        self,
        page_num: int,
        date_str: str,
        particulars: str,
        balance_candidate: Decimal,
        amounts: list[tuple[Decimal, Any, str]],
        raw_line: str = "",
        side: Optional[str] = None,
        missing_reason: Optional[str] = None,
    ) -> tuple[bool, Decimal, Optional[dict[str, Any]]]:
        """
        Reconcile a single transaction row.
        side is the column the amount stands in ("debit" or "credit"), when the row has one amount and it is known.
        missing_reason says why transactions before this row are missing from the file, if they are.
        Returns: (reconciled, new_balance, finding_dict_if_any)
        """
        finding = None

        # Check if this is the very first transaction in the document without an opening row
        if not self.first_transaction_processed:
            self.first_transaction_processed = True
            self.page_first_row_processed = True
            candidates = _origin_candidates(balance_candidate, amounts, side)
            # The printed opening balance shows which way the first amount went
            table_origin, debit_1, credit_1 = next(
                (
                    c for c in candidates
                    if self.stated_opening is not None and abs(c[0] - self.stated_opening) <= self.tolerance
                ),
                candidates[0],
            )
            self.implied_opening = table_origin

            if page_num in self.pages:
                self.pages[page_num].opening_balance = table_origin
                self.pages[page_num].opening_type = "IMPLIED_ORIGIN"

            if self.stated_opening is not None and abs(table_origin - self.stated_opening) > self.tolerance:
                expected_opening = table_origin
                detected_opening = self.stated_opening
                discrepancy = detected_opening - expected_opening
                pattern, multiplier = analyze_magnitude_pattern(expected=expected_opening, detected=detected_opening)
                if pattern == "magnitude_power_of_ten":
                    title = f"Opening Balance Magnitude Inflation ({multiplier:g}×) (+{discrepancy:,.2f} PKR)"
                elif pattern == "digits_appended":
                    title = f"Opening Balance Digits Appended (+{discrepancy:,.2f} PKR)"
                elif pattern == "digits_inserted":
                    title = f"Opening Balance Digits Inserted (+{discrepancy:,.2f} PKR)"
                elif discrepancy > 0:
                    title = f"Opening Balance Tampering Detected (+{discrepancy:,.2f} PKR Discrepancy)"
                else:
                    title = f"Opening Balance Mismatch ({discrepancy:+,.2f} PKR)"

                finding = {
                    "category": "MATHEMATICAL_MISMATCH",
                    "severity": "CRITICAL" if abs(discrepancy) > Decimal("1000") else "HIGH",
                    "rule_id": "RULE_PK_OPENING_BALANCE_MISMATCH",
                    "risk_points": 50 if abs(discrepancy) > Decimal("1000") else 30,
                    "title": title,
                    "description": (
                        f"Document header claims Opening Balance of PKR {detected_opening:,.2f}, "
                        f"but back-calculated ledger origin from first transaction is PKR {expected_opening:,.2f}. "
                        f"Discrepancy: PKR {discrepancy:+,.2f}. This indicates ledger origin manipulation."
                    ),
                    "expected_value": f"PKR {expected_opening:,.2f}",
                    "actual_value": f"PKR {detected_opening:,.2f}",
                    "discrepancy": f"PKR {discrepancy:+,.2f}",
                    "pattern": pattern,
                    "multiplier": multiplier,
                    "rule_version": 2,
                    "technical_details": {
                        "stated_opening": str(detected_opening),
                        "table_origin": str(expected_opening),
                        "ledger_origin": str(expected_opening),
                        "discrepancy": str(discrepancy),
                        "page_number": page_num,
                        "pattern": pattern,
                        "multiplier": multiplier,
                        "rule_version": 2,
                    },
                    "label": "Ledger Origin Row",
                    "color": "#f59e0b",
                    "page_number": page_num,
                }
                # An opening balance that is just a longer number is an edit, whatever else is missing
                if missing_reason and pattern is None:
                    finding = incomplete_statement_finding(
                        missing_reason,
                        f"The printed opening balance is PKR {detected_opening:,.2f}, "
                        f"but the first transaction in the file starts from PKR {expected_opening:,.2f}.",
                        expected_opening, detected_opening, page_num, finding["technical_details"],
                    )

            self.all_ledger_rows.append({
                "date": date_str or (raw_line[:11].strip() if raw_line else "—"),
                "particulars": particulars or "Initial Transaction",
                "debit": float(debit_1) if debit_1 else None,
                "credit": float(credit_1) if credit_1 else None,
                "expectedBalance": float(balance_candidate),
                "recordedBalance": float(balance_candidate),
                "discrepancy": 0.0,
                "isTampered": False,
                "pageNumber": page_num,
                "rowType": "TRANSACTION",
            })
            self.running_balance = balance_candidate
            if page_num in self.pages:
                self.pages[page_num].tx_count += 1
                if credit_1:
                    self.pages[page_num].total_credits += credit_1
                if debit_1:
                    self.pages[page_num].total_debits += debit_1
            return True, balance_candidate, finding

        # Check for seamless carryforward across page boundary (Page N > 1 first row without explicit B/F line)
        is_page_boundary = (
            self.last_page_num not in (None, page_num)
            and not self.page_first_row_processed
            and self.last_page_closing_balance is not None
        )
        self.page_first_row_processed = True

        if is_page_boundary and page_num in self.pages and self.pages[page_num].opening_balance is None:
            self.pages[page_num].opening_balance = self.last_page_closing_balance
            self.pages[page_num].opening_type = "SEAMLESS_CARRYFORWARD"

        prev = self.running_balance
        if prev is None:
            # Fallback if no prior balance known
            self.running_balance = balance_candidate
            return True, balance_candidate, None

        reconciled = False
        expected_balance = None
        discrepancy = Decimal("0.00")
        rule_id = "RULE_PK_PAGE_BALANCE_DISCONTINUITY" if is_page_boundary else "RULE_PK_LEDGER_RECONCILIATION_FAIL"
        title = (
            f"Multi-Page Balance Discontinuity on Page {page_num}"
            if is_page_boundary
            else "Ledger Running Balance Mathematical Inconsistency"
        )
        boundary_note = (
            f" Across page boundary from Page {self.last_page_num} (ended at PKR {self.last_page_closing_balance:,.2f}), "
            if is_page_boundary
            else ""
        )

        row_debit = None
        row_credit = None

        if len(amounts) == 2:
            tx_amount = amounts[0][0]
            abs_tx = abs(tx_amount)
            exp_credit = prev + abs_tx
            exp_debit = prev - abs_tx

            if abs(balance_candidate - exp_credit) <= self.tolerance:
                reconciled = True
                self.running_balance = balance_candidate
                row_credit = abs_tx
            elif abs(balance_candidate - exp_debit) <= self.tolerance:
                reconciled = True
                self.running_balance = balance_candidate
                row_debit = abs_tx
            else:
                is_debit = tx_amount < 0 or side == "debit"
                if side is None and tx_amount >= 0:
                    expected_balance = exp_credit if balance_candidate > prev else exp_debit
                else:
                    expected_balance = exp_debit if is_debit else exp_credit
                discrepancy = balance_candidate - expected_balance
                if is_debit:
                    row_debit = abs_tx
                else:
                    row_credit = abs_tx
                desc_msg = (
                    f"Transaction row on Page {page_num} ('{raw_line[:80]}...') contains an impossible "
                    f"running balance.{boundary_note} Previous balance was PKR {prev:,.2f}. Transaction amount "
                    f"is PKR {tx_amount:,.2f}. Expected resulting balance: PKR {exp_credit:,.2f} (credit) "
                    f"or PKR {exp_debit:,.2f} (debit), but statement reports PKR {balance_candidate:,.2f}. "
                    f"Discrepancy: PKR {discrepancy:+,.2f}."
                )

        elif len(amounts) >= 3:
            n1 = amounts[-3][0]
            n1_str = amounts[-3][2]
            n2 = amounts[-2][0]

            # Hyp A: Standard 3-col [Debit, Credit, Balance]
            exp_3col = prev + n2 - n1
            # Hyp B: n1 is Cheque/Ref, n2 is Credit
            exp_chq_credit = prev + abs(n2)
            # Hyp C: n1 is Cheque/Ref, n2 is Debit
            exp_chq_debit = prev - abs(n2)

            if abs(balance_candidate - exp_3col) <= self.tolerance:
                reconciled = True
                self.running_balance = balance_candidate
                row_debit = abs(n1)
                row_credit = abs(n2)
            elif ("." not in n1_str) and abs(balance_candidate - exp_chq_credit) <= self.tolerance:
                reconciled = True
                self.running_balance = balance_candidate
                row_credit = abs(n2)
            elif ("." not in n1_str) and abs(balance_candidate - exp_chq_debit) <= self.tolerance:
                reconciled = True
                self.running_balance = balance_candidate
                row_debit = abs(n2)
            else:
                row_debit = abs(n1)
                row_credit = abs(n2)
                if ("." not in n1_str) and n1 > 1000:
                    expected_balance = exp_chq_credit if balance_candidate > prev else exp_chq_debit
                    discrepancy = balance_candidate - expected_balance
                    desc_msg = (
                        f"Transaction row on Page {page_num} ('{raw_line[:80]}...') fails arithmetic reconciliation:{boundary_note} "
                        f"Previous (PKR {prev:,.2f}) ± Tx (PKR {n2:,.2f}) [Cheque No: {n1_str}] "
                        f"= Expected PKR {expected_balance:,.2f}, but statement reports PKR {balance_candidate:,.2f}. "
                        f"Discrepancy: PKR {discrepancy:+,.2f}."
                    )
                else:
                    expected_balance = exp_3col
                    discrepancy = balance_candidate - exp_3col
                    desc_msg = (
                        f"Transaction row on Page {page_num} fails arithmetic reconciliation:{boundary_note} "
                        f"Previous (PKR {prev:,.2f}) + Credit (PKR {n2:,.2f}) "
                        f"- Debit (PKR {n1:,.2f}) = Expected PKR {exp_3col:,.2f}, "
                        f"but statement reports PKR {balance_candidate:,.2f}. Discrepancy: PKR {discrepancy:+,.2f}."
                    )

        after_gap = is_page_boundary and bool(missing_reason) and not reconciled
        if not reconciled and expected_balance is not None:
            finding = {
                "category": "MATHEMATICAL_MISMATCH",
                "severity": "CRITICAL",
                "rule_id": rule_id,
                "risk_points": 50,
                "title": title,
                "description": desc_msg,
                "expected_value": f"PKR {expected_balance:,.2f}",
                "actual_value": f"PKR {balance_candidate:,.2f}",
                "discrepancy": f"PKR {discrepancy:+,.2f}",
                "technical_details": {
                    "line_text": raw_line,
                    "previous_balance": str(prev),
                    "reported_balance": str(balance_candidate),
                    "expected_balance": str(expected_balance),
                    "discrepancy": str(discrepancy),
                    "is_page_boundary": is_page_boundary,
                },
                "label": "Math Mismatch",
                "color": "#dc2626",
                "page_number": page_num,
            }
            if is_page_boundary and missing_reason:
                finding = incomplete_statement_finding(
                    missing_reason,
                    f"The balance goes from PKR {prev:,.2f} to PKR {balance_candidate:,.2f} there.",
                    prev, balance_candidate, page_num, finding["technical_details"],
                )
            if is_page_boundary:
                if page_num in self.pages:
                    self.pages[page_num].has_discontinuity = True
                    self.pages[page_num].discontinuity_amount = discrepancy
                self.discontinuities.append(finding)

        self.all_ledger_rows.append({
            "date": date_str or (raw_line[:11].strip() if raw_line else "—"),
            "particulars": particulars or (raw_line[11:65].strip() if len(raw_line) > 11 else raw_line),
            "debit": float(row_debit) if row_debit else None,
            "credit": float(row_credit) if row_credit else None,
            "expectedBalance": float(expected_balance or balance_candidate),
            "recordedBalance": float(balance_candidate),
            "discrepancy": float(discrepancy),
            "isTampered": not reconciled and not after_gap,
            "afterGap": after_gap,
            "pageNumber": page_num,
            "rowType": "TRANSACTION",
        })

        self.running_balance = balance_candidate
        if page_num in self.pages:
            self.pages[page_num].tx_count += 1
            if row_credit:
                self.pages[page_num].total_credits += row_credit
            if row_debit:
                self.pages[page_num].total_debits += row_debit

        return reconciled, balance_candidate, finding

    def end_page(self, page_num: int) -> None:
        """
        Record the concluding balance for Page N to carry forward into Page N+1.
        """
        if page_num in self.pages:
            if self.pages[page_num].closing_balance is None:
                self.pages[page_num].closing_balance = self.running_balance
                self.pages[page_num].closing_type = "TERMINAL_TRANSACTION"

        self.last_page_closing_balance = self.running_balance
        self.last_page_num = page_num

    def finalize(
        self,
        stated_closing: Optional[Decimal] = None,
        stated_credits: Optional[Decimal] = None,
        stated_debits: Optional[Decimal] = None,
    ) -> list[dict[str, Any]]:
        """
        Execute document-level closing balance and macro summary formula audits.
        """
        final_findings = []
        cl = stated_closing if stated_closing is not None else self.stated_closing
        cr = stated_credits if stated_credits is not None else self.stated_credits
        dr = stated_debits if stated_debits is not None else self.stated_debits
        op = self.stated_opening or self.implied_opening

        # Check 1: Header Stated Closing vs Final Ledger Terminal Balance
        if cl is not None and self.running_balance is not None:
            diff_closing = abs(cl - self.running_balance)
            if diff_closing > self.tolerance:
                discrepancy = cl - self.running_balance
                pattern, multiplier = analyze_magnitude_pattern(expected=self.running_balance, detected=cl)
                if pattern == "magnitude_power_of_ten":
                    title = f"Closing Balance Magnitude Inflation ({multiplier:g}×) (+{discrepancy:,.2f} PKR)"
                elif pattern == "digits_appended":
                    title = f"Closing Balance Digits Appended (+{discrepancy:,.2f} PKR)"
                elif pattern == "digits_inserted":
                    title = f"Closing Balance Digits Inserted (+{discrepancy:,.2f} PKR)"
                elif discrepancy > 0:
                    title = f"Closing Balance Tampering Detected (+{discrepancy:,.2f} PKR Discrepancy)"
                else:
                    title = f"Closing Balance Mismatch ({discrepancy:+,.2f} PKR)"

                final_findings.append({
                    "category": "MATHEMATICAL_MISMATCH",
                    "severity": "CRITICAL",
                    "rule_id": "RULE_PK_CLOSING_BALANCE_MISMATCH",
                    "risk_points": 50,
                    "title": title,
                    "description": (
                        f"Statement summary specifies Closing Balance of PKR {cl:,.2f}, "
                        f"but cumulative multi-page transactions yield a terminal balance of PKR {self.running_balance:,.2f}. "
                        f"Discrepancy: PKR {discrepancy:+,.2f}. This proves closing balance manipulation."
                    ),
                    "expected_value": f"PKR {self.running_balance:,.2f}",
                    "actual_value": f"PKR {cl:,.2f}",
                    "discrepancy": f"PKR {discrepancy:+,.2f}",
                    "pattern": pattern,
                    "multiplier": multiplier,
                    "rule_version": 2,
                    "technical_details": {
                        "stated_closing": str(cl),
                        "calculated_closing": str(self.running_balance),
                        "discrepancy": str(discrepancy),
                        "pattern": pattern,
                        "multiplier": multiplier,
                        "rule_version": 2,
                    },
                    "label": "Closing Balance Tampered",
                    "color": "#dc2626",
                    "page_number": max(self.pages.keys()) if self.pages else 1,
                })

        # Check 2: Macro Mathematical Identity: Opening + Credits - Debits == Closing
        if op is not None and cl is not None and cr is not None and dr is not None:
            expected_closing = op + cr - dr
            diff_macro = abs(cl - expected_closing)
            if diff_macro > self.tolerance:
                discrepancy = cl - expected_closing
                final_findings.append({
                    "category": "MATHEMATICAL_MISMATCH",
                    "severity": "CRITICAL",
                    "rule_id": "RULE_PK_STATEMENT_SUMMARY_TAMPER",
                    "risk_points": 50,
                    "title": "Statement Header Summary Arithmetic Inconsistency",
                    "description": (
                        f"Statement summary figures violate the fundamental banking identity "
                        f"(Opening Balance + Total Credits - Total Debits = Closing Balance): "
                        f"Stated Opening (PKR {op:,.2f}) + Total Credits (PKR {cr:,.2f}) "
                        f"- Total Debits (PKR {dr:,.2f}) = Expected Closing PKR {expected_closing:,.2f}, "
                        f"but statement reports Closing Balance PKR {cl:,.2f}. "
                        f"Discrepancy: PKR {discrepancy:+,.2f}. This proves forged or tampered summary figures."
                    ),
                    "expected_value": f"PKR {expected_closing:,.2f}",
                    "actual_value": f"PKR {cl:,.2f}",
                    "discrepancy": f"PKR {discrepancy:+,.2f}",
                    "technical_details": {
                        "stated_opening": str(op),
                        "stated_credits": str(cr),
                        "stated_debits": str(dr),
                        "stated_closing": str(cl),
                        "expected_closing": str(expected_closing),
                        "discrepancy": str(discrepancy),
                    },
                    "label": "Summary Arithmetic Mismatch",
                    "color": "#dc2626",
                    "page_number": 1,
                })

        return final_findings

    def get_ledger_rows(self) -> list[dict[str, Any]]:
        """Return the full multi-page ledger rows audit log."""
        return self.all_ledger_rows
