"""
Statement layouts that real banks use must read as correct, and changed statements must still be found.
Pure functions only: no database and no server.
"""
from datetime import date
from decimal import Decimal

import pymupdf
import pytest

from app.modules.bank_statements.engines.amounts import extract_financial_summary, parse_pakistani_amount
from app.modules.bank_statements.engines.bank_identity import bank_of_organization, banks_named, find_other_bank
from app.modules.bank_statements.engines.ledger_rows import (
    StatementCoverage,
    is_newest_first,
    new_column_geometry,
    oldest_first,
    read_page_label,
    read_page_rows,
)
from app.modules.bank_statements.engines.ledger_state_machine import CrossPageLedgerStateMachine
from app.modules.bank_statements.engines.table_parser import merge_line_words

ROWS = [
    ("06/07/2026", "ATM Cash Withdrawal", 5000, None),
    ("07/07/2026", "Salary", None, 120000),
    ("07/07/2026", "Cheque 004512", 20000, None),
    ("09/07/2026", "Utility Bill", 7450, None),
]


def words(y, *cells):
    """Words of one line, as PyMuPDF returns them: (x0, y0, x1, y1, text, ...)."""
    out = []
    for x, text in cells:
        for part in text.split():
            width = 5.0 * len(part)
            out.append((x, y, x + width, y + 10, part, 0, 0, 0))
            x += width + 3
    return out


def page_lines(rows, opening=100000, newest_first=False, date_once=False, two_lines=False):
    """A statement page with correct balances, as (y, words) lines."""
    balance, table = Decimal(opening), []
    for day, text, debit, credit in rows:
        balance += Decimal(credit or 0) - Decimal(debit or 0)
        table.append((day, text, debit, credit, balance))
    if newest_first:
        table.reverse()

    y = 100.0
    lines = [(y, words(y, (50, "Date"), (130, "Description"), (340, "Debit"), (420, "Credit"), (500, "Balance")))]
    last_day = None
    for day, text, debit, credit, after in table:
        y += 20
        left = [(130, text)] if date_once and day == last_day else [(50, day), (130, text)]
        last_day = day
        amounts = [(340, f"{debit:,.2f}")] if debit else [(420, f"{credit:,.2f}")]
        amounts.append((500, f"{after:,.2f}"))
        if two_lines:
            lines.append((y, words(y, *left)))
            y += 12
            left = []
        lines.append((y, words(y, *left, *amounts)))
    return lines


def follow(machine, day, amounts, page=1, **options):
    """Give one row to the state machine and return its finding, if any."""
    amounts = [(Decimal(str(a)), None, f"{a:,.2f}") for a in amounts]
    return machine.process_transaction(page, day, "Transaction", amounts[-1][0], amounts, **options)[2]


def check(rows, opening, **options):
    """Follow the balances of one page. Returns the state machine and its findings."""
    ledger = read_page_rows(1, page_lines(rows, **options), new_column_geometry())
    if is_newest_first(ledger):
        ledger = oldest_first(ledger)
    machine = CrossPageLedgerStateMachine(stated_opening=Decimal(opening))
    machine.start_page(1)
    findings = [
        machine.process_transaction(1, r.date_str, r.text, r.amounts[-1][0], r.amounts, r.text, side=r.side)[2]
        for r in ledger
    ]
    return machine, [f for f in findings if f]


@pytest.mark.parametrize("layout", [
    {},
    {"newest_first": True},
    {"date_once": True},
    {"two_lines": True},
    {"newest_first": True, "date_once": True, "two_lines": True},
])
def test_correct_statement_has_no_findings_in_any_layout(layout):
    machine, findings = check(ROWS, 100000, **layout)
    assert findings == []
    assert len(machine.get_ledger_rows()) == len(ROWS)
    assert machine.running_balance == Decimal("187550")


@pytest.mark.parametrize("layout", [{}, {"newest_first": True}, {"date_once": True}, {"two_lines": True}])
def test_changed_opening_balance_is_found_in_any_layout(layout):
    _, findings = check(ROWS, 300000, **layout)
    assert [f["rule_id"] for f in findings] == ["RULE_PK_OPENING_BALANCE_MISMATCH"]
    assert findings[0]["severity"] == "CRITICAL"


def test_row_without_date_keeps_the_date_and_description():
    ledger = read_page_rows(1, page_lines(ROWS, date_once=True, two_lines=True), new_column_geometry())
    assert [r.date_str for r in ledger] == [r[0] for r in ROWS]
    assert "Cheque" in ledger[2].text


def test_first_debit_is_not_an_opening_balance_mismatch():
    machine = CrossPageLedgerStateMachine(stated_opening=Decimal("100000"))
    assert follow(machine, "06/07/2026", [5000, 95000]) is None
    assert machine.get_ledger_rows()[0]["debit"] == 5000.0


def test_balance_jump_between_pages_is_only_excused_when_pages_are_missing():
    for reason, rule, severity in (
        (None, "RULE_PK_PAGE_BALANCE_DISCONTINUITY", "CRITICAL"),
        ("Pages are missing.", "RULE_PK_STATEMENT_INCOMPLETE", "MEDIUM"),
    ):
        machine = CrossPageLedgerStateMachine(stated_opening=Decimal("49000"))
        machine.start_page(1)
        assert follow(machine, "01/01/2026", [1000, 50000]) is None
        machine.end_page(1)
        machine.start_page(2)
        finding = follow(machine, "05/07/2026", [1000, 71000], page=2, missing_reason=reason)
        assert (finding["rule_id"], finding["severity"]) == (rule, severity)
        assert machine.get_ledger_rows()[-1]["isTampered"] is (reason is None)


def test_opening_balance_with_extra_zeros_is_never_excused():
    machine = CrossPageLedgerStateMachine(stated_opening=Decimal("1000000"))
    finding = follow(machine, "05/07/2026", [3000, 97000], side="debit", missing_reason="Pages are missing.")
    assert finding["severity"] == "CRITICAL"


def test_page_labels():
    assert read_page_label("Page 2 of 6") == (2, 6)
    assert read_page_label("... Page No. 3") == (3, None)
    assert read_page_label("no number here") is None


def test_missing_pages_are_known_from_the_printed_numbers():
    coverage = StatementCoverage(page_labels={1: (1, 6), 2: (4, 6)})
    assert coverage.missing_before() is None
    assert "page 4" in coverage.missing_between(1, 2)
    assert "page 4 of 6" in coverage.missing_after(2)


def test_long_quiet_time_is_no_excuse_when_every_page_is_there():
    quiet = {1: (date(2026, 7, 6), date(2026, 7, 17))}
    period = {"period_start": date(2026, 1, 1), "period_end": date(2026, 12, 31)}
    complete = StatementCoverage(page_labels={1: (1, 1)}, page_dates=quiet, **period)
    assert complete.missing_before() is None and complete.missing_after(1) is None
    unnumbered = StatementCoverage(page_dates=quiet, **period)
    assert "01-Jan-2026" in unnumbered.missing_before()
    assert "31-Dec-2026" in unnumbered.missing_after(1)


def test_amounts_with_cr_and_dr():
    assert parse_pakistani_amount("1,500.00CR") == Decimal("1500.00")
    assert parse_pakistani_amount("1,500.00 DR") == Decimal("-1500.00")
    merged = merge_line_words(words(10, (500, "1,500.00"), (543, "Dr")))
    assert [w[4] for w in merged] == ["1,500.00Dr"]


def test_date_beside_the_opening_balance_is_not_the_amount():
    summary = extract_financial_summary("Opening Balance as of 01 Jul 2026: PKR 45,250.75\nClosing Balance: 1,000.00")
    assert summary["opening_balance"] == Decimal("45250.75")
    assert summary["closing_balance"] == Decimal("1000.00")


# ── Which bank a statement belongs to ──

@pytest.mark.parametrize("name, key", [
    ("Meezan Bank Ltd", "MEEZAN"),
    ("Habib Bank Limited", "HBL"),
    ("Bank AL Habib Limited", "ALHABIB"),
    ("Habib Metropolitan Bank", "HABIBMETRO"),
    ("MCB Islamic Bank", "MCBISLAMIC"),
    ("MCB Bank Limited", "MCB"),
    ("State Bank of Pakistan", None),
    (None, None),
])
def test_bank_of_organization(name, key):
    bank = bank_of_organization(name)
    assert (bank.key if bank else None) == key


def statement_page(*header, transactions=()):
    page = pymupdf.open().new_page()
    for i, line in enumerate(header):
        page.insert_text((50, 60 + 15 * i), line)
    page.insert_text((50, 200), "Date")
    page.insert_text((130, 200), "Description")
    page.insert_text((400, 200), "Debit")
    page.insert_text((500, 200), "Balance")
    for i, line in enumerate(transactions):
        page.insert_text((50, 220 + 15 * i), line)
    return page


def test_statement_of_another_bank_is_noticed():
    page = statement_page("HABIB BANK LIMITED", "IBAN: PK36HABB0012345678901234")
    issuer, own = find_other_bank(page, "Meezan Bank Ltd")
    assert (issuer.key, own.key) == ("HBL", "MEEZAN")
    assert find_other_bank(page, "Habib Bank Limited") is None
    assert find_other_bank(page, "State Bank of Pakistan") is None


def test_other_banks_in_the_transactions_do_not_count():
    page = statement_page(
        "MEEZAN BANK LIMITED", "IBAN: PK36MEZN0012345678901234",
        transactions=["01/07/2026 IBFT to HBL PK36HABB0012345678901234 500.00"],
    )
    assert find_other_bank(page, "Meezan Bank Ltd") is None


def test_no_warning_when_the_bank_is_not_clear():
    assert find_other_bank(statement_page("STATEMENT OF ACCOUNT"), "Meezan Bank Ltd") is None
    assert banks_named("Meezan Bank and Habib Bank")[0] is None
