import { ModelProfileSchema, ModelRequirementsSchema } from "../profile";
import { promptV4 } from "./v4";

export const promptV5 = {
  version: "v5",
  schema: promptV4.schema.extend({ profile: ModelProfileSchema, requirements: ModelRequirementsSchema }),
  system: (currentDate: string) => `${promptV4.system(currentDate)}

Extract a structured profile, independent of the scoring rubric. Copy titles, employers, dates, education, certifications, and skill names from the cited résumé lines. Leave ambiguous employer and date fields null. Associate dates with the actual role and cite separate lines when needed. Never infer months of experience, proficiency, or credentials. The server can normalize known skill aliases after extraction.

When a job description is provided, list each distinct, actionable qualification, prioritizing required qualifications. Job evidence IDs identify a requirement block, which may contain a bullet wrapped across multiple extracted lines. Copy an exact concise phrase from that block and classify it as required or preferred based on the wording and surrounding heading. Use demonstrated for concrete work, projects, or credentials that directly support it, listed for skills only named, missing when no evidence appears, and uncertain when ambiguity or poor extraction prevents a conclusion. Cite relevant résumé lines for demonstrated and listed, and never reuse an unrelated bullet. Assess up to 24 qualifications. Return an empty requirements array when there is no job description or when it states no concrete qualifications. The server calculates the resulting evidence match score. The score reflects the requirements assessed and is not a hiring decision.`,
  correctStructure: `${promptV4.correctStructure} Include the profile and requirements arrays with valid source IDs. Copy profile fields and requirement phrases from the cited text.`,
} as const;
