import { createHash, randomUUID } from "node:crypto";
import { analyzeResume } from "./engine";
import { POLICY_VERSION } from "./guardrails";
import { getAnalysisPrompt } from "./prompts";
import type { AnalysisResult } from "./result";

type Job = {
  id: string;
  key?: string;
  status: "queued" | "running" | "completed" | "failed";
  result?: AnalysisResult;
  error?: string;
  expiresAt: number;
};

const TTL_MS = 15 * 60 * 1000;
const MAX_JOBS = 100;
const store = globalThis as typeof globalThis & { resumateJobs?: Map<string, Job> };
const jobs = store.resumateJobs ?? (store.resumateJobs = new Map());

function prune(): void {
  const now = Date.now();
  for (const [id, job] of jobs) if (job.expiresAt < now) jobs.delete(id);
}

export function getJob(id: string): Job | undefined {
  prune();
  return jobs.get(id);
}

export function startJob(resumeText: string, jobDescription?: string, timeZone?: string, idempotencyKey?: string): Job {
  prune();
  const prompt = getAnalysisPrompt();
  const key = idempotencyKey
    ? createHash("sha256").update(JSON.stringify([idempotencyKey, resumeText, jobDescription, timeZone, prompt.version, POLICY_VERSION])).digest("hex")
    : undefined;
  if (key) {
    const existing = [...jobs.values()].find((job) => job.key === key && job.status !== "failed");
    if (existing) return existing;
  }
  if (jobs.size >= MAX_JOBS) throw new Error("Analysis is busy. Please retry shortly.");

  const job: Job = { id: randomUUID(), key, status: "queued", expiresAt: Date.now() + TTL_MS };
  jobs.set(job.id, job);
  void Promise.resolve().then(async () => {
    job.status = "running";
    try {
      job.result = await analyzeResume(resumeText, jobDescription, timeZone, prompt);
      job.status = "completed";
    } catch (error) {
      job.error = error instanceof Error ? error.message : "Analysis failed.";
      job.status = "failed";
    }
  });
  return job;
}
