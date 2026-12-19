"""
Stage 6: Deterministic Pakistani Financial Ledger & SBP IBAN Verification — Celery Task & Async Processor
NIST SP 800-86 Compliant Mathematical Proof, Lakh/Crore Reconciliation, and ISO 7064 MOD-97 Validation.
"""
from datetime import datetime, timezone
from decimal import Decimal, InvalidOperation
import logging
import re
import time
from typing import Any

import pymupdf
from prisma import Json

logger = logging.getLogger(__name__)

from app.config import get_settings
from app.core.celery_app import celery_app
from app.core.storage import storage
from app.db.client import db, set_org_context
from app.modules.bank_statements.engines.ledger_state_machine import (
    CrossPageLedgerStateMachine,
    analyze_magnitude_pattern,
)
from app.modules.image_forensics.engines.inplace_tampering import (
    detect_stream_displacement,
    detect_comma_inconsistency,
    detect_slot_width_overflow,
    detect_whiteout_patch,
)
from app.modules.bank_statements.engines.pk_calendar import (
    parse_transaction_date,
    evaluate_transaction_date,
    is_bank_holiday,
    is_future_date,
    is_gazetted_holiday,
)

from app.modules.bank_statements.engines.iban import SBP_BANK_CODES, PK_IBAN_REGEX, validate_pk_iban
from app.modules.bank_statements.engines.amounts import (
    DATE_REGEX,
    AMOUNT_REGEX,
    SUMMARY_PATTERNS,
    parse_pakistani_amount,
    extract_financial_summary,
)
from app.modules.bank_statements.engines.table_parser import (
    merge_line_words,
    cluster_words_into_lines,
    read_structured_table_from_page,
    extract_spatial_summary,
    resolve_stated_opening_bbox,
)

settings = get_settings()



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


async def process_financial(
    pipeline_run_id: str,
    pipeline_stage_id: str,
    org_id: str,
    investigation_id: str,
    document_id: str | None = None,
) -> dict[str, Any]:
    """
    Execute Stage 6: Deterministic Financial Verification.
    Reconciles transaction ledger running balances, performs total arithmetic checks,
    and validates SBP clearing codes with ISO 7064 MOD-97.
    """
    start_time = time.perf_counter()

    async with set_org_context(org_id) as tx:
        await tx.pipelinestage.update(
            where={"id": pipeline_stage_id},
            data={"status": "RUNNING", "startedAt": datetime.now(timezone.utc)},
        )

        try:
            where_doc: dict[str, Any] = {"investigationId": investigation_id}
            if document_id:
                where_doc["id"] = document_id

            documents = await tx.document.find_many(
                where=where_doc,
                include={"pages": True},
            )
            if not documents:
                raise ValueError(f"No documents found for investigation '{investigation_id}'")

            stage_findings = []

            pdf_docs = [d for d in documents if d.mimeType == "application/pdf"]
            if not pdf_docs:
                # Standalone image or non-PDF document: complete Stage 6 cleanly as Not Applicable
                duration_ms = int((time.perf_counter() - start_time) * 1000)
                output_payload = {
                    "findings_count": 0,
                    "findings": [],
                    "duration_ms": duration_ms,
                    "reconciled": True,
                    "stated_opening": None,
                    "implied_opening": None,
                    "opening_discrepancy": None,
                    "stated_closing": None,
                    "implied_closing": None,
                    "closing_discrepancy": None,
                    "iban": None,
                    "rows": [],
                }
                await tx.pipelinestage.update(
                    where={"id": pipeline_stage_id},
                    data={
                        "status": "COMPLETED",
                        "durationMs": duration_ms,
                        "completedAt": datetime.now(timezone.utc),
                        "outputPayload": Json(output_payload),
                    },
                )
                return output_payload

            # Check if any document is a financial statement / ledger / identity document / tax return / salary slip
            relevant_docs = [
                d for d in pdf_docs
                if d.documentType in (
                    "BANK_STATEMENT",
                    "DIGITAL_WALLET_LEDGER",
                    "UTILITY_BILL",
                    "IDENTITY_DOCUMENT",
                    "SALARY_SLIP",
                    "TAX_RETURN",
                )
            ]
            if not relevant_docs:
                # Document is not a bank statement/ledger/utility bill/identity document (e.g. Salary Slip, FBR Challan)
                duration_ms = int((time.perf_counter() - start_time) * 1000)
                doc_type_label = pdf_docs[0].documentType if pdf_docs else "OTHER"
                output_payload = {
                    "findings_count": 0,
                    "findings": [],
                    "duration_ms": duration_ms,
                    "reconciled": True,
                    "skipped": True,
                    "bypass_reason": f"Document classified as {doc_type_label}. Non-financial documents bypass ledger reconciliation.",
                    "stated_opening": None,
                    "implied_opening": None,
                    "opening_discrepancy": None,
                    "stated_closing": None,
                    "implied_closing": None,
                    "closing_discrepancy": None,
                    "iban": None,
                    "rows": [],
                    "cnic_verification": None,
                }
                await tx.pipelinestage.update(
                    where={"id": pipeline_stage_id},
                    data={
                        "status": "COMPLETED",
                        "durationMs": duration_ms,
                        "completedAt": datetime.now(timezone.utc),
                        "outputPayload": Json(output_payload),
                    },
                )
                logger.info(f"Stage 6 bypassed: Document classified as '{doc_type_label}'")
                return output_payload

            stated_opening: Decimal | None = None
            stated_closing: Decimal | None = None
            stated_credits: Decimal | None = None
            stated_debits: Decimal | None = None
            expected_closing: Decimal | None = None
            discrepancy: Decimal | None = None
            primary_iban_info: dict[str, Any] | None = None
            ledger_sm: CrossPageLedgerStateMachine | None = None
            template_eval_summary: dict[str, Any] | None = None
            aml_cdd_summary: dict[str, Any] | None = None
            cnic_verification_summary: dict[str, Any] | None = None
            fbr_tax_summary: dict[str, Any] | None = None

            for doc in relevant_docs:

                file_bytes = storage.get_file(settings.s3_bucket_documents, doc.storagePath)
                if not file_bytes:
                    continue

                pdf_doc = pymupdf.open(stream=file_bytes, filetype="pdf")
                page_meta_map = {p.pageNumber: p for p in (doc.pages or [])}

                # ─────────────────────────────────────────────────────────────
                # 1. Full Document Text Extraction for IBAN & Header Metrics
                # ─────────────────────────────────────────────────────────────
                all_text = ""
                for page in pdf_doc:
                    all_text += page.get_text("text") + "\n"

                # Scanned / raster fallback: read OCR text produced by Stage 5
                if len(all_text.strip()) < 30:
                    all_text = "\n".join([(pm.ocrText or "") for pm in page_meta_map.values() if pm])

                # ─────────────────────────────────────────────────────────────
                # 1a. Pakistani IBAN MOD-97 Checksum (engines/iban.py)
                # ─────────────────────────────────────────────────────────────
                iban_matches = PK_IBAN_REGEX.findall(all_text)
                for raw_iban in set(iban_matches):
                    is_valid, reason, bank_name = validate_pk_iban(raw_iban)
                    if not primary_iban_info:
                        primary_iban_info = {
                            "raw_iban": raw_iban,
                            "formatted_iban": " ".join([raw_iban[i:i+4] for i in range(0, len(raw_iban), 4)]),
                            "bank_name": bank_name or "Unknown Financial Institution",
                            "bank_code": raw_iban[4:8] if len(raw_iban) >= 8 else "",
                            "account_number": raw_iban[8:] if len(raw_iban) >= 8 else "",
                            "check_digits": raw_iban[2:4] if len(raw_iban) >= 4 else "",
                            "country": raw_iban[:2] if len(raw_iban) >= 2 else "PK",
                            "is_valid": is_valid,
                            "validation_reason": reason,
                        }
                    if not is_valid:
                        finding = await tx.evidenceitem.create(
                            data={
                                "document": {"connect": {"id": doc.id}},
                                "pipelineStage": {"connect": {"id": pipeline_stage_id}},
                                "category": "IBAN_CHECKSUM_FAILURE",
                                "severity": "HIGH",
                                "ruleId": "RULE_PK_IBAN_CHECKSUM_INVALID",
                                "riskPoints": 30,
                                "title": f"Invalid Pakistani IBAN Checksum: {raw_iban}",
                                "description": (
                                    f"The document states Pakistani IBAN '{raw_iban}' ({bank_name or 'Unrecognized'}), "
                                    f"which fails ISO 7064 MOD-97 validation: {reason}. Legitimate bank accounts always "
                                    "satisfy remainder = 1. A failed checksum indicates fabricated account credentials."
                                ),
                                "isDeterministic": True,
                                "pageNumber": 1,
                                "expectedValue": "Valid ISO 7064 Checksum (Remainder = 1)",
                                "actualValue": reason,
                                "discrepancy": "Failed MOD-97 Checksum",
                                "technicalDetails": Json({
                                    "anchor_type": "DOCUMENT_HEADER",
                                    "raw_iban": raw_iban,
                                    "bank_name": bank_name,
                                    "validation_reason": reason,
                                }),
                            }
                        )
                        stage_findings.append({
                            "id": finding.id,
                            "rule_id": "RULE_PK_IBAN_CHECKSUM_INVALID",
                            "severity": finding.severity,
                            "title": finding.title,
                        })

                # ─────────────────────────────────────────────────────────────
                # 1c. Core Banking System (CBS) Template Fingerprint Verification
                # ─────────────────────────────────────────────────────────────
                if doc.documentType in ("BANK_STATEMENT", "DIGITAL_WALLET_LEDGER"):
                    try:
                        from app.modules.bank_statements.engines.bank_templates import evaluate_bank_template
                        bank_code_hint = primary_iban_info.get("bank_code") if primary_iban_info else None
                        template_eval = evaluate_bank_template(pdf_doc, bank_code=bank_code_hint, full_text=all_text)
                        template_eval_summary = {
                            "status": template_eval.status,
                            "bank_code": template_eval.bank_code,
                            "bank_name": template_eval.bank_name,
                            "cbs_engine": template_eval.cbs_engine,
                            "match_score": template_eval.match_score,
                            "is_conforming": template_eval.is_conforming,
                            "deviations_count": len(template_eval.deviations),
                        }

                        if template_eval.status == "DEVIATION_DETECTED":
                            for dev in template_eval.deviations:
                                finding = await tx.evidenceitem.create(
                                    data={
                                        "document": {"connect": {"id": doc.id}},
                                        "pipelineStage": {"connect": {"id": pipeline_stage_id}},
                                        "category": dev.category,
                                        "severity": dev.severity,
                                        "ruleId": dev.rule_id,
                                        "riskPoints": dev.risk_points,
                                        "title": dev.title,
                                        "description": dev.description,
                                        "isDeterministic": True,
                                        "pageNumber": dev.page_number,
                                        "expectedValue": dev.expected_value,
                                        "actualValue": dev.actual_value,
                                        "discrepancy": dev.discrepancy,
                                        "technicalDetails": Json({
                                            "bank_code": template_eval.bank_code,
                                            "bank_name": template_eval.bank_name,
                                            "cbs_engine": template_eval.cbs_engine,
                                            "template_id": template_eval.matched_template_id,
                                            "match_score": template_eval.match_score,
                                        }),
                                    }
                                )
                                if dev.bbox_pts:
                                    meta = page_meta_map.get(dev.page_number)
                                    sx = (meta.widthPx / meta.widthPts) if (meta and meta.widthPts) else (150.0 / 72.0)
                                    sy = (meta.heightPx / meta.heightPts) if (meta and meta.heightPts) else (150.0 / 72.0)
                                    bx0, by0, bx1, by1 = dev.bbox_pts
                                    await tx.boundingbox.create(
                                        data={
                                            "evidenceItem": {"connect": {"id": finding.id}},
                                            "pageNumber": dev.page_number,
                                            "x": float(bx0 * sx),
                                            "y": float(by0 * sy),
                                            "width": float((bx1 - bx0) * sx),
                                            "height": float((by1 - by0) * sy),
                                            "xPts": float(bx0),
                                            "yPts": float(by0),
                                            "widthPts": float(bx1 - bx0),
                                            "heightPts": float(by1 - by0),
                                            "label": dev.title,
                                            "color": "#dc2626",
                                        }
                                    )
                                stage_findings.append({
                                    "id": finding.id,
                                    "rule_id": dev.rule_id,
                                    "severity": dev.severity,
                                    "title": dev.title,
                                })

                        elif template_eval.status == "VERIFIED":
                            finding = await tx.evidenceitem.create(
                                data={
                                    "document": {"connect": {"id": doc.id}},
                                    "pipelineStage": {"connect": {"id": pipeline_stage_id}},
                                    "category": "TRANSACTION_FORMAT_VIOLATION",
                                    "severity": "INFO",
                                    "ruleId": "RULE_BANK_TEMPLATE_VERIFIED",
                                    "riskPoints": 0,
                                    "title": f"CBS Reporting Template Verified ({template_eval.bank_name})",
                                    "description": template_eval.message,
                                    "isDeterministic": True,
                                    "pageNumber": 1,
                                    "expectedValue": f"Canonical {template_eval.cbs_engine} Grid",
                                    "actualValue": f"100% Match ({template_eval.matched_template_id})",
                                    "discrepancy": "0 pt column drift - Certified Authentic",
                                    "technicalDetails": Json({
                                        "bank_code": template_eval.bank_code,
                                        "bank_name": template_eval.bank_name,
                                        "cbs_engine": template_eval.cbs_engine,
                                        "template_id": template_eval.matched_template_id,
                                        "verified_details": template_eval.verified_details,
                                    }),
                                }
                            )
                            stage_findings.append({
                                "id": finding.id,
                                "rule_id": "RULE_BANK_TEMPLATE_VERIFIED",
                                "severity": "INFO",
                                "title": finding.title,
                            })
                    except Exception as bfp_err:
                        logger.warning(f"Bank template fingerprint evaluation error: {bfp_err}")

                # ─────────────────────────────────────────────────────────────
                # 2. Extract Header / Summary Metrics
                # ─────────────────────────────────────────────────────────────
                financial_summary = extract_financial_summary(all_text)
                summary_bboxes: dict[str, tuple[int, tuple[float, float, float, float]]] = {}

                # Scan first 3 pages with 2D spatial coordinate extractor
                for p_idx in range(min(3, len(pdf_doc))):
                    spatial_res = extract_spatial_summary(pdf_doc[p_idx])
                    for metric, info in spatial_res.items():
                        if metric not in summary_bboxes:
                            summary_bboxes[metric] = (p_idx + 1, info["bbox"])
                        if financial_summary.get(metric) is None:
                            financial_summary[metric] = info["amount"]

                stated_opening = financial_summary.get("opening_balance")
                stated_closing = financial_summary.get("closing_balance")
                stated_credits = financial_summary.get("total_credits")
                stated_debits = financial_summary.get("total_debits")

                # ─────────────────────────────────────────────────────────────
                # 3. Multi-Page Transaction Table Running Balance Verification
                # ─────────────────────────────────────────────────────────────
                # Extract statement period end date for chronological sanity checks
                statement_period_end: Optional[date] = None
                period_match = re.search(
                    r"\b(?:To\s*Date|Statement\s*To|Period\s*To|End\s*Date|To)\s*[:\-]?\s*(\d{1,2}[\/\-\.\s](?:\d{1,2}|Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[\/\-\.\s]\d{2,4})",
                    all_text,
                    re.IGNORECASE,
                )
                if period_match:
                    statement_period_end = parse_transaction_date(period_match.group(1))

                # Initialize Cross-Page Ledger State Machine
                ledger_sm = CrossPageLedgerStateMachine(
                    stated_opening=stated_opening,
                    stated_closing=stated_closing,
                    stated_credits=stated_credits,
                    stated_debits=stated_debits,
                )
                previous_balance: Decimal | None = stated_opening
                tracked_opening_finding: dict[str, Any] | None = None

                # Column geometry discovered dynamically from table headers across pages
                doc_column_geometry: dict[str, Any] = {
                    "financial_x_min": 250.0,
                    "cheque_col_bounds": None,
                    "debit_col_bounds": None,
                    "credit_col_bounds": None,
                    "balance_col_bounds": None,
                    "date_col_max_x": 160.0,
                }

                for page_idx in range(len(pdf_doc)):
                    page_num = page_idx + 1
                    page = pdf_doc[page_idx]
                    page_meta = page_meta_map.get(page_num)
                    page_first_row_processed = False
                    ledger_sm.start_page(page_num)

                    scale_x = (page_meta.widthPx / page_meta.widthPts) if (page_meta and page_meta.widthPts) else (150.0 / 72.0)
                    scale_y = (page_meta.heightPx / page_meta.heightPts) if (page_meta and page_meta.heightPts) else (150.0 / 72.0)

                    # Extract words with coordinates: (x0, y0, x1, y1, word, block_no, line_no, word_no)
                    words = page.get_text("words")
                    if not words and page_meta and page_meta.ocrDataJson:
                        raw_words = page_meta.ocrDataJson.get("words", [])
                        words = [tuple(w[:8]) for w in raw_words]

                    if not words:
                        continue

                    # Check for structured table from Stage 5 OCR first (e.g. PP-Structure / Textract)
                    structured_rows = read_structured_table_from_page(page_meta)
                    if structured_rows:
                        sorted_lines = [(float(r["words"][0][1]), r["words"]) for r in structured_rows if r.get("words")]
                    else:
                        # Cluster words into lines using adaptive vertical bounding overlap (>= 0.40)
                        # Replaces the static 3.0pt filter and handles variable font sizes & paper skew
                        sorted_lines = cluster_words_into_lines(words)

                    # Determine financial column horizontal boundaries dynamically from table header
                    table_header_y = None
                    for line_y, l_words in sorted_lines:
                        line_txt = " ".join([w[4] for w in l_words]).lower()
                        if any(k in line_txt for k in ["booking date", "trans date", "txn date", "value date", "post date", "date"]) and any(
                            k in line_txt for k in ["description", "particulars", "narration", "balance", "credit", "debit", "withdrawal", "deposit"]
                        ):
                            table_header_y = line_y
                            for w in l_words:
                                w_low = w[4].lower()
                                if any(h in w_low for h in ["credit", "deposit"]):
                                    doc_column_geometry["credit_col_bounds"] = (w[0] - 15, w[2] + 25)
                                    doc_column_geometry["financial_x_min"] = min(doc_column_geometry["financial_x_min"], w[0] - 15)
                                elif any(h in w_low for h in ["debit", "withdrawal"]):
                                    doc_column_geometry["debit_col_bounds"] = (w[0] - 15, w[2] + 25)
                                    doc_column_geometry["financial_x_min"] = min(doc_column_geometry["financial_x_min"], w[0] - 15)
                                elif any(h in w_low for h in ["balance"]):
                                    doc_column_geometry["balance_col_bounds"] = (w[0] - 20, w[2] + 120)
                                elif any(h in w_low for h in ["cheque", "chq", "instrument", "ref"]):
                                    doc_column_geometry["cheque_col_bounds"] = (w[0] - 15, w[2] + 25)
                                elif any(h in w_low for h in ["description", "particulars", "narration"]):
                                    doc_column_geometry["date_col_max_x"] = max(doc_column_geometry["date_col_max_x"], w[0] - 10)
                            break

                    for line_y, line_words in sorted_lines:
                        # Skip lines at or above table header on this page
                        if table_header_y is not None and line_y <= table_header_y:
                            continue

                        # Sort words left-to-right
                        line_words.sort(key=lambda w: w[0])
                        line_text = " ".join([w[4] for w in line_words])

                        # Skip header metadata lines
                        if re.search(
                            r"\b(?:From\s+Date|To\s+Date|Statement\s+Period|Date\s+Range|Generated\s+On|Account\s+Number|Account\s+Title|IBAN)\b",
                            line_text,
                            re.IGNORECASE,
                        ):
                            continue

                        # Merge adjacent standalone sign tokens ('-' or '+') with monetary values
                        merged_line_words = merge_line_words(line_words)

                        # Extract monetary amounts in this line (exclude date, description & cheque columns)
                        amounts: list[tuple[Decimal, tuple[float, float, float, float], str]] = []
                        for w in merged_line_words:
                            if w[0] < doc_column_geometry["financial_x_min"]:
                                continue
                            # Exclude Cheque No column bounds if explicitly identified
                            if doc_column_geometry["cheque_col_bounds"]:
                                chq_x0, chq_x1 = doc_column_geometry["cheque_col_bounds"]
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

                        # Skip header summary lines in table row processing
                        if re.search(
                            r"\b(?:Total\s+Credits?|Total\s+Debits?|Total\s+Deposits?|Total\s+Withdrawals?|Closing\s+Balance)\b",
                            line_text,
                            re.IGNORECASE,
                        ):
                            continue


                        # ── Check A: Dedicated Opening Balance Row ──
                        if (
                            OPENING_ROW_REGEX.search(line_text)
                            and amounts
                        ):
                            table_opening = amounts[-1][0]
                            finding_data = ledger_sm.process_opening_row(page_num, table_opening, raw_line=line_text)
                            if finding_data:
                                line_bbox_x0 = min([w[0] for w in line_words])
                                line_bbox_y0 = min([w[1] for w in line_words])
                                line_bbox_x1 = max([w[2] for w in line_words])
                                line_bbox_y1 = max([w[3] for w in line_words])

                                tech_details = dict(finding_data.get("technical_details", {}))
                                s_page, s_box, is_lbl_only = resolve_stated_opening_bbox(pdf_doc, summary_bboxes, stated_opening)
                                if finding_data["rule_id"] == "RULE_PK_OPENING_BALANCE_MISMATCH":
                                    endpoints = [
                                        {
                                            "role": "stated",
                                            "page": s_page,
                                            "bbox": [float(s_box[0]), float(s_box[1]), float(s_box[2]), float(s_box[3])],
                                            "label": f"Stated Opening Header ({finding_data.get('actual_value')})" if not is_lbl_only else "Stated Opening (Label)",
                                            "relation": "intra_page" if s_page == page_num else "cross_page",
                                        },
                                        {
                                            "role": "derived",
                                            "page": page_num,
                                            "bbox": [float(line_bbox_x0), float(line_bbox_y0), float(line_bbox_x1), float(line_bbox_y1)],
                                            "label": f"Ledger Opening Row ({finding_data.get('expected_value')})",
                                            "relation": "intra_page" if s_page == page_num else "cross_page",
                                        },
                                    ]
                                    tech_details["endpoints"] = endpoints
                                    tech_details["rule_version"] = 2
                                    if is_lbl_only:
                                        tech_details["is_label_only"] = True

                                finding = await tx.evidenceitem.create(
                                    data={
                                        "document": {"connect": {"id": doc.id}},
                                        "pipelineStage": {"connect": {"id": pipeline_stage_id}},
                                        "category": finding_data["category"],
                                        "severity": finding_data["severity"],
                                        "ruleId": finding_data["rule_id"],
                                        "riskPoints": finding_data["risk_points"],
                                        "title": finding_data["title"],
                                        "description": finding_data["description"],
                                        "isDeterministic": True,
                                        "pageNumber": page_num,
                                        "expectedValue": finding_data.get("expected_value"),
                                        "actualValue": finding_data.get("actual_value"),
                                        "discrepancy": finding_data.get("discrepancy"),
                                        "technicalDetails": Json(tech_details),
                                    }
                                )
                                if finding_data["rule_id"] == "RULE_PK_OPENING_BALANCE_MISMATCH":
                                    tracked_opening_finding = {
                                        "id": finding.id,
                                        "multiplier": finding_data.get("multiplier"),
                                        "pattern": finding_data.get("pattern"),
                                        "technical_details": tech_details,
                                    }
                                    s_meta = page_meta_map.get(s_page)
                                    s_sx = (s_meta.widthPx / s_meta.widthPts) if (s_meta and s_meta.widthPts) else (150.0 / 72.0)
                                    s_sy = (s_meta.heightPx / s_meta.heightPts) if (s_meta and s_meta.heightPts) else (150.0 / 72.0)
                                    await tx.boundingbox.create(
                                        data={
                                            "evidenceItem": {"connect": {"id": finding.id}},
                                            "pageNumber": s_page,
                                            "x": float(s_box[0] * s_sx),
                                            "y": float(s_box[1] * s_sy),
                                            "width": float((s_box[2] - s_box[0]) * s_sx),
                                            "height": float((s_box[3] - s_box[1]) * s_sy),
                                            "xPts": float(s_box[0]),
                                            "yPts": float(s_box[1]),
                                            "widthPts": float(s_box[2] - s_box[0]),
                                            "heightPts": float(s_box[3] - s_box[1]),
                                            "label": "Stated Opening (Tampered)" if not is_lbl_only else "Opening Balance (Label Only)",
                                            "color": "#dc2626",
                                        }
                                    )

                                w_pts = line_bbox_x1 - line_bbox_x0
                                h_pts = line_bbox_y1 - line_bbox_y0
                                await tx.boundingbox.create(
                                    data={
                                        "evidenceItem": {"connect": {"id": finding.id}},
                                        "pageNumber": page_num,
                                        "x": float(line_bbox_x0 * scale_x),
                                        "y": float(line_bbox_y0 * scale_y),
                                        "width": float(w_pts * scale_x),
                                        "height": float(h_pts * scale_y),
                                        "xPts": float(line_bbox_x0),
                                        "yPts": float(line_bbox_y0),
                                        "widthPts": float(w_pts),
                                        "heightPts": float(h_pts),
                                        "label": finding_data.get("label", "Ledger Opening Row"),
                                        "color": finding_data.get("color", "#f59e0b"),
                                    }
                                )
                                stage_findings.append({
                                    "id": finding.id,
                                    "rule_id": finding_data["rule_id"],
                                    "severity": finding.severity,
                                    "page": page_num,
                                    "title": finding.title,
                                })
                            continue

                        # ── Check B: Balance Brought Forward Row (Top of page 2+) ──
                        if page_num > 1 and BROUGHT_FORWARD_REGEX.search(line_text) and amounts:
                            bf_val = amounts[-1][0]
                            finding_data = ledger_sm.process_brought_forward(page_num, bf_val, raw_line=line_text)
                            if finding_data:
                                line_bbox_x0 = min([w[0] for w in line_words])
                                line_bbox_y0 = min([w[1] for w in line_words])
                                line_bbox_x1 = max([w[2] for w in line_words])
                                line_bbox_y1 = max([w[3] for w in line_words])
                                w_pts = line_bbox_x1 - line_bbox_x0
                                h_pts = line_bbox_y1 - line_bbox_y0

                                finding = await tx.evidenceitem.create(
                                    data={
                                        "document": {"connect": {"id": doc.id}},
                                        "pipelineStage": {"connect": {"id": pipeline_stage_id}},
                                        "category": finding_data["category"],
                                        "severity": finding_data["severity"],
                                        "ruleId": finding_data["rule_id"],
                                        "riskPoints": finding_data["risk_points"],
                                        "title": finding_data["title"],
                                        "description": finding_data["description"],
                                        "isDeterministic": True,
                                        "pageNumber": page_num,
                                        "expectedValue": finding_data.get("expected_value"),
                                        "actualValue": finding_data.get("actual_value"),
                                        "discrepancy": finding_data.get("discrepancy"),
                                        "technicalDetails": Json(finding_data.get("technical_details", {})),
                                    }
                                )
                                await tx.boundingbox.create(
                                    data={
                                        "evidenceItem": {"connect": {"id": finding.id}},
                                        "pageNumber": page_num,
                                        "x": float(line_bbox_x0 * scale_x),
                                        "y": float(line_bbox_y0 * scale_y),
                                        "width": float(w_pts * scale_x),
                                        "height": float(h_pts * scale_y),
                                        "xPts": float(line_bbox_x0),
                                        "yPts": float(line_bbox_y0),
                                        "widthPts": float(w_pts),
                                        "heightPts": float(h_pts),
                                        "label": finding_data.get("label", "Page Discontinuity"),
                                        "color": finding_data.get("color", "#dc2626"),
                                    }
                                )
                                stage_findings.append({
                                    "id": finding.id,
                                    "rule_id": finding_data["rule_id"],
                                    "severity": finding.severity,
                                    "page": page_num,
                                    "title": finding.title,
                                })
                            continue

                        # ── Check C: Balance Carried Forward Row (Bottom of page) ──
                        if CARRIED_FORWARD_REGEX.search(line_text) and amounts:
                            cf_val = amounts[-1][0]
                            finding_data = ledger_sm.process_carried_forward(page_num, cf_val, raw_line=line_text)
                            if finding_data:
                                line_bbox_x0 = min([w[0] for w in line_words])
                                line_bbox_y0 = min([w[1] for w in line_words])
                                line_bbox_x1 = max([w[2] for w in line_words])
                                line_bbox_y1 = max([w[3] for w in line_words])
                                w_pts = line_bbox_x1 - line_bbox_x0
                                h_pts = line_bbox_y1 - line_bbox_y0

                                finding = await tx.evidenceitem.create(
                                    data={
                                        "document": {"connect": {"id": doc.id}},
                                        "pipelineStage": {"connect": {"id": pipeline_stage_id}},
                                        "category": finding_data["category"],
                                        "severity": finding_data["severity"],
                                        "ruleId": finding_data["rule_id"],
                                        "riskPoints": finding_data["risk_points"],
                                        "title": finding_data["title"],
                                        "description": finding_data["description"],
                                        "isDeterministic": True,
                                        "pageNumber": page_num,
                                        "expectedValue": finding_data.get("expected_value"),
                                        "actualValue": finding_data.get("actual_value"),
                                        "discrepancy": finding_data.get("discrepancy"),
                                        "technicalDetails": Json(finding_data.get("technical_details", {})),
                                    }
                                )
                                await tx.boundingbox.create(
                                    data={
                                        "evidenceItem": {"connect": {"id": finding.id}},
                                        "pageNumber": page_num,
                                        "x": float(line_bbox_x0 * scale_x),
                                        "y": float(line_bbox_y0 * scale_y),
                                        "width": float(w_pts * scale_x),
                                        "height": float(h_pts * scale_y),
                                        "xPts": float(line_bbox_x0),
                                        "yPts": float(line_bbox_y0),
                                        "widthPts": float(w_pts),
                                        "heightPts": float(h_pts),
                                        "label": finding_data.get("label", "Carryover Mismatch"),
                                        "color": finding_data.get("color", "#dc2626"),
                                    }
                                )
                                stage_findings.append({
                                    "id": finding.id,
                                    "rule_id": finding_data["rule_id"],
                                    "severity": finding.severity,
                                    "page": page_num,
                                    "title": finding.title,
                                })
                            continue

                        # ── Check D: Transaction Rows ──
                        date_match = DATE_REGEX.search(line_text)
                        if not date_match:
                            continue

                        # Check that the date token is in the left Date column region
                        # (excludes secondary dates mentioned inside description/narration)
                        date_str = date_match.group(1)
                        is_primary_date = False
                        for w in line_words:
                            if (date_str in w[4] or w[4] in date_str) and w[0] <= (doc_column_geometry["date_col_max_x"] + 20):
                                is_primary_date = True
                                break

                        if not is_primary_date:
                            continue

                        # ── Calendar Sanity: Future Dates & National Bank Holidays ──
                        tx_date = parse_transaction_date(date_str)
                        if tx_date is not None:
                            cal_anomaly = evaluate_transaction_date(
                                tx_date,
                                narration=line_text,
                                statement_period_end=statement_period_end,
                            )
                            if cal_anomaly:
                                date_word_bbox = None
                                for w in line_words:
                                    if date_str in w[4] or w[4] in date_str:
                                        date_word_bbox = w
                                        break
                                if date_word_bbox is not None:
                                    dw_x0, dw_y0, dw_x1, dw_y1 = date_word_bbox[0], date_word_bbox[1], date_word_bbox[2], date_word_bbox[3]
                                else:
                                    dw_x0 = min([w[0] for w in line_words])
                                    dw_y0 = min([w[1] for w in line_words])
                                    dw_x1 = dw_x0 + 75.0
                                    dw_y1 = max([w[3] for w in line_words])

                                dw_w_pts = dw_x1 - dw_x0
                                dw_h_pts = dw_y1 - dw_y0

                                cal_finding = await tx.evidenceitem.create(
                                    data={
                                        "document": {"connect": {"id": doc.id}},
                                        "pipelineStage": {"connect": {"id": pipeline_stage_id}},
                                        "category": cal_anomaly["category"],
                                        "severity": cal_anomaly["severity"],
                                        "ruleId": cal_anomaly["rule_id"],
                                        "riskPoints": cal_anomaly["risk_points"],
                                        "title": f"{cal_anomaly['title']} on Page {page_num}",
                                        "description": (
                                            f"Transaction row on Page {page_num} ('{line_text[:80]}...') "
                                            f"{cal_anomaly['description']}"
                                        ),
                                        "isDeterministic": True,
                                        "pageNumber": page_num,
                                        "expectedValue": cal_anomaly["expected_value"],
                                        "actualValue": cal_anomaly["actual_value"],
                                        "discrepancy": cal_anomaly["discrepancy"],
                                        "technicalDetails": Json({
                                            "parsed_date": tx_date.isoformat(),
                                            "weekday": tx_date.strftime("%A"),
                                            "is_future": cal_anomaly.get("is_future", False),
                                            "channel": cal_anomaly.get("channel", "GENERIC"),
                                            "line_text": line_text[:120],
                                            "page_number": page_num,
                                        }),
                                    }
                                )

                                await tx.boundingbox.create(
                                    data={
                                        "evidenceItem": {"connect": {"id": cal_finding.id}},
                                        "pageNumber": page_num,
                                        "x": float(dw_x0 * scale_x),
                                        "y": float(dw_y0 * scale_y),
                                        "width": float(dw_w_pts * scale_x),
                                        "height": float(dw_h_pts * scale_y),
                                        "xPts": float(dw_x0),
                                        "yPts": float(dw_y0),
                                        "widthPts": float(dw_w_pts),
                                        "heightPts": float(dw_h_pts),
                                        "label": "Invalid Date" if cal_anomaly.get("is_future") else "Holiday Date",
                                        "color": "#dc2626" if cal_anomaly.get("is_future") else "#f59e0b",
                                    }
                                )

                                stage_findings.append({
                                    "id": cal_finding.id,
                                    "rule_id": cal_anomaly["rule_id"],
                                    "severity": cal_finding.severity,
                                    "page": page_num,
                                    "title": cal_finding.title,
                                })

                        # ── Running Balance Reconciliation via State Machine ──
                        if len(amounts) >= 2:
                            balance_candidate = amounts[-1][0]
                            particulars_extracted = line_text[11:65].strip() if len(line_text) > 11 else line_text
                            reconciled, new_bal, sm_finding = ledger_sm.process_transaction(
                                page_num=page_num,
                                date_str=date_str,
                                particulars=particulars_extracted,
                                balance_candidate=balance_candidate,
                                amounts=amounts,
                                raw_line=line_text,
                            )
                            previous_balance = new_bal

                            if sm_finding is not None:
                                line_bbox_x0 = min([w[0] for w in line_words])
                                line_bbox_y0 = min([w[1] for w in line_words])
                                line_bbox_x1 = max([w[2] for w in line_words])
                                line_bbox_y1 = max([w[3] for w in line_words])

                                tech_details = dict(sm_finding.get("technical_details", {}))
                                s_page = page_num
                                s_box = None
                                is_lbl_only = False

                                if sm_finding["rule_id"] == "RULE_PK_OPENING_BALANCE_MISMATCH":
                                    s_page, s_box, is_lbl_only = resolve_stated_opening_bbox(pdf_doc, summary_bboxes, stated_opening)
                                    endpoints = [
                                        {
                                            "role": "stated",
                                            "page": s_page,
                                            "bbox": [float(s_box[0]), float(s_box[1]), float(s_box[2]), float(s_box[3])],
                                            "label": f"Stated Opening Header ({sm_finding.get('actual_value')})" if not is_lbl_only else "Stated Opening (Label)",
                                            "relation": "intra_page" if s_page == page_num else "cross_page",
                                        },
                                        {
                                            "role": "derived",
                                            "page": page_num,
                                            "bbox": [float(line_bbox_x0), float(line_bbox_y0), float(line_bbox_x1), float(line_bbox_y1)],
                                            "label": f"Ledger Origin Row ({sm_finding.get('expected_value')})",
                                            "relation": "intra_page" if s_page == page_num else "cross_page",
                                        },
                                    ]
                                    tech_details["endpoints"] = endpoints
                                    tech_details["rule_version"] = 2
                                    if is_lbl_only:
                                        tech_details["is_label_only"] = True

                                finding = await tx.evidenceitem.create(
                                    data={
                                        "document": {"connect": {"id": doc.id}},
                                        "pipelineStage": {"connect": {"id": pipeline_stage_id}},
                                        "category": sm_finding["category"],
                                        "severity": sm_finding["severity"],
                                        "ruleId": sm_finding["rule_id"],
                                        "riskPoints": sm_finding["risk_points"],
                                        "title": sm_finding["title"],
                                        "description": sm_finding["description"],
                                        "isDeterministic": True,
                                        "pageNumber": page_num,
                                        "expectedValue": sm_finding.get("expected_value"),
                                        "actualValue": sm_finding.get("actual_value"),
                                        "discrepancy": sm_finding.get("discrepancy"),
                                        "technicalDetails": Json(tech_details),
                                    }
                                )

                                if sm_finding["rule_id"] == "RULE_PK_OPENING_BALANCE_MISMATCH":
                                    tracked_opening_finding = {
                                        "id": finding.id,
                                        "multiplier": sm_finding.get("multiplier"),
                                        "pattern": sm_finding.get("pattern"),
                                        "technical_details": tech_details,
                                    }
                                    if s_box:
                                        s_meta = page_meta_map.get(s_page)
                                        s_sx = (s_meta.widthPx / s_meta.widthPts) if (s_meta and s_meta.widthPts) else (150.0 / 72.0)
                                        s_sy = (s_meta.heightPx / s_meta.heightPts) if (s_meta and s_meta.heightPts) else (150.0 / 72.0)
                                        await tx.boundingbox.create(
                                            data={
                                                "evidenceItem": {"connect": {"id": finding.id}},
                                                "pageNumber": s_page,
                                                "x": float(s_box[0] * s_sx),
                                                "y": float(s_box[1] * s_sy),
                                                "width": float((s_box[2] - s_box[0]) * s_sx),
                                                "height": float((s_box[3] - s_box[1]) * s_sy),
                                                "xPts": float(s_box[0]),
                                                "yPts": float(s_box[1]),
                                                "widthPts": float(s_box[2] - s_box[0]),
                                                "heightPts": float(s_box[3] - s_box[1]),
                                                "label": "Stated Opening (Tampered)" if not is_lbl_only else "Opening Balance (Label Only)",
                                                "color": "#dc2626",
                                            }
                                        )

                                w_pts = line_bbox_x1 - line_bbox_x0
                                h_pts = line_bbox_y1 - line_bbox_y0
                                await tx.boundingbox.create(
                                    data={
                                        "evidenceItem": {"connect": {"id": finding.id}},
                                        "pageNumber": page_num,
                                        "x": float(line_bbox_x0 * scale_x),
                                        "y": float(line_bbox_y0 * scale_y),
                                        "width": float(w_pts * scale_x),
                                        "height": float(h_pts * scale_y),
                                        "xPts": float(line_bbox_x0),
                                        "yPts": float(line_bbox_y0),
                                        "widthPts": float(w_pts),
                                        "heightPts": float(h_pts),
                                        "label": sm_finding.get("label", "Ledger Origin Row"),
                                        "color": sm_finding.get("color", "#f59e0b"),
                                    }
                                )

                                stage_findings.append({
                                    "id": finding.id,
                                    "rule_id": sm_finding["rule_id"],
                                    "severity": finding.severity,
                                    "page": page_num,
                                    "title": finding.title,
                                })

                    # Record page closing balance in state machine for carryover into next page
                    ledger_sm.end_page(page_num)
                    last_page_closing_balance = ledger_sm.last_page_closing_balance
                    previous_balance = ledger_sm.running_balance

                # ─────────────────────────────────────────────────────────────
                # 4. Document-Level Balance & Summary Identity Reconciliation
                # ─────────────────────────────────────────────────────────────
                # Check 1: Stated Closing Balance vs Final Ledger Balance
                if stated_closing is not None and previous_balance is not None:
                    diff_closing = abs(stated_closing - previous_balance)
                    if diff_closing > Decimal("0.01"):
                        discrepancy = stated_closing - previous_balance
                        last_page_num = len(pdf_doc)

                        # Determine primary summary page for stated closing
                        s_page = 1
                        s_box = None
                        if "closing_balance" in summary_bboxes:
                            s_page, s_box = summary_bboxes["closing_balance"]
                        else:
                            closing_rects = []
                            target_page_idx = last_page_num - 1
                            for p_i in [target_page_idx, 0]:
                                closing_rects = pdf_doc[p_i].search_for("Closing Balance") or pdf_doc[p_i].search_for(f"{stated_closing:,.2f}")
                                if closing_rects:
                                    target_page_idx = p_i
                                    break
                            s_page = target_page_idx + 1

                        pattern, multiplier = analyze_magnitude_pattern(expected=previous_balance, detected=stated_closing)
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

                        anchors = []
                        if s_page != last_page_num:
                            anchors = [
                                {
                                    "pageNumber": s_page,
                                    "label": f"Stated Closing Summary (PKR {stated_closing:,.2f})",
                                    "type": "STATEMENT_SUMMARY",
                                },
                                {
                                    "pageNumber": last_page_num,
                                    "label": f"Terminal Ledger Row (PKR {previous_balance:,.2f})",
                                    "type": "LEDGER_TERMINAL",
                                },
                            ]
                        else:
                            anchors = [
                                {
                                    "pageNumber": last_page_num,
                                    "label": f"Closing Balance Mismatch (PKR {stated_closing:,.2f} vs {previous_balance:,.2f})",
                                    "type": "STATEMENT_SUMMARY",
                                }
                            ]

                        # Build typed endpoints
                        endpoints = [
                            {
                                "role": "stated",
                                "page": s_page,
                                "bbox": [float(s_box[0]), float(s_box[1]), float(s_box[2]), float(s_box[3])] if s_box else [0.0, 0.0, 0.0, 0.0],
                                "label": f"Stated Closing Summary (PKR {stated_closing:,.2f})",
                                "relation": "cross_page" if s_page != last_page_num else "intra_page",
                            },
                            {
                                "role": "derived",
                                "page": last_page_num,
                                "bbox": [50.0, 1500.0, 500.0, 1540.0],
                                "label": f"Terminal Ledger Row (PKR {previous_balance:,.2f})",
                                "relation": "cross_page" if s_page != last_page_num else "intra_page",
                            },
                        ]

                        closing_tech_details = {
                            "stated_closing_balance": str(stated_closing),
                            "final_ledger_balance": str(previous_balance),
                            "discrepancy": str(discrepancy),
                            "summary_page": s_page,
                            "last_page": last_page_num,
                            "anchor_type": "MULTI_PAGE_SPAN" if last_page_num > 1 else "PAGE_REGION",
                            "page_start": 1,
                            "page_end": last_page_num,
                            "anchors": anchors,
                            "endpoints": endpoints,
                            "pattern": pattern,
                            "multiplier": multiplier,
                            "rule_version": 2,
                        }

                        finding = await tx.evidenceitem.create(
                            data={
                                "document": {"connect": {"id": doc.id}},
                                "pipelineStage": {"connect": {"id": pipeline_stage_id}},
                                "category": "MATHEMATICAL_MISMATCH",
                                "severity": "CRITICAL",
                                "ruleId": "RULE_PK_CLOSING_BALANCE_MISMATCH",
                                "riskPoints": 50,
                                "title": title,
                                "description": (
                                    f"The document states an ending/closing balance of PKR {stated_closing:,.2f} in the statement summary (Page {s_page}), "
                                    f"but the multi-page transaction ledger concludes on Page {last_page_num} with a final balance of PKR {previous_balance:,.2f}. "
                                    f"Discrepancy: PKR {discrepancy:+,.2f}. This proves closing balance manipulation or fabricated summary totals."
                                ),
                                "isDeterministic": True,
                                "pageNumber": last_page_num,
                                "expectedValue": f"PKR {previous_balance:,.2f}",
                                "actualValue": f"PKR {stated_closing:,.2f}",
                                "discrepancy": f"PKR {discrepancy:+,.2f}",
                                "technicalDetails": Json(closing_tech_details),
                            }
                        )

                        # Corroboration cross-check with opening balance finding
                        if tracked_opening_finding and pattern and multiplier:
                            open_mult = tracked_opening_finding.get("multiplier")
                            if open_mult and abs(float(open_mult) - float(multiplier)) < 0.001:
                                close_corr = {
                                    "correlated_rule": "RULE_PK_OPENING_BALANCE_MISMATCH",
                                    "shared_factor": float(multiplier),
                                    "type": "symmetric_magnitude_inflation",
                                }
                                open_corr = {
                                    "correlated_rule": "RULE_PK_CLOSING_BALANCE_MISMATCH",
                                    "shared_factor": float(open_mult),
                                    "type": "symmetric_magnitude_inflation",
                                }
                                closing_tech_details["corroboration"] = close_corr
                                await tx.evidenceitem.update(
                                    where={"id": finding.id},
                                    data={"technicalDetails": Json(closing_tech_details)},
                                )
                                open_td = dict(tracked_opening_finding.get("technical_details", {}))
                                open_td["corroboration"] = open_corr
                                await tx.evidenceitem.update(
                                    where={"id": tracked_opening_finding["id"]},
                                    data={"technicalDetails": Json(open_td)},
                                )

                        # Bounding box 1: Stated closing balance on summary page
                        if s_box:
                            s_meta = page_meta_map.get(s_page)
                            s_sx = (s_meta.widthPx / s_meta.widthPts) if (s_meta and s_meta.widthPts) else (150.0 / 72.0)
                            s_sy = (s_meta.heightPx / s_meta.heightPts) if (s_meta and s_meta.heightPts) else (150.0 / 72.0)
                            await tx.boundingbox.create(
                                data={
                                    "evidenceItem": {"connect": {"id": finding.id}},
                                    "pageNumber": s_page,
                                    "x": float(s_box[0] * s_sx),
                                    "y": float(s_box[1] * s_sy),
                                    "width": float((s_box[2] - s_box[0]) * s_sx),
                                    "height": float((s_box[3] - s_box[1]) * s_sy),
                                    "xPts": float(s_box[0]),
                                    "yPts": float(s_box[1]),
                                    "widthPts": float(s_box[2] - s_box[0]),
                                    "heightPts": float(s_box[3] - s_box[1]),
                                    "label": f"Stated Closing (Tampered) PKR {stated_closing:,.2f}",
                                    "color": "#dc2626",
                                }
                            )
                        else:
                            closing_rects = pdf_doc[s_page - 1].search_for("Closing Balance") or pdf_doc[s_page - 1].search_for(f"{stated_closing:,.2f}")
                            if closing_rects:
                                r = closing_rects[0]
                                meta = page_meta_map.get(s_page)
                                sx = (meta.widthPx / meta.widthPts) if (meta and meta.widthPts) else (150.0 / 72.0)
                                sy = (meta.heightPx / meta.heightPts) if (meta and meta.heightPts) else (150.0 / 72.0)
                                await tx.boundingbox.create(
                                    data={
                                        "evidenceItem": {"connect": {"id": finding.id}},
                                        "pageNumber": s_page,
                                        "x": float(r.x0 * sx),
                                        "y": float(r.y0 * sy),
                                        "width": float((r.x1 - r.x0) * sx),
                                        "height": float((r.y1 - r.y0) * sy),
                                        "xPts": float(r.x0),
                                        "yPts": float(r.y0),
                                        "widthPts": float(r.x1 - r.x0),
                                        "heightPts": float(r.y1 - r.y0),
                                        "label": f"Closing Balance Mismatch PKR {stated_closing:,.2f}",
                                        "color": "#dc2626",
                                    }
                                )

                        # Bounding box 2: Terminal transaction row on last_page_num (if different page from summary)
                        if last_page_num != s_page:
                            term_rects = (
                                pdf_doc[last_page_num - 1].search_for(f"{previous_balance:,.2f}")
                                or pdf_doc[last_page_num - 1].search_for(f"{previous_balance:.2f}")
                                or pdf_doc[last_page_num - 1].search_for("Balance")
                            )
                            meta_term = page_meta_map.get(last_page_num)
                            t_sx = (meta_term.widthPx / meta_term.widthPts) if (meta_term and meta_term.widthPts) else (150.0 / 72.0)
                            t_sy = (meta_term.heightPx / meta_term.heightPts) if (meta_term and meta_term.heightPts) else (150.0 / 72.0)
                            if term_rects:
                                tr = term_rects[-1]
                                await tx.boundingbox.create(
                                    data={
                                        "evidenceItem": {"connect": {"id": finding.id}},
                                        "pageNumber": last_page_num,
                                        "x": float(tr.x0 * t_sx),
                                        "y": float(tr.y0 * t_sy),
                                        "width": float((tr.x1 - tr.x0) * t_sx),
                                        "height": float((tr.y1 - tr.y0) * t_sy),
                                        "xPts": float(tr.x0),
                                        "yPts": float(tr.y0),
                                        "widthPts": float(tr.x1 - tr.x0),
                                        "heightPts": float(tr.y1 - tr.y0),
                                        "label": f"Terminal Ledger PKR {previous_balance:,.2f}",
                                        "color": "#dc2626",
                                    }
                                )
                            else:
                                p_w = meta_term.widthPx if meta_term else 1240.0
                                p_h = meta_term.heightPx if meta_term else 1755.0
                                await tx.boundingbox.create(
                                    data={
                                        "evidenceItem": {"connect": {"id": finding.id}},
                                        "pageNumber": last_page_num,
                                        "x": 50.0,
                                        "y": float(p_h - 220.0),
                                        "width": float(p_w - 100.0),
                                        "height": 45.0,
                                        "label": f"Terminal Ledger PKR {previous_balance:,.2f} (Page {last_page_num})",
                                        "color": "#dc2626",
                                    }
                                )

                        stage_findings.append({
                            "id": finding.id,
                            "rule_id": "RULE_PK_CLOSING_BALANCE_MISMATCH",
                            "severity": finding.severity,
                            "page": last_page_num,
                            "title": finding.title,
                        })

                # Check 2: Macro Mathematical Balance Formula (Opening + Credits - Debits = Closing)
                if (
                    stated_opening is not None
                    and stated_closing is not None
                    and stated_credits is not None
                    and stated_debits is not None
                ):
                    expected_closing = stated_opening + stated_credits - stated_debits
                    diff_macro = abs(stated_closing - expected_closing)
                    if diff_macro > Decimal("0.01"):
                        discrepancy = stated_closing - expected_closing

                        sum_rects = []
                        target_sum_page = 0
                        for p_i in range(len(pdf_doc)):
                            sum_rects = (
                                pdf_doc[p_i].search_for("Closing Balance")
                                or pdf_doc[p_i].search_for("Total Credit")
                                or pdf_doc[p_i].search_for("Total Debit")
                            )
                            if sum_rects:
                                target_sum_page = p_i
                                break
                        summary_page_num = target_sum_page + 1

                        finding = await tx.evidenceitem.create(
                            data={
                                "document": {"connect": {"id": doc.id}},
                                "pipelineStage": {"connect": {"id": pipeline_stage_id}},
                                "category": "MATHEMATICAL_MISMATCH",
                                "severity": "CRITICAL",
                                "ruleId": "RULE_PK_STATEMENT_SUMMARY_TAMPER",
                                "riskPoints": 50,
                                "title": "Statement Header Summary Arithmetic Inconsistency",
                                "description": (
                                    f"Statement summary figures violate the fundamental banking identity "
                                    f"(Opening Balance + Total Credits - Total Debits = Closing Balance): "
                                    f"Stated Opening (PKR {stated_opening:,.2f}) + Total Credits (PKR {stated_credits:,.2f}) "
                                    f"- Total Debits (PKR {stated_debits:,.2f}) = Expected Closing PKR {expected_closing:,.2f}, "
                                    f"but statement reports Closing Balance PKR {stated_closing:,.2f}. "
                                    f"Discrepancy: PKR {discrepancy:+,.2f}. This proves forged or tampered summary figures."
                                ),
                                "isDeterministic": True,
                                "pageNumber": summary_page_num,
                                "expectedValue": f"PKR {expected_closing:,.2f}",
                                "actualValue": f"PKR {stated_closing:,.2f}",
                                "discrepancy": f"PKR {discrepancy:+,.2f}",
                                "technicalDetails": Json({
                                    "anchor_type": "STATEMENT_SUMMARY",
                                    "stated_opening": str(stated_opening),
                                    "stated_credits": str(stated_credits),
                                    "stated_debits": str(stated_debits),
                                    "stated_closing": str(stated_closing),
                                    "expected_closing": str(expected_closing),
                                    "discrepancy": str(discrepancy),
                                    "summary_page": summary_page_num,
                                }),
                            }
                        )

                        if sum_rects:
                            r = sum_rects[0]
                            meta = page_meta_map.get(summary_page_num)
                            sx = (meta.widthPx / meta.widthPts) if (meta and meta.widthPts) else (150.0 / 72.0)
                            sy = (meta.heightPx / meta.heightPts) if (meta and meta.heightPts) else (150.0 / 72.0)
                            w_pts = r.x1 - r.x0
                            h_pts = r.y1 - r.y0
                            await tx.boundingbox.create(
                                data={
                                    "evidenceItem": {"connect": {"id": finding.id}},
                                    "pageNumber": summary_page_num,
                                    "x": float(r.x0 * sx),
                                    "y": float(r.y0 * sy),
                                    "width": float(w_pts * sx),
                                    "height": float(h_pts * sy),
                                    "xPts": float(r.x0),
                                    "yPts": float(r.y0),
                                    "widthPts": float(w_pts),
                                    "heightPts": float(h_pts),
                                    "label": "Summary Arithmetic Mismatch",
                                    "color": "#dc2626",
                                }
                            )

                        stage_findings.append({
                            "id": finding.id,
                            "rule_id": "RULE_PK_STATEMENT_SUMMARY_TAMPER",
                            "severity": finding.severity,
                            "page": summary_page_num,
                            "title": finding.title,
                        })

                # ─────────────────────────────────────────────────────────────
                # 5. SBP AML/CFT & Customer Due Diligence (CDD) Screening
                # ─────────────────────────────────────────────────────────────
                if doc.documentType in ("BANK_STATEMENT", "DIGITAL_WALLET_LEDGER"):
                    try:
                        from app.modules.bank_statements.engines.sanctions_screening import perform_sbp_cdd_screening
                        tx_rows = ledger_sm.get_ledger_rows() if ledger_sm is not None else []
                        aml_res = perform_sbp_cdd_screening(
                            all_text=all_text,
                            transactions=tx_rows,
                            customer_name_hint=None,
                            cnic_hint=None,
                        )
                        aml_cdd_summary = aml_res

                        for aml_f in aml_res.get("findings", []):
                            r_id = aml_f.get("rule_id", "RULE_AML_CDD_CLEARED")
                            if r_id == "RULE_AML_HIGH_RISK_NARRATION":
                                red_flags = aml_f.get("technical_details", {}).get("red_flags", [])
                                flagged_pages = sorted(list(set(r.get("page_number", 1) for r in red_flags if r.get("page_number"))))
                                is_multi_page = len(flagged_pages) > 1
                                f_anchor_type = "MULTI_PAGE_SPAN" if is_multi_page else "TABLE_ROW"
                                f_page_number = flagged_pages[-1] if flagged_pages else 1

                                anchors = []
                                for r in red_flags:
                                    p = r.get("page_number", 1)
                                    row = r.get("row_number")
                                    term = r.get("matched_term", "Red Flag")
                                    label = f"P.{p} Row {row}: {term}" if row else f"P.{p}: {term}"
                                    anchors.append({
                                        "pageNumber": p,
                                        "rowNumber": row,
                                        "label": label,
                                        "type": "TABLE_ROW",
                                        "matched_term": term,
                                        "category": r.get("category"),
                                    })

                                tech_details = {
                                    **aml_f.get("technical_details", {}),
                                    "anchor_type": f_anchor_type,
                                    "anchors": anchors,
                                    "page_start": flagged_pages[0] if flagged_pages else 1,
                                    "last_page": flagged_pages[-1] if flagged_pages else 1,
                                    "flagged_pages": flagged_pages,
                                    "flagged_count": len(red_flags),
                                }
                            else:
                                f_anchor_type = "DOCUMENT_HEADER"
                                f_page_number = 1
                                tech_details = {
                                    **aml_f.get("technical_details", {}),
                                    "anchor_type": f_anchor_type,
                                }

                            finding = await tx.evidenceitem.create(
                                data={
                                    "document": {"connect": {"id": doc.id}},
                                    "pipelineStage": {"connect": {"id": pipeline_stage_id}},
                                    "category": aml_f.get("category", "TRANSACTION_FORMAT_VIOLATION"),
                                    "severity": aml_f.get("severity", "INFO"),
                                    "ruleId": r_id,
                                    "riskPoints": aml_f.get("risk_points", 0),
                                    "title": aml_f.get("title", "SBP CDD Screening"),
                                    "description": aml_f.get("description", ""),
                                    "isDeterministic": True,
                                    "pageNumber": f_page_number,
                                    "expectedValue": aml_f.get("expected_value"),
                                    "actualValue": aml_f.get("actual_value"),
                                    "discrepancy": aml_f.get("discrepancy"),
                                    "technicalDetails": Json(tech_details),
                                }
                            )
                            stage_findings.append({
                                "id": finding.id,
                                "rule_id": r_id,
                                "severity": finding.severity,
                                "page": f_page_number,
                                "title": finding.title,
                            })
                    except Exception as aml_err:
                        logger.warning(f"SBP CDD / AML screening error: {aml_err}")

                # ─────────────────────────────────────────────────────────────
                # 7. In-Place Statement Tampering Detection
                # ─────────────────────────────────────────────────────────────
                if doc.documentType in ("BANK_STATEMENT", "DIGITAL_WALLET_LEDGER"):
                    try:
                        b_code = "MEEZAN" if ("MEEZAN" in all_text.upper() or (primary_iban_info and primary_iban_info.get("bank_code") == "MEZN")) else "OTHER"
                        for p_idx in range(len(pdf_doc)):
                            page_obj = pdf_doc[p_idx]
                            curr_page_num = p_idx + 1
                            inplace_findings = []
                            inplace_findings.extend(detect_stream_displacement(page_obj, curr_page_num))
                            inplace_findings.extend(detect_whiteout_patch(page_obj, curr_page_num))
                            inplace_findings.extend(detect_comma_inconsistency(page_obj, curr_page_num, bank_code=b_code))
                            inplace_findings.extend(detect_slot_width_overflow(page_obj, curr_page_num, bank_code=b_code))

                            for ip_f in inplace_findings:
                                finding = await tx.evidenceitem.create(
                                    data={
                                        "document": {"connect": {"id": doc.id}},
                                        "pipelineStage": {"connect": {"id": pipeline_stage_id}},
                                        "category": ip_f["category"],
                                        "severity": ip_f["severity"],
                                        "ruleId": ip_f["rule_id"],
                                        "riskPoints": ip_f["risk_points"],
                                        "title": ip_f["title"],
                                        "description": ip_f["description"],
                                        "isDeterministic": ip_f.get("is_deterministic", False),
                                        "confidence": ip_f.get("confidence", 0.8),
                                        "pageNumber": curr_page_num,
                                        "expectedValue": ip_f.get("expected_value"),
                                        "actualValue": ip_f.get("actual_value"),
                                        "discrepancy": ip_f.get("discrepancy"),
                                        "technicalDetails": Json(ip_f.get("technical_details", {})),
                                    }
                                )
                                bbox = ip_f.get("bbox")
                                if bbox:
                                    p_meta = page_meta_map.get(curr_page_num)
                                    p_sx = (p_meta.widthPx / p_meta.widthPts) if (p_meta and p_meta.widthPts) else (150.0 / 72.0)
                                    p_sy = (p_meta.heightPx / p_meta.heightPts) if (p_meta and p_meta.heightPts) else (150.0 / 72.0)
                                    w_pts = bbox[2] - bbox[0]
                                    h_pts = bbox[3] - bbox[1]
                                    await tx.boundingbox.create(
                                        data={
                                            "evidenceItem": {"connect": {"id": finding.id}},
                                            "pageNumber": curr_page_num,
                                            "x": float(bbox[0] * p_sx),
                                            "y": float(bbox[1] * p_sy),
                                            "width": float(w_pts * p_sx),
                                            "height": float(h_pts * p_sy),
                                            "xPts": float(bbox[0]),
                                            "yPts": float(bbox[1]),
                                            "widthPts": float(w_pts),
                                            "heightPts": float(h_pts),
                                            "label": ip_f.get("title"),
                                            "color": "#f59e0b" if ip_f["severity"] in ("LOW", "MEDIUM") else "#dc2626",
                                        }
                                    )
                                stage_findings.append({
                                    "id": finding.id,
                                    "rule_id": ip_f["rule_id"],
                                    "severity": finding.severity,
                                    "page": curr_page_num,
                                    "title": finding.title,
                                })
                    except Exception as inplace_err:
                        logger.warning(f"In-place tampering detection error: {inplace_err}")

                pdf_doc.close()

            duration_ms = int((time.perf_counter() - start_time) * 1000)
            has_bank_statement = any(d.documentType in ("BANK_STATEMENT", "DIGITAL_WALLET_LEDGER") for d in pdf_docs)
            has_identity_doc = any(d.documentType == "IDENTITY_DOCUMENT" for d in pdf_docs)
            has_fbr_doc = any(d.documentType in ("SALARY_SLIP", "TAX_RETURN") for d in pdf_docs)
            output_payload = {
                "findings_count": len(stage_findings),
                "findings": stage_findings,
                "duration_ms": duration_ms,
                "reconciled": not any(
                    "MISMATCH" in f.get("rule_id", "") or "RECONCILIATION_FAIL" in f.get("rule_id", "")
                    for f in stage_findings
                ),
                "skipped": not (has_bank_statement or has_identity_doc or has_fbr_doc),
                "bypass_reason": (
                    f"Document classified as {pdf_docs[0].documentType if pdf_docs else 'UTILITY_BILL'}. "
                    "Non-financial documents bypass ledger reconciliation."
                ) if not (has_bank_statement or has_identity_doc or has_fbr_doc) else None,
                "stated_opening": float(stated_opening) if stated_opening is not None else None,
                "implied_opening": float(ledger_sm.implied_opening) if (ledger_sm is not None and ledger_sm.implied_opening is not None) else (float(stated_opening) if stated_opening is not None else None),
                "opening_discrepancy": float(stated_opening - ledger_sm.implied_opening) if (ledger_sm is not None and stated_opening is not None and ledger_sm.implied_opening is not None) else None,
                "stated_closing": float(stated_closing) if stated_closing is not None else None,
                "implied_closing": float(ledger_sm.running_balance) if (ledger_sm is not None and ledger_sm.running_balance is not None) else None,
                "closing_discrepancy": float(stated_closing - ledger_sm.running_balance) if (ledger_sm is not None and stated_closing is not None and ledger_sm.running_balance is not None) else None,
                "iban": primary_iban_info,
                "rows": ledger_sm.get_ledger_rows() if ledger_sm is not None else [],
                "bank_template_verification": template_eval_summary,
                "aml_cdd_screening": aml_cdd_summary,
                "cnic_verification": cnic_verification_summary,
                "fbr_tax_verification": fbr_tax_summary,
            }

            await tx.pipelinestage.update(
                where={"id": pipeline_stage_id},
                data={
                    "status": "COMPLETED",
                    "durationMs": duration_ms,
                    "completedAt": datetime.now(timezone.utc),
                    "outputPayload": Json(output_payload),
                },
            )
            return output_payload

        except Exception as exc:
            duration_ms = int((time.perf_counter() - start_time) * 1000)
            try:
                await tx.pipelinestage.update(
                    where={"id": pipeline_stage_id},
                    data={
                        "status": "FAILED",
                        "durationMs": duration_ms,
                        "completedAt": datetime.now(timezone.utc),
                        "errorMessage": str(exc),
                        "errorStack": exc.__class__.__name__,
                    },
                )
            except Exception:
                pass
            raise


@celery_app.task(
    name="app.modules.bank_statements.stages.ledger_audit",
    bind=True,
    max_retries=3,
    default_retry_delay=30,
)
def run(
    self,
    pipeline_run_id: str,
    pipeline_stage_id: str,
    org_id: str,
    investigation_id: str,
    document_id: str | None = None,
) -> dict:
    """Celery task entry point for Stage 6."""
    import asyncio
    return asyncio.run(
        process_financial(
            pipeline_run_id, pipeline_stage_id, org_id, investigation_id, document_id
        )
    )
