import { organizationEditSchema } from "./v2";
import { promptV3 } from "./v3";

export const promptV4 = {
  version: "v4",
  schema: promptV3.schema.extend({ organizationEdit: organizationEditSchema.nullable() }),
  system: (currentDate: string) => `${promptV3.system(currentDate)}

Professional document organization:
- If the content is materially hard to scan, use organizationEdit for the most useful fix. Name what is misplaced or repeated, name the current heading or role when visible, and give one edit with a specific destination. Provide the affected résumé line's ID. Cite a second, distinct line when the issue depends on two excerpts, such as a misplaced list under a heading or skills repeated across two sections.
- If standalone skills are fragmented across the document, suggest one clearly labeled Technical Skills or Skills section when it helps readers find them. Group only skills already listed. Keep examples that show those skills in the relevant role or project. A skill appearing in both a skills list and a project bullet is useful when the bullet shows how it was used.
- If a heading suggests the wrong content or an unrelated bullet interrupts a section, recommend a descriptive heading or move that exact content to an existing relevant section. Group each role's dates, responsibilities, and achievements together. Name the destination role or project so the writer knows what to do.
- Prefer conventional headings such as Experience, Projects, Education, or Certifications when they make the content easier to find. Keep clear custom headings and nontraditional layouts when the grouping is already understandable. Do not ask someone to reorganize solely because a heading has an unusual name or because a section is absent.
- Judge what is visible in the extracted text. If broken words or reading order suggest an extraction problem, ask the user to verify the original before proposing a move. Do not infer columns, fonts, or page count. Avoid promises about how any ATS will rank the document.

Example: “The standalone Python and SQL list is under Experience. Move that list to Technical Skills and keep the SQL reporting bullet under your analyst role.” Use the candidate's actual section names and content. Return null for organizationEdit when there is no real organization issue. Keep this edit out of the separate suggestions array so it appears once.`,
  correctStructure: `${promptV3.correctStructure} Return organizationEdit as null or a single specific, cited revision. Keep it separate from the suggestions array.`,
} as const;
