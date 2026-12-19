import { createCanvas, loadImage } from "@napi-rs/canvas";
import { PDFParse } from "pdf-parse";
import { CanvasFactory } from "pdf-parse/worker";
import { recognizeImageTexts, type RecognizedPage } from "./ocr";
import type { Extraction } from "./extraction";
import { inspectPdfLayout, type PageLayout, type RasterRegion } from "./pdf-layout";

const MIN_TEXT_LENGTH = 40;
/** A page this small is usually a header, page number, or failed extraction. */
const MIN_USABLE_PAGE_CHARS = 40;
const MIN_USABLE_PAGE_WORDS = 5;

function normalizeExtractedText(text: string): string {
  return text
    .replace(/\u0000/g, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function tableArrayToText(tables: Array<Array<Array<string>>>): string {
  const blocks: string[] = [];

  for (const table of tables) {
    const rows = table
      .map((row) =>
        row
          .map((cell) => cell.replace(/\s+/g, " ").trim())
          .filter(Boolean)
          .join(" | "),
      )
      .filter(Boolean);

    if (rows.length > 0) {
      blocks.push(rows.join("\n"));
    }
  }

  return blocks.join("\n\n");
}

function tableRows(table: Array<Array<string>>): string[] {
  return table
    .map((row) =>
      row
        .map((cell) => cell.replace(/\s+/g, " ").trim())
        .filter(Boolean)
        .join(" | "),
    )
    .filter(Boolean);
}

function normalizedTableRow(row: string): string {
  return row.replace(/\s+/g, " ").trim().toLowerCase();
}

/**
 * Page tables are authoritative for page placement. Merged tables are only
 * used for rows not already present on a page, and each such row is assigned
 * once to the page with the greatest native-text overlap.
 */
function addUnplacedMergedRows(
  pageTableText: Map<number, string>,
  pagePlainText: Map<number, string>,
  mergedTables: Array<Array<Array<string>>>,
): void {
  const existingRows = new Set(
    [...pageTableText.values()]
      .flatMap((text) => text.split("\n"))
      .map(normalizedTableRow),
  );

  for (const table of mergedTables) {
    for (const row of tableRows(table)) {
      const normalizedRow = normalizedTableRow(row);
      if (!normalizedRow || existingRows.has(normalizedRow)) continue;

      const rowWords = normalizedRow.split(/\W+/).filter((word) => word.length > 2);
      let bestPage: number | undefined;
      let bestScore = 0;
      for (const [pageNumber, text] of pagePlainText) {
        const words = new Set(normalizedTableRow(text).split(/\W+/));
        const score = rowWords.reduce((total, word) => total + (words.has(word) ? 1 : 0), 0);
        if (score > bestScore) {
          bestPage = pageNumber;
          bestScore = score;
        }
      }

      if (bestPage === undefined) {
        bestPage = pagePlainText.keys().next().value as number | undefined;
      }
      if (bestPage === undefined) continue;
      const current = pageTableText.get(bestPage) ?? "";
      pageTableText.set(bestPage, normalizeExtractedText(`${current}\n${row}`));
      existingRows.add(normalizedRow);
    }
  }
}

/** Retain native text and recover table rows absent from that extraction. */
function pickBestText(plain: string, tableText: string): string {
  if (!tableText) return plain;
  if (!plain) return tableText;
  const compact = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
  const source = compact(plain);
  const missingRows = tableText.split("\n").filter((line) => {
    const normalized = compact(line);
    return normalized.length >= 5 && !source.includes(normalized);
  });
  return normalizeExtractedText([plain, missingRows.join("\n")].filter(Boolean).join("\n\n"));
}

async function extractViaOcr(parser: PDFParse, targets: Map<number, RasterRegion[]>): Promise<Map<number, RecognizedPage[]>> {
  if (!targets.size) return new Map();
  const results = await parser.getScreenshot({ partial: [...targets.keys()], scale: 2, imageBuffer: true, imageDataUrl: false });
  const images: Array<{ page: number; bytes: Uint8Array }> = [];
  for (const page of results.pages) {
    if (!page.data?.length) continue;
    const regions = targets.get(page.pageNumber) ?? [];
    if (!regions.length) {
      images.push({ page: page.pageNumber, bytes: page.data });
      continue;
    }
    const image = await loadImage(Buffer.from(page.data));
    for (const region of regions.slice(0, 4)) {
      const w = Math.ceil(region.width * page.scale);
      const h = Math.ceil(region.height * page.scale);
      const canvas = createCanvas(w, h);
      canvas.getContext("2d").drawImage(image, region.x * page.scale, region.y * page.scale, w, h, 0, 0, w, h);
      images.push({ page: page.pageNumber, bytes: canvas.toBuffer("image/png") });
    }
  }
  const recognized = await recognizeImageTexts(images.map(({ bytes }) => bytes));
  const byPage = new Map<number, RecognizedPage[]>();
  for (const [index, image] of images.entries()) {
    const result = recognized[index];
    if (!result?.text) continue;
    const page = byPage.get(image.page) ?? [];
    page.push(result);
    byPage.set(image.page, page);
  }
  return byPage;
}

function isUsableNativeText(text: string): boolean {
  const chars = (text.match(/[\p{L}\p{N}]/gu) ?? []).length;
  const words = text.match(/[\p{L}\p{N}]+/gu) ?? [];
  return chars >= MIN_USABLE_PAGE_CHARS && (words.length >= MIN_USABLE_PAGE_WORDS || /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(text));
}

function addDistinctLines(native: string, ocr: string): string {
  const normalize = (line: string) => line.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
  const existing = new Set(native.split("\n").map(normalize));
  const additions = ocr.split("\n").filter((line) => {
    const key = normalize(line);
    if (!key || existing.has(key)) return false;
    existing.add(key);
    return true;
  });
  return normalizeExtractedText([native, additions.join("\n")].filter(Boolean).join("\n\n"));
}

export async function parsePdf(buffer: Buffer): Promise<Extraction> {
  // Copy bytes so the PDF.js worker transfer does not detach the original Buffer.
  const data = new Uint8Array(buffer);

  const parser = new PDFParse({
    data,
    CanvasFactory,
    useSystemFonts: true,
    isEvalSupported: false,
  });

  try {
    const warnings: string[] = [];
    const layout = await inspectPdfLayout(buffer).catch(() => {
      warnings.push("Page layout details could not be checked. Review the extracted text for reading order or missing scanned regions.");
      return new Map<number, PageLayout>();
    });
    const textResult = await parser.getText({
      parseHyperlinks: true,
      lineEnforce: true,
      cellSeparator: " | ",
      cellThreshold: 5,
      pageJoiner: "\n",
      itemJoiner: " ",
    });

    const pagePlainText = new Map<number, string>();
    for (const page of textResult.pages) {
      pagePlainText.set(page.num, normalizeExtractedText(page.text));
    }

    const pageTableText = new Map<number, string>();
    try {
      const tableResult = await parser.getTable();
      for (const page of tableResult.pages) {
        const text = tableArrayToText(page.tables);
        if (text) pageTableText.set(page.num, normalizeExtractedText(text));
      }
      addUnplacedMergedRows(pageTableText, pagePlainText, tableResult.mergedTables ?? []);
    } catch {
      // Table detection is best-effort for bordered grids.
    }

    const pageText = new Map<number, string>();
    const pages = Array.from({ length: textResult.total }, (_, index) => index + 1);
    for (const pageNumber of pages) {
      const plain = pagePlainText.get(pageNumber) ?? "";
      const tableText = pageTableText.get(pageNumber) ?? "";
      pageText.set(pageNumber, tableText ? pickBestText(plain, tableText) : layout.get(pageNumber)?.columnText ?? plain);
    }

    const targets = new Map<number, RasterRegion[]>();
    for (const pageNumber of pages) {
      const native = pageText.get(pageNumber) ?? "";
      const raster = layout.get(pageNumber)?.raster ?? [];
      if (!isUsableNativeText(native)) targets.set(pageNumber, []);
      else if (raster.length) targets.set(pageNumber, raster);
    }
    const selected = new Map([...targets].slice(0, 12));
    if (targets.size > selected.size) warnings.push("OCR processed the first 12 pages that needed it. Review later pages for missing scanned content.");
    let ocrByPage = new Map<number, RecognizedPage[]>();
    try {
      ocrByPage = await extractViaOcr(parser, selected);
    } catch {
      // Individual page warnings below describe missing OCR.
    }
    for (const [pageNumber, regions] of selected) {
      const native = pageText.get(pageNumber) ?? "";
      const scans = ocrByPage.get(pageNumber) ?? [];
      if (scans.length < (Math.min(regions.length, 4) || 1) || regions.length > 4) {
        warnings.push(`OCR could not recover every scanned area on page ${pageNumber}. Check the original for missing text.`);
      }
      if (!scans.length) continue;
      const ocr = scans.map((scan) => scan.text).join("\n\n");
      pageText.set(pageNumber, addDistinctLines(native, ocr));
      const terms = [...new Set(scans.flatMap((scan) => scan.uncertainTerms))].slice(0, 5);
      if (terms.length) warnings.push(`OCR was uncertain about some text on page ${pageNumber}, including ${terms.map((term) => `“${term}”`).join(", ")}. Compare it with the original PDF.`);
    }

    const text = pages
      .map((pageNumber) => pageText.get(pageNumber) ?? "")
      .join("\n\n");

    if (normalizeExtractedText(text).length < MIN_TEXT_LENGTH) {
      throw new Error(
        "Could not extract enough text from this PDF, even with OCR. Try a clearer scan or a text-based resume.",
      );
    }

    return { text: normalizeExtractedText(text), warnings };
  } finally {
    await parser.destroy();
  }
}
