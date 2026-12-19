# ATS quality changes

The quality target is faithful text, correctly associated fields, and a transparent review against each qualification. The score estimates documented evidence in the résumé. Employer ATS products can use different workflows and configuration.

## Changes from the gap audit

| Earlier gap | Expected behavior now |
| --- | --- |
| Selectable text masked a scan on the same page | PDF layout checks detect substantial image regions that lack selectable text. OCR reads those regions while retaining native text. Failed or skipped OCR areas are reported. |
| Two parallel columns interleaved role and education fragments | A repeated horizontal gutter allows column-by-column reading. Tables retain native text and recover recognizable missing rows. Complex or ambiguous layouts still merit human review. |
| A short résumé scored poorly for parseability | The text integrity estimate checks replacement characters, invalid control characters, and visible broken words. Length and recognized headings are separate criteria. |
| Certification numbers looked like phones, and past context could trigger a false date correction | Phone detection uses contact context and excludes known identifier contexts. Date checks recognize several month formats. Future-date feedback now requires an explicit cited month later than the current month; completed project dates are not flagged. |
| Images in DOCX were skipped | Eligible embedded images go through OCR in document order. Referenced DOCX headers and footers also contribute text. PDFs, DOCX, plain text, common RTF and ODT text, PNG, and JPEG are accepted up to 10 MiB. |
| Parsed fields and job match were difficult to review | The v5 result shows cited roles, employer/date text, education, certifications, and skills, plus contact information. Each assessed job qualification has a priority, evidence status, and supporting résumé text. Required criteria carry double weight; skill-list mentions receive partial credit. When requirement-level scoring is empty or uncertain, the report falls back to its overall relevance estimate so a supplied job description still gets a match score. |

v5 is the new application default. Use `AI_PROMPT_VERSION=v4` to retain the preceding model rubric. OCR defaults to the bundled English model and runs offline. To test more languages, install the corresponding Tesseract language files locally and configure `RESUMATE_OCR_LANG_PATH` and `RESUMATE_OCR_LANGUAGES` as in `.env.example`. Date recognition includes common English, French, Spanish, German, Italian, Portuguese, and numeric CJK month formats.

## Benchmark and limits

```sh
npm run test:golden
npm run test:scoring
npm run evaluate -- --check-fixtures
RESUMATE_PROMPT_REPEATS=1 npm run --silent evaluate:prompts
```

The deterministic gold set includes same-page hybrid OCR, two-column reading order, document format support, false phone and date findings, and known structured fields with expected requirement scores. The live comparison runs the synthetic fixtures against the configured Gemini model. Check extracted field precision, cross-role date attribution, requirement coverage, useful suggestions, and score variation across runs before claiming accuracy against another system. Use authorized vendor access and de-identified files for any head-to-head test.

Legacy binary Word files and embedded binary RTF objects need conversion. OCR confidence can still miss confidently incorrect words, and equivalent qualifications and skills can be ambiguous. Skill normalization uses a small explicit alias set; it does not have the coverage of a commercial taxonomy. No proprietary scoring engine is emulated.
