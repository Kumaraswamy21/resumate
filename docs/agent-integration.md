# Agent and API integration

Use [the OpenAPI description](../public/openapi.json) to integrate any HTTP client. On a running instance it is available at `/openapi.json`. A separate evaluator can fetch `GET /api/agent-policy` and put its `systemInstructions` into its system message. Provide your own résumé rubric and response schema to that evaluator. Resumate already attaches the shared policy, selected rubric, and schema when you use its analysis API.

| Endpoint | Use |
| --- | --- |
| `POST /api/analyze` | Submit multipart form data with either `resume` or `extractedText`, plus an optional `jobDescription` and `timeZone`. Returns the completed analysis. |
| `POST /api/jobs` | Submit JSON with `resumeText` and optional `jobDescription` and `timeZone`. Returns a private job ID. |
| `GET /api/jobs/{id}` | Poll for status and the completed result. Treat the ID as a bearer credential and keep it out of logs and shared links. |
| `GET /api/agent-policy` | Read the public policy text and its version. It contains no credentials. |

The application sends document data in a JSON message separate from the server's system instructions. The model has no application tools. The server checks generated structure, evidence references, and supported date claims before returning feedback. It enforces 256 KiB for JSON requests, 11 MiB for multipart bodies, and the existing text and file limits. Analysis responses use `Cache-Control: no-store`.

Job creation issues a separate ID for each submission by default. To deduplicate a retry, send an unpredictable `Idempotency-Key` generated with a UUID v4 generator and reuse it for that submission only. The result identifies both the prompt version and the shared policy version. Changing either prevents reuse of a matching older job.

## Before public deployment

Put the service behind authenticated access with per-user authorization, request throttling, and provider usage limits. The standalone server keeps short-lived jobs in one process and uses job IDs as bearer credentials. Application-level schema and evidence checks do not prove that every generated claim is sound. Review the feedback before acting on it, and keep secrets and private documents out of agent logs and copied prompts.

For the underlying defense-in-depth guidance, see [OWASP's prompt injection prevention guide](https://cheatsheetseries.owasp.org/cheatsheets/LLM_Prompt_Injection_Prevention_Cheat_Sheet.html).
