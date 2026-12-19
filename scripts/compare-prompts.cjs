const { performance } = require("node:perf_hooks");
require("./register-typescript.cjs");

const { analyzeResume } = require("../lib/analysis/engine.ts");
const { getAnalysisPrompt } = require("../lib/analysis/prompts/index.ts");
const fixtures = require("../fixtures/evaluation/cases.json");
const versions = ["v1", process.env.RESUMATE_PROMPT_CANDIDATE || "v5"];
const repeats = Number(process.env.RESUMATE_PROMPT_REPEATS ?? "2");

if (!Number.isInteger(repeats) || repeats < 1 || repeats > 5) {
  throw new Error("Set RESUMATE_PROMPT_REPEATS to an integer from 1 to 5.");
}

const originalFetch = globalThis.fetch;
let calls = [];
globalThis.fetch = async (url, options) => {
  const model = new URL(url).pathname.split("/").at(-1).split(":")[0];
  const call = { model };
  calls.push(call);
  const response = await originalFetch(url, options);
  if (response.ok) {
    const payload = await response.clone().json();
    call.inputTokens = payload.usageMetadata?.promptTokenCount;
    call.outputTokens = payload.usageMetadata?.candidatesTokenCount;
    call.totalTokens = payload.usageMetadata?.totalTokenCount;
  }
  return response;
};

async function main() {
  let failures = 0;
  const promptOrder = versions.map((version) => getAnalysisPrompt(version));
  const jobMatchScores = new Map();

  for (let run = 0; run < repeats; run++) {
    for (const fixture of fixtures) {
      const prompts = run % 2 === 0 ? promptOrder : [...promptOrder].reverse();
      for (const prompt of prompts) {
        const label = { fixture: fixture.id, version: prompt.version, run: run + 1 };
        const start = performance.now();
        calls = [];
        try {
          const result = await analyzeResume(fixture.resumeText, fixture.jobDescription, "Asia/Kolkata", prompt);
          console.log(JSON.stringify({
            ...label, latencyMs: Math.round(performance.now() - start), calls,
            expectedRequirementEvidence: fixture.expected.requirementEvidence,
            expectedOrganizationAdvice: fixture.expected.organizationAdvice, result,
          }));
          if (prompt.version === "v4" && fixture.expected.organizationAdvice !== undefined
              && result.suggestions.some((suggestion) => suggestion.area === "Résumé organization") !== fixture.expected.organizationAdvice) {
            console.log(JSON.stringify({ ...label, check: "organization advice", passed: false }));
            failures++;
          }
          if (fixture.expected.requirementEvidence) {
            const key = `${prompt.version}/${run + 1}`;
            const scores = jobMatchScores.get(key) ?? {};
            scores[fixture.expected.requirementEvidence] = result.scores.jobMatch;
            jobMatchScores.set(key, scores);
          }
        } catch (error) {
          failures++;
          console.log(JSON.stringify({ ...label, calls, error: String(error.message) }));
          if (/resolve Gemini|outbound internet|HTTPS connection|request limit|denied access|could not find|is not set/i.test(error.message)) {
            process.exitCode = 1;
            return;
          }
        }
      }
    }
  }
  for (const [trial, scores] of jobMatchScores) {
    const { demonstrated, "listed only": listed, absent } = scores;
    const ordered = [demonstrated, listed, absent].every((score) => typeof score === "number")
      && demonstrated > listed && listed >= absent;
    console.log(JSON.stringify({ trial, jobMatchScores: scores, ordered }));
    if (!ordered) failures++;
  }
  if (failures) process.exitCode = 1;
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
