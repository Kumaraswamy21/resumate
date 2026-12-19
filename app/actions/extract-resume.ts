"use server";

import { extractCached } from "@/lib/parser/cache";
import {
  inferUploadType, UploadSchema,
  type AllowedMimeType,
} from "@/lib/validators/upload";

export type ExtractResumeResult =
  | {
      success: true;
      extractedText: string;
      charCount: number;
      wordCount: number;
      extractionWarnings: string[];
    }
  | {
      success: false;
      error: string;
    };

function wordCount(text: string): number {
  return text.split(/\s+/).filter((w) => w.length > 0).length;
}

/**
 * Parses a resume file server-side so the upload page can store
 * extractedText in sessionStorage before navigating to /result.
 */
export async function extractResumeAction(
  formData: FormData,
): Promise<ExtractResumeResult> {
  const file = formData.get("resume");

  if (!file || !(file instanceof File)) {
    return { success: false, error: "A resume file is required." };
  }

  const parsed = UploadSchema.safeParse({
    mimeType: inferUploadType(file),
    sizeBytes: file.size,
  });

  if (!parsed.success) {
    return {
      success: false,
      error:
        parsed.error.issues[0]?.message ??
        "Invalid file. Upload a PDF, DOCX, ODT, RTF, TXT, PNG, or JPEG under 10 MB.",
    };
  }

  try {
    const buffer = Buffer.from(await file.arrayBuffer());
    const mimeType = parsed.data.mimeType as AllowedMimeType;
    const { text: extractedText, warnings: extractionWarnings } = await extractCached(buffer, mimeType);

    return {
      success: true,
      extractedText,
      extractionWarnings,
      charCount: extractedText.length,
      wordCount: wordCount(extractedText),
    };
  } catch (err) {
    return {
      success: false,
      error:
        err instanceof Error
          ? err.message
          : "Failed to extract text from the resume.",
    };
  }
}
