import { useState, type ReactNode } from "react";
import type { AnalysisResult } from "@/lib/analysis/result";

type Finding = AnalysisResult["strengths"][number];

function scoreSummary(score: number) {
  if (score >= 75) return "Your résumé communicates your qualifications clearly.";
  if (score >= 50) return "Your résumé has useful evidence. The suggestions below show where to make it clearer.";
  return "Clearer structure and more specific evidence can help your résumé make a stronger case.";
}

function Evidence({ quote, label }: { quote?: string | null; label?: string }) {
  if (!quote) return null;

  return (
    <blockquote className="mt-2.5 break-words border-l-2 border-[#d5c8eb] pl-3 text-sm leading-relaxed text-muted">
      {label ? <span className="font-medium text-ink">{label} </span> : null}
      “{quote}”
    </blockquote>
  );
}

export function ParseabilityScore({ score }: { score: number }) {
  return (
    <MetricCard
      name="Parseability"
      score={score}
      detail="How clearly the app could read your résumé text."
    />
  );
}

function MetricCard({ name, score, detail }: { name: string; score: number; detail: string }) {
  return (
    <div className="surface flex min-w-0 flex-col justify-center gap-2 p-5 sm:p-6">
      <h3 className="text-sm font-semibold">{name}</h3>
      <p className="leading-none tabular-nums">
        <span className="text-[2rem] font-semibold tracking-tight">{score}</span>
        <span className="ml-1 text-sm text-muted">/ 100</span>
      </p>
      <div aria-hidden="true" className="h-1.5 overflow-hidden rounded-full bg-mist">
        <div className="h-full rounded-full bg-[#8063c2]" style={{ width: `${score}%` }} />
      </div>
      <p className="text-sm leading-snug text-muted">{detail}</p>
    </div>
  );
}

function ScoreOverview({ result }: { result: AnalysisResult }) {
  const { scores } = result;
  const hasAssessableRequirements = result.requirements?.some((item) => item.status !== "uncertain") ?? false;
  const jobMatchDetail = hasAssessableRequirements
    ? "Calculated from the assessed job requirements and résumé evidence."
    : "Estimated from overall relevance; a requirement-level score was unavailable.";

  return (
    <section aria-label="Score estimates" className="grid gap-3 lg:grid-cols-[1.5fr_1fr]">
      <div className="flex flex-wrap items-center gap-5 rounded-2xl bg-[#241a3b] p-5 text-white sm:gap-6 sm:p-7">
        <div
          role="img"
          aria-label={`Résumé quality ${scores.resumeQuality} out of 100`}
          className="grid h-[6.8rem] w-[6.8rem] shrink-0 place-items-center rounded-full sm:h-[7.5rem] sm:w-[7.5rem]"
          style={{ background: `conic-gradient(#c4adff ${scores.resumeQuality}%, #514363 0)` }}
        >
          <div className="flex h-[calc(100%-12px)] w-[calc(100%-12px)] flex-col items-center justify-center rounded-full bg-[#241a3b] tabular-nums" aria-hidden="true">
            <span className="text-[2.4rem] font-semibold leading-none tracking-[-0.055em]">{scores.resumeQuality}</span>
            <span className="mt-0.5 text-xs text-[#ddd0f6]">/ 100</span>
          </div>
        </div>
        <div className="min-w-[10rem] flex-1 space-y-2">
          <h2 className="text-lg font-semibold tracking-tight">Résumé quality</h2>
          <p className="max-w-[34ch] text-sm leading-relaxed text-[#eee6fa]">{scoreSummary(scores.resumeQuality)}</p>
        </div>
      </div>
      <div className={`grid gap-3 ${scores.jobMatch === null ? "" : "sm:grid-cols-2"}`}>
        <ParseabilityScore score={scores.parseability} />
        {scores.jobMatch === null ? null : (
          <MetricCard name="Job match" score={scores.jobMatch} detail={jobMatchDetail} />
        )}
      </div>
    </section>
  );
}

const checkLabels = {
  found: { text: "Found", appearance: "bg-emerald-50 text-emerald-800" },
  missing: { text: "Missing", appearance: "bg-rose-50 text-rose-800" },
  review: { text: "Review", appearance: "bg-amber-50 text-amber-900" },
};

export function DocumentChecks({
  checks,
  children,
}: {
  checks: AnalysisResult["checks"];
  children: ReactNode;
}) {
  return (
    <section aria-labelledby="document-checks" className="surface min-w-0 p-5 sm:p-6">
      <h2 id="document-checks" className="text-lg font-semibold tracking-tight">Document checks</h2>
      <ul className="mt-2 divide-y divide-line">
        {checks.map((check) => {
          const status = checkLabels[check.status];
          return (
            <li key={check.label} className="py-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-semibold">{check.label}</p>
                <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${status.appearance}`}>{status.text}</span>
              </div>
              <p className="mt-1 text-sm leading-relaxed text-muted">{check.detail}</p>
              <Evidence quote={check.quote} />
            </li>
          );
        })}
      </ul>
      {children}
    </section>
  );
}

const priorities = {
  high: { label: "High priority", rank: 0, appearance: "bg-[#eee5fb] text-[#513182]" },
  medium: { label: "Medium priority", rank: 1, appearance: "bg-amber-50 text-amber-900" },
  low: { label: "Low priority", rank: 2, appearance: "bg-canvas text-muted" },
};

function Suggestions({ suggestions }: { suggestions: AnalysisResult["suggestions"] }) {
  const items = [...suggestions].sort((a, b) => priorities[a.priority].rank - priorities[b.priority].rank);

  return (
    <section aria-labelledby="next-steps" className="surface min-w-0 p-5 sm:p-6">
      <h2 id="next-steps" className="text-lg font-semibold tracking-tight">What to improve first</h2>
      {items.length === 0 ? (
        <p className="mt-3 text-sm leading-relaxed text-muted">No changes were suggested for this analysis.</p>
      ) : (
        <ul className="mt-4 divide-y divide-line border-t border-line">
          {items.map((item, index) => {
            const priority = priorities[item.priority];
            const [issue, ...revisionParts] = item.action.split(/\n\s*\n/);
            const revision = revisionParts.join("\n\n").trim();
            return (
              <li key={`${item.area}-${index}`} className="space-y-3.5 py-5 first:pt-4 last:pb-0">
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-mist text-sm font-semibold text-action" aria-hidden="true">{index + 1}</span>
                  <h3 className="min-w-0 flex-1 break-words text-sm font-semibold">{item.area}</h3>
                  <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${priority.appearance}`}>{priority.label}</span>
                </div>
                {issue ? (
                  <div className="pl-10">
                    <p className="text-xs font-semibold uppercase tracking-wide text-muted">Why it matters</p>
                    <p className="mt-1 whitespace-pre-line break-words text-sm leading-relaxed">{issue}</p>
                  </div>
                ) : null}
                {revision ? (
                  <div className="ml-10 rounded-xl border border-[#e8dff4] bg-[#faf8fd] p-3.5 sm:p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs font-semibold uppercase tracking-wide text-muted">Suggested edit</p>
                      <CopyRevisionButton text={revision} />
                    </div>
                    <p className="mt-2 whitespace-pre-line break-words text-sm leading-relaxed text-ink">{revision}</p>
                  </div>
                ) : null}
                <Evidence quote={item.quote} />
                <Evidence quote={item.supportingQuote} />
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function CopyRevisionButton({ text }: { text: string }) {
  const [state, setState] = useState<"ready" | "copied" | "failed">("ready");

  async function copyRevision() {
    try {
      await navigator.clipboard.writeText(text);
      setState("copied");
    } catch {
      setState("failed");
    }
  }

  return (
    <button type="button" onClick={copyRevision} className="button-secondary min-h-9 px-3 py-1.5 text-xs">
      {state === "copied" ? "Copied" : state === "failed" ? "Copy unavailable" : "Copy edit"}
    </button>
  );
}

function CriteriaBreakdown({ criteria }: { criteria: AnalysisResult["criteria"] }) {
  const sorted = [...criteria].sort((a, b) => a.score - b.score);

  return (
    <section aria-labelledby="criteria-heading" className="surface min-w-0 p-5 sm:p-6">
      <h2 id="criteria-heading" className="text-lg font-semibold tracking-tight">Criteria breakdown</h2>
      <p className="mt-1 text-sm text-muted">These criteria assess your content. Your résumé can use its own section names and structure.</p>
      <ul className="mt-3 divide-y divide-line">
        {sorted.map((row) => (
          <li key={row.name}>
            <details>
              <summary className="flex cursor-pointer list-none items-center gap-3 rounded-md py-3.5 text-sm">
                <span className="min-w-0 flex-1 font-medium">{row.name}</span>
                <span aria-label={`${row.score} out of 100`} className="shrink-0 font-semibold tabular-nums">
                  {row.score}<span className="ml-0.5 text-xs font-normal text-muted">/100</span>
                </span>
                <span aria-hidden="true" className="disclosure-indicator" />
              </summary>
              <div className="space-y-2 pb-4 pr-3">
                <p className="text-xs font-medium text-muted">Scoring weight {Math.round(row.weight * 100)}%</p>
                <p className="text-sm leading-relaxed text-muted">{row.detail}</p>
                <Evidence quote={row.quote} />
                <Evidence quote={row.requirementQuote} label="Job requirement" />
              </div>
            </details>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Findings({ items, title, empty }: { items: Finding[]; title: string; empty: string }) {
  return (
    <section className="surface min-w-0 p-5 sm:p-6">
      <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
      {items.length === 0 ? <p className="mt-2 text-sm leading-relaxed text-muted">{empty}</p> : (
        <ul className="mt-2 divide-y divide-line">
          {items.map((item, index) => (
            <li key={`${item.text}-${index}`} className="py-3 last:pb-0">
              <p className="break-words text-sm leading-relaxed">{item.text}</p>
              <Evidence quote={item.quote === item.text ? null : item.quote} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function ParsedEvidence({ result }: { result: AnalysisResult }) {
  const profile = result.profile;
  const statuses = { demonstrated: "Demonstrated", listed: "Listed", missing: "No evidence found", uncertain: "Needs review" };
  return (
    <>
      {result.requirements?.length ? (
        <section className="surface p-5 sm:p-6" aria-labelledby="requirements-title">
          <h2 id="requirements-title" className="text-lg font-semibold tracking-tight">Job requirements</h2>
          <p className="mt-1 text-sm text-muted">Required qualifications carry twice the weight of preferred ones. Listed skills receive partial credit.</p>
          <ul className="mt-2 divide-y divide-line">
            {result.requirements.map((item) => (
              <li key={item.requirement} className="py-3.5 text-sm">
                <p className="break-words font-semibold">{item.requirement}</p>
                <p className="mt-1 capitalize text-muted">{item.priority} · {statuses[item.status]}</p>
                {item.evidence.map((quote) => <Evidence key={quote} quote={quote} />)}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {profile ? (
        <details className="surface p-5 sm:p-6">
          <summary className="cursor-pointer text-lg font-semibold tracking-tight">Review extracted profile</summary>
          <div className="mt-3 space-y-4 text-sm">
            <p className="text-muted">Verify that dates, employers, and qualifications are attached to the right entries.</p>
            {profile.contact ? (
              <div className="space-y-1 break-words">
                {profile.contact.name ? <p className="font-semibold">{profile.contact.name}</p> : null}
                {profile.contact.email ? <p>{profile.contact.email}</p> : null}
                {profile.contact.phone ? <p>{profile.contact.phone}</p> : null}
                {profile.contact.links.map((url) => <p key={url}>{url}</p>)}
              </div>
            ) : null}
            {profile.roles.length ? (
              <ul className="divide-y divide-line">
                {profile.roles.map((role, index) => (
                  <li key={`${role.title}-${index}`} className="py-3">
                    <p className="break-words font-semibold">{[role.title, role.employer].filter(Boolean).join(" · ")}</p>
                    {role.dates ? <p className="text-muted">{role.dates}</p> : null}
                    {role.evidence.map((quote) => <Evidence key={quote} quote={quote} />)}
                  </li>
                ))}
              </ul>
            ) : null}
            {([["Education", profile.education], ["Certifications", profile.certifications], ["Skills", profile.skills]] as const).map(([name, values]) =>
              values.length ? <p key={name}><span className="font-semibold">{name}</span> · {values.map((item) => item.text).join(", ")}</p> : null,
            )}
          </div>
        </details>
      ) : null}
    </>
  );
}

export function AnalysisReport({ result, children }: { result: AnalysisResult; children: ReactNode }) {
  return (
    <div className="space-y-5">
      <ScoreOverview result={result} />
      <ParsedEvidence result={result} />
      <div className="grid gap-5 lg:grid-cols-[1.5fr_1fr] lg:items-start">
        <div className="contents lg:block lg:space-y-5">
          <Suggestions suggestions={result.suggestions} />
          <CriteriaBreakdown criteria={result.criteria} />
        </div>
        <div className="contents lg:block lg:space-y-5">
          <DocumentChecks checks={result.checks}>{children}</DocumentChecks>
          <div className="space-y-5">
            <Findings title="Strengths" items={result.strengths} empty="No specific strengths were highlighted in this analysis." />
            <Findings title="Areas to improve" items={result.weaknesses} empty="No additional areas for improvement were flagged." />
          </div>
        </div>
      </div>
    </div>
  );
}
