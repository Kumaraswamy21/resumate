import type { ATSResult } from "@/lib/analysis/contract";

type DatedMonth = { label: string; value: number };

const MONTH_NUMBERS = new Map<string, number>();
const cleanMonth = (value: string) => value.toLowerCase().normalize("NFC").replace(/\.$/, "");
for (const locale of ["en", "fr", "es", "de", "it", "pt"]) {
  for (const width of ["short", "long"] as const) {
    const format = new Intl.DateTimeFormat(locale, { month: width, timeZone: "UTC" });
    for (let month = 1; month <= 12; month++) {
      MONTH_NUMBERS.set(cleanMonth(format.format(Date.UTC(2020, month - 1, 1))), month);
    }
  }
}
MONTH_NUMBERS.set("sept", 9);

export function currentDateYYYYMM(timeZone?: string): string {
  const now = new Date();
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: timeZone || "UTC",
      year: "numeric",
      month: "2-digit",
    }).formatToParts(now);
    const year = parts.find((part) => part.type === "year")?.value;
    const month = parts.find((part) => part.type === "month")?.value;
    if (year && month) return `${year}-${month}`;
  } catch {
    // Fall back to UTC if the timezone is invalid.
  }
  return now.toISOString().slice(0, 7);
}

export function datedMonths(text: string): DatedMonth[] {
  const found: DatedMonth[] = [];
  const add = (label: string, year: number, month: number) => {
    found.push({ label, value: year * 12 + month });
  };

  for (const match of text.matchAll(/(?<!\p{L})(\p{L}+)\.?\s+(?:de\s+)?((?:19|20)\d{2})\b/giu)) {
    const month = MONTH_NUMBERS.get(cleanMonth(match[1]!));
    if (month) add(match[0], Number(match[2]), month);
  }
  for (const match of text.matchAll(/(?<!\d)((?:19|20)\d{2})\s*年\s*(0?[1-9]|1[0-2])\s*月/g)) {
    add(match[0], Number(match[1]), Number(match[2]));
  }
  for (const match of text.matchAll(/\b((?:19|20)\d{2})[-/](0?[1-9]|1[0-2])\b/g)) {
    add(match[0], Number(match[1]), Number(match[2]));
  }
  for (const match of text.matchAll(/\b(0?[1-9]|1[0-2])[/.-]((?:19|20)\d{2})\b/g)) {
    add(match[0], Number(match[2]), Number(match[1]));
  }
  return found;
}

export function dateEvidence(text: string, currentDate: string): string {
  const current = Number(currentDate.slice(0, 4)) * 12 + Number(currentDate.slice(5, 7));
  const unique = new Map<string, string>();
  for (const date of datedMonths(text)) {
    unique.set(date.label, `${date.label} is ${date.value > current ? "after" : "no later than"} ${currentDate}`);
  }
  return [...unique.values()].slice(0, 30).join("; ");
}

function claimsFutureDate(text: string): boolean {
  return /\bfuture\b/i.test(text) && !/\b(?:not|no|never)\s+(?:a\s+)?future\b/i.test(text);
}

function containsExplicitFutureDate(text: string | null | undefined, current: number): boolean {
  return datedMonths(text ?? "").some((date) => date.value > current);
}

export function suppressUnsupportedFutureDateClaims<T extends ATSResult>(result: T, currentDate: string): T {
  const current = Number(currentDate.slice(0, 4)) * 12 + Number(currentDate.slice(5, 7));
  const criteria = result.criteria.map((criterion) =>
    claimsFutureDate(criterion.detail) && !containsExplicitFutureDate(criterion.quote, current)
      ? { ...criterion, score: 50, detail: "No explicit future date could be verified in the cited résumé text.", quote: null }
      : criterion,
  );
  const strengths = result.strengths.filter((finding) =>
    !claimsFutureDate(finding.text) || containsExplicitFutureDate(finding.quote, current),
  );
  const weaknesses = result.weaknesses.filter((finding) =>
    !claimsFutureDate(finding.text) || containsExplicitFutureDate(finding.quote, current),
  );
  const suggestions = result.suggestions.filter((finding) =>
    !claimsFutureDate(finding.action) || containsExplicitFutureDate(finding.quote, current) || containsExplicitFutureDate(finding.supportingQuote, current),
  );
  return { ...result, criteria, strengths, weaknesses, suggestions };
}

export function falseFutureDateClaims(result: ATSResult, currentDate: string): string[] {
  const current = Number(currentDate.slice(0, 4)) * 12 + Number(currentDate.slice(5, 7));
  const statements = [
    ...result.criteria.map((criterion) => criterion.detail),
    ...result.strengths.map((finding) => finding.text),
    ...result.weaknesses.map((finding) => finding.text),
    ...result.suggestions.map((suggestion) => suggestion.action),
  ];
  const errors = new Set<string>();
  for (const statement of statements) {
    // Keep chronology predicates attached to their own clause.
    for (const clause of statement.split(/;|[.!?]\s+|,\s+(?:but|while|and)\s+|\n|\b(?:whereas|while|but)\b/i)) {
      if (!/\bfuture\b/i.test(clause) || /\b(?:not|no|never)\s+(?:a\s+)?future\b/i.test(clause)) continue;
      const dates = datedMonths(clause);
      if (dates.length) {
        const future = clause.search(/\bfuture\b/i);
        const nearest = [...dates].sort((a, b) =>
          Math.abs(clause.indexOf(a.label) - future) - Math.abs(clause.indexOf(b.label) - future),
        )[0]!;
        if (nearest.value <= current) errors.add(nearest.label);
      } else {
        for (const match of clause.matchAll(/\b((?:19|20)\d{2})\b/g)) {
          if (match[1] && Number(match[1]) <= Number(currentDate.slice(0, 4))) errors.add(match[1]);
        }
      }
    }
  }
  return [...errors];
}
