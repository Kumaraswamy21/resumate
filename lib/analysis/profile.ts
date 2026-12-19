import { z } from "zod";
import { datedMonths } from "@/lib/ai/date-claims";

const evidenceIds = z.array(z.string()).min(1).max(4);
const sourcedText = z.object({ text: z.string().min(1).max(180), evidenceIds });
const jobEvidenceStatus = z.enum(["demonstrated", "listed", "missing", "uncertain"]);
const priority = z.enum(["required", "preferred"]);

export const ModelProfileSchema = z.object({
  roles: z.array(z.object({
    title: z.string().min(1).max(180),
    employer: z.string().min(1).max(180).nullable(),
    dates: z.string().min(1).max(100).nullable(),
    evidenceIds,
  })).max(20),
  education: z.array(sourcedText).max(12),
  certifications: z.array(sourcedText).max(16),
  skills: z.array(sourcedText).max(40),
});

export const ModelRequirementsSchema = z.array(z.object({
  requirement: z.string().min(1).max(240),
  requirementId: z.string(),
  priority,
  status: jobEvidenceStatus,
  evidenceIds: z.array(z.string()).max(4),
})).max(24);

const sourcedValue = z.object({ text: z.string(), evidence: z.array(z.string()) });
export const ParsedProfileSchema = z.object({
  contact: z.object({ name: z.string().nullable(), email: z.string().nullable(), phone: z.string().nullable(), links: z.array(z.string()) }).optional(),
  roles: z.array(z.object({
    title: z.string(), employer: z.string().nullable(), dates: z.string().nullable(),
    startMonth: z.string().nullable(), endMonth: z.string().nullable(), ongoing: z.boolean(),
    evidence: z.array(z.string()),
  })),
  education: z.array(sourcedValue),
  certifications: z.array(sourcedValue),
  skills: z.array(sourcedValue),
});
export const JobRequirementSchema = z.object({
  requirement: z.string(),
  jobExcerpt: z.string(),
  priority,
  status: jobEvidenceStatus,
  evidence: z.array(z.string()),
});
export type ParsedProfile = z.infer<typeof ParsedProfileSchema>;
export type JobRequirement = z.infer<typeof JobRequirementSchema>;

function roleMonths(dates: string | null) {
  const ongoing = /\b(?:present|current|now)\b|現在|至今/i.test(dates ?? "");
  if (!dates) return { startMonth: null, endMonth: null, ongoing };
  const months = datedMonths(dates).sort((a, b) => dates.indexOf(a.label) - dates.indexOf(b.label));
  const isoMonth = (value: number) => `${Math.floor((value - 1) / 12)}-${String((value - 1) % 12 + 1).padStart(2, "0")}`;
  const first = months[0];
  const last = months.at(-1);
  // A single date is only a start month if the stated range ends at Present.
  return {
    startMonth: first && (months.length > 1 || ongoing) ? isoMonth(first.value) : null,
    endMonth: last && months.length > 1 && !ongoing && first && last.value >= first.value ? isoMonth(last.value) : null,
    ongoing,
  };
}

type Source = Record<string, string>;
type ModelProfile = z.infer<typeof ModelProfileSchema>;
type ModelRequirements = z.infer<typeof ModelRequirementsSchema>;
type GroundedProfile = { profile: ParsedProfile; requirements: JobRequirement[] };

function key(value: string): string {
  return value.normalize("NFKC").toLowerCase().replace(/[‐‑‒–—]/g, "-").replace(/\s*([-/,])\s*/g, "$1").replace(/\s+/g, " ").trim();
}

const SKILL_ALIASES = new Map<string, string>([
  ["javascript", "JavaScript"], ["js", "JavaScript"], ["typescript", "TypeScript"], ["ts", "TypeScript"],
  ["node.js", "Node.js"], ["nodejs", "Node.js"], ["postgres", "PostgreSQL"], ["postgresql", "PostgreSQL"],
  ["k8s", "Kubernetes"], ["kubernetes", "Kubernetes"], ["gcp", "Google Cloud"], ["google cloud platform", "Google Cloud"],
  ["amazon web services", "AWS"], ["aws", "AWS"], ["c sharp", "C#"], ["c#", "C#"],
  ["dotnet", ".NET"], [".net", ".NET"], ["react.js", "React"], ["reactjs", "React"], ["react", "React"],
]);

export function groundProfile(
  profile: ModelProfile,
  requirements: ModelRequirements,
  resume: Source,
  job: Source,
  problems: Set<string>,
  profileProblems: Set<string> = problems,
  requirementProblems: Set<string> = problems,
): GroundedProfile {
  function sourceLines(ids: string[], source: Source, issues = problems): string[] {
    return [...new Set(ids)].flatMap((id) => {
      if (!Object.hasOwn(source, id)) {
        issues.add("Use only valid IDs from the correct source when extracting profile fields or matching requirements.");
        return [];
      }
      return [source[id]!];
    });
  }
  function belongs(text: string, lines: string[]): boolean {
    const normalized = key(text);
    if (!normalized) return false;
    const source = key(lines.join(" "));
    for (let index = source.indexOf(normalized); index >= 0; index = source.indexOf(normalized, index + 1)) {
      const preceding = source.slice(Math.max(index - 1, 0), index);
      const following = source[index + normalized.length] ?? "";
      if (!/[\p{L}\p{N}]/u.test(preceding + following)) return true;
    }
    return false;
  }
  function sourced(entries: ModelProfile["skills"], normalize = false): ParsedProfile["skills"] {
    const items = new Map<string, ParsedProfile["skills"][number]>();
    for (const item of entries) {
      const evidence = sourceLines(item.evidenceIds, resume, profileProblems);
      if (!belongs(item.text, evidence)) {
        profileProblems.add("Copy each profile field directly from its cited résumé lines.");
        continue;
      }
      const text = (normalize ? SKILL_ALIASES.get(key(item.text)) : undefined) ?? item.text.trim();
      const id = key(text);
      items.set(id, { text, evidence: [...new Set([...(items.get(id)?.evidence ?? []), ...evidence])] });
    }
    return [...items.values()];
  }
  const roles = profile.roles.flatMap(({ evidenceIds, ...role }) => {
    const evidence = sourceLines(evidenceIds, resume, profileProblems);
    if (Object.values(role).some((field) => field !== null && !belongs(field, evidence))) {
      profileProblems.add("Use the original role title, employer, and date range from the cited résumé lines.");
      return [];
    }
    return [{ ...role, ...roleMonths(role.dates), evidence }];
  });

  const results = new Map<string, JobRequirement>();
  for (const item of requirements) {
    const [jobExcerpt] = sourceLines([item.requirementId], job, requirementProblems);
    const evidence = sourceLines(item.evidenceIds, resume, requirementProblems);
    if (!jobExcerpt || !belongs(item.requirement, [jobExcerpt])) {
      requirementProblems.add("Copy each job requirement from the cited job-description line.");
      continue;
    }
    if ((item.status === "demonstrated" || item.status === "listed") && !evidence.length) {
      requirementProblems.add("Cite a résumé line when classifying a job requirement as demonstrated or listed.");
      continue;
    }
    results.set(key(item.requirement), { requirement: item.requirement, jobExcerpt, priority: item.priority, status: item.status, evidence });
  }

  return {
    profile: { roles, education: sourced(profile.education), certifications: sourced(profile.certifications), skills: sourced(profile.skills, true) },
    requirements: [...results.values()],
  };
}

export function scoreRequirements(requirements: JobRequirement[]): number | null {
  if (!requirements.some((item) => item.status !== "uncertain")) return null;
  const weight = (item: JobRequirement) => item.priority === "required" ? 2 : 1;
  const credit = { demonstrated: 1, listed: .4, missing: 0, uncertain: 0 };
  const max = requirements.reduce((sum, item) => sum + weight(item), 0);
  const actual = requirements.reduce((sum, item) => sum + weight(item) * credit[item.status], 0);
  return Math.round(actual / max * 100);
}
