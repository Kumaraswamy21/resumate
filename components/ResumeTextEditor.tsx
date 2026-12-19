"use client";

import { useId, useState, type FormEvent } from "react";
import { ErrorBanner } from "@/components/ErrorBanner";
import { MAX_RESUME_CHARS } from "@/lib/analysis/limits";

type ResumeTextEditorProps = {
  text: string;
  correction?: string;
  onAnalyze: (text: string) => void;
};

export function ResumeTextEditor({ text, correction, onAnalyze }: ResumeTextEditorProps) {
  const inputId = useId();
  const [draft, setDraft] = useState(text);
  const [error, setError] = useState<string>();
  const tooLong = draft.length > MAX_RESUME_CHARS;
  const canAnalyze = draft !== text && !tooLong && Boolean(draft.trim());

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canAnalyze) return;

    try {
      onAnalyze(draft);
    } catch {
      setError("Couldn’t save your changes in this tab. Check your browser’s storage settings and try again.");
    }
  }

  const editor = (
    <form onSubmit={submit} className="space-y-3">
      {error ? <ErrorBanner message={error} onDismiss={() => setError(undefined)} /> : null}
      <div className="space-y-1.5">
        <label htmlFor={inputId} className="block text-sm font-semibold">
          Resume text used for analysis
        </label>
        <textarea
          id={inputId}
          aria-describedby={`${inputId}-limit`}
          aria-invalid={tooLong || undefined}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          rows={9}
          spellCheck={false}
          className="text-field"
        />
        <p id={`${inputId}-limit`} className={`text-xs tabular-nums ${tooLong ? "text-danger" : "text-muted"}`}>
          {draft.length.toLocaleString()} / {MAX_RESUME_CHARS.toLocaleString()} characters
        </p>
      </div>
      <button
        type="submit"
        disabled={!canAnalyze}
        className="button-primary"
      >
        {correction ? "Analyze resume" : "Analyze updated text"}
      </button>
    </form>
  );

  if (correction) {
    return (
      <section className="surface space-y-4 p-5 sm:p-6">
        <div className="space-y-1">
          <h2 className="text-lg font-semibold tracking-tight">Adjust resume text</h2>
          <p className="text-sm text-muted">{correction}</p>
        </div>
        {editor}
      </section>
    );
  }

  return (
    <details className="mt-2 rounded-lg border border-line bg-canvas">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-lg px-3.5 py-3 text-sm font-semibold text-action">
        View or edit extracted text
        <span aria-hidden="true" className="disclosure-indicator" />
      </summary>
      <div className="space-y-4 border-t border-line px-3.5 py-4">
        <p className="text-sm text-muted">You can fix any missing or garbled text and run the analysis again.</p>
        {editor}
      </div>
    </details>
  );
}
