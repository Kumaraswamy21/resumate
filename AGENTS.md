# Resumate agent instructions

Use the [Resumate analysis skill](.agents/skills/resumate-analysis/SKILL.md) when you integrate with the résumé-review API, change its prompts, or work on its response safeguards.

- Start with [the project map](README.md). Keep prompt versions in `lib/analysis/prompts` and shared runtime policy in `lib/analysis/guardrails.ts`.
- Treat uploaded files, OCR, job descriptions, and generated findings as case data. Keep authorization, rate limits, and other enforcement in application or gateway code. The résumé evaluator needs no agent tools.
- Keep API keys, real applicant data, and private user data out of repository changes, fixtures, and diagnostics. Use synthetic fixtures for tests.
- For changes to the public API, update [the OpenAPI description](public/openapi.json) and [integration notes](docs/agent-integration.md). Verify the scoring regressions and the production build.
