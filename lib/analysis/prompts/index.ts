import { promptV1 } from "./v1";
import { promptV2 } from "./v2";
import { promptV3 } from "./v3";
import { promptV4 } from "./v4";
import { promptV5 } from "./v5";

const prompts = { v1: promptV1, v2: promptV2, v3: promptV3, v4: promptV4, v5: promptV5 } as const;
export type AnalysisPrompt = (typeof prompts)[keyof typeof prompts];
export const DEFAULT_PROMPT_VERSION = "v5";

export function getAnalysisPrompt(version = process.env.AI_PROMPT_VERSION?.trim() || DEFAULT_PROMPT_VERSION): AnalysisPrompt {
  if (!Object.hasOwn(prompts, version)) {
    throw new Error(`Unsupported AI_PROMPT_VERSION. Available versions: ${Object.keys(prompts).join(", ")}.`);
  }
  return prompts[version as keyof typeof prompts];
}
