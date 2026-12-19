import { createGoogleGenerativeAI } from "@ai-sdk/google";

export const DEFAULT_MODEL = "gemini-3.5-flash-lite";
export const FALLBACK_MODEL = "gemini-3.1-flash-lite";

/**
 * Returns the configured Gemini language model.
 * Set GOOGLE_GENERATIVE_AI_API_KEY and optionally AI_MODEL in .env.local.
 */
export function getModel(modelId = process.env.AI_MODEL?.trim() || DEFAULT_MODEL) {
  const apiKey = process.env.GOOGLE_GENERATIVE_AI_API_KEY;
  if (!apiKey) {
    throw new Error(
      "GOOGLE_GENERATIVE_AI_API_KEY is not set. Copy .env.example to .env.local.",
    );
  }

  const google = createGoogleGenerativeAI({ apiKey });
  return google(modelId);
}
