import fs from "node:fs/promises";
import assert from "node:assert/strict";

const cases = JSON.parse(await fs.readFile(new URL("../fixtures/evaluation/cases.json", import.meta.url), "utf8"));
for (const item of cases) {
  assert.equal(typeof item.id, "string");
  assert.equal(typeof item.resumeText, "string");
  assert.ok(item.resumeText.length > 0);
}
if (process.argv.includes("--check-fixtures")) {
  console.log(`${cases.length} evaluation fixtures valid`);
  process.exit(0);
}

const baseUrl = process.env.RESUMATE_BASE_URL ?? "http://localhost:3000";
const expectedPromptVersion = process.env.RESUMATE_EXPECT_PROMPT_VERSION;
let passed = 0;
for (const item of cases) {
  try {
    const form = new FormData();
    form.set("extractedText", item.resumeText);
    form.set("timeZone", "Asia/Kolkata");
    if (item.jobDescription) form.set("jobDescription", item.jobDescription);
    const response = await fetch(`${baseUrl}/api/analyze`, { method: "POST", body: form });
    const result = await response.json();
    assert.equal(response.ok, true, result.error ?? `HTTP ${response.status}`);
    assert.equal(result.criteria.length, 9);
    if (expectedPromptVersion) assert.equal(result.promptVersion, expectedPromptVersion);
    assert.equal(result.scores.jobMatch !== null, item.expected.jobMatch);
    if (item.expected.maxParseability !== undefined) assert.ok(result.scores.parseability <= item.expected.maxParseability);
    assert.equal(result.checks.find((check) => check.label === "Email")?.status === "found", item.expected.email);
    const source = item.resumeText.replace(/\s+/g, " ").toLowerCase();
    const findings = [
      ...result.criteria.flatMap((row) => [row.detail, row.quote]),
      ...result.strengths.flatMap((row) => [row.text, row.quote]),
      ...result.weaknesses.flatMap((row) => [row.text, row.quote]),
      ...result.suggestions.flatMap((row) => [row.action, row.quote]),
    ];
    const quotes = [
      ...result.criteria.map((row) => row.quote),
      ...result.strengths.map((row) => row.quote),
      ...result.weaknesses.map((row) => row.quote),
      ...result.suggestions.flatMap((row) => [row.quote, row.supportingQuote]),
    ];
    for (const quote of quotes) if (quote) assert.ok(source.includes(quote.replace(/\s+/g, " ").toLowerCase()), `Invented quote: ${quote}`);
    for (const date of item.expected.noFalseFuture ?? []) {
      for (const finding of findings.filter((value) => typeof value === "string")) {
        assert.ok(!new RegExp(`future[^.]{0,100}${date}|${date}[^.]{0,100}future`, "i").test(finding), `False future date: ${date}`);
      }
    }
    if (item.expected.expectedFuture) assert.equal(result.checks.find((check) => check.label === "Dates")?.status, "review");
    passed++;
    console.log(`PASS ${item.id}${result.promptVersion ? ` (${result.promptVersion})` : ""}`);
  } catch (error) {
    console.error(`FAIL ${item.id}: ${error.message}`);
  }
}
console.log(`${passed}/${cases.length} cases passed`);
if (passed !== cases.length) process.exitCode = 1;
