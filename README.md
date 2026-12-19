# Resumate

Résumé review for PDF, DOCX, ODT, RTF, TXT, PNG, and JPEG uploads with parseability, résumé quality, and optional job match estimates backed by excerpts.

## Local development

Use Node.js 24.13.0, as pinned in [`.node-version`](.node-version).

```sh
cp .env.example .env.local
npm ci
npm run dev
```

Set `GOOGLE_GENERATIVE_AI_API_KEY` in `.env.local` before running an analysis. Open [localhost:3000](http://localhost:3000).

## Production build

```sh
npm ci
npm run build
npm start
```

The build produces a complete Node application in `.next/standalone/` with its static assets and traced parser dependencies. Run the same build on the OS and architecture you deploy to because PDF rendering uses native binaries. Start it from the project with `npm start`, or copy the standalone directory to the host and launch `node server.js` from that directory using Node 24. Set the runtime environment there, including the Gemini key and optional `AI_MODEL` and `AI_PROMPT_VERSION`. Set `PORT` and `HOSTNAME` for your hosting environment. Local `npm start` reads `.env.local` if present.

The UI keeps extracted text only in the current tab's React memory and submits one synchronous request to `/api/analyze`. The application does not persist résumé text or results in browser storage, a server cache, or an application database. Reloading during a review returns to upload, where the file can be selected again. The same request flow works on Vercel/serverless hosts within the route's configured duration.

## Where to change the code

| Area | Location |
| --- | --- |
| Upload and results screens | [`app/`](app/) and [`components/`](components/) |
| Upload extraction and analysis endpoint | [`app/actions/`](app/actions/) and [`app/api/analyze/`](app/api/analyze/) |
| Analysis, scoring, and result contract | [`lib/analysis/`](lib/analysis/) |
| Released prompts and version selection | [`lib/analysis/prompts/`](lib/analysis/prompts/) |
| Gemini configuration and date checks | [`lib/ai/`](lib/ai/) |
| PDF, DOCX, and per-page OCR | [`lib/parser/`](lib/parser/) and [OCR case study](docs/per-page-ocr.md) and [extraction quality changes](docs/extraction-quality.md) |
| Regression checks and sample inputs | [`scripts/`](scripts/) and [`fixtures/`](fixtures/) |

## Agent and API integration

See the [integration guide](docs/agent-integration.md), [OpenAPI description](public/openapi.json), and [repository agent instructions](AGENTS.md).

## Golden parser and scoring checks

Run `npm run test:golden` for deterministic extraction, field evidence, and requirement scoring checks. See the [gap closure and benchmark notes](docs/ats-quality.md).

## Prompt versions

[`v1.ts`](lib/analysis/prompts/v1.ts) preserves the existing analysis instructions. Each version owns its system instructions, input and retry messages, and model output schema. The [registry](lib/analysis/prompts/index.ts) defines the default and the available versions. Set `AI_PROMPT_VERSION` at runtime to select a release. See the [prompt quality guide](docs/prompt-quality.md) for the version history and comparison command. The API includes `promptVersion` in completed results.

For prompt changes, add a new version file and register it while keeping the released file intact. Evaluate the new version on a running instance before changing the default. Roll back by setting `AI_PROMPT_VERSION` to the previous release and restarting.

```sh
npm run test:scoring
npm run evaluate -- --check-fixtures
RESUMATE_EXPECT_PROMPT_VERSION=v1 npm run evaluate
```

The last command calls the running server at localhost:3000 and uses live Gemini requests. Override the server URL with `RESUMATE_BASE_URL`.
