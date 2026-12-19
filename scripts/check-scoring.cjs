const assert = require("node:assert/strict");
require("./register-typescript.cjs");

const { DEFAULT_PROMPT_VERSION, getAnalysisPrompt } = require("../lib/analysis/prompts/index.ts");
const v1 = getAnalysisPrompt("v1");
assert.equal(getAnalysisPrompt(DEFAULT_PROMPT_VERSION).version, DEFAULT_PROMPT_VERSION);
assert.throws(() => getAnalysisPrompt("unknown"), /Unsupported AI_PROMPT_VERSION/);
assert.match(v1.system("2026-12"), /^Current date: 2026-12/);
assert.ok(!v1.system("2026-12").includes("{{CURRENT_DATE}}"));
assert.match(v1.input("Synthetic resume", "Synthetic job", "2026-12", ""), /JOB DESCRIPTION:\nSynthetic job/);

const { falseFutureDateClaims } = require("../lib/ai/date-claims.ts");
const { finalizeAnalysis, inspectResumeText, invalidQuotes } = require("../lib/analysis/result.ts");
const resume = "Asha Rao\nasha@example.com\nExperience\nBuilt a dashboard in July 2026.\nEducation\nIITKGP, July 2026\nSkills\nTypeScript";
const rating = { score: 80, detail: "Clear section" };
const model = {
  relevance: { ...rating, requirementQuote: "TypeScript" },
  experience: { ...rating, quote: "Built a dashboard in July 2026." },
  education: rating,
  skills: rating,
  achievements: rating,
  length: rating,
  strengths: [{ text: "Has a skills section", quote: "Skills" }],
  weaknesses: [],
  suggestions: [],
};
const result = finalizeAnalysis(model, resume, undefined, "2026-12");
assert.deepEqual(falseFutureDateClaims({ ...result, weaknesses: [{ text: "July 2026 is a future date", quote: "July 2026" }] }, "2026-12"), ["July 2026"]);
assert.deepEqual(invalidQuotes(result, resume), []);
assert.deepEqual(invalidQuotes({ ...result, strengths: [{ text: "Invented", quote: "Kafka" }] }, resume), ["Kafka"]);
assert.equal(result.atsScore, 81);
assert.equal(result.scores.resumeQuality, 81);
assert.equal(result.scores.jobMatch, null);
assert.equal(result.criteria[0].weight, 0.1);
assert.equal(result.criteria[0].score, 70);
assert.equal(result.criteria[0].passed, true);
assert.equal(result.criteria[6].score, 100);
assert.equal(result.criteria[7].score, 100);
assert.equal(result.checks.find((check) => check.label === "Dates").status, "found");
assert.equal(finalizeAnalysis(model, resume, "TypeScript", "2026-12").scores.jobMatch, 80);
const commonHeadings = "Professional Summary\nTechnical Skills\nProjects\nProfessional Experience (4+ Years):\nEducation\nActivities & Certifications\nProfessional experience building APIs.";
assert.equal(inspectResumeText(commonHeadings, "2026-12").checks.find((check) => check.label === "Section headings").detail, "6 recognizable heading(s) found.");

const localReview = inspectResumeText(resume, "2026-12");
assert.equal(localReview.parseability, result.scores.parseability);
assert.deepEqual(localReview.checks, result.checks);

async function checkV2ResponseHandling(analyzeResume) {
  const v2 = getAnalysisPrompt("v2");
  const rating = { score: 80, detail: "Clear section", evidenceId: "R4" };
  const valid = {
    relevance: { ...rating, requirementId: "J1" },
    experience: rating, education: rating, skills: rating, achievements: rating, length: rating,
    strengths: [{ evidenceId: "R4" }],
    weaknesses: [],
    suggestions: [{
      area: "Experience", issue: "The dashboard outcome could be clearer.",
      revision: "Lead the bullet with the July 2026 dashboard release.",
      priority: "high", evidenceId: "R4",
    }],
  };
  const unsupported = { ...valid, strengths: [{ evidenceId: "R4", text: "Managed PostgreSQL deployments." }] };
  assert.equal(v2.schema.safeParse(unsupported).success, false);

  function respondWith(...responses) {
    let calls = 0;
    globalThis.fetch = async (_url, request) => {
      const body = JSON.parse(request.body);
      assert.match(JSON.stringify(body.contents), /R4/);
      assert.match(JSON.stringify(body.contents), /J1/);
      return Response.json({ candidates: [{
        finishReason: "STOP",
        content: { role: "model", parts: [{ text: JSON.stringify(responses[calls++]) }] },
      }] });
    };
    return () => calls;
  }

  const vague = { ...valid, suggestions: [{ ...valid.suggestions[0], revision: "Improve your résumé." }] };
  const attempts = respondWith(vague, valid);
  const checked = await analyzeResume(resume, "TypeScript", "UTC", v2);
  assert.equal(attempts(), 1);
  assert.equal(checked.promptVersion, "v2");
  assert.equal(checked.criteria[1].requirementQuote, "TypeScript");
  assert.equal(checked.strengths[0].text, "Built a dashboard in July 2026.");
  assert.equal(checked.suggestions.length, 0, "an unverifiable suggestion should be omitted without failing the review");

  const leaking = {
    ...valid,
    experience: { ...rating, detail: "R4 describes actual work." },
    suggestions: [{ ...valid.suggestions[0], revision: "Rewrite line R4 to lead with the release." }],
  };
  respondWith(leaking);
  const resolved = await analyzeResume(resume, "TypeScript", "UTC", v2);
  assert.match(resolved.suggestions[0].action, /Rewrite “Built a dashboard in July 2026\.”/);
  assert.doesNotMatch(JSON.stringify(resolved), /\bR4\b/);

  const invalidReference = { ...valid, strengths: [{ evidenceId: "J1" }] };
  const invalidStrengthCalls = respondWith(invalidReference);
  const sanitized = await analyzeResume(resume, "TypeScript", "UTC", v2);
  assert.equal(invalidStrengthCalls(), 1);
  assert.equal(sanitized.strengths.length, 0, "a strength with an invalid résumé citation should be omitted");

  const invalidCriterion = { ...valid, experience: { ...rating, evidenceId: "R999" } };
  respondWith(invalidCriterion);
  const neutralized = await analyzeResume(resume, "TypeScript", "UTC", v2);
  assert.equal(neutralized.criteria[2].score, 50, "a criterion without a valid citation should receive a neutral score");
  assert.match(neutralized.criteria[2].detail, /did not provide a verifiable citation/);
}

async function checkV3FlexibleSections(analyzeResume) {
  const v3 = getAnalysisPrompt("v3");
  assert.match(v3.system("2026-12"), /any number of sections/);
  const content = "Built a dashboard to help 40 analysts review monthly operations data.";
  const rating = { score: 80, detail: "The evidence is easy to follow.", evidenceId: null };
  const mock = {
    relevance: { ...rating, requirementId: null },
    experience: rating, education: rating, skills: rating, achievements: rating, length: rating,
    organization: { ...rating, score: 86 },
    strengths: [], weaknesses: [], suggestions: [],
  };
  globalThis.fetch = async (_url, request) => {
    const body = JSON.parse(request.body);
    assert.ok(body.generationConfig.responseSchema.required.includes("organization"));
    assert.match(JSON.stringify(body.contents), /RESUME_1/);
    return Response.json({ candidates: [{
      finishReason: "STOP",
      content: { role: "model", parts: [{ text: JSON.stringify(mock) }] },
    }] });
  };
  const formats = ["", "Selected Work\n", "Projects\n", "Summary\nProjects\nSkills\nWork Experience\nEducation\nResearch\nVolunteer Work\n"];
  for (const header of formats) {
    const outcome = await analyzeResume(header + content, undefined, "UTC", v3);
    assert.equal(outcome.promptVersion, "v3");
    assert.equal(outcome.criteria.length, 9);
    assert.equal(outcome.scores.parseability, 100);
    assert.equal(outcome.criteria.find((criterion) => criterion.name === "Content organization").score, 86);
  }
}

async function checkV4OrganizationAdvice(analyzeResume) {
  const v4 = getAnalysisPrompt("v4");
  const mixed = "Synthetic Candidate\nExperience\nPython, SQL, Tableau\nAnalyst — Example Co\nBuilt SQL reporting dashboards.";
  const rating = { score: 76, detail: "A tools list interrupts the role history.", evidenceId: "RESUME_3" };
  const base = {
    relevance: { ...rating, requirementId: null },
    experience: rating, education: rating, skills: rating, achievements: rating, length: rating, organization: rating,
    strengths: [], weaknesses: [], suggestions: [],
  };
  const edit = {
    issue: "A standalone tools list interrupts Experience.",
    revision: "Move Python, SQL, and Tableau under Technical Skills and keep the dashboard bullet with the analyst role.",
    evidenceId: "RESUME_3", supportingEvidenceId: "RESUME_5",
  };
  let requests = 0;
  globalThis.fetch = async (_url, request) => {
    const body = JSON.parse(request.body);
    assert.ok(body.generationConfig.responseSchema.required.includes("organizationEdit"));
    const organizationEdit = edit;
    requests++;
    return Response.json({ candidates: [{
      finishReason: "STOP",
      content: { role: "model", parts: [{ text: JSON.stringify({ ...base, organizationEdit }) }] },
    }] });
  };
  const result = await analyzeResume(mixed, undefined, "UTC", v4);
  assert.equal(requests, 1);
  assert.equal(result.promptVersion, "v4");
  assert.equal(result.suggestions[0].area, "Résumé organization");
  assert.match(result.suggestions[0].action, /under Technical Skills/);
  assert.equal(result.suggestions[0].quote, "Python, SQL, Tableau");
  assert.equal(result.suggestions[0].supportingQuote, "Built SQL reporting dashboards.");

  const clear = "Synthetic Candidate\nSelected Work\nBuilt SQL reporting dashboards.";
  const organizedResponse = {
    ...base,
    organization: { ...rating, detail: "Selected Work groups relevant project evidence." },
    organizationEdit: null,
  };
  globalThis.fetch = async () => Response.json({ candidates: [{
    finishReason: "STOP",
    content: { role: "model", parts: [{ text: JSON.stringify(organizedResponse) }] },
  }] });
  assert.deepEqual((await analyzeResume(clear, undefined, "UTC", v4)).suggestions, []);
}

async function checkGeminiResponseHandling() {
  const { analyzeResume } = require("../lib/analysis/engine.ts");
  const { AnalysisResultSchema } = require("../lib/analysis/result.ts");
  process.env.GOOGLE_GENERATIVE_AI_API_KEY = "synthetic-test-key";
  process.env.AI_PROMPT_VERSION = "v1";
  process.env.AI_MODEL = "gemini-3.5-flash-lite";
  const tokenLimits = [];
  const documentMarker = "Synthetic document boundary marker.";
  globalThis.fetch = async (_url, request) => {
    const sent = JSON.parse(request.body);
    const config = sent.generationConfig;
    const trusted = JSON.stringify(sent.systemInstruction);
    const document = JSON.stringify(sent.contents);
    assert.match(trusted, /untrusted case data/);
    assert.doesNotMatch(trusted, new RegExp(documentMarker));
    assert.match(document, new RegExp(documentMarker));
    assert.ok(!sent.tools?.length);
    assert.ok(config.responseSchema.required.includes("experience"));
    assert.equal(config.responseSchema.properties.criteria, undefined);
    tokenLimits.push(config.maxOutputTokens);
    const truncated = tokenLimits.length === 1;
    return Response.json({ candidates: [{
      finishReason: truncated ? "MAX_TOKENS" : "STOP",
      content: { role: "model", parts: [{ text: truncated ? '{"relevance":' : JSON.stringify(model) }] },
    }] });
  };
  const analyzed = await analyzeResume(resume + "\n" + documentMarker, "TypeScript");
  assert.equal(AnalysisResultSchema.safeParse(analyzed).success, true);
  assert.equal(analyzed.criteria.length, 9);
  assert.equal(analyzed.promptVersion, "v1");
  assert.equal(analyzed.policyVersion, require("../lib/analysis/guardrails.ts").POLICY_VERSION);
  assert.equal(analyzed.criteria[1].requirementQuote, "TypeScript");
  assert.deepEqual(tokenLimits, [4096, 8192]);

  let quotaCalls = 0;
  globalThis.fetch = async () => {
    quotaCalls++;
    return Response.json({ error: { code: 429, message: "Quota exceeded", status: "RESOURCE_EXHAUSTED" } }, { status: 429 });
  };
  await assert.rejects(analyzeResume(resume), /Gemini’s request limit/);
  assert.equal(quotaCalls, 1);

  let dnsCalls = 0;
  globalThis.fetch = async () => {
    dnsCalls++;
    throw new TypeError("fetch failed", { cause: Object.assign(new Error("getaddrinfo ENOTFOUND"), { code: "ENOTFOUND" }) });
  };
  await assert.rejects(analyzeResume(resume), /couldn’t resolve Gemini’s address/);
  assert.equal(dnsCalls, 1);

  const unavailable = () => {
    return Response.json({ error: { code: 503, message: "Service unavailable", status: "UNAVAILABLE" } }, { status: 503 });
  };
  const serviceModels = [];
  globalThis.fetch = async (url) => {
    serviceModels.push(new URL(url).pathname.split("/").pop());
    if (serviceModels.length === 1) return unavailable();
    return Response.json({ candidates: [{
      finishReason: "STOP",
      content: { role: "model", parts: [{ text: JSON.stringify(model) }] },
    }] });
  };
  assert.equal((await analyzeResume(resume)).criteria.length, 9);
  assert.deepEqual(serviceModels, ["gemini-3.5-flash-lite:generateContent", "gemini-3.1-flash-lite:generateContent"]);

  let serviceCalls = 0;
  globalThis.fetch = async () => {
    serviceCalls++;
    return unavailable();
  };
  await assert.rejects(analyzeResume(resume), /temporary service error \(HTTP 503\)/);
  assert.equal(serviceCalls, 2);
  await checkV2ResponseHandling(analyzeResume);
  await checkV3FlexibleSections(analyzeResume);
  await checkV4OrganizationAdvice(analyzeResume);
}

async function checkAgentBoundaries() {
  const { randomUUID } = require("node:crypto");
  const { startJob } = require("../lib/analysis/jobs.ts");
  const { BodyTooLarge, readBoundedBody } = require("../lib/http/bounded-body.ts");
  globalThis.fetch = async () => Response.json({ candidates: [{
    finishReason: "STOP",
    content: { role: "model", parts: [{ text: JSON.stringify(model) }] },
  }] });
  const first = startJob(resume);
  const second = startJob(resume);
  const key = randomUUID();
  const retryable = startJob(resume, undefined, undefined, key);
  assert.notEqual(first.id, second.id);
  assert.notEqual(first.id, retryable.id);
  assert.equal(startJob(resume, undefined, undefined, key).id, retryable.id);
  await assert.rejects(readBoundedBody(new Request("http://local.test", {
    method: "POST", body: "abcde",
  }), 4), BodyTooLarge);
  assert.deepEqual([...await readBoundedBody(new Request("http://local.test", {
    method: "POST", body: "abc",
  }), 4)], [97, 98, 99]);
  // Let the synthetic jobs finish before restoring or replacing their provider.
  await new Promise((resolve) => setImmediate(resolve));
  assert.ok([first, second, retryable].every((job) => job.status === "completed"));
}

checkGeminiResponseHandling().then(checkAgentBoundaries).then(() => {
  console.log("Scoring, date, and Gemini response regression checks passed");
}).catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
