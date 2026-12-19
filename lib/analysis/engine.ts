import { APICallError, generateObject, NoObjectGeneratedError } from "ai";
import { currentDateYYYYMM, dateEvidence, falseFutureDateClaims, suppressUnsupportedFutureDateClaims } from "@/lib/ai/date-claims";
import { setTimeout as delay } from "node:timers/promises";
import { DEFAULT_MODEL, FALLBACK_MODEL, getModel } from "@/lib/ai/provider";
import { getAnalysisPrompt } from "./prompts";
import { promptV1 } from "./prompts/v1";
import { prepareV2 } from "./prompts/v2";
import { MAX_JOB_DESCRIPTION_CHARS, MAX_RESUME_CHARS } from "./limits";
import { ANALYSIS_SYSTEM_GUARDRAILS, POLICY_VERSION } from "./guardrails";
import { AnalysisResultSchema, finalizeAnalysis, invalidQuotes, type AnalysisResult } from "./result";

function accessError(error: unknown): string | undefined {
  if (!APICallError.isInstance(error)) return;
  const status = error.statusCode;
  if (status === 429) return "Gemini’s request limit has been reached. Check your project’s quota in Google AI Studio or try again later.";
  if (status === 401 || status === 403 || (status === 400 && /api key|API_KEY_INVALID/i.test(error.message))) {
    return "Gemini denied access. Check that your API key and Google AI Studio project can use the configured model.";
  }
  if (status === 404) return "Gemini could not find the configured model. Check AI_MODEL and your project’s model access in Google AI Studio.";
  if (status === 400) return "Gemini rejected the analysis request. Check the model configuration and server logs.";
}

function networkErrorCode(error: unknown): string | undefined {
  for (let depth = 0; depth < 5 && error instanceof Error; depth++) {
    const code = (error as NodeJS.ErrnoException).code;
    if (typeof code === "string" && /^[A-Z][A-Z0-9_]{0,63}$/.test(code)) return code;
    error = error.cause;
  }
}

function verificationIssueTypes(problems: string[]): string[] {
  const checks: Array<[string, string]> = [
    ["source_id", "Use an existing"],
    ["source_id", "Use only supplied source IDs"],
    ["source_id", "Use only valid IDs"],
    ["profile_text", "Copy each profile field"],
    ["role_text", "Use the original role title"],
    ["job_requirement_text", "Copy each job requirement"],
    ["requirement_resume_evidence", "Cite a résumé line"],
    ["suggestion_evidence", "Give each suggestion"],
    ["organization_evidence", "Use a different line"],
  ];
  return [...new Set(problems.map((problem) => checks.find(([, message]) => problem.startsWith(message))?.[0] ?? "source_verification"))];
}

export async function analyzeResume(resumeText: string, jobDescription?: string, timeZone?: string, selectedPrompt = getAnalysisPrompt()): Promise<AnalysisResult> {
  if (!resumeText.trim() || resumeText.length > MAX_RESUME_CHARS) throw new Error("Resume text is empty or too long.");
  if (jobDescription && jobDescription.length > MAX_JOB_DESCRIPTION_CHARS) throw new Error("Job description is too long.");

  const currentDate = currentDateYYYYMM(timeZone);
  const system = `${ANALYSIS_SYSTEM_GUARDRAILS}\n\nEvaluation rubric\n${selectedPrompt.system(currentDate)}`;
  const evidence = dateEvidence(resumeText, currentDate);
  const referencedPrompt = selectedPrompt.version === "v1" ? null : selectedPrompt;
  const preparedEvidence = referencedPrompt
    ? prepareV2(resumeText, jobDescription, currentDate, evidence, referencedPrompt.version)
    : null;
  const prompt = preparedEvidence?.input ?? JSON.stringify({ resumeText, jobDescription, currentDate, verifiedDates: evidence });
  let model = getModel();
  let correction = "";
  let maxOutputTokens = 4096;
  let failureMessage = "Gemini could not complete the analysis. Please try again.";

  for (let attempt = 1; attempt <= 2; attempt++) {
    const signal = AbortSignal.timeout(25_000);
    try {
      const request = { model, system: system + correction, prompt, maxOutputTokens, maxRetries: 0, abortSignal: signal };
      const output = preparedEvidence && referencedPrompt
        ? preparedEvidence.materialize((await generateObject({ ...request, schema: referencedPrompt.schema })).object)
        : {
          normalized: (await generateObject({ ...request, schema: promptV1.schema })).object,
          problems: [], profileProblems: 0, requirementProblems: 0, droppedSuggestions: 0, unverifiedCriteria: 0,
        };
      const finalized = finalizeAnalysis(output.normalized, resumeText, jobDescription, currentDate);
      const result = suppressUnsupportedFutureDateClaims(finalized, currentDate);
      const falseDates = falseFutureDateClaims(result, currentDate);
      const badQuotes = invalidQuotes(result, resumeText, jobDescription);
      if (falseDates.length || badQuotes.length || output.problems.length) {
        console.warn("Resume analysis findings failed source verification", {
          attempt,
          model: model.modelId,
          promptVersion: selectedPrompt.version,
          rejectedFindings: output.problems.length,
          verificationIssueTypes: verificationIssueTypes(output.problems),
          unsupportedQuotes: badQuotes.length,
          dateClaimsToCorrect: falseDates.length,
        });
        correction = preparedEvidence
          ? `\n\nCORRECT THE RESPONSE: ${output.problems.join(" ")} ${falseDates.length ? `Dates already reached by ${currentDate}: ${falseDates.join(", ")}.` : ""} ${badQuotes.length ? "Keep only findings with valid evidence IDs." : ""} Return the corrected JSON.`
          : promptV1.correctEvidence(falseDates, badQuotes, currentDate);
        failureMessage = "Gemini returned findings that could not be verified against the source text. Please try again.";
        continue;
      }
      const checked = AnalysisResultSchema.safeParse({ ...result, promptVersion: selectedPrompt.version, policyVersion: POLICY_VERSION });
      if (checked.success) {
        if (output.profileProblems || output.requirementProblems || output.droppedSuggestions || output.unverifiedCriteria) console.warn("Unverified analysis details were omitted", {
          model: model.modelId,
          promptVersion: selectedPrompt.version,
          omittedProfileEntries: output.profileProblems,
          omittedJobRequirementEntries: output.requirementProblems,
          omittedSuggestions: output.droppedSuggestions,
          neutralCriteria: output.unverifiedCriteria,
        });
        return checked.data;
      }
      correction = selectedPrompt.correctStructure;
      failureMessage = "Gemini returned an invalid analysis response. Please try again.";
    } catch (error) {
      const apiError = APICallError.isInstance(error) ? error : undefined;
      const outputError = NoObjectGeneratedError.isInstance(error) ? error : undefined;
      const networkCode = networkErrorCode(error);
      console.error("Resume analysis failed", {
        attempt,
        model: model.modelId,
        error: error instanceof Error ? error.name : "UnknownError",
        status: apiError?.statusCode,
        networkCode,
        finishReason: outputError?.finishReason,
      });

      const denied = accessError(error);
      if (denied) throw new Error(denied);
      if (outputError?.finishReason === "content-filter") {
        throw new Error("Gemini blocked this analysis. Review the extracted text and try again.");
      }
      if (outputError?.finishReason === "length") {
        maxOutputTokens = 8192;
        failureMessage = "Gemini stopped before completing the analysis. Try shortening the resume text or job description.";
      } else if (outputError) {
        correction += selectedPrompt.correctStructure;
        failureMessage = "Gemini returned an invalid analysis response. Please try again.";
      } else if (signal.aborted || apiError?.statusCode === 408) {
        failureMessage = "Gemini took too long to respond. Please try again.";
      } else if (networkCode === "ENOTFOUND" || networkCode === "EAI_AGAIN") {
        failureMessage = "The app server couldn’t resolve Gemini’s address. Check DNS access to generativelanguage.googleapis.com from the machine running Resumate.";
        if (networkCode === "ENOTFOUND") throw new Error(failureMessage);
      } else if (networkCode && /CERT|TLS|SELF_SIGNED/.test(networkCode)) {
        throw new Error("The app server couldn’t verify Gemini’s HTTPS connection. Check the server’s network or proxy settings.");
      } else if (apiError || networkCode) {
        failureMessage = apiError?.statusCode && apiError.statusCode >= 500
          ? `Gemini returned a temporary service error (HTTP ${apiError.statusCode}). Please try again shortly.`
          : "The app server couldn’t connect to Gemini. Check its outbound internet access and try again.";
        if (apiError && !apiError.isRetryable) throw new Error(failureMessage);
      }

      if (attempt === 1 && apiError?.statusCode === 503 && model.modelId === DEFAULT_MODEL) {
        model = getModel(FALLBACK_MODEL);
      }
      if (attempt === 1 && (apiError?.isRetryable || networkCode === "EAI_AGAIN")) await delay(750);
    }
  }
  throw new Error(failureMessage);
}
