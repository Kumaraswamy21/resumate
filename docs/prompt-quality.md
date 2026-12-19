# Prompt and response quality

`v1` remains the legacy baseline. `v2` is an opt-in candidate with a shorter scoring rubric, source IDs, and structured revision advice.

- The server adds `R` IDs to non-empty résumé lines and `J` IDs to job-description lines. In `v2`, the model returns those IDs. The server resolves them into original excerpts and requests a correction if a reference is unknown or points to the wrong source.
- Strengths are excerpts selected by ID. The model cannot add a separate claim to a strength. Criteria, weaknesses, and suggestions still contain model-written text. A valid ID establishes where the excerpt came from. Review whether the excerpt supports that text.
- Suggestions identify an issue and an edit. A high-priority suggestion requires a résumé citation and a revision of at least five words beginning with an allowed edit verb. This catches the reproduced generic advice but still needs evaluation for practicality and factual accuracy.
- Job relevance instructions distinguish evidence demonstrated through work or projects, merely listed skills, and missing evidence. The existing result format and score weights are shared across versions.
- Job-description citations refer to a bullet or labeled requirement block, including text wrapped onto the next extracted line. Unverified profile fields and individual findings are omitted. A criterion with an invalid citation receives a neutral score, and unverified job requirements suppress the job-match score. Verification logs report issue types and counts without source text or quotes.

## Compare the versions

```sh
npm run test:scoring
npm run evaluate -- --check-fixtures
npm run --silent evaluate:prompts > prompt-comparison.jsonl
```

The comparison calls Gemini with synthetic fixtures only. It alternates version order across two runs per fixture by default. Set `RESUMATE_PROMPT_REPEATS=1` for a quick run. Both versions use the configured `AI_MODEL`. The report records the model used on each attempt, latency, and token usage where Gemini reports it. Compare results only across runs using the same model and exclude any run that falls back to a different model. The paired job requirements test whether demonstrated experience ranks above a listed skill and whether that skill ranks at least as high as an absent one.

Review each finding for source support, invented facts, and fit to the résumé or job requirement. For suggestions, also mark whether the edit applies to the cited line and is specific enough to make. Compare the share of unsupported findings and actionable suggestions, score spread between repeated runs of each fixture, and input and output token totals. Use the comparison before switching a deployment that requires measured model quality.

## v3 review for flexible résumés

Use `AI_PROMPT_VERSION=v3` to test the combined prompt locally. It keeps v2's evidence references and structured advice, and brings forward v1's guidance on ownership, qualitative impact, chronology, and concise feedback. The scoring dimensions are independent of how the writer names, orders, or groups résumé sections. In v3, the Content organization criterion assesses how readily the reader can find and connect information, while the parseability estimate uses the extracted word count and replacement characters without a heading-name or heading-count penalty.

Source IDs belong in the response's reference fields. If v2 or v3 nevertheless uses a valid ID in generated prose, the server replaces it with the original excerpt. An unknown reference triggers a correction. Original source text is preserved unchanged.

## v4 organization advice

Select `AI_PROMPT_VERSION=v4` to try targeted résumé organization feedback. When extracted text shows an actual placement problem, v4 can give one priority edit under **Résumé organization**. The edit names what to move, rename, or consolidate and the intended destination. The report shows a second excerpt when two lines help explain the issue. Clear custom headings still work, and skills can appear in both a short list and the bullets that demonstrate them.

Two synthetic fixtures cover a scattered skills list and well-organized content with custom headings. The comparison defaults to v1 versus v5. Use `RESUMATE_PROMPT_CANDIDATE=v4`, `v3`, or `v2` to compare an earlier candidate.
