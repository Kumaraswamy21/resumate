# Extraction quality changes

These changes address three findings from the local résumé fixtures. They apply before the model evaluates the document. Prompt `v1` and its scoring rubric were left as released.

| Finding | Change |
| --- | --- |
| An image-only DOCX returned a generic error, and a mixed DOCX could return only its selectable portion. | The DOCX parser detects image elements without decoding their bytes. The result shows a notice that image text was skipped. A document with too little selectable text and detected images gives specific guidance to export to PDF for OCR. Decorative images can also trigger this notice. |
| The fixture had six visible section headings, but only two matched the existing heuristic. | The heading check now recognizes common variations such as Professional Summary, Technical Skills, Professional Experience (4+ Years), and Activities & Certifications. It still matches whole lines. |
| OCR preserved most text in the scanned PDF but misread some technical terms. | Tesseract now provides word confidence with the extracted text. When OCR supplies the displayed text for a page, the result lists up to five distinct, low-confidence terms from that page. The threshold is below 80. Warnings are advisory and do not automatically rewrite the extracted text or change its score. A confidently misread term can still go unflagged. |

The PDF still uses 2× rendering and decides whether to apply OCR per page. The fully scanned test used OCR on pages 1 and 2, the mixed test used it only on page 2, and the selectable and two-column fixtures used no OCR. When a sparse page yields no OCR text, the result warns about that page if extraction can otherwise continue.

The upload flow shows these notes on the results screen, above the analysis, and keeps them with the original upload when the user edits the extracted text. API clients uploading a file directly to `POST /api/analyze` receive the same notes in `extractionWarnings`.

## Verification

Local checks exercise the upload action with the eight paired PDF and DOCX fixtures. They check page selection, six-heading detection in the complete fixtures, DOCX warnings and PDF guidance, and cached warnings. The fixtures contain personal details and are kept outside the app repository.
