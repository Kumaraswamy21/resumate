import { z } from "zod";
import { startJob } from "@/lib/analysis/jobs";
import { MAX_JOB_DESCRIPTION_CHARS, MAX_RESUME_CHARS } from "@/lib/analysis/limits";
import { analysisJson } from "@/lib/http/analysis-response";
import { BodyTooLarge, MAX_ANALYSIS_JSON_BYTES, readBoundedBody } from "@/lib/http/bounded-body";

export const runtime = "nodejs";

const jobInput = z.object({
  resumeText: z.string().max(MAX_RESUME_CHARS).refine((text) => text.trim()),
  jobDescription: z.string().max(MAX_JOB_DESCRIPTION_CHARS).optional(),
  timeZone: z.string().max(100).optional(),
});

export async function POST(req: Request): Promise<Response> {
  const key = req.headers.get("idempotency-key") ?? undefined;
  if (key && !z.uuidv4().safeParse(key).success) {
    return analysisJson({ error: "Idempotency-Key must be a randomly generated UUID v4." }, 400);
  }

  let body: unknown;
  try {
    const bytes = await readBoundedBody(req, MAX_ANALYSIS_JSON_BYTES);
    body = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch (error) {
    if (error instanceof BodyTooLarge) return analysisJson({ error: "Analysis request is too large." }, 413);
    return analysisJson({ error: "Invalid JSON request." }, 400);
  }

  const parsed = jobInput.safeParse(body);
  if (!parsed.success) {
    const field = parsed.error.issues[0]?.path[0];
    const error = field === "resumeText" ? "Resume text is empty or too long."
      : field === "jobDescription" ? "Job description must be text and at most 8,000 characters."
      : field === "timeZone" ? "Time zone must be text and at most 100 characters."
      : "Invalid analysis request.";
    return analysisJson({ error }, 400);
  }
  const { resumeText, jobDescription, timeZone } = parsed.data;
  try {
    const job = startJob(resumeText, jobDescription, timeZone, key);
    return analysisJson({ id: job.id, status: job.status }, 202);
  } catch {
    return analysisJson({ error: "Could not start analysis. Please retry shortly." }, 503);
  }
}
