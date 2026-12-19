# Agent and API integration

Use [the OpenAPI description](../public/openapi.json) to integrate any HTTP client. On a running instance it is available at `/openapi.json`. A separate evaluator can fetch `GET /api/agent-policy` and put its `systemInstructions` into its system message. Provide your own résumé rubric and response schema to that evaluator. Resumate already attaches the shared policy, selected rubric, and schema when you use its analysis API.

| Endpoint | Use |
| --- | --- |
| `POST /api/analyze` | Submit multipart form data with either `resume` or `extractedText`, plus an optional `jobDescription` and `timeZone`. Returns the completed analysis. |
| `POST /api/jobs` | Deprecated. Its process-local job store is only suitable for a single-process self-hosted server. Use `/api/analyze` on Vercel or serverless hosts. |
| `GET /api/jobs/{id}` | Deprecated with `/api/jobs`. Job IDs are not durable across Vercel instances or deployments. |
| `GET /api/agent-policy` | Read the public policy text and its version. It contains no credentials. |

The application sends document data in a JSON message separate from the server's system instructions. The model has no application tools. The server checks generated structure, evidence references, and supported date claims before returning feedback. It enforces 256 KiB for JSON requests, 11 MiB for multipart bodies, and the existing text and file limits. Analysis responses use `Cache-Control: no-store`.

The Vercel production UI calls `/api/analyze` and waits for the completed result in one bounded request. The result identifies both the prompt version and the shared policy version.

## Before public deployment

Put the service behind authenticated access with per-user authorization, request throttling, and provider usage limits. The deprecated job endpoints keep short-lived state in one process and must not be used on Vercel or another serverless deployment. Application-level schema and evidence checks do not prove that every generated claim is sound. Review the feedback before acting on it, and keep secrets and private documents out of agent logs and copied prompts.

For the underlying defense-in-depth guidance, see [OWASP's prompt injection prevention guide](https://cheatsheetseries.owasp.org/cheatsheets/LLM_Prompt_Injection_Prevention_Cheat_Sheet.html).
