"""
Module 2 (Image Forensics): Which fonts belong together on a page. Pure functions, no DB.

Banks print some columns or labels in bold, or in a second font. That is part of the design. What stands out
is one amount in a font that its own column does not use.
"""
from __future__ import annotations

import re
from typing import Any

# How far apart (in points) the edges of two amounts of one column may be
COLUMN_TOLERANCE = 2.0

# Fewer amounts than this do not make a pattern
MIN_PEERS = 3

# Share of a column that has to use a font before that font is normal there
COLUMN_SHARE = 0.8

_STYLE_WORDS = re.compile(
    r"(?:Extra|Semi|Demi|Ultra)?(?:Bold|Light)|Italic|Oblique|Medium|Regular|Black|Heavy|Thin|Book",
    re.IGNORECASE,
)


def normalize_font_name(name: str | None) -> str:
    """
    Normalize font name by stripping subset prefix and standardizing Type3/Type1 object references.
    e.g. 'ABCDEF+Calibri' -> 'Calibri', 'Type3 (8 0 R)' -> 'Type3'.
    """
    if not name:
        return ""
    clean = name.split("+")[-1].strip()
    if clean.startswith("Type3"):
        return "Type3"
    if clean.startswith("Type1 ("):
        return "Type1"
    return clean


def font_family(name: str | None) -> str:
    """
    Font name without its weight and style, because bold text in the same font is not another font.
    e.g. 'ABCDEF+Arial-BoldMT' -> 'arial', 'Helvetica-Bold' -> 'helvetica', 'TimesNewRomanPS-BoldMT' -> 'timesnewroman'.
    """
    clean = normalize_font_name(name)
    if clean in ("", "Type3", "Type1"):
        return clean
    # A style stands after "-" or ",", or at the end of the name ("ArialBold")
    base, *style = re.split(r"[-,]", clean)
    base = re.sub(r"(?:PSMT|PS|MT)$", "", base)
    base = re.sub(rf"(?:\s*(?:{_STYLE_WORDS.pattern}))+$", "", base, flags=re.IGNORECASE) or base
    # What is left after the styles is part of the name ("Noto-Sans"), except in "Times-Roman"
    rest = "".join(re.sub(r"(?:PSMT|PS|MT|Roman)$", "", _STYLE_WORDS.sub("", part)) for part in style)
    return re.sub(r"\s+", "", base + rest).lower()


def _column_peers(span: dict[str, Any], others: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Other numbers that start or end at the same x position as this one."""
    x0, _, x1, _ = span["bbox"]
    return [
        s for s in others
        if abs(s["bbox"][0] - x0) <= COLUMN_TOLERANCE or abs(s["bbox"][2] - x1) <= COLUMN_TOLERANCE
    ]


def is_usual_font(span: dict[str, Any], number_spans: list[dict[str, Any]]) -> bool:
    """
    True when the page regularly prints numbers like this one in this font.
    number_spans are all text spans of the page that hold digits.
    """
    family = font_family(span.get("font"))
    others = [s for s in number_spans if s is not span]

    def share_of_column(peers: list[dict[str, Any]]) -> float:
        return sum(1 for p in peers if font_family(p.get("font")) == family) / len(peers)

    peers = _column_peers(span, others)
    if len(peers) >= MIN_PEERS:
        return share_of_column(peers) >= COLUMN_SHARE

    # Not in a column (for example a value at the top of the page): is this font used elsewhere for numbers?
    regular = 0
    for other in others:
        if font_family(other.get("font")) != family:
            continue
        other_peers = _column_peers(other, [s for s in number_spans if s is not other])
        if len(other_peers) < MIN_PEERS or share_of_column(other_peers) >= COLUMN_SHARE:
            regular += 1
            if regular >= MIN_PEERS:
                return True
    return False
