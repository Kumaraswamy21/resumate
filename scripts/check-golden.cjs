const assert = require("node:assert/strict");
const { createCanvas, PDFDocument } = require("@napi-rs/canvas");
const JSZip = require("jszip");
const golden = require("../fixtures/evaluation/golden.json");
require("./register-typescript.cjs");

const { extractDocument } = require("../lib/parser/index.ts");
const { inspectResumeText, finalizeAnalysis } = require("../lib/analysis/result.ts");
const { datedMonths, falseFutureDateClaims, suppressUnsupportedFutureDateClaims } = require("../lib/ai/date-claims.ts");
const { prepareV2 } = require("../lib/analysis/prompts/v2.ts");

function pdf(draw) {
  const document = new PDFDocument();
  const page = document.beginPage(612, 792);
  page.font = "14px Arial";
  draw(page);
  document.endPage();
  return document.close();
}

function scannedImage(lines) {
  const canvas = createCanvas(1040, 440);
  const image = canvas.getContext("2d");
  image.fillStyle = "white";
  image.fillRect(0, 0, 1040, 440);
  image.fillStyle = "black";
  image.font = "32px Arial";
  lines.forEach((line, index) => image.fillText(line, 30, 48 + 50 * index));
  return canvas;
}

async function checkDocuments() {
  const scan = scannedImage(golden.hybrid.scanned);
  const hybrid = await extractDocument(pdf((page) => {
    golden.hybrid.native.forEach((line, index) => page.fillText(line, 35, 36 + 22 * index));
    page.drawImage(scan, 35, 105, 520, 220);
  }), "application/pdf");
  for (const phrase of [...golden.hybrid.native, ...golden.hybrid.scanned]) assert.ok(hybrid.text.includes(phrase), phrase);

  const { left, right } = golden.columns;
  const columns = await extractDocument(pdf((page) => {
    left.forEach((line, index) => {
      page.fillText(line, 36, 60 + 22 * index);
      page.fillText(right[index], 322, 60 + 22 * index);
    });
  }), "application/pdf");
  let position = -1;
  for (const phrase of [...left, ...right]) {
    const next = columns.text.indexOf(phrase);
    assert.ok(next > position, `Out of order: ${phrase}`);
    position = next;
  }

  const image = await extractDocument(scan.toBuffer("image/png"), "image/png");
  for (const phrase of golden.hybrid.scanned) assert.ok(image.text.includes(phrase), phrase);
  const plain = await extractDocument(Buffer.from(golden.profile.resume), "text/plain");
  assert.equal(plain.text, golden.profile.resume);
  const rich = await extractDocument(Buffer.from(String.raw`{\rtf1\ansi Selected Work\par Built a dashboard in SQL.}`), "application/rtf");
  assert.equal(rich.text, "Selected Work\nBuilt a dashboard in SQL.");

  const docx = new JSZip();
  const wo = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
  const rel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  const pkg = "http://schemas.openxmlformats.org/package/2006/relationships";
  docx.file("_rels/.rels", `<Relationships xmlns="${pkg}"><Relationship Id="doc" Type="${rel}/officeDocument" Target="word/document.xml"/></Relationships>`);
  docx.file("word/_rels/document.xml.rels", `<Relationships xmlns="${pkg}"><Relationship Id="scan" Type="${rel}/image" Target="media/scan.png"/><Relationship Id="header" Type="${rel}/header" Target="header1.xml"/></Relationships>`);
  docx.file("[Content_Types].xml", '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/header1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/></Types>');
  docx.file("word/header1.xml", `<w:hdr xmlns:w="${wo}"><w:p><w:r><w:t>avery@example.com</w:t></w:r></w:p></w:hdr>`);
  docx.file("word/document.xml", `<w:document xmlns:w="${wo}" xmlns:r="${rel}" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><w:body><w:p><w:r><w:t>Selected Work</w:t></w:r></w:p><w:p><w:r><w:drawing><wp:inline><a:graphic><a:graphicData><pic:pic><pic:blipFill><a:blip r:embed="scan"/></pic:blipFill></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p><w:p><w:r><w:t>Education</w:t></w:r></w:p><w:sectPr><w:headerReference w:type="default" r:id="header"/></w:sectPr></w:body></w:document>`);
  docx.file("word/media/scan.png", scan.toBuffer("image/png"));
  const word = await extractDocument(await docx.generateAsync({ type: "nodebuffer" }), "application/vnd.openxmlformats-officedocument.wordprocessingml.document");
  assert.ok(word.text.includes("avery@example.com"));
  assert.ok(word.text.indexOf("Selected Work") < word.text.indexOf("Orchard reporting dashboard"));
  assert.ok(word.text.indexOf("Orchard reporting dashboard") < word.text.indexOf("Education"));

  const odt = new JSZip();
  const mime = "application/vnd.oasis.opendocument.text";
  odt.file("mimetype", mime);
  odt.file("content.xml", '<office:document-content xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0"><office:body><office:text><text:h>Selected Work</text:h><text:p>Built a dashboard in SQL.</text:p></office:text></office:body></office:document-content>');
  const openDocument = await extractDocument(await odt.generateAsync({ type: "nodebuffer" }), mime);
  assert.equal(openDocument.text, "Selected Work\nBuilt a dashboard in SQL.");
}

function checkFieldsAndScoring() {
  const fixture = golden.profile;
  const compact = inspectResumeText("Avery Example\nSkills\nSQL, Python.", "2026-12");
  assert.equal(compact.parseability, 100);
  assert.equal(inspectResumeText("Avery Example\nCertification reference: 1234567890", "2026-12").identity.phone, null);
  assert.equal(inspectResumeText("Avery Example\nPhone +1 212 555 0123", "2026-12").identity.phone, "+1 212 555 0123");
  assert.equal(datedMonths("septembre 2024 | 2024年9月").length, 2);

  const prepared = prepareV2(fixture.resume, fixture.job, "2026-12", "", "v5");
  const rating = { score: 75, detail: "Clear evidence.", evidenceId: null };
  const typical = {
    relevance: { ...rating, requirementId: null },
    experience: rating, education: rating, skills: rating, achievements: rating, length: rating, organization: rating,
    strengths: [], weaknesses: [], suggestions: [],
    profile: {
      roles: [{ title: "Analyst", employer: "Orchard", dates: "January 2020 to March 2022", evidenceIds: ["RESUME_3", "RESUME_4"] }],
      education: [{ text: "BSc Statistics", evidenceIds: ["RESUME_7"] }],
      certifications: [],
      skills: ["SQL", "JS", "JavaScript"].map((text) => ({ text, evidenceIds: ["RESUME_6"] })),
    },
    requirements: [
      { requirement: "SQL reporting", requirementId: "JOB_1", priority: "required", status: "demonstrated", evidenceIds: ["RESUME_5"] },
      { requirement: "JavaScript", requirementId: "JOB_2", priority: "preferred", status: "listed", evidenceIds: ["RESUME_6"] },
      { requirement: "Kubernetes administration", requirementId: "JOB_3", priority: "required", status: "missing", evidenceIds: [] },
    ],
  };
  const materialized = prepared.materialize(typical);
  assert.deepEqual(materialized.problems, []);
  const withoutJob = prepareV2(fixture.resume, undefined, "2026-12", "", "v5");
  assert.deepEqual(withoutJob.materialize({ ...typical, relevance: { ...rating, requirementId: null }, requirements: [] }).problems, [], "resume-only analysis should not require job evidence");
  const malformedNoJob = withoutJob.materialize({
    ...typical,
    relevance: { ...rating, requirementId: "JOB_9" },
    requirements: [{ requirement: "Invented qualification", requirementId: "JOB_9", priority: "required", status: "missing", evidenceIds: [] }],
    suggestions: [{ area: "Experience", issue: "Needs more detail.", revision: "Add a specific example.", priority: "high", evidenceId: "RESUME_99" }],
  });
  assert.deepEqual(malformedNoJob.problems, [], "no-JD analyses should ignore stray job citations and omit ungrounded suggestions");
  assert.equal(malformedNoJob.normalized.requirements.length, 0);
  assert.equal(malformedNoJob.droppedSuggestions, 1);
  const unverifiedProfile = withoutJob.materialize({
    ...typical,
    relevance: { ...rating, requirementId: null },
    requirements: [],
    profile: { ...typical.profile, skills: [...typical.profile.skills, { text: "Rust", evidenceIds: ["RESUME_6"] }] },
  });
  assert.deepEqual(unverifiedProfile.problems, [], "an unsupported optional profile field should not block the review");
  assert.equal(unverifiedProfile.profileProblems, 1);
  assert.ok(!unverifiedProfile.normalized.profile.skills.some((skill) => skill.text === "Rust"), "unsupported profile fields should be omitted");

  const wrappedJob = `Job Title: Java Developer\nExperience: 4 to 6 years\nLocation: Hyderabad\n\nTechnical Skills Required:\n Must have: Data structure and Algorithms (DSA)\n Strong hands-on experience in Core Java, Spring Framework (Spring Boot, MVC, Security,\netc.), and RESTful APIs.\n Experience with Microservices Architecture and Docker/Kubernetes is highly desirable. Good\nunderstanding of multithreading, collections, and concurrency in Java.\n\nNice to Have:\n Exposure to front-end technologies (e.g., Angular, React, JavaScript) is an added advantage.`;
  const wrappedPrepared = prepareV2(fixture.resume, wrappedJob, "2026-12", "", "v5");
  const wrappedSources = JSON.parse(wrappedPrepared.input).job;
  const springEntry = Object.entries(wrappedSources).find(([, text]) => text.includes("Spring Framework"));
  assert.ok(springEntry, "Spring requirement should be indexed as one job evidence block");
  assert.ok(springEntry[1].includes("Security, etc.), and RESTful APIs."), "wrapped requirement text should remain together");
  const wrappedModel = {
    relevance: { ...rating, requirementId: springEntry[0] },
    experience: rating, education: rating, skills: rating, achievements: rating, length: rating,
    strengths: [], weaknesses: [], suggestions: [],
    profile: { roles: [], education: [], certifications: [], skills: [] },
    requirements: [{ requirement: "Spring Framework (Spring Boot, MVC, Security, etc.), and RESTful APIs.", requirementId: springEntry[0], priority: "required", status: "missing", evidenceIds: [] }],
  };
  assert.deepEqual(wrappedPrepared.materialize(wrappedModel).problems, [], "a verbatim requirement spanning wrapped lines should pass source verification");
  const result = finalizeAnalysis(materialized.normalized, fixture.resume, fixture.job, "2026-12");
  assert.equal(result.profile.roles[0].title, fixture.expected.title);
  assert.equal(result.profile.roles[0].employer, fixture.expected.employer);
  assert.equal(result.profile.roles[0].startMonth, "2020-01");
  assert.equal(result.profile.roles[0].endMonth, "2022-03");
  assert.deepEqual(result.profile.skills.map((skill) => skill.text), fixture.expected.skills);
  assert.deepEqual(result.requirements.map((item) => item.status), fixture.expected.statuses);
  assert.equal(result.scores.jobMatch, fixture.expected.score);
  const noRequirements = finalizeAnalysis({ ...materialized.normalized, requirements: [] }, fixture.resume, fixture.job, "2026-12");
  assert.equal(noRequirements.scores.jobMatch, noRequirements.criteria[1].score, "a supplied JD should fall back to the overall relevance estimate");
  const uncertainRequirements = finalizeAnalysis({
    ...materialized.normalized,
    requirements: [{ ...materialized.normalized.requirements[0], status: "uncertain", evidence: [] }],
  }, fixture.resume, fixture.job, "2026-12");
  assert.equal(uncertainRequirements.scores.jobMatch, uncertainRequirements.criteria[1].score, "uncertain requirements should fall back to the overall relevance estimate");
  assert.equal(finalizeAnalysis({ ...materialized.normalized, requirements: [] }, fixture.resume, undefined, "2026-12").scores.jobMatch, null, "resume-only analysis should not show a job-match score");
  const falseMatch = { ...typical, requirements: [{ ...typical.requirements[1], requirement: "Java" }] };
  const rejectedRequirement = prepared.materialize(falseMatch);
  assert.ok(rejectedRequirement.requirementProblems);
  assert.deepEqual(rejectedRequirement.normalized.requirements, [], "unsupported requirements should disable the match score");
  assert.deepEqual(falseFutureDateClaims({ ...result, weaknesses: [
    { text: "May 2027 is a future date; July 2026 was the preceding milestone.", quote: null },
  ] }, "2026-12"), []);
  assert.deepEqual(falseFutureDateClaims({ ...result, weaknesses: [
    { text: "July 2026 is a future date.", quote: null },
  ] }, "2026-12"), ["July 2026"]);
  const eCommerceDate = { ...result, weaknesses: [
    { text: "The e-commerce microservices project features a future date that may confuse reviewers.", quote: "E-Commerce Microservices Project — May 2026" },
  ] };
  assert.equal(suppressUnsupportedFutureDateClaims(eCommerceDate, "2026-12").weaknesses.length, 0, "a past project date must not be presented as future");
  const verifiedFuture = { ...result, weaknesses: [
    { text: "The project is dated in the future and needs clarification.", quote: "Project timeline: May 2027" },
  ] };
  assert.equal(suppressUnsupportedFutureDateClaims(verifiedFuture, "2026-12").weaknesses.length, 1, "an explicitly cited future date remains reviewable");
}

checkDocuments().then(checkFieldsAndScoring).then(() => {
  console.log("Golden checks passed for hybrid OCR, column order, upload formats, contact/date checks, profile grounding, and match scoring.");
}).catch((error) => { console.error(error); process.exitCode = 1; });
