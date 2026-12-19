import { analysisJson } from "@/lib/http/analysis-response";
import { BodyTooLarge, MAX_ANALYSIS_FORM_BYTES, readBoundedBody } from "@/lib/http/bounded-body";
import { analyzeResume } from "@/lib/analysis/engine";
import { MAX_JOB_DESCRIPTION_CHARS, MAX_RESUME_CHARS } from "@/lib/analysis/limits";
import { extractCached } from "@/lib/parser/cache";
import { inferUploadType, UploadSchema, type AllowedMimeType } from "@/lib/validators/upload";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(req: Request): Promise<Response> {
  let formData: FormData;
  try {
    const bytes = await readBoundedBody(req, MAX_ANALYSIS_FORM_BYTES);
    formData = await new Response(bytes, { headers: req.headers }).formData();
  } catch (error) {
    if (error instanceof BodyTooLarge) return analysisJson({ error: "Analysis request is too large." }, 413);
    return analysisJson({ error: "Invalid form data." }, 400);
  }

  const jobDescriptionField = formData.get("jobDescription");
  if (jobDescriptionField !== null && typeof jobDescriptionField !== "string") {
    return analysisJson({ error: "Job description must be text." }, 400);
  }
  const jobDescription = jobDescriptionField?.trim() || undefined;
  if (jobDescription && jobDescription.length > MAX_JOB_DESCRIPTION_CHARS) {
    return analysisJson({ error: "Job description is too long." }, 400);
  }
  const timeZoneField = formData.get("timeZone");
  const timeZone = typeof timeZoneField === "string" && timeZoneField.length <= 100 ? timeZoneField : undefined;

  let extractionWarnings: string[] | undefined;
  let resumeText = formData.get("extractedText");
  if (typeof resumeText !== "string" || !resumeText.trim()) {
    const resume = formData.get("resume");
    if (!(resume instanceof File)) {
      return analysisJson({ error: "A resume file or extracted text is required." }, 400);
    }
    const parsed = UploadSchema.safeParse({ mimeType: inferUploadType(resume), sizeBytes: resume.size });
    if (!parsed.success) {
      return analysisJson({ error: parsed.error.issues[0]?.message ?? "Invalid resume file." }, 400);
    }
    try {
      const extraction = await extractCached(Buffer.from(await resume.arrayBuffer()), parsed.data.mimeType as AllowedMimeType);
      resumeText = extraction.text;
      extractionWarnings = extraction.warnings;
    } catch (error) {
      return analysisJson({ error: error instanceof Error ? error.message : "Resume extraction failed." }, 422);
    }
  }
  if (resumeText.length > MAX_RESUME_CHARS) {
    return analysisJson({ error: "Extracted resume text is too long. Shorten it before analyzing." }, 413);
  }
  try {
    const result = await analyzeResume(resumeText, jobDescription, timeZone);
    return analysisJson({ ...result, extractionWarnings });
  } catch (error) {
    return analysisJson({ error: error instanceof Error ? error.message : "Analysis failed." }, 502);
  }
}
