import { z } from "zod";
import { datedMonths } from "@/lib/ai/date-claims";
import { ATSResultSchema, type ATSResult } from "@/lib/analysis/contract";

import { JobRequirementSchema, ParsedProfileSchema, scoreRequirements } from "./profile";
import type { NormalizedEvidenceAnalysis } from "./prompts/v2";

const CheckSchema = z.object({
  label: z.string(),
  status: z.enum(["found", "missing", "review"]),
  detail: z.string(),
  quote: z.string().nullable(),
});

export const AnalysisResultSchema = ATSResultSchema.extend({
  promptVersion: z.string().optional(),
  policyVersion: z.string().optional(),
  scores: z.object({
    parseability: z.number().int().min(0).max(100),
    resumeQuality: z.number().int().min(0).max(100),
    jobMatch: z.number().int().min(0).max(100).nullable(),
  }),
  checks: z.array(CheckSchema),
  profile: ParsedProfileSchema.optional(),
  requirements: z.array(JobRequirementSchema).optional(),
});

export type AnalysisResult = z.infer<typeof AnalysisResultSchema>;

const CRITERIA = [
  ["Contact Information Completeness", 0.10],
  ["Keyword & Job Relevance", 0.20],
  ["Work Experience Formatting & Clarity", 0.20],
  ["Education Section Presence & Format", 0.10],
  ["Skills Section Presence & Formatting", 0.15],
  ["Measurable Achievements", 0.10],
  ["Clean Parseable Formatting", 0.05],
  ["Recognizable Section Headings", 0.05],
  ["Appropriate Length", 0.05],
] as const;

function normalized(text: string): string {
  return text.replace(/\s+/g, " ").trim().toLowerCase();
}

export function invalidQuotes(result: ATSResult, resumeText: string, jobDescription?: string): string[] {
  const source = normalized(resumeText);
  const quotes = [
    ...result.criteria.filter((_, index) => ![0, 6, 7].includes(index)).map((item) => item.quote),
    ...result.strengths.map((item) => item.quote),
    ...result.weaknesses.map((item) => item.quote),
    ...result.suggestions.flatMap((item) => [item.quote, item.supportingQuote ?? null]),
  ];
  const invalid = quotes.filter((quote): quote is string => quote !== null && (!quote.trim() || !source.includes(normalized(quote))));
  for (const finding of result.strengths) if (!finding.quote) invalid.push(finding.text);
  const jdSource = normalized(jobDescription ?? "");
  for (const criterion of result.criteria) {
    if (criterion.requirementQuote && !jdSource.includes(normalized(criterion.requirementQuote))) invalid.push(criterion.requirementQuote);
  }
  return invalid;
}

const SECTION_HEADING = /^(?:(?:work|professional|relevant) experience(?:\s*\(\s*\d+\+?\s+years?\s*\))?|experience|employment|education|(?:technical )?skills|(?:selected )?projects|(?:professional |career )?summary|(?:activities\s*(?:&|and)\s*)?certifications)\s*:?$/i;

export function findContactPhone(text: string): string | null {
  const lines = text.split(/\r?\n/);
  for (const [index, line] of lines.entries()) {
    if (/\b(?:certification|certificate|credential|reference|registration|invoice|employee|passport|postal|zip|id)\b/i.test(line)
      && !/\b(?:phone|mobile|telephone|tel|cell)\b/i.test(line)) continue;
    const label = /\b(?:phone|mobile|telephone|tel|cell|contact number)\b/i.test(line);
    if (index >= 8 && !label) continue;
    const candidate = line.match(/(?<![\w@])(?:\+\d{1,3}[-. ]?)?(?:\(?\d{2,4}\)?[-. ]?)?\d{3,5}[-. ]?\d{4,6}(?![\w@])/g);
    for (const value of candidate ?? []) {
      const count = value.replace(/\D/g, "").length;
      if (count >= (label ? 7 : 10) && count <= 15) return value;
    }
  }
  return null;
}

export function inspectResumeText(resumeText: string, currentDate: string) {
  const email = resumeText.match(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/i)?.[0] ?? null;
  const phone = findContactPhone(resumeText);
  const headings = resumeText.split(/\r?\n/).filter((line) => SECTION_HEADING.test(line.trim()));
  const firstLine = resumeText.split("\n").map((line) => line.trim()).find(Boolean) ?? "";
  const hasNameLine = /^[\p{L}][\p{L} .'-]{2,59}$/u.test(firstLine) && !/^(?:resume|curriculum vitae|cv)$/i.test(firstLine);
  const words = resumeText.trim().split(/\s+/).filter(Boolean).length;
  const replacementChars = (resumeText.match(/�/g) ?? []).length;
  const corruption = replacementChars + (resumeText.match(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g) ?? []).length;
  const brokenWords = (resumeText.match(/(?:^|\s)(?:[A-Za-z] ){3,}[A-Za-z](?=\s|$)/g) ?? []).length;
  const textIntegrity = 100 - Math.min(65, corruption * 6 + Math.ceil(corruption * 450 / Math.max(words, 1)) + brokenWords * 12);
  const parseability = textIntegrity;
  const contactFields = [email ? "email" : null, phone ? "phone" : null, hasNameLine ? "name-like first line" : null];
  const current = Number(currentDate.slice(0, 4)) * 12 + Number(currentDate.slice(5, 7));
  const futureDates = datedMonths(resumeText).filter((date) => date.value > current);
  const checks: AnalysisResult["checks"] = [
    { label: "Email", status: email ? "found" : "missing", detail: email ? "Email found in extracted text." : "No email found in extracted text.", quote: email },
    { label: "Phone", status: phone ? "found" : "missing", detail: phone ? "Phone-like number found in extracted text." : "No phone number found in extracted text.", quote: phone },
    { label: "Section headings", status: headings.length ? "found" : "review", detail: headings.length ? `${headings.length} recognizable heading(s) found.` : "No conventional section headings found in extracted text.", quote: headings[0]?.trim() ?? null },
    { label: "Dates", status: futureDates.length ? "review" : "found", detail: futureDates.length ? "Some dates are later than the current month. Review their context; expected graduation dates can be valid." : `No explicit month-year dates later than ${currentDate} found.`, quote: futureDates[0]?.label ?? null },
  ];
  const links = [...new Set(resumeText.match(/https?:\/\/[^\s<>\])]+/gi) ?? [])].slice(0, 12);
  return {
    identity: { name: hasNameLine && firstLine.includes(" ") ? firstLine : null, email, phone, links },
    parseability,
    textIntegrity,
    wordCount: words,
    replacementChars,
    checks,
    contact: {
      score: (email ? 50 : 0) + (phone ? 30 : 0) + (hasNameLine ? 20 : 0),
      detail: `Extracted contact fields: ${contactFields.filter(Boolean).join(", ") || "none"}.`,
      quote: email ?? phone ?? (hasNameLine ? firstLine : null),
    },
    formatting: {
      score: parseability,
      detail: `${words} extracted words, ${replacementChars} replacement characters, and ${brokenWords} fragments with spaced-out letters.`,
      quote: headings[0]?.trim(),
    },
    headings: {
      score: headings.length >= 3 ? 100 : headings.length === 2 ? 75 : headings.length === 1 ? 55 : 20,
      detail: `${headings.length} conventional section heading(s) found in extracted text.`,
      quote: headings[0]?.trim(),
    },
  };
}

export function finalizeAnalysis(modelResult: NormalizedEvidenceAnalysis, resumeText: string, jobDescription: string | undefined, currentDate: string): AnalysisResult {
  const document = inspectResumeText(resumeText, currentDate);
  const parseability = modelResult.organization ? document.textIntegrity : document.parseability;
  const formatting = modelResult.organization ? {
    score: parseability,
    detail: `${document.wordCount} extracted words and ${document.replacementChars} unreadable replacement characters.`,
    quote: null,
  } : document.formatting;
  const requirementScore = modelResult.requirements ? scoreRequirements(modelResult.requirements) : null;
  const relevance = requirementScore === null ? modelResult.relevance : { ...modelResult.relevance, score: requirementScore };
  const ratings = [
    document.contact,
    relevance,
    modelResult.experience,
    modelResult.education,
    modelResult.skills,
    modelResult.achievements,
    formatting,
    modelResult.organization ?? document.headings,
    modelResult.length,
  ] as const;
  const criteria = CRITERIA.map(([name, weight], index) => {
    const { score, detail, quote } = ratings[index]!;
    return {
      name: index === 7 && modelResult.organization ? "Content organization" : name, weight, score, detail, passed: score >= 70, quote: quote ?? null,
      requirementQuote: index === 1 && jobDescription ? modelResult.relevance.requirementQuote ?? null : null,
    };
  });
  const atsScore = Math.round(criteria.reduce((sum, item) => sum + item.score * item.weight, 0));
  const resumeQuality = Math.round(
    criteria.reduce((sum, item, index) => sum + (index === 1 ? 0 : item.score * item.weight), 0) / 0.8,
  );
  return {
    atsScore,
    criteria,
    profile: modelResult.profile ? { ...modelResult.profile, contact: document.identity } : undefined,
    requirements: modelResult.requirements,
    strengths: modelResult.strengths.slice(0, 3),
    weaknesses: modelResult.weaknesses.slice(0, 3).map((finding) => ({ ...finding, quote: finding.quote ?? null })),
    suggestions: modelResult.suggestions.slice(0, 4).map((finding) => ({ ...finding, quote: finding.quote ?? null })),
    scores: {
      parseability,
      resumeQuality,
      jobMatch: jobDescription ? (requirementScore ?? criteria[1]!.score) : null,
    },
    checks: modelResult.organization
      ? document.checks.filter((check) => check.label !== "Section headings")
      : document.checks,
  };
}
