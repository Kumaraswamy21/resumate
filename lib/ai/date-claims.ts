import type { ATSResult } from "./prompt";

type DatedMonth = { label: string; value: number };

const MONTH_NUMBERS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6,
  jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
};

export function datedMonths(text: string): DatedMonth[] {
  const found: DatedMonth[] = [];
  const add = (label: string, year: number, month: number) => {
    found.push({ label, value: year * 12 + month });
  };

  for (const match of text.matchAll(/\b(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Sept?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\.?\s+((?:19|20)\d{2})\b/gi)) {
    const month = MONTH_NUMBERS[match[1]!.slice(0, 3).toLowerCase()];
    if (month) add(match[0], Number(match[2]), month);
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

export function falseFutureDateClaims(result: ATSResult, currentDate: string): string[] {
  const current = Number(currentDate.slice(0, 4)) * 12 + Number(currentDate.slice(5, 7));
  const statements = [
    ...result.criteria.map((criterion) => criterion.detail),
    ...result.strengths,
    ...result.weaknesses,
    ...result.suggestions.map((suggestion) => suggestion.action),
  ];
  const errors = new Set<string>();
  for (const statement of statements) {
    if (!/\bfuture\b/i.test(statement) || /\b(?:not|no|never)\s+(?:a\s+)?future\b/i.test(statement)) continue;
    const dates = datedMonths(statement);
    for (const date of dates) {
      if (date.value <= current) errors.add(date.label);
    }
    if (dates.length === 0) {
      for (const match of statement.matchAll(/\b((?:19|20)\d{2})\b/g)) {
        if (match[1] && Number(match[1]) <= Number(currentDate.slice(0, 4))) errors.add(match[1]);
      }
    }
  }
  return [...errors];
}
