"use client";

import { useRouter } from "next/navigation";
import { useId, useState, useTransition, type FormEvent } from "react";
import { extractResumeAction } from "@/app/actions/extract-resume";
import { ErrorBanner } from "@/components/ErrorBanner";
import { UploadZone } from "@/components/UploadZone";
import { MAX_JOB_DESCRIPTION_CHARS } from "@/lib/analysis/limits";

const reportSections = [
  { mark: "≡", label: "Parseability", detail: "What the app can read from your document." },
  { mark: "✓", label: "Résumé quality", detail: "Where your experience comes through and what to improve." },
  { mark: "◎", label: "Job match", detail: "How your experience aligns with a job description." },
];

export default function HomePage() {
  const router = useRouter();
  const jobDescriptionId = useId();
  const [file, setFile] = useState<File | null>(null);
  const [jobDescription, setJobDescription] = useState("");
  const [isReading, setIsReading] = useState(false);
  const [isNavigating, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const isBusy = isReading || isNavigating;

  async function handleAnalyze(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!file || isBusy) return;

    setError(null);
    setIsReading(true);

    try {
      const formData = new FormData();
      formData.append("resume", file);
      const data = await extractResumeAction(formData);
      if (!data.success) {
        setError(data.error);
        return;
      }

      try {
        sessionStorage.setItem("ats_result", JSON.stringify({
          extractedText: data.extractedText,
          extractionWarnings: data.extractionWarnings,
          jobDescription: jobDescription.trim() || undefined,
        }));
        sessionStorage.removeItem("analysis_job_id");
      } catch {
        setError("Couldn’t save this resume in your browser. Try a shorter file or check your browser’s storage settings.");
        return;
      }

      startTransition(() => router.push("/result"));
    } catch {
      setError("Couldn’t read the resume. Check your connection and try again.");
    } finally {
      setIsReading(false);
    }
  }

  return (
    <div className="grid gap-y-8 py-10 sm:py-14 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.08fr)] lg:grid-rows-[auto_1fr] lg:gap-x-20 lg:gap-y-9 lg:py-20">
      <section className="lg:pt-6" aria-labelledby="home-title">
        <h1 id="home-title" className="max-w-[12ch] text-[clamp(2.6rem,6vw,4.2rem)] font-semibold leading-[1.02] tracking-[-0.065em]">
          Know where your <span className="text-action">résumé stands.</span>
        </h1>
        <p className="mt-5 max-w-[37ch] text-base leading-relaxed text-muted sm:text-lg">
          Get feedback grounded in your résumé, with specific changes to make before you apply.
        </p>
      </section>

      <section
        aria-labelledby="upload-title"
        className="surface self-start p-5 shadow-[0_14px_44px_-24px_rgba(59,39,96,0.28)] sm:p-8 lg:col-start-2 lg:row-span-2 lg:row-start-1"
      >
        <h2 id="upload-title" className="text-[1.5rem] font-semibold leading-tight tracking-tight">Upload your résumé</h2>

        <form onSubmit={handleAnalyze} className="mt-6 space-y-6" aria-busy={isBusy}>
          {error ? <ErrorBanner message={error} onDismiss={() => setError(null)} /> : null}

          <UploadZone
            file={file}
            onFileSelect={(selected) => {
              setFile(selected);
              setError(null);
            }}
            disabled={isBusy}
          />

          <div className="space-y-2">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
              <label htmlFor={jobDescriptionId} className="text-sm font-semibold">Job description</label>
              <span className="text-xs text-muted">Optional</span>
            </div>
            <textarea
              id={jobDescriptionId}
              aria-describedby={`${jobDescriptionId}-count`}
              value={jobDescription}
              onChange={(event) => setJobDescription(event.target.value)}
              maxLength={MAX_JOB_DESCRIPTION_CHARS}
              disabled={isBusy}
              rows={4}
              placeholder="Paste a job description to check how closely your résumé matches."
              className="text-field min-h-[7rem]"
            />
            <p id={`${jobDescriptionId}-count`} className="text-right text-xs tabular-nums text-muted">
              {jobDescription.length.toLocaleString()} / {MAX_JOB_DESCRIPTION_CHARS.toLocaleString()}
            </p>
          </div>

          <div>
            <button type="submit" disabled={!file || isBusy} className="button-primary min-h-12 w-full">
              {isBusy ? (
                <>
                  <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" aria-hidden="true" />
                  {isReading ? "Reading your resume…" : "Opening analysis…"}
                </>
              ) : (
                <>Analyze resume <span aria-hidden="true" className="ml-1 text-base leading-none">→</span></>
              )}
            </button>
            <p role="status" className="sr-only">
              {isReading ? "Reading your resume…" : isNavigating ? "Opening analysis…" : ""}
            </p>
          </div>
        </form>
      </section>

      <section aria-labelledby="report-title" className="lg:col-start-1 lg:row-start-2">
        <h2 id="report-title" className="border-b border-line pb-3 text-sm font-semibold">
          What you’ll see
        </h2>
        <ul className="divide-y divide-line">
          {reportSections.map(({ mark, label, detail }) => (
            <li key={label} className="flex items-center gap-3.5 py-3.5">
              <span aria-hidden="true" className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-mist text-lg font-medium leading-none text-action">
                {mark}
              </span>
              <div>
                <p className="text-sm font-semibold">{label}</p>
                <p className="mt-0.5 text-sm leading-snug text-muted">{detail}</p>
              </div>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
