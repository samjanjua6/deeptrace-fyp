# Module 4: Digital Professional Certification Oracle (not in the 30% submission)

Planned per the proposal: QR / barcode decoding, anti-phishing domain whitelist,
issuer scraping (Coursera, edX, Credly, Google) and identity-hijack name matching.

Already here: `engines/credential_verifier.py` finds Coursera, Udemy and edX
verification links in OCR text and checks them against the issuer site. It is
called from the OCR stage (`app/modules/intake/stages/ocr.py`).
