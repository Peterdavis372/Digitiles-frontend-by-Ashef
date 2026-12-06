# Probity catalogue pipeline

Turns the Probity catalogue PDFs into `src/mocks/fixtures/probity/products.json` and WebP images in
`public/probity/<category>/`. Sources and intermediates are git-ignored; only the final JSON and WebP are committed.

Needs Python 3 with `pymupdf` and `pillow`, and `tesseract` (all catalogue text is inside page images, so names,
codes and specs are read by OCR).

```bash
pip install pymupdf pillow            # once
apt-get install -y tesseract-ocr      # once
# 1. Put the PDFs in probity-source/ (CARVING_, GLOSSY_, GLOSSY_ENDLESS_, HIGH_GLOSSY_, Imperia_Collection)
# 2. Extract each PDF (resumable: finished pages in probity-draft/<slug>/pages/ are skipped; delete them to redo)
for f in probity-source/*.pdf; do python3 -I scripts/probity/extract.py "$f" probity-draft; done
# 3. Optional: check OCR names against the printed headers, fix in probity-draft/<slug>/overrides.json, re-run step 2
python3 -I scripts/probity/header_sheet.py probity-draft/glossy
# 4. Merge, convert images, write the fixture, probity-review.html and probity-draft/report.json
python3 -I scripts/probity/merge.py
```

`overrides.json` is keyed by page number, e.g. `{"15": {"name": "1711", "code": "1711", "confidence": "high", "low_reasons": []}}`.
A new catalogue PDF needs an entry in `SERIES` (extract.py) and `ORDER` / `FEATURED_PER_CAT` (merge.py).
