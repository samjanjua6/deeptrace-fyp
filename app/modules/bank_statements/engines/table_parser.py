"""
Module 3 (Bank Statements): Transaction table extraction from PDF word boxes (row clustering, column mapping). Pure functions, no DB.
"""
from __future__ import annotations

import logging
from decimal import Decimal
from typing import Any

from app.modules.bank_statements.engines.amounts import SUMMARY_PATTERNS, parse_pakistani_amount

logger = logging.getLogger(__name__)


def merge_line_words(words: list[Any]) -> list[Any]:
    """
    Merge standalone sign tokens ('-' or '+') with adjacent monetary words if separated by <= 15 pt.
    E.g. ('-', ...) at x=390.2 and ('PKR120.00', ...) at x=395.1 -> ('-PKR120.00', ...)
    A 'CR' or 'DR' right after an amount belongs to it: ('1,500.00', 'DR') -> ('1,500.00DR').
    """
    merged = []
    i = 0
    while i < len(words):
        w = words[i]
        if (
            merged
            and w[4].strip(".").upper() in ("CR", "DR")
            and "." in merged[-1][4]
            and w[0] - merged[-1][2] <= 10.0
            and parse_pakistani_amount(merged[-1][4]) is not None
        ):
            p = merged.pop()
            merged.append((p[0], min(p[1], w[1]), w[2], max(p[3], w[3]), p[4] + w[4]))
            i += 1
            continue
        if w[4] in ("-", "+") and i + 1 < len(words):
            next_w = words[i + 1]
            if next_w[0] - w[2] <= 15.0:
                combined_word = w[4] + next_w[4]
                combined_bbox = (w[0], min(w[1], next_w[1]), next_w[2], max(w[3], next_w[3]))
                merged.append((combined_bbox[0], combined_bbox[1], combined_bbox[2], combined_bbox[3], combined_word))
                i += 2
                continue
        merged.append(w)
        i += 1
    return merged


def cluster_words_into_lines(words: list[Any]) -> list[tuple[float, list[Any]]]:
    """
    Cluster word bounding boxes into distinct lines using adaptive vertical overlap.
    Solves font size scaling, multi-line narrations, and slight document skew.
    Returns list of (line_y, sorted_words).
    """
    if not words:
        return []

    sorted_words = sorted(words, key=lambda w: (w[1], w[0]))
    lines: list[list[Any]] = []
    for w in sorted_words:
        w_y0, w_y1 = w[1], w[3]
        w_h = max(1.0, w_y1 - w_y0)

        best_line_idx = None
        best_overlap_ratio = 0.0

        for idx, line in enumerate(lines):
            line_y0 = min(lw[1] for lw in line)
            line_y1 = max(lw[3] for lw in line)
            line_h = max(1.0, line_y1 - line_y0)

            inter_y0 = max(w_y0, line_y0)
            inter_y1 = min(w_y1, line_y1)
            if inter_y1 > inter_y0:
                overlap = inter_y1 - inter_y0
                min_h = min(w_h, line_h)
                ratio = overlap / min_h
                if ratio >= 0.40 and ratio > best_overlap_ratio:
                    best_overlap_ratio = ratio
                    best_line_idx = idx

        if best_line_idx is not None:
            lines[best_line_idx].append(w)
        else:
            lines.append([w])

    result: list[tuple[float, list[Any]]] = []
    for line in lines:
        line.sort(key=lambda w: w[0])
        med_y = float(sum(w[1] for w in line) / len(line))
        result.append((med_y, line))

    result.sort(key=lambda item: item[0])
    return result


def read_structured_table_from_page(page_meta: Any) -> list[dict] | None:
    """
    Reads structured table cells from page_meta.extractedTables (persisted by Stage 5 OCR).
    Returns a list of structured table rows, or None if no structured table exists.
    Each row contains:
      - 'row_idx': int
      - 'date': str
      - 'date_bbox': tuple | None
      - 'narration': str
      - 'cheque': str | None
      - 'debit': Decimal | None
      - 'credit': Decimal | None
      - 'balance': Decimal | None
      - 'balance_bbox': tuple | None
      - 'words': list of word tuples [x0, y0, x1, y1, text, 0, 0, 0] for line processing
    """
    if not page_meta:
        return None
    extracted = getattr(page_meta, "extractedTables", None)
    if not extracted:
        return None
    if isinstance(extracted, str):
        import json
        try:
            extracted = json.loads(extracted)
        except Exception:
            return None

    tables = extracted.get("tables", []) if isinstance(extracted, dict) else []
    if not tables:
        return None

    for tbl in tables:
        cells = tbl.get("cells", [])
        if not cells:
            continue

        # Group cells by row index
        rows_by_idx: dict[int, dict[int, dict]] = {}
        for c in cells:
            r = c.get("row", 0)
            col = c.get("col", 0)
            rows_by_idx.setdefault(r, {})[col] = c

        if not rows_by_idx:
            continue

        # Detect header row
        header_col_map: dict[str, int] = {}
        header_row_idx = None
        for r_idx in sorted(rows_by_idx.keys()):
            row_cells = rows_by_idx[r_idx]
            row_text = " ".join(c.get("text", "").lower() for c in row_cells.values())
            if any(k in row_text for k in ["date", "trans date", "txn date", "booking date", "value date"]) and any(
                k in row_text for k in ["debit", "credit", "withdrawal", "deposit", "dr", "cr", "balance"]
            ):
                header_row_idx = r_idx
                for col_idx, c in row_cells.items():
                    txt = c.get("text", "").lower()
                    if any(k in txt for k in ["trans date", "txn date", "value date", "booking date", "date"]):
                        header_col_map.setdefault("date", col_idx)
                    elif any(k in txt for k in ["description", "narration", "particulars"]):
                        header_col_map.setdefault("narration", col_idx)
                    elif any(k in txt for k in ["cheque", "chq", "ref", "instrument"]):
                        header_col_map.setdefault("cheque", col_idx)
                    elif any(k in txt for k in ["debit", "withdrawal", "dr"]):
                        header_col_map.setdefault("debit", col_idx)
                    elif any(k in txt for k in ["credit", "deposit", "cr"]):
                        header_col_map.setdefault("credit", col_idx)
                    elif "balance" in txt:
                        header_col_map.setdefault("balance", col_idx)
                break

        if header_row_idx is None:
            continue

        parsed_rows: list[dict] = []
        for r_idx in sorted(rows_by_idx.keys()):
            if r_idx <= header_row_idx:
                continue
            row_cells = rows_by_idx[r_idx]

            date_cell = row_cells.get(header_col_map.get("date", -1), {})
            narr_cell = row_cells.get(header_col_map.get("narration", -1), {})
            chq_cell = row_cells.get(header_col_map.get("cheque", -1), {})
            debit_cell = row_cells.get(header_col_map.get("debit", -1), {})
            credit_cell = row_cells.get(header_col_map.get("credit", -1), {})
            bal_cell = row_cells.get(header_col_map.get("balance", -1), {})

            date_str = date_cell.get("text", "").strip()
            bal_val = parse_pakistani_amount(bal_cell.get("text", ""))
            deb_val = parse_pakistani_amount(debit_cell.get("text", ""))
            cred_val = parse_pakistani_amount(credit_cell.get("text", ""))

            words_for_row = []
            for col_idx in sorted(row_cells.keys()):
                cell_dict = row_cells[col_idx]
                txt = cell_dict.get("text", "").strip()
                if txt:
                    bb = cell_dict.get("bbox", [0, 0, 0, 0])
                    words_for_row.append([bb[0], bb[1], bb[2], bb[3], txt, 0, r_idx, col_idx])

            parsed_rows.append({
                "row_idx": r_idx,
                "date": date_str,
                "date_bbox": date_cell.get("bbox"),
                "narration": narr_cell.get("text", "").strip(),
                "cheque": chq_cell.get("text", "").strip() if chq_cell else None,
                "debit": deb_val,
                "credit": cred_val,
                "balance": bal_val,
                "balance_bbox": bal_cell.get("bbox"),
                "words": words_for_row,
            })

        if parsed_rows:
            return parsed_rows

    return None


def extract_spatial_summary(page: Any) -> dict[str, dict[str, Any]]:
    """
    Extract stated financial metrics using 2D physical spatial proximity.
    Solves PDF editor stream displacement where edited values are placed at the end
    of the content stream rather than adjacent to their labels.
    Returns dict mapping metric name -> {"amount": Decimal, "bbox": (x0, y0, x1, y1), "raw_text": str}
    """
    words = page.get_text("words")
    if not words:
        return {}

    results: dict[str, dict[str, Any]] = {}
    for i in range(len(words)):
        for k in range(1, 4):
            if i + k <= len(words):
                combo_words = words[i : i + k]
                combo_text = " ".join([cw[4] for cw in combo_words])
                combo_box = (
                    min(cw[0] for cw in combo_words),
                    min(cw[1] for cw in combo_words),
                    max(cw[2] for cw in combo_words),
                    max(cw[3] for cw in combo_words),
                )

                for metric, pattern in SUMMARY_PATTERNS.items():
                    if metric in results:
                        continue
                    if pattern.search(combo_text):
                        best_candidate = None
                        min_dist = 999999.0

                        for candidate_w in words:
                            if candidate_w in combo_words:
                                continue
                            amt = parse_pakistani_amount(candidate_w[4])
                            if amt is None:
                                continue
                            # Skip isolated year tokens like 2024, 2025, 2026
                            if "." not in candidate_w[4] and amt in (2024, 2025, 2026):
                                continue

                            cx0, cy0, cx1, cy1 = candidate_w[0], candidate_w[1], candidate_w[2], candidate_w[3]
                            # Vertical candidate directly underneath
                            is_below = (0 < cy0 - combo_box[1] <= 35) and (
                                abs(cx0 - combo_box[0]) <= 25
                                or abs(cx1 - combo_box[2]) <= 25
                                or (cx0 >= combo_box[0] - 10 and cx1 <= combo_box[2] + 20)
                            )
                            # Horizontal candidate directly to right
                            is_right = (abs(cy0 - combo_box[1]) <= 8) and (0 < cx0 - combo_box[2] <= 180)

                            if is_below or is_right:
                                dist = ((cx0 - combo_box[0]) ** 2 + (cy0 - combo_box[1]) ** 2) ** 0.5
                                if dist < min_dist:
                                    min_dist = dist
                                    best_candidate = (amt, (cx0, cy0, cx1, cy1), candidate_w[4])

                        if best_candidate:
                            results[metric] = {
                                "amount": best_candidate[0],
                                "bbox": best_candidate[1],
                                "raw_text": best_candidate[2],
                                "label_bbox": combo_box,
                            }
    return results


def resolve_stated_opening_bbox(
    pdf_doc: Any,
    summary_bboxes: dict[str, tuple[int, tuple[float, float, float, float]]],
    stated_opening: Decimal | None,
) -> tuple[int, tuple[float, float, float, float], bool]:
    """
    Resolve stated opening balance bounding box with robust fallback.
    Returns (page_number, bbox_tuple, is_label_only).
    """
    if "opening_balance" in summary_bboxes:
        s_page, s_box = summary_bboxes["opening_balance"]
        return s_page, s_box, False

    # Fallback search on Page 1 (and Page 2)
    for p_idx in range(min(2, len(pdf_doc))):
        page = pdf_doc[p_idx]
        p_num = p_idx + 1
        label_rects = page.search_for("Opening Balance") or page.search_for("Opening")
        if label_rects:
            lbl_rect = label_rects[0]
            if stated_opening is not None:
                str_cands = [
                    f"{stated_opening:,.2f}",
                    f"{stated_opening:.2f}",
                    f"PKR{stated_opening:,.2f}",
                    f"PKR{stated_opening:.2f}",
                    f"PKR {stated_opening:,.2f}",
                    str(stated_opening),
                ]
                for sc in str_cands:
                    amt_rects = page.search_for(sc)
                    for ar in amt_rects:
                        if (0 <= ar.y0 - lbl_rect.y0 <= 45 or abs(ar.y0 - lbl_rect.y0) <= 10) and (ar.x0 >= lbl_rect.x0 - 20):
                            return p_num, (ar.x0, ar.y0, ar.x1, ar.y1), False

            # If amount token not specifically found, return label box as fallback
            return p_num, (lbl_rect.x0, lbl_rect.y0, lbl_rect.x1, lbl_rect.y1), True

    return 1, (0.0, 0.0, 0.0, 0.0), True
