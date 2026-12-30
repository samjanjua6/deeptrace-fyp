"""Bold text and columns with their own font are normal. One amount in a strange font is not."""
import pytest

from app.modules.image_forensics.engines.font_family import font_family, is_usual_font


def column(fonts, x=500.0):
    return [{"font": font, "bbox": (x, 20.0 * i, x + 40, 20.0 * i + 8), "text": "1,000.00"} for i, font in enumerate(fonts)]


@pytest.mark.parametrize("name, family", [
    ("ABCDEF+Arial-BoldMT", "arial"),
    ("ArialMT", "arial"),
    ("Arial,Bold", "arial"),
    ("ArialBold", "arial"),
    ("Helvetica-Bold", "helvetica"),
    ("Helvetica-BoldOblique", "helvetica"),
    ("TimesNewRomanPS-BoldMT", "timesnewroman"),
    ("TimesNewRomanPSMT", "timesnewroman"),
    ("Times New Roman", "timesnewroman"),
    ("Calibri-Light", "calibri"),
    ("ArialNarrow", "arialnarrow"),
    ("Type3 (8 0 R)", "Type3"),
    (None, ""),
])
def test_font_family(name, family):
    assert font_family(name) == family


def test_column_with_its_own_font_is_normal():
    spans = column(["Courier"] * 6)
    assert all(is_usual_font(s, spans) for s in spans)


def test_changed_amounts_in_a_column_stand_out():
    spans = column(["Helvetica"] * 6 + ["Times-Roman"] * 3)
    assert [is_usual_font(s, spans) for s in spans[-3:]] == [False] * 3


def test_values_outside_a_column():
    values = [{"font": "Courier", "bbox": (100.0 + 50 * i, 20.0 * i, 137.0 + 50 * i, 20.0 * i + 8)} for i in range(5)]
    assert is_usual_font(values[0], values)
    odd = {"font": "Times-Roman", "bbox": (20.0, 300.0, 33.0, 308.0)}
    assert not is_usual_font(odd, [*values, odd])
