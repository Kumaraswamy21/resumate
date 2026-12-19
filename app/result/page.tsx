"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { AnalysisReport, DocumentChecks, ParseabilityScore } from "@/components/AnalysisReport";
import { ErrorBanner } from "@/components/ErrorBanner";
import { ResumeTextEditor } from "@/components/ResumeTextEditor";
import { currentDateYYYYMM } from "@/lib/ai/date-claims";
import { MAX_RESUME_CHARS } from "@/lib/analysis/limits";
import { AnalysisResultSchema, inspectResumeText, type AnalysisResult } from "@/lib/analysis/result";

type StoredSessionPayload = {
  extractedText: string;
  jobDescription?: string;
  extractionWarnings?: string[];
};

function readStoredSession(): StoredSessionPayload | null {
  try {
    const raw = sessionStorage.getItem("ats_result");
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return null;
    const stored = parsed as Partial<StoredSessionPayload>;
    if (typeof stored.extractedText !== "string") {
      return null;
    }
    const jobDescription =
      typeof stored.jobDescription === "string" &&
      stored.jobDescription.trim().length > 0
        ? stored.jobDescription.trim()
        : undefined;
    return {
      extractedText: stored.extractedText,
      jobDescription,
      extractionWarnings: Array.isArray(stored.extractionWarnings)
        ? stored.extractionWarnings.filter((warning) => typeof warning === "string")
        : undefined,
    };
  } catch {
    return null;
  }
}

export default function ResultPage() {
  const router = useRouter();
  const idempotencyKey = useRef<string | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [session, setSession] = useState<StoredSessionPayload | null>(null);
  const [result, setResult] = useState<AnalysisResult | null>(null);
  const [stage, setStage] = useState("Preparing analysis…");
  const [error, setError] = useState<string | null>(null);
  const [retryKey, setRetryKey] = useState(0);
  const extractedText = session?.extractedText;
  const jobDescription = session?.jobDescription;
  const correction = extractedText === undefined ? undefined
    : extractedText.length > MAX_RESUME_CHARS ? "This file produced more text than the analysis can read. Shorten it below or upload a shorter resume."
    : !extractedText.trim() ? "No readable text was found. Paste your resume text below or try another file."
    : undefined;
  const isAnalyzing = !correction && !error && !result;

  useEffect(() => {
    const stored = readStoredSession();
    if (!stored) {
      router.replace("/");
      return;
    }
    setSession(stored);
  }, [router]);

  useEffect(() => {
    if (extractedText === undefined || correction) return;

    const controller = new AbortController();
    const { signal } = controller;

    async function pollAnalysis() {
      try {
        let id = sessionStorage.getItem("analysis_job_id");
        if (!id) {
          setStage("Starting analysis…");
          idempotencyKey.current ??= globalThis.crypto?.randomUUID?.() ?? null;
          const created = await fetch("/api/jobs", {
            method: "POST",
            signal,
            headers: {
              "Content-Type": "application/json",
              ...(idempotencyKey.current ? { "Idempotency-Key": idempotencyKey.current } : {}),
            },
            body: JSON.stringify({ resumeText: extractedText, jobDescription, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone }),
          });
          const createdBody = await created.json() as { id?: string; error?: string };
          if (signal.aborted) return;
          if (!created.ok || !createdBody.id) throw new Error(createdBody.error ?? "Could not start analysis.");
          id = createdBody.id;
          sessionStorage.setItem("analysis_job_id", id);
        }
        while (!signal.aborted) {
          const response = await fetch(`/api/jobs/${encodeURIComponent(id)}`, { cache: "no-store", signal });
          const body = await response.json() as { status?: string; error?: string; result?: unknown };
          if (signal.aborted) return;
          if (!response.ok || body.status === "failed") throw new Error(body.error ?? "Analysis failed.");
          if (body.status === "completed") {
            const validated = AnalysisResultSchema.safeParse(body.result);
            if (!validated.success) throw new Error("Analysis service returned an invalid result.");
            setResult(validated.data);
            return;
          }
          setStage(body.status === "queued" ? "Waiting to start…" : "Scoring your resume…");
          await new Promise((resolve) => setTimeout(resolve, 1500));
        }
      } catch (err) {
        if (!signal.aborted) {
          setError(err instanceof Error ? err.message : "Network error while analyzing.");
        }
      }
    }

    void pollAnalysis();
    return () => controller.abort();
  }, [correction, extractedText, jobDescription, retryKey]);

  function prepareAnalysis() {
    sessionStorage.removeItem("analysis_job_id");
    idempotencyKey.current = null;
    setStage("Preparing analysis…");
    setError(null);
    setResult(null);
    headingRef.current?.focus();
  }

  function retryAnalysis() {
    prepareAnalysis();
    setRetryKey((value) => value + 1);
  }

  function analyzeUpdatedText(text: string) {
    const updatedSession = { ...session, extractedText: text };
    sessionStorage.setItem("ats_result", JSON.stringify(updatedSession));
    prepareAnalysis();
    setSession(updatedSession);
  }

  function handleBack() {
    sessionStorage.removeItem("ats_result");
    sessionStorage.removeItem("analysis_job_id");
  }

  const localReview = error && extractedText !== undefined
    ? inspectResumeText(extractedText, currentDateYYYYMM(Intl.DateTimeFormat().resolvedOptions().timeZone))
    : null;
  const textEditor = extractedText === undefined ? null : (
    <ResumeTextEditor text={extractedText} correction={correction} onAnalyze={analyzeUpdatedText} />
  );

  return (
    <div className="space-y-6 py-9 sm:py-12">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 ref={headingRef} tabIndex={-1} className="w-fit rounded-md text-[clamp(2rem,5vw,3.2rem)] font-semibold leading-none tracking-[-0.055em]">
            Your résumé review
          </h1>
          {result ? <p className="mt-3 text-sm text-muted">Scores are estimates based on the résumé text{jobDescription ? " and job description" : ""}.</p> : null}
        </div>
        <Link href="/" onClick={handleBack} className="button-secondary">
          <span aria-hidden="true" className="text-base leading-none text-action">↗</span>
          New review
        </Link>
      </div>

      {session?.extractionWarnings?.length ? (
        <section aria-labelledby="extraction-notes" className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-amber-950 sm:px-5">
          <h2 id="extraction-notes" className="text-sm font-semibold">Original file extraction notes</h2>
          <ul className="mt-1.5 list-disc space-y-1 pl-5 text-sm leading-relaxed">
            {session.extractionWarnings.map((warning) => <li key={warning}>{warning}</li>)}
          </ul>
        </section>
      ) : null}

      {isAnalyzing ? (
        <div className="surface flex min-h-52 flex-col items-center justify-center gap-3 px-6 py-10 text-center" role="status" aria-live="polite">
          <span className="grid h-12 w-12 place-items-center rounded-xl bg-mist text-action" aria-hidden="true">
            <span className="h-5 w-5 animate-spin rounded-full border-2 border-current border-t-transparent" />
          </span>
          <p className="text-sm font-semibold">{extractedText === undefined ? "Loading results…" : stage}</p>
        </div>
      ) : null}

      {correction ? textEditor : null}

      {error ? (
        <div className="surface space-y-4 p-5 sm:p-6">
          <ErrorBanner message={error} />
          <button type="button" onClick={retryAnalysis} className="button-primary">Retry analysis</button>
        </div>
      ) : null}

      {localReview ? (
        <div className="grid gap-5 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)] sm:items-start">
          <ParseabilityScore score={localReview.parseability} />
          <DocumentChecks checks={localReview.checks}>{textEditor}</DocumentChecks>
        </div>
      ) : null}

      {result ? <AnalysisReport result={result}>{textEditor}</AnalysisReport> : null}
    </div>
  );
}
