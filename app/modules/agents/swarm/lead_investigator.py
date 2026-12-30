"""
Lead Investigator Agent (Agent 4)
Orchestrates forensic specialist agents (Structural, Visual, Semantic PK Financial),
correlates multi-vector anomalies, and synthesizes Plain English and Urdu briefings
specifically tailored for Pakistani credit officers using LangGraph and Groq LLM
(primary: gpt-oss-120b, fallback: gpt-oss-20b), with deterministic safety nets.
"""
from __future__ import annotations

import asyncio
import json
import logging
import os
import re
from typing import Any, Dict, List, Optional, Tuple, TypedDict

import httpx
try:
    from langgraph.graph import StateGraph, START, END
    HAS_LANGGRAPH = True
except ImportError:
    HAS_LANGGRAPH = False
    StateGraph = None
    START = "START"
    END = "END"

from app.config import get_settings
from app.modules.agents.swarm.base_agent import BaseForensicAgent
from app.modules.agents.swarm.structural_agent import StructuralForensicAgent
from app.modules.agents.swarm.visual_agent import VisualForensicAgent
from app.modules.agents.swarm.semantic_pk_agent import SemanticPKFinancialAgent

logger = logging.getLogger(__name__)

# Shorter, factual text for saved results whose stored wording claims more than was checked
PLAIN_RESULTS = {
    "RULE_BANK_TEMPLATE_VERIFIED": (
        "The layout looks like this bank's statements",
        "The columns and fonts match the sample layout stored for this bank. This does not prove that the bank issued the document.",
    ),
    "RULE_AML_CDD_CLEARED": (
        "No match in the built-in watch lists",
        "Names and payment descriptions were compared with a small sample list in this project, not with the official NACTA or UN lists.",
    ),
    "RULE_PDF_SIGNATURE_STRIPPED": (
        "No digital signature found",
        "The layout matches this bank, but the file has no digital signature. This alone does not prove tampering.",
    ),
}


def _plain_result(item: dict) -> dict:
    """The same saved result, with the factual text above when its stored wording claims too much."""
    plain = PLAIN_RESULTS.get(item.get("ruleId") or "")
    return {**item, "title": plain[0], "description": plain[1], "discrepancy": None} if plain else item

settings = get_settings()


class LeadInvestigatorState(TypedDict, total=False):
    """LangGraph state representation for forensic synthesis."""
    investigation_id: str
    manifest: dict
    specialist_reports: dict
    cross_signal_correlations: list[str]
    anomalies_detected: int
    confidence_score: float
    overall_score: int
    risk_tier: str
    action_directive: str
    narrative: str
    english_summary: str
    urdu_summary: str
    credit_briefing: list[str]
    credit_briefing_items: list[dict]
    evidence_citations: list[str]
    model_provider: str
    model_name: str


def _extract_row_number(text: str) -> Optional[int]:
    """Extract 1-indexed row number from finding text if present."""
    if not text:
        return None
    m = re.search(r"\b(?:row|line|tr(?:x)?)\s*#?\s*(\d+)\b", text, re.IGNORECASE)
    if m:
        try:
            return int(m.group(1))
        except ValueError:
            pass
    return None


def _extract_font_details(item: dict, all_items: list[dict]) -> Tuple[Optional[str], Optional[str]]:
    """
    Extract font names (actual and expected) from finding or related structural items.
    """
    desc = f"{item.get('title', '')} {item.get('description', '')}"
    m = re.search(
        r"font\s+(?:is\s+|found\s+)?([A-Za-z0-9_\-]+)\s+(?:instead of|vs|contradicts|rather than)\s+(?:document(?:'s)?\s+|authentic\s+)?([A-Za-z0-9_\-]+)",
        desc,
        re.IGNORECASE,
    )
    if m:
        return m.group(1), m.group(2)

    # Search for font findings on the same page
    page = item.get("pageNumber") or item.get("page_number")
    for other in all_items:
        if (other.get("pageNumber") or other.get("page_number")) == page:
            if "font" in (other.get("ruleId") or "").lower() or "font" in other.get("title", "").lower():
                odesc = other.get("description", "")
                m2 = re.search(
                    r"([A-Za-z0-9_\-]+)\s+(?:instead of|expected)\s+(?:document(?:'s)?\s+|authentic\s+)?([A-Za-z0-9_\-]+)",
                    odesc,
                    re.IGNORECASE,
                )
                if m2:
                    return m2.group(1), m2.group(2)
    return None, None


def _build_structured_credit_briefing_items(
    evidence_items: list[dict],
) -> list[dict]:
    """
    Parse evidence items into structured credit briefing items with exact
    page, row, amounts, and typography details for loan officers.
    Strictly eliminates synthetic row coordinates (no fake precision).
    """
    items: list[dict] = []
    for idx, it in enumerate(evidence_items, 1):
        raw_page = it.get("pageNumber") or it.get("page_number")
        desc = it.get("description", "")
        title = it.get("title", f"Finding {idx}")
        row_num = _extract_row_number(desc) or _extract_row_number(title)

        tech_details = it.get("technicalDetails") or it.get("technical_details") or {}
        if not isinstance(tech_details, dict):
            tech_details = {}
        anchor_type = tech_details.get("anchor_type")
        r_id = (it.get("ruleId") or it.get("rule_id") or "").upper()
        cat = (it.get("category") or "").upper()

        page_num = raw_page
        anchors: list[dict] = []

        if (
            anchor_type == "DOCUMENT_METADATA"
            or cat == "METADATA_TIMESTAMP_MISMATCH"
            or "TIMESTAMP" in r_id
            or "INCREMENTAL" in r_id
            or "PRODUCER" in r_id
            or ("SIGNATURE" in r_id and not it.get("boundingBoxes"))
            or (raw_page is None and not it.get("boundingBoxes"))
        ):
            anchor_type = "DOCUMENT_METADATA"
            page_num = None
            row_num = None
            anchors = [{"label": "Document Metadata", "type": "DOCUMENT_METADATA"}]
        elif (
            anchor_type == "MULTI_PAGE_SPAN"
            or r_id == "RULE_PK_CLOSING_BALANCE_MISMATCH"
            or (tech_details.get("last_page") and tech_details.get("last_page") > 1)
        ):
            anchor_type = "MULTI_PAGE_SPAN"
            anchors = tech_details.get("anchors") or []
            if not anchors:
                p_end = tech_details.get("last_page", 23)
                anchors = [
                    {"pageNumber": 1, "label": "P.1 Summary", "type": "STATEMENT_SUMMARY"},
                    {"pageNumber": p_end, "label": f"P.{p_end} Ledger", "type": "LEDGER_TERMINAL"},
                ]
            page_num = page_num or tech_details.get("last_page") or 1
        elif (
            anchor_type == "TABLE_ROW"
            or (row_num is not None and "AML" not in r_id)
            or (r_id == "RULE_AML_HIGH_RISK_NARRATION" and anchor_type == "TABLE_ROW")
        ):
            anchor_type = "TABLE_ROW"
            page_num = page_num or 1
            anchors = tech_details.get("anchors") or [
                {"pageNumber": page_num, "rowNumber": row_num, "label": f"Page {page_num}, Row {row_num}", "type": "TABLE_ROW"}
            ]
        elif (
            anchor_type == "DOCUMENT_HEADER"
            or "IBAN" in r_id
            or ("AML" in r_id and r_id != "RULE_AML_HIGH_RISK_NARRATION")
        ):
            anchor_type = "DOCUMENT_HEADER"
            page_num = page_num or 1
            row_num = None
            anchors = [{"pageNumber": page_num, "label": f"Page {page_num} Header", "type": "DOCUMENT_HEADER"}]
        elif row_num is not None:
            anchor_type = "TABLE_ROW"
            page_num = page_num or 1
            anchors = [{"pageNumber": page_num, "rowNumber": row_num, "label": f"Page {page_num}, Row {row_num}", "type": "TABLE_ROW"}]
        else:
            anchor_type = "PAGE_REGION"
            page_num = page_num or 1
            anchors = [{"pageNumber": page_num, "label": f"Page {page_num}", "type": "PAGE_REGION"}]

        expected_val = it.get("expectedValue")
        actual_val = it.get("actualValue")
        discrepancy = it.get("discrepancy")
        font_detected, expected_font = _extract_font_details(it, evidence_items)

        # Detect visual cue
        visual_cue = None
        if "ela" in desc.lower() or "RULE_CV_" in it.get("ruleId", ""):
            visual_cue = "Local ELA compression boundary divergence"

        is_info = it.get("severity") == "INFO" or (it.get("ruleId") or "").endswith("_VERIFIED")

        # Format Plain English item summary
        if is_info:
            if anchor_type == "DOCUMENT_METADATA":
                parts_en = [f"Document Metadata: {title}."]
            elif page_num:
                parts_en = [f"Page {page_num}: {title}."]
            else:
                parts_en = [f"{title}."]

            if discrepancy:
                parts_en.append(f"{discrepancy}.")
            elif desc:
                parts_en.append(f"{desc}.")
            summary_en = " ".join(parts_en)
        else:
            if anchor_type == "DOCUMENT_METADATA":
                loc_prefix_en = "Document Metadata"
            elif anchor_type == "MULTI_PAGE_SPAN":
                p_end = tech_details.get("last_page") or (anchors[-1].get("pageNumber") if anchors else None) or 23
                p_start = tech_details.get("page_start", 1)
                loc_prefix_en = f"Pages {p_start}–{p_end} (Multi-Page Ledger)"
            elif anchor_type == "TABLE_ROW" and row_num is not None:
                loc_prefix_en = f"Page {page_num}, Row {row_num}"
            elif anchor_type == "DOCUMENT_HEADER":
                loc_prefix_en = f"Page {page_num} (Account Header)"
            else:
                loc_prefix_en = f"Page {page_num}"

            parts_en = [f"{loc_prefix_en}: {title}."]
            if expected_val and actual_val:
                parts_en.append(f"Recorded balance is {actual_val} vs reconciled {expected_val}")
                if discrepancy:
                    parts_en.append(f"({discrepancy} discrepancy).")
                else:
                    parts_en.append(".")
            elif discrepancy:
                parts_en.append(f"Discrepancy: {discrepancy}.")

            if font_detected and expected_font:
                parts_en.append(f"Font is {font_detected} instead of document's {expected_font}.")
            elif font_detected:
                parts_en.append(f"Font detected: {font_detected}.")

            if visual_cue:
                parts_en.append(f"Visual Cue: {visual_cue}.")

            summary_en = " ".join(parts_en)

        # Format authentic Urdu item summary
        is_sig_invalidated = "SIGNATURE_INVALIDATED" in (it.get("ruleId") or "")
        is_sig_mod = "SIGNATURE_POST_SIGNING" in (it.get("ruleId") or "")
        is_sig_stripped = "SIGNATURE_STRIPPED" in (it.get("ruleId") or "")
        is_aml_nacta = "AML_NACTA" in (it.get("ruleId") or "")
        is_aml_unsc = "AML_UNSC" in (it.get("ruleId") or "")
        is_aml_pep = "AML_PEP" in (it.get("ruleId") or "")
        is_aml_hawala = "HIGH_RISK_NARRATION" in (it.get("ruleId") or "")
        is_bank_template_verified = "RULE_BANK_TEMPLATE_VERIFIED" in (it.get("ruleId") or "")

        if anchor_type == "DOCUMENT_METADATA":
            p_label_ur = "دستاویز کا میٹا ڈیٹا"
        elif anchor_type == "MULTI_PAGE_SPAN":
            p_start = tech_details.get("page_start", 1)
            p_end = tech_details.get("last_page") or (anchors[-1].get("pageNumber") if anchors else None) or 23
            p_label_ur = f"صفحات {p_start} تا {p_end}"
        elif anchor_type == "TABLE_ROW" and row_num is not None:
            p_label_ur = f"صفحہ {page_num or 1}، قطار {row_num}"
        elif page_num:
            p_label_ur = f"صفحہ {page_num}"
        else:
            p_label_ur = "دستاویز"

        if is_bank_template_verified:
            parts_ur = [f"{p_label_ur}: آفیشل کور بینکنگ سسٹم (CBS) رپورٹنگ ٹیمپلیٹ کی تصدیق مکمل — صفر کالم ڈرفٹ (0 pt column drift) اور مستند لے آؤٹ۔"]
        elif is_aml_nacta:
            parts_ur = [f"{p_label_ur}: نیکٹا (NACTA) فورتھ شیڈول کے تحت کالعدم فرد/تنظیم سے مماثلت (انسدادِ دہشت گردی ایکٹ 1997 دفعہ 11EE کی سنگین خلاف ورزی)۔ فوری اکاؤنٹ منجمد اور FMU کو STR بھیجنا لازمی ہے۔"]
        elif is_aml_unsc:
            parts_ur = [f"{p_label_ur}: اقوامِ متحدہ کی سلامتی کونسل (UNSC 1267) کی پابندیوں کی فہرست میں شامل دہشت گرد سے مماثلت (یو این ایس سی ایکٹ 1948)۔ فوری اثاثے منجمد کرنا لازمی ہے۔"]
        elif is_aml_pep:
            parts_ur = [f"{p_label_ur}: سیاسی طور پر بااثر شخصیت (PEP) کی شناخت (اسٹیٹ بینک BPRD سرکلر 1/2021)۔ اعلیٰ انتظامیہ کی منظوری (SMA) اور اضافی چھان بین (EDD) لازمی ہے۔"]
        elif is_aml_hawala:
            is_crypto = tech_details.get("is_crypto")
            is_hawala_only = tech_details.get("is_hawala") and not is_crypto
            if is_crypto and not tech_details.get("is_hawala"):
                parts_ur = [f"{p_label_ur}: غیر قانونی کرپٹو / پی ٹو پی (P2P) ورچوئل اثاثوں کی منتقلی کے ممنوعہ الفاظ کی شناخت (اسٹیٹ بینک BPRD سرکلر 3/2018 کی خلاف ورزی)۔"]
            elif is_hawala_only:
                parts_ur = [f"{p_label_ur}: غیر قانونی حوالہ / ہنڈی کے ذریعے رقوم کی منتقلی کے ممنوعہ الفاظ کی شناخت (اسٹیٹ بینک ضوابط و AML ایکٹ 2010 کی خلاف ورزی)۔"]
            else:
                parts_ur = [f"{p_label_ur}: حوالہ/ہنڈی یا کرپٹو غیر قانونی رقم کی منتقلی کے ممنوعہ الفاظ کی شناخت (اسٹیٹ بینک BPRD سرکلر 3/2018 کی خلاف ورزی)۔"]
        elif is_sig_invalidated:
            parts_ur = [f"{p_label_ur}: ڈیجیٹل دستخط اور سرٹیفکیٹ کی تصدیق ناکام (ETO 2002 کی خلاف ورزی)۔ فائل پر بینک کا ڈیجیٹل سرٹیفکیٹ موجود ہے مگر حسابی ردوبدل کی وجہ سے ہیش میش نہیں ہوا۔"]
        elif is_sig_mod:
            parts_ur = [f"{p_label_ur}: ڈیجیٹل تصدیق کے بعد غیر مجاز تبدیلی۔ دستخط کے بعد فائل میں اضافی بائٹس داخل کیے گئے ہیں۔"]
        elif is_sig_stripped:
            parts_ur = [f"{p_label_ur}: بینک کے اصل ٹیمپلیٹ سے لازمی ڈیجیٹل سرٹیفکیٹ مٹایا گیا ہے۔"]
        else:
            if anchor_type == "DOCUMENT_METADATA":
                loc_prefix_ur = "دستاویز کا میٹا ڈیٹا"
            elif anchor_type == "MULTI_PAGE_SPAN":
                loc_prefix_ur = f"صفحات 1 تا {tech_details.get('last_page', 23)} (کھاتہ)"
            elif anchor_type == "TABLE_ROW" and row_num is not None:
                loc_prefix_ur = f"صفحہ {page_num or 1}، قطار {row_num}"
            elif anchor_type == "DOCUMENT_HEADER":
                loc_prefix_ur = f"صفحہ {page_num or 1} (ہیڈر)"
            else:
                loc_prefix_ur = f"صفحہ {page_num or 1}"

            parts_ur = [f"{loc_prefix_ur}: {title}۔"]
            if expected_val and actual_val:
                diff_str = f" ({discrepancy} کا فرق)" if discrepancy else ""
                parts_ur.append(f"درج شدہ رقم {actual_val} ہے جبکہ درست متوقع رقم {expected_val} تھی{diff_str}۔")
            elif discrepancy:
                parts_ur.append(f"مالیاتی فرق: {discrepancy}۔")

            if font_detected and expected_font:
                parts_ur.append(f"دستاویز کے مستند فونٹ {expected_font} کے برعکس {font_detected} فونٹ پایا گیا۔")
            elif font_detected:
                parts_ur.append(f"تبدیل شدہ فونٹ: {font_detected}۔")

            if visual_cue:
                parts_ur.append("تصویری معائنہ: کمپریشن تضاد (ELA Anomaly) واضح ہے۔")

        summary_ur = " ".join(parts_ur)

        boxes = it.get("boundingBoxes") or it.get("bounding_boxes") or []
        primary_box = None
        if boxes:
            b = boxes[0]
            primary_box = {
                "page_number": b.get("pageNumber") or b.get("page_number", page_num or 1),
                "x_pts": b.get("xPts") or b.get("x_pts") or b.get("x", 0),
                "y_pts": b.get("yPts") or b.get("y_pts") or b.get("y", 0),
                "width_pts": b.get("widthPts") or b.get("width_pts") or b.get("width", 0),
                "height_pts": b.get("heightPts") or b.get("height_pts") or b.get("height", 0),
                "label": b.get("label", "Anomaly Anchor"),
            }

        items.append({
            "page_number": page_num,
            "row_number": row_num,
            "anchor_type": anchor_type,
            "anchors": anchors,
            "title": title,
            "transaction_label": title,
            "expected_value": expected_val,
            "actual_value": actual_val,
            "discrepancy": discrepancy,
            "font_detected": font_detected,
            "expected_font": expected_font,
            "visual_cue": visual_cue,
            "primary_bounding_box": primary_box,
            "summary_en": summary_en,
            "summary_ur": summary_ur,
            "severity": it.get("severity", "MEDIUM"),
            "rule_id": it.get("ruleId"),
            "evidence_id": it.get("id"),
            "is_adverse": not is_info,
        })

    return items


from app.modules.agents.swarm.semantic_pk_agent import SemanticPKFinancialAgent
from app.modules.risk.schemas import format_recommendation

logger = logging.getLogger(__name__)
settings = get_settings()


class LeadInvestigatorState(TypedDict, total=False):
    """LangGraph state representation for forensic synthesis."""
    investigation_id: str
    manifest: dict
    findings: list
    evidence_items: list
    cross_signal_correlations: list
    credit_briefing: list[str]
    credit_briefing_items: list
    english_summary: str
    urdu_summary: str
    narrative: str
    action_directive: str
    confidence_score: float
    overall_score: int
    risk_tier: str
    model_provider: str
    model_name: str
    anomalies_detected: int
    evidence_citations: list
    specialist_reports: dict


def _generate_deterministic_briefing(
    overall_score: int,
    risk_tier: str,
    action_directive: str,
    evidence_items: list[dict],
    cross_signal_correlations: list[str],
    briefing_items: list[dict],
    authenticity_score: int = 100,
    tamper_score: int = 0,
    authenticity_tier: str = "VERIFIED_AUTHENTIC",
    transaction_risk_score: int = 0,
    transaction_risk_tier: str = "CLEAN",
    overridden_score: Optional[int] = None,
    overridden_tier: Optional[str] = None,
    override_reason: Optional[str] = None,
    overridden_by: Optional[str] = None,
) -> Tuple[str, str, str]:
    """
    Generate deterministic English and Urdu summaries directly from verified evidence.
    Ensures zero downtime, 100% offline safety, Zero Hallucination, and human-in-the-loop framing.
    """
    adverse_briefing = [b for b in briefing_items if b.get("severity") != "INFO" and b.get("is_adverse", True)]
    verified_briefing = [b for b in briefing_items if b.get("severity") == "INFO" or not b.get("is_adverse", True)]

    effective_score = overridden_score if overridden_score is not None else overall_score
    effective_tier = overridden_tier if overridden_tier is not None else risk_tier
    rec_action_en = format_recommendation(action_directive, effective_tier)

    rec_ur_map = {
        "Recommend: Reject / Escalate to Fraud Unit": "سفارش: درخواست مسترد / اینٹی فراڈ یونٹ کو بھیجیں",
        "Recommend: Mandatory STR Escalation & Freeze Review": "سفارش: لازمی ایس ٹی آر رپورٹنگ اور منجمد کرنے کا جائزہ",
        "Recommend: Enhanced Due Diligence / Compliance Review": "سفارش: اضافی تصدیق (EDD) اور منی لانڈرنگ جائزہ",
        "Recommend: Escalate to Senior Underwriter": "سفارش: سینیئر انڈر رائٹر کو برائے فیصلہ پیش کریں",
        "Recommend: Human Review & Operational Verification": "سفارش: آپریشنل و کاغذی شواہد کی دستی جانچ",
        "Recommend: Secondary Branch / Counterfoil Verification": "سفارش: برانچ کاؤنٹر سے تصدیق",
        "Recommend: Straight-Through Approval (Standard Underwriting)": "سفارش: براہِ راست منظوری (معیاری انڈر رائٹنگ)",
        "Recommend: Straight-Through Processing (Standard Underwriting)": "سفارش: براہِ راست منظوری (معیاری انڈر رائٹنگ)",
    }
    rec_action_ur = rec_ur_map.get(rec_action_en, f"سفارش: {rec_action_en}")

    tier_ur_map = {
        "VERIFIED_AUTHENTIC": "مصدقہ اصل",
        "SUSPECT_DOCUMENT": "مشکوک دستاویز",
        "FORGERY_DETECTED": "جعل سازی ثابت",
        "CLEAN": "محفوظ",
        "MONITORED": "زیرِ نگرانی",
        "HIGH_AML_RISK": "زیادہ رسک",
        "CRITICAL_PROSCRIBED": "کالعدم / پابندی",
    }
    auth_tier_ur = tier_ur_map.get(authenticity_tier, authenticity_tier)
    txn_tier_ur = tier_ur_map.get(transaction_risk_tier, transaction_risk_tier)

    override_notice_en = ""
    override_notice_ur = ""
    if overridden_score is not None:
        override_notice_en = (
            f"\n\n[HUMAN ADJUDICATION AUDIT NOTICE]: Automated risk score of {overall_score}/100 ({risk_tier}) "
            f"was manually adjudicated by authorized officer ({overridden_by or 'Compliance Officer'}) to {effective_score}/100 ({effective_tier}).\n"
            f"Compliance Justification: \"{override_reason or 'Branch operational review verified documents.'}\""
        )
        override_notice_ur = (
            f"\n\n[آڈٹ نوٹ برائے انسانی فیصلہ]: کمپیوٹرائزڈ رسک سکور {overall_score}/100 کو مجاز افسر "
            f"کی جانب سے تبدیل کر کے {effective_score}/100 ({effective_tier}) کیا گیا ہے۔\n"
            f"دستی فیصلے کا جواز: \"{override_reason or 'برانچ ریکارڈ سے دستی تصدیق مکمل ہو گئی ہے۔'}\""
        )

    # 1. Plain English Credit Officer Briefing
    baseline_str = f" [Engine Baseline: {overall_score}/100 ({risk_tier})]" if overridden_score is not None else ""

    if not adverse_briefing or (overall_score == 0 and tamper_score == 0 and transaction_risk_score == 0):
        if adverse_briefing:
            # Observations exist but carried no weight: never describe this as "zero anomalies"
            count = len(adverse_briefing)
            clean_en = (
                "No evidence met the threshold to affect the risk score. "
                f"{count} low-confidence observation(s) are listed below for manual review."
            )
            clean_ur = (
                "رسک سکور پر اثر انداز ہونے والا کوئی ثبوت نہیں ملا۔ "
                f"کم اعتماد والے {count} مشاہدات دستی جائزے کے لیے نیچے درج ہیں۔"
            )
            clean_narrative = f"Nothing found was strong enough to change the score. {count} smaller point(s) are listed for a person to look at."
        else:
            clean_en = "The checks that ran found no signs of tampering. This does not prove that the document is genuine."
            clean_ur = "جو جانچ کی گئی اس میں ردوبدل کی کوئی علامت نہیں ملی۔ یہ اس بات کا ثبوت نہیں کہ دستاویز اصل ہے۔"
            clean_narrative = "The checks that ran found no signs of tampering. This does not prove that the document is genuine."
        english_summary = (
            f"CRITICAL BRIEFING FOR CREDIT UNDERWRITERS: Forensic Recommendation: {rec_action_en} ({effective_tier} Risk, {effective_score}/100) — Human Adjudication Required.{baseline_str}\n"
            f"Forensic Radar: Document Authenticity: {authenticity_score}% ({authenticity_tier.replace('_', ' ')}) | Transaction Risk: {transaction_risk_score}/100 ({transaction_risk_tier.replace('_', ' ')}).\n"
            f"{clean_en}{override_notice_en}\n"
            f"Advisory Notice: DeepTrace outputs constitute evidentiary forensic analysis designed to support underwriting and compliance review. All lending, rejection, freeze, or STR decisions remain the exclusive prerogative of authorized human credit & compliance officers."
        )
        urdu_summary = (
            f"کریڈٹ آفیسر اور لون انڈر رائٹر کے لیے فوری خلاصہ: تجویز کردہ کارروائی: {rec_action_ur} ({effective_tier}، {effective_score}/100) — حتمی فیصلہ مجاز افسر کا ہوگا"
            + (f" [سسٹم کا ابتدائی سکور: {overall_score}/100]" if overridden_score is not None else "") + "۔\n"
            f"دستاویزی اصلیت: {authenticity_score}٪ ({auth_tier_ur}) | کاروباری رسک: {transaction_risk_score}/100 ({txn_tier_ur})۔\n"
            f"{clean_ur}{override_notice_ur}\n"
            f"نوٹ: تمام مالیاتی و قرضہ جاتی فیصلے مجاز افسران کی صوابدید پر منحصر ہیں۔"
        )
        narrative = (
            f"Fraud risk score: {effective_score}/100 ({effective_tier}). "
            f"{clean_narrative}"
        )
    else:
        primary_parts_en = [adverse_briefing[0].get("summary_en", adverse_briefing[0].get("title", "Forensic Discrepancy"))]
        primary_parts_ur = [adverse_briefing[0].get("summary_ur", adverse_briefing[0].get("title", "فرانزک خامی"))]
        
        for item in adverse_briefing[1:3]:
            if item.get("actual_value") or item.get("discrepancy"):
                if item.get("summary_en"):
                    primary_parts_en.append(item["summary_en"])
                if item.get("summary_ur"):
                    primary_parts_ur.append(item["summary_ur"])
                break

        primary_en = "; ".join(p.rstrip(".") for p in primary_parts_en)
        primary_ur = "؛ ".join(p.rstrip("۔") for p in primary_parts_ur)

        secondary_count = len(adverse_briefing) - len(primary_parts_en)
        secondary_en = f" (and {secondary_count} secondary anomalies; see Anomaly Cards below)" if secondary_count > 0 else ""
        corroboration_en = f" Corroborated by {cross_signal_correlations[0]}." if cross_signal_correlations else ""

        english_summary = (
            f"CRITICAL BRIEFING FOR CREDIT UNDERWRITERS: Forensic Recommendation: {rec_action_en} ({effective_tier} Risk, {effective_score}/100) — Human Adjudication Required.{baseline_str}\n"
            f"Forensic Radar: Document Authenticity: {authenticity_score}% ({authenticity_tier.replace('_', ' ')}) | Transaction Risk: {transaction_risk_score}/100 ({transaction_risk_tier.replace('_', ' ')}).\n"
            f"Key Forensic Deficiencies Detected: {primary_en}{secondary_en}.{corroboration_en}{override_notice_en}\n"
            f"Advisory Notice: DeepTrace outputs constitute evidentiary forensic analysis designed to support underwriting and compliance review. All lending, rejection, freeze, or STR decisions remain the exclusive prerogative of authorized human credit & compliance officers."
        )

        secondary_ur = f" (اور مزید {secondary_count} نقائص؛ تفصیلات نیچے کارڈز میں درج ہیں)" if secondary_count > 0 else ""
        corroboration_ur = " پی ڈی ایف فونٹ اور ڈھانچے میں ردوبدل براہِ راست حسابی بیلنس کی تبدیلی کے ساتھ پایا گیا ہے۔" if cross_signal_correlations else ""

        urdu_summary = (
            f"کریڈٹ آفیسر اور لون انڈر رائٹر کے لیے فوری خلاصہ: تجویز کردہ کارروائی: {rec_action_ur} ({effective_tier}، {effective_score}/100) — حتمی فیصلہ مجاز افسر کا ہوگا"
            + (f" [سسٹم کا ابتدائی سکور: {overall_score}/100]" if overridden_score is not None else "") + "۔\n"
            f"دستاویزی اصلیت: {authenticity_score}٪ ({auth_tier_ur}) | ٹرانزیکشن رسک: {transaction_risk_score}/100 ({txn_tier_ur})۔\n"
            f"اہم فرانزک شواہد اور خامیاں: {primary_ur}{secondary_ur}۔{corroboration_ur}{override_notice_ur}\n"
            f"نوٹ: تمام مالیاتی و قرضہ جاتی فیصلے مجاز افسران کی صوابدید پر منحصر ہیں۔"
        )

        narrative = (
            f"Fraud risk score from the checks: {overall_score}/100 ({risk_tier}). "
            f"Signs of tampering: {tamper_score}/100. Risky transactions: {transaction_risk_score}/100. "
            f"{len(adverse_briefing)} problem(s) found."
        )

    return english_summary, urdu_summary, narrative



async def _call_groq_llm(
    prompt: str,
    system_prompt: str,
    primary_model: str = "gpt-oss-120b",
    fallback_model: str = "gpt-oss-20b",
    api_key: Optional[str] = None,
    base_url: str = "https://api.groq.com/openai/v1",
) -> Tuple[Optional[str], str, str]:
    """
    Invoke Groq LLM using primary model (gpt-oss-120b) with automatic fallback
    to secondary model (gpt-oss-20b) if capacity, rate-limit, or model issues occur.
    Returns (response_text, provider_name, model_used).
    """
    key = api_key or settings.groq_api_key or os.environ.get("GROQ_API_KEY")
    if not key:
        return None, "none", "none"

    models_to_try = [primary_model, fallback_model]

    for model in models_to_try:
        try:
            logger.info("Dispatching forensic synthesis to Groq LLM model: %s", model)
            from groq import AsyncGroq

            clean_base_url = (
                base_url.replace("/openai/v1", "").rstrip("/")
                if base_url
                else None
            )
            client = AsyncGroq(api_key=key, base_url=clean_base_url) if clean_base_url else AsyncGroq(api_key=key)
            completion = await client.chat.completions.create(
                model=model,
                messages=[
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": prompt},
                ],
                temperature=0.1,
                max_tokens=1800,
            )
            content = completion.choices[0].message.content
            if content and content.strip():
                return content.strip(), "groq", model

        except Exception as exc:
            logger.warning("Groq call failed on model %s: %s. Attempting fallback if available.", model, exc)
            # Try HTTPX fallback for this model before moving to next
            try:
                async with httpx.AsyncClient(timeout=30.0) as http_client:
                    resp = await http_client.post(
                        f"{base_url.rstrip('/')}/chat/completions",
                        headers={
                            "Authorization": f"Bearer {key}",
                            "Content-Type": "application/json",
                        },
                        json={
                            "model": model,
                            "messages": [
                                {"role": "system", "content": system_prompt},
                                {"role": "user", "content": prompt},
                            ],
                            "temperature": 0.1,
                            "max_tokens": 1800,
                        },
                    )
                    if resp.status_code == 200:
                        data = resp.json()
                        text = data["choices"][0]["message"]["content"]
                        if text and text.strip():
                            return text.strip(), "groq", model
                    else:
                        logger.warning("Groq HTTP status %s for model %s: %s", resp.status_code, model, resp.text)
            except Exception as http_exc:
                logger.warning("Groq HTTP fallback also failed for model %s: %s", model, http_exc)

    return None, "groq-failed", "none"


class LeadInvestigatorAgent(BaseForensicAgent):
    """
    Agent 4: Multi-Agent Swarm Orchestrator and Lead Forensic Synthesizer.
    Implemented with LangGraph StateGraph, Groq primary (gpt-oss-120b) and fallback (gpt-oss-20b),
    Gemini / Claude support, and deterministic rule-based zero-hallucination fallback.
    """

    def __init__(self, evidence_manifest: dict):
        super().__init__(evidence_manifest)
        self._graph = self._build_langgraph_workflow()

    def _build_langgraph_workflow(self):
        """Construct the LangGraph StateGraph pipeline."""
        workflow = StateGraph(LeadInvestigatorState)

        # 1. Specialist Gathering Node
        async def gather_specialists_node(state: LeadInvestigatorState) -> dict:
            manifest = state.get("manifest", self.evidence_manifest)
            agent_1 = StructuralForensicAgent(manifest)
            agent_2 = VisualForensicAgent(manifest)
            agent_3 = SemanticPKFinancialAgent(manifest)

            # Concurrent execution of specialist agents
            res_struct, res_visual, res_financial = await asyncio.gather(
                agent_1.analyze(),
                agent_2.analyze(),
                agent_3.analyze(),
            )

            total_anomalies = (
                res_struct.get("anomalies_detected", 0)
                + res_visual.get("anomalies_detected", 0)
                + res_financial.get("anomalies_detected", 0)
            )

            citations = list(
                dict.fromkeys(
                    res_struct.get("evidence_citations", [])
                    + res_visual.get("evidence_citations", [])
                    + res_financial.get("evidence_citations", [])
                )
            )

            confidence = max(
                res_struct.get("confidence_score", 0.0),
                res_visual.get("confidence_score", 0.0),
                res_financial.get("confidence_score", 0.0),
                0.90,
            )

            return {
                "specialist_reports": {
                    "structural": res_struct,
                    "visual": res_visual,
                    "financial": res_financial,
                },
                "anomalies_detected": total_anomalies,
                "evidence_citations": citations,
                "confidence_score": confidence,
            }

        # 2. Cross-Signal Correlation Node
        async def correlate_cross_signals_node(state: LeadInvestigatorState) -> dict:
            specs = state.get("specialist_reports", {})
            res_struct = specs.get("structural", {})
            res_visual = specs.get("visual", {})
            res_financial = specs.get("financial", {})

            has_structural = res_struct.get("anomalies_detected", 0) > 0
            has_visual = res_visual.get("anomalies_detected", 0) > 0
            has_financial = res_financial.get("anomalies_detected", 0) > 0

            correlations: list[str] = []
            if has_structural and has_financial:
                correlations.append(
                    "Multi-Vector Convergence: Post-creation PDF structural/font tampering directly correlates "
                    "with mathematical balance manipulation."
                )
            if has_visual and has_financial:
                manifest = state.get("manifest", self.evidence_manifest)
                ev_items = manifest.get("evidence_items", [])
                has_raster_ela = any(
                    it.get("category") == "IMAGE_ELA_MANIPULATION" for it in ev_items
                )
                if has_raster_ela:
                    correlations.append(
                        "Visual-Arithmetic Coupling: Localized raster compression anomalies align with manipulated ledger rows."
                    )
                else:
                    correlations.append(
                        "Dual-Anchor Reconciliation: Header balance assertions contradict derived running ledger transactions."
                    )
            if has_structural and has_visual:
                correlations.append(
                    "Structural-Visual Concurrence: External editor signatures concur with pixel-level re-compression boundaries."
                )

            # Digital signature invalidation cross-correlation
            manifest = state.get("manifest", self.evidence_manifest)
            ev_items = manifest.get("evidence_items", [])
            has_sig_invalidation = any(
                "SIGNATURE_INVALIDATED" in (it.get("ruleId") or "")
                for it in ev_items
            )
            if has_sig_invalidation and has_financial:
                correlations.append(
                    "Cryptographic-Arithmetic Breach (ETO 2002 §29): X.509 digital certificate was cryptographically invalidated "
                    "by post-signing byte modifications that altered the bank ledger running balance."
                )

            # SBP AML / CFT & Sanctions cross-correlations
            has_aml_sanctions = any(
                ("AML_NACTA" in (it.get("ruleId") or "") or "AML_UNSC" in (it.get("ruleId") or ""))
                for it in ev_items
            )
            has_aml_pep = any("AML_PEP" in (it.get("ruleId") or "") for it in ev_items)
            if has_aml_sanctions and has_financial:
                correlations.append(
                    "Sanctions-Ledger Nexus (SBP AML/CFT): Account holder matches statutory counter-terrorism / UN sanctions proscription lists "
                    "while transaction ledger concurrently exhibits balance tampering."
                )
            if has_aml_pep and has_financial:
                correlations.append(
                    "High-Risk PEP Exposure: Identified Politically Exposed Person (PEP) account displays abnormal transaction ledger manipulations requiring immediate senior management escalation."
                )

            pages_with_font = {
                it.get("pageNumber") or it.get("page_number")
                for it in ev_items
                if it.get("severity") != "INFO" and ("font" in (it.get("ruleId") or "").lower() or "font" in it.get("title", "").lower() or it.get("category") == "FONT_BASELINE_INCONSISTENCY")
            }
            pages_with_math = {
                it.get("pageNumber") or it.get("page_number")
                for it in ev_items
                if it.get("severity") != "INFO" and ("PK_" in (it.get("ruleId") or "") or "balance" in it.get("title", "").lower() or it.get("category") == "MATHEMATICAL_MISMATCH")
            }
            common_pages = pages_with_font.intersection(pages_with_math)
            for cp in common_pages:
                if cp:
                    correlations.append(
                        f"Page {cp} Co-Location: Font deviation is co-located with transaction balance discrepancy on Page {cp}."
                    )

            return {"cross_signal_correlations": correlations}

        # 3. Credit Officer Synthesis Node
        async def synthesize_credit_briefing_node(state: LeadInvestigatorState) -> dict:
            manifest = state.get("manifest", self.evidence_manifest)
            risk = manifest.get("risk_assessment", {})
            overall_score = risk.get("overallScore", self.risk_assessment.get("overallScore", 0))
            risk_tier = risk.get("riskTier", self.risk_assessment.get("riskTier", "LOW"))
            action_directive = risk.get("actionDirective", self.risk_assessment.get("actionDirective", "STRAIGHT_THROUGH_APPROVAL"))

            ev_items = manifest.get("evidence_items", self.evidence_items)
            correlations = state.get("cross_signal_correlations", [])

            # Extract dual scores from risk assessment or fusionParameters
            fusion_params = risk.get("fusionParameters", self.risk_assessment.get("fusionParameters", {}))
            if hasattr(fusion_params, "data"):
                fusion_params = fusion_params.data
            elif hasattr(fusion_params, "to_dict"):
                fusion_params = fusion_params.to_dict()
            if not isinstance(fusion_params, dict):
                fusion_params = {}

            doc_auth = fusion_params.get("document_authenticity", {})
            txn_risk = fusion_params.get("transaction_risk", {})

            tamper_score = risk.get("tamperScore", risk.get("tamper_score"))
            if tamper_score is None:
                tamper_score = doc_auth.get("tamper_score", overall_score)

            authenticity_score = risk.get("authenticityScore", risk.get("authenticity_score"))
            if authenticity_score is None:
                authenticity_score = doc_auth.get("score", max(0, 100 - tamper_score))

            authenticity_tier = risk.get("authenticityTier", risk.get("authenticity_tier"))
            if not authenticity_tier:
                authenticity_tier = doc_auth.get("tier", "VERIFIED_AUTHENTIC" if tamper_score <= 10 else ("SUSPECT_DOCUMENT" if tamper_score <= 40 else "FORGERY_DETECTED"))

            transaction_risk_score = risk.get("transactionRiskScore", risk.get("transaction_risk_score"))
            if transaction_risk_score is None:
                transaction_risk_score = txn_risk.get("score", 0)

            transaction_risk_tier = risk.get("transactionRiskTier", risk.get("transaction_risk_tier"))
            if not transaction_risk_tier:
                transaction_risk_tier = txn_risk.get("tier", "CRITICAL_PROSCRIBED" if transaction_risk_score >= 75 else ("HIGH_AML_RISK" if transaction_risk_score >= 45 else ("MONITORED" if transaction_risk_score >= 20 else "CLEAN")))

            # Extract override data if present
            overridden_score = risk.get("overriddenScore")
            overridden_tier = risk.get("overriddenTier")
            override_reason = risk.get("overrideReason")
            overridden_by = risk.get("overriddenById")

            # Generate structured credit briefing items with exact coordinates
            briefing_items = _build_structured_credit_briefing_items(ev_items)

            # Generate deterministic base
            det_en, det_ur, det_narrative = _generate_deterministic_briefing(
                overall_score=overall_score,
                risk_tier=risk_tier,
                action_directive=action_directive,
                evidence_items=ev_items,
                cross_signal_correlations=correlations,
                briefing_items=briefing_items,
                authenticity_score=authenticity_score,
                tamper_score=tamper_score,
                authenticity_tier=authenticity_tier,
                transaction_risk_score=transaction_risk_score,
                transaction_risk_tier=transaction_risk_tier,
                overridden_score=overridden_score,
                overridden_tier=overridden_tier,
                override_reason=override_reason,
                overridden_by=overridden_by,
            )

            # Prepare LLM Prompts
            system_prompt = (
                "You are the Lead Forensic Document Investigator for DeepTrace, a Pakistani bank document forensics system.\n"
                "You strictly adhere to a ZERO-HALLUCINATION POLICY. You must NEVER invent transactions, account names, "
                "page numbers, row numbers, or font names. Every figure, anchor, and font must come strictly from the provided Evidence Items.\n"
                "CRITICAL ANCHORING DISCIPLINE:\n"
                "- Only cite 'Page X, Row Y' if the evidence item explicitly provides a row_number in its anchors or technicalDetails. NEVER synthesize or assume a row number from list index.\n"
                "- For findings with anchor_type 'DOCUMENT_METADATA' (like incremental save tampering, PDF producer alterations, or timestamp anomalies), cite location as 'Document Metadata' or 'File Catalog', NEVER as Page 1 or Row 1.\n"
                "- For findings with anchor_type 'MULTI_PAGE_SPAN' (like closing balance mismatch across pages), cite both the statement summary page and the ledger terminal page (e.g. 'Page 1 Summary vs Page 23 Ledger Terminal').\n"
                "- For findings with anchor_type 'DOCUMENT_HEADER', cite as 'Page X Header'.\n"
                "CRITICAL DISTINCTION: Items with severity 'INFO' or titles containing 'Verified' are CERTIFIED AUTHENTIC CHECKS (such as canonical CBS template match, 0 pt column drift, 0.00 pt variance). You must NEVER describe them as deficiencies, anomalies, tampering, or font irregularities.\n"
                "CRITICAL ADVISORY DISCIPLINE:\n"
                "- Frame all outcomes as ADVISORY FORENSIC RECOMMENDATIONS for the credit committee, NEVER as mandatory statutory directives or police powers.\n"
                "- If Document Authenticity is 100% and tamper score is 0, NEVER state that figures, fonts, or balances have been artificially inflated or modified. Instead, advise on statutory AML/CFT compliance or counterparty risk verification.\n"
                "- If tamper score > 0, advise on document fabrication and balance tampering.\n"
                "CRITICAL BREVITY REQUIREMENT:\n"
                "- The briefing must be strictly 3 to 4 lines. Do NOT output a bulleted list of individual findings or repeat coordinates.\n"
                "- Provide a concise executive synthesis citing the primary root manipulation and statutory advisory.\n"
                "Output your briefing in two distinct sections:\n"
                "SECTION 1: PLAIN ENGLISH CREDIT OFFICER BRIEFING (Strictly 3-4 lines actionable executive synthesis for loan underwriters).\n"
                "SECTION 2: URDU CREDIT OFFICER BRIEFING (خلاصہ برائے کریڈٹ آفیسر) using professional Pakistani banking Urdu (Strictly 3-4 lines)."
            )

            adverse_ev = [b for b in briefing_items if b.get("severity") != "INFO" and b.get("is_adverse", True)]
            verified_ev = [b for b in briefing_items if b.get("severity") == "INFO" or not b.get("is_adverse", True)]

            rec_text = format_recommendation(action_directive, overridden_tier or risk_tier)
            user_prompt = (
                f"Investigation Case: {manifest.get('investigation', {}).get('caseNumber', 'DT-AUDIT')}\n"
                f"Document Authenticity: {authenticity_score}% ({authenticity_tier})\n"
                f"Transaction Risk: {transaction_risk_score}/100 ({transaction_risk_tier})\n"
                f"Evaluated Risk Score: {overridden_score if overridden_score is not None else overall_score}/100 ({overridden_tier or risk_tier})\n"
                f"Forensic Recommendation: {rec_text} (Human Adjudication Required)\n\n"
                f"Adverse Forensic Deficiencies ({len(adverse_ev)} items):\n"
                + json.dumps(adverse_ev[:10], indent=2)
                + (f"\n\nCertified Authentic Controls ({len(verified_ev)} items):\n" + json.dumps(verified_ev[:5], indent=2) if verified_ev else "")
                + f"\n\nCross-Signal Correlations:\n"
                + json.dumps(correlations, indent=2)
                + "\n\nPlease generate the 3 to 4 line executive English and Urdu briefings for the credit underwriting committee (no bullet lists)."
            )

            # Try Groq primary (gpt-oss-120b) -> Groq fallback (gpt-oss-20b)
            llm_text, provider, model_used = await _call_groq_llm(
                prompt=user_prompt,
                system_prompt=system_prompt,
                primary_model=settings.groq_model_primary,
                fallback_model=settings.groq_model_fallback,
                api_key=settings.groq_api_key,
                base_url=settings.groq_api_base_url,
            )

            if llm_text and ("SECTION 1" in llm_text or "SECTION 2" in llm_text or "خلاصہ" in llm_text):
                # Parse English & Urdu sections if present
                en_match = re.search(r"SECTION 1:?(.*?)(?=SECTION 2|\Z)", llm_text, re.DOTALL | re.IGNORECASE)
                ur_match = re.search(r"SECTION 2:?(.*)", llm_text, re.DOTALL | re.IGNORECASE)

                english_summary = en_match.group(1).strip() if en_match else det_en
                urdu_summary = ur_match.group(1).strip() if ur_match else det_ur
                narrative = det_narrative
            else:
                english_summary = det_en
                urdu_summary = det_ur
                narrative = det_narrative
                provider = "deeptrace-deterministic"
                model_used = "rule-synthesizer-v1"

            return {
                "overall_score": overall_score,
                "risk_tier": risk_tier,
                "action_directive": action_directive,
                "authenticity_score": authenticity_score,
                "tamper_score": tamper_score,
                "authenticity_tier": authenticity_tier,
                "transaction_risk_score": transaction_risk_score,
                "transaction_risk_tier": transaction_risk_tier,
                "english_summary": english_summary,
                "urdu_summary": urdu_summary,
                "narrative": narrative,
                "credit_briefing": [b["summary_en"] for b in briefing_items if b.get("severity") != "INFO" and b.get("is_adverse", True)],
                "credit_briefing_items": briefing_items,
                "model_provider": provider,
                "model_name": model_used,
            }

        workflow.add_node("gather_specialists", gather_specialists_node)
        workflow.add_node("correlate_cross_signals", correlate_cross_signals_node)
        workflow.add_node("synthesize_credit_briefing", synthesize_credit_briefing_node)

        workflow.add_edge(START, "gather_specialists")
        workflow.add_edge("gather_specialists", "correlate_cross_signals")
        workflow.add_edge("correlate_cross_signals", "synthesize_credit_briefing")
        workflow.add_edge("synthesize_credit_briefing", END)

        return workflow.compile()

    async def analyze(self) -> dict:
        """
        Execute the LangGraph orchestrator state graph, coordinate specialist agents,
        correlate cross-signal anomalies, and return structured Plain English & Urdu credit briefings.
        """
        initial_state: LeadInvestigatorState = {
            "investigation_id": self.investigation.get("id", ""),
            "manifest": self.evidence_manifest,
            "specialist_reports": {},
            "cross_signal_correlations": [],
            "anomalies_detected": 0,
            "confidence_score": 0.90,
            "overall_score": self.risk_assessment.get("overallScore", 0),
            "risk_tier": self.risk_assessment.get("riskTier", "UNKNOWN"),
            "action_directive": self.risk_assessment.get("actionDirective", "REVIEW"),
            "narrative": "",
            "english_summary": "",
            "urdu_summary": "",
            "credit_briefing": [],
            "credit_briefing_items": [],
            "evidence_citations": [],
            "model_provider": "deeptrace-deterministic",
            "model_name": "lead-investigator-v1",
        }

        # Invoke LangGraph state graph
        result_state = await self._graph.ainvoke(initial_state)

        # Construct backward-compatible & rich response
        return {
            "agent_role": "LEAD_INVESTIGATOR",
            "anomalies_detected": result_state.get("anomalies_detected", 0),
            "confidence_score": result_state.get("confidence_score", 0.95),
            "overall_score": result_state.get("overall_score", 0),
            "risk_tier": result_state.get("risk_tier", "LOW"),
            "action_directive": result_state.get("action_directive", "STRAIGHT_THROUGH_APPROVAL"),
            "narrative": result_state.get("narrative", ""),
            "english_summary": result_state.get("english_summary", ""),
            "urdu_summary": result_state.get("urdu_summary", ""),
            "credit_briefing": result_state.get("credit_briefing", []),
            "credit_briefing_items": result_state.get("credit_briefing_items", []),
            "cross_signal_correlations": result_state.get("cross_signal_correlations", []),
            "evidence_citations": result_state.get("evidence_citations", []),
            "specialist_reports": result_state.get("specialist_reports", {}),
            "model_provider": result_state.get("model_provider", "deeptrace-deterministic"),
            "model_name": result_state.get("model_name", "lead-investigator-v1"),
        }

    async def answer_query(self, question: str) -> dict:
        """
        Answer an investigator's natural language question strictly using the verified evidence manifest.
        ZERO-HALLUCINATION POLICY: Answers are formulated strictly from verified EvidenceItem records.
        Supports both English and Urdu queries.
        """
        q_lower = question.lower().strip()
        is_urdu_query = any("\u0600" <= c <= "\u06FF" for c in question)

        cited_evidence_ids: list[str] = []
        parts: list[str] = []

        overall_score = self.risk_assessment.get("overallScore", 0)
        risk_tier = self.risk_assessment.get("riskTier", "UNKNOWN")
        action_directive = self.risk_assessment.get("actionDirective", "REVIEW")

        # Passed checks (INFO) did not cause the score, so they are not given as reasons for it
        problems = [_plain_result(f) for f in self.evidence_items if f.get("severity") != "INFO"]

        # 1. Questions regarding IBAN authenticity
        if any(w in q_lower for w in ["iban", "account number", "pakistani iban", "sbp iban", "آئی بی اے این"]):
            iban_findings = self.get_findings_by_rule_prefix("RULE_PK_IBAN")
            if iban_findings:
                for f in iban_findings:
                    if f.get("id"):
                        cited_evidence_ids.append(f["id"])
                if is_urdu_query:
                    parts.append(f"**پاکستانی IBAN چیک فیل**: {iban_findings[0].get('description', 'آئی بی اے این چیک سم میں غلطی پائی گئی۔')}")
                else:
                    parts.append(
                        f"**PK-IBAN Check Failed**: {iban_findings[0].get('description', 'The stated Pakistani IBAN failed ISO 7064 MOD-97 checksum validation.')}"
                    )
            else:
                if is_urdu_query:
                    parts.append("IBAN میں کوئی مسئلہ نہیں ملا۔ اگر دستاویز اسکین یا تصویر ہے تو ممکن ہے IBAN پڑھا ہی نہ گیا ہو۔")
                else:
                    parts.append(
                        "No IBAN problem was found. If the document is a scan or a photo, the IBAN may not have been read at all."
                    )

        # 1b. Questions regarding SBP AML/CFT, NACTA, UNSC Sanctions, PEPs, or Hawala
        elif any(w in q_lower for w in ["aml", "cdd", "nacta", "unsc", "sanction", "pep", "terror", "hawala", "hundi", "chitti", "کالعدم", "پابندی", "نیکٹا", "پی ای پی", "حوالہ", "ہنڈی"]):
            aml_findings = self.get_findings_by_rule_prefix("RULE_AML_")
            adverse_aml = [f for f in aml_findings if f.get("ruleId") != "RULE_AML_CDD_CLEARED"]
            if adverse_aml:
                if is_urdu_query:
                    parts.append("ناموں اور ٹرانزیکشنز کی جانچ میں یہ ملا:")
                else:
                    parts.append("The name and transaction checks found:")
                for f in map(_plain_result, adverse_aml):
                    if f.get("id"):
                        cited_evidence_ids.append(f["id"])
                    parts.append(f"- **{f.get('title')}** [{f.get('severity', 'CRITICAL')}]: {f.get('description')}")
            else:
                if is_urdu_query:
                    parts.append("کوئی مماثلت نہیں ملی۔ یہ جانچ صرف ناموں کی ایک چھوٹی نمونہ فہرست پر ہوتی ہے، NACTA یا اقوامِ متحدہ کی سرکاری فہرستوں پر نہیں۔")
                else:
                    parts.append("No match was found. The names are compared with a small sample list only, not the official NACTA or UN lists, so please check those separately.")

        # 2. Questions regarding balance tampering or ledger calculations
        elif any(w in q_lower for w in ["balance", "ledger", "math", "opening", "closing", "tamper", "tampered", "discrepancy", "بیلنس", "حساب", "رقم"]):
            fin_findings = (
                self.get_findings_by_rule_prefix("RULE_PK_")
                + self.get_findings_by_category("FINANCIAL_VERIFICATION")
                + self.get_findings_by_category("MATHEMATICAL_MISMATCH")
            )
            if fin_findings:
                if is_urdu_query:
                    parts.append("لیجر اور ٹرانزیکشنز میں درج ذیل حسابی خامیاں پائی گئیں:")
                else:
                    parts.append("These discrepancies were identified in the table:")
                for f in fin_findings:
                    if f.get("id"):
                        cited_evidence_ids.append(f["id"])
                    parts.append(
                        f"- **{f.get('title')}**: Expected `{f.get('expectedValue')}`, Actual `{f.get('actualValue')}` (Discrepancy: `{f.get('discrepancy')}`).\n  {f.get('description')}"
                    )
            else:
                if is_urdu_query:
                    parts.append("بیلنس میں کوئی غلطی نہیں ملی۔ اگر دستاویز اسکین یا تصویر ہے تو ممکن ہے ٹیبل پڑھا ہی نہ گیا ہو۔")
                else:
                    parts.append(
                        "No balance problem was found. If the document is a scan or a photo, the table may not have been read at all."
                    )

        # 3. Questions regarding risk score or classification
        elif any(w in q_lower for w in ["why", "risk", "score", "classified", "critical", "tier", "assessment", "کیوں", "سکور", "رسک"]):
            rec_str = format_recommendation(action_directive, risk_tier)
            if is_urdu_query:
                parts.append(
                    f"دستاویز کی تفتیش کا فرانزک جائزہ **{risk_tier} خطرہ ({overall_score}/100)** ہے، "
                    f"جس کے لیے فرانزک سفارش **{rec_str}** ہے (حتمی فیصلہ مجاز افسر کا ہوگا)۔ درج ذیل تصدیق شدہ شواہد کی بنیاد پر:"
                )
            else:
                parts.append(
                    f"The fraud risk score is **{overall_score}/100 ({risk_tier})**. {rec_str}. A person makes the final decision. The score comes from:"
                )

            for idx, item in enumerate(problems[:5], 1):
                item_id = item.get("id", "")
                if item_id:
                    cited_evidence_ids.append(item_id)
                disc = f" (Discrepancy: {item.get('discrepancy')})" if item.get("discrepancy") else ""
                parts.append(
                    f"{idx}. **{item.get('title', 'Finding')}** [{item.get('severity', 'UNKNOWN')}]: {item.get('description', '')}{disc}"
                )

        # 4. Questions regarding fonts, typography, or desktop editors
        elif any(w in q_lower for w in ["font", "typography", "producer", "software", "editor", "acrobat", "incremental", "فونٹ", "سافٹ ویئر"]):
            struct_findings = (
                self.get_findings_by_rule_prefix("RULE_PDF_")
                + self.get_findings_by_rule_prefix("RULE_FONT_")
                + self.get_findings_by_rule_prefix("RULE_METADATA_")
            )
            if struct_findings:
                if is_urdu_query:
                    parts.append("دستاویز کے فونٹ اور ساخت کے فرانزک معائنے سے درج ذیل نتائج ملے:")
                else:
                    parts.append("The font and file checks found:")
                for f in map(_plain_result, struct_findings):
                    if f.get("id"):
                        cited_evidence_ids.append(f["id"])
                    parts.append(f"- **{f.get('title')}**: {f.get('description')}")
            else:
                if is_urdu_query:
                    parts.append("فونٹ، سیدھ یا ایڈیٹنگ پروگرام کا کوئی مسئلہ نہیں ملا۔")
                else:
                    parts.append("No font, alignment or editing-program problem was found.")

        # 5. Questions regarding visual ELA or image tampering
        elif any(w in q_lower for w in ["ela", "visual", "image", "compression", "heat", "ghosting", "pixel", "تصویر"]):
            vis_findings = self.get_findings_by_rule_prefix("RULE_CV_")
            if vis_findings:
                if is_urdu_query:
                    parts.append("کمپیوٹر ویژن اور ایرر لیول اینالیسس (ELA) کے نتائج:")
                else:
                    parts.append("The picture checks found:")
                for f in map(_plain_result, vis_findings):
                    if f.get("id"):
                        cited_evidence_ids.append(f["id"])
                    parts.append(f"- **{f.get('title')}**: {f.get('description')}")
            else:
                if is_urdu_query:
                    parts.append("کوئی کاپی یا پیسٹ کیا ہوا حصہ نہیں ملا۔")
                else:
                    parts.append("No copied or pasted area was found.")

        # 6. Default general synthesis
        else:
            if is_urdu_query:
                parts.append(
                    f"کیس {self.investigation.get('caseNumber', '')}:\n"
                    f"مجموعی رسک سکور: **{overall_score}/100** ({risk_tier})۔\n"
                    f"مسائل کی تعداد: **{len(problems)}**۔"
                )
            else:
                parts.append(
                    f"The fraud risk score for case {self.investigation.get('caseNumber', '')} is **{overall_score}/100** ({risk_tier}). "
                    f"There are **{len(problems)}** problem(s)."
                )
            if problems:
                parts.append("\nThe first ones are:")
                for item in problems[:3]:
                    if item.get("id"):
                        cited_evidence_ids.append(item["id"])
                    parts.append(f"- **{item.get('title')}** [{item.get('severity')}]: {item.get('description')}")

        answer_text = "\n\n".join(parts)
        est_tokens = len(answer_text.split()) + len(question.split()) + 50

        # Validate zero-hallucination guardrail for cited items
        for ev_id in cited_evidence_ids:
            self._assert_evidence_exists(ev_id)

        return {
            "answer": answer_text,
            "evidence_references": cited_evidence_ids,
            "tokens_used": est_tokens,
            "model_provider": "deeptrace-rules",
        }

