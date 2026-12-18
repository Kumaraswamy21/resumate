import { generateObject } from "ai";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { getModel } from "@/lib/ai/provider";
import { dateEvidence, falseFutureDateClaims } from "@/lib/ai/date-claims";
import {
  ATSResultSchema,
  CURRENT_DATE_PLACEHOLDER,
  SYSTEM_PROMPT,
} from "@/lib/ai/prompt";
import { extractText } from "@/lib/parser";
import {
  UploadSchema,
  type AllowedMimeType,
} from "@/lib/validators/upload";

export const runtime = "nodejs";
export const maxDuration = 60;

const MAX_JOB_DESCRIPTION_CHARS = 8000;

function currentDateYYYYMM(timeZone?: string): string {
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: timeZone || "UTC",
      year: "numeric",
      month: "2-digit",
    }).formatToParts(new Date());
    const year = parts.find((part) => part.type === "year")?.value;
    const month = parts.find((part) => part.type === "month")?.value;
    if (year && month) return `${year}-${month}`;
  } catch {
    // Invalid browser timezone: use UTC below.
  }
  return new Date().toISOString().slice(0, 7);
}

function systemPromptWithCurrentDate(currentDate: string): string {
  return SYSTEM_PROMPT.replaceAll(
    CURRENT_DATE_PLACEHOLDER,
    currentDate,
  );
}

function parseJobDescription(
  value: FormDataEntryValue | null,
): { ok: true; value?: string } | { ok: false; error: string } {
  if (value === null || value === undefined) {
    return { ok: true };
  }
  if (typeof value !== "string") {
    return { ok: false, error: "Job description must be text." };
  }
  const trimmed = value.trim();
  if (!trimmed) {
    return { ok: true };
  }
  if (trimmed.length > MAX_JOB_DESCRIPTION_CHARS) {
    return {
      ok: false,
      error: `Job description must be at most ${MAX_JOB_DESCRIPTION_CHARS} characters.`,
    };
  }
  return { ok: true, value: trimmed };
}

function buildUserPrompt(resumeText: string, jobDescription?: string): string {
  if (!jobDescription) return resumeText;
  return [
    "A job description is provided below. When scoring keyword density and relevance,",
    "and when writing strengths, weaknesses, and suggestions, prefer alignment with this role.",
    "Still evaluate all ATS structure criteria on the resume itself.",
    "",
    "JOB DESCRIPTION:",
    jobDescription,
    "",
    "RESUME TEXT:",
    resumeText,
  ].join("\n");
}

async function scoreResume(resumeText: string, jobDescription?: string, timeZone?: string): Promise<Response> {
  const model = getModel();
  const currentDate = currentDateYYYYMM(timeZone);
  const system = systemPromptWithCurrentDate(currentDate);
  const evidence = dateEvidence(resumeText, currentDate);
  const datedPrompt = `${buildUserPrompt(resumeText, jobDescription)}\n\nDATE CHECK: The current month is ${currentDate}. Dates in ${currentDate} are current, not future. A year-only date of ${currentDate.slice(0, 4)} is not future. Only report a future date if an explicit resume date is later than ${currentDate}.${evidence ? `\nVerified resume dates: ${evidence}.` : ""}`;
  let correction = "";

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const { object } = await generateObject({
        model,
        schema: ATSResultSchema,
        system,
        prompt: datedPrompt + correction,
        maxOutputTokens: 4096,
        maxRetries: 0,
      });
      const falseDates = falseFutureDateClaims(object, currentDate);
      if (falseDates.length > 0) {
        correction = `\n\nCORRECTION REQUIRED: Your previous analysis incorrectly called ${falseDates.join(", ")} future. These dates are no later than ${currentDate}. Regenerate the entire result without that error and recalculate affected scores.`;
        continue;
      }
      return NextResponse.json(object);
    } catch (error) {
      console.error(`Analyze attempt ${attempt + 1} failed:`, error);
    }
  }

  return NextResponse.json(
    { success: false, error: correction ? "AI analysis misread a resume date. Please try again." : "AI analysis could not produce a complete result. Please try again." },
    { status: 502 },
  );
}

export async function POST(req: NextRequest): Promise<Response> {
  let formData: FormData;
  try {
    formData = await req.formData();
  } catch {
    return NextResponse.json(
      { success: false, error: "Invalid form data." },
      { status: 400 },
    );
  }

  const jobDescriptionResult = parseJobDescription(
    formData.get("jobDescription"),
  );
  if (!jobDescriptionResult.ok) {
    return NextResponse.json(
      { success: false, error: jobDescriptionResult.error },
      { status: 400 },
    );
  }
  const jobDescription = jobDescriptionResult.value;
  const timeZoneField = formData.get("timeZone");
  const timeZone =
    typeof timeZoneField === "string" && timeZoneField.length <= 100
      ? timeZoneField
      : undefined;

  // Alternate path for the result page: score already-extracted text.
  // Primary path below extracts text from the uploaded file before scoring.
  const extractedTextField = formData.get("extractedText");
  if (typeof extractedTextField === "string" && extractedTextField.trim().length > 0) {
    try {
      return await scoreResume(extractedTextField, jobDescription, timeZone);
    } catch (err) {
      console.error("Analyze error:", err);
      return NextResponse.json(
        { success: false, error: "Failed to start AI analysis." },
        { status: 500 },
      );
    }
  }

  const resume = formData.get("resume");
  if (!resume || !(resume instanceof File)) {
    return NextResponse.json(
      { success: false, error: "A resume file is required." },
      { status: 400 },
    );
  }

  const parsed = UploadSchema.safeParse({
    mimeType: resume.type,
    sizeBytes: resume.size,
  });

  if (!parsed.success) {
    const message =
      parsed.error.issues[0]?.message ??
      "Invalid file. Upload a PDF or DOCX under 5MB.";
    return NextResponse.json(
      { success: false, error: message },
      { status: 400 },
    );
  }

  const arrayBuffer = await resume.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);
  const mimeType = parsed.data.mimeType as AllowedMimeType;

  let extractedText: string;
  try {
    extractedText = await extractText(buffer, mimeType);
  } catch (err) {
    const message =
      err instanceof Error
        ? err.message
        : "Failed to extract text from the resume.";
    return NextResponse.json(
      { success: false, error: message },
      { status: 422 },
    );
  }

  try {
    return await scoreResume(extractedText, jobDescription, timeZone);
  } catch (err) {
    console.error("Analyze error:", err);
    return NextResponse.json(
      { success: false, error: "Failed to start AI analysis." },
      { status: 500 },
    );
  }
}
