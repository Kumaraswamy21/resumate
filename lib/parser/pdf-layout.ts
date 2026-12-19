import { getDocument, OPS, Util } from "pdfjs-dist/legacy/build/pdf.mjs";
import { CanvasFactory } from "pdf-parse/worker";

export type RasterRegion = { x: number; y: number; width: number; height: number };
type Run = { text: string; x: number; right: number; y: number };
export type PageLayout = {
  columnText?: string;
  raster: RasterRegion[];
};

function splitRows(runs: Run[]): Run[][] {
  const rows: Run[][] = [];
  for (const run of [...runs].sort((a, b) => a.y - b.y || a.x - b.x)) {
    const last = rows.at(-1);
    if (last && Math.abs(last[0]!.y - run.y) <= 3) last.push(run);
    else rows.push([run]);
  }
  return rows.map((row) => row.sort((a, b) => a.x - b.x));
}

function columnOrder(rows: Run[][], width: number): string | undefined {
  // Look for a shared gutter across several rows instead of splitting on one large gap.
  const candidates = new Set(rows.flatMap((row) => row.slice(1).flatMap((right, i) => {
    const left = row[i]!;
    return right.x - left.right >= 18 && right.x < width * .82 && right.x > width * .27
      ? [Math.round((left.right + right.x) / 12) * 6] : [];
  })));
  const support = (x: number) => rows.filter((row) =>
    row.some((run) => run.right <= x - 6) && row.some((run) => run.x >= x + 6)
    && !row.some((run) => run.x < x && run.right > x),
  ).length;
  let split: number | undefined;
  let supportedRows = 2;
  for (const x of candidates) {
    const count = support(x);
    if (count > supportedRows) {
      split = x;
      supportedRows = count;
    }
  }
  if (split === undefined) return;
  const left: string[] = [];
  const right: string[] = [];
  const output: string[] = [];
  const flush = () => {
    if (left.length) output.push(left.splice(0).join("\n"));
    if (right.length) output.push(right.splice(0).join("\n"));
  };
  for (const row of rows) {
    if (row.some((run) => run.x < split && run.right > split)) {
      flush();
      output.push(row.map((run) => run.text).join(" "));
      continue;
    }
    const leftText = row.filter((run) => run.x < split).map((run) => run.text).join(" ");
    const rightText = row.filter((run) => run.x >= split).map((run) => run.text).join(" ");
    if (leftText) left.push(leftText);
    if (rightText) right.push(rightText);
  }
  flush();
  return output.join("\n\n");
}

export async function inspectPdfLayout(buffer: Buffer): Promise<Map<number, PageLayout>> {
  const task = getDocument({ data: new Uint8Array(buffer), CanvasFactory, useSystemFonts: true, isEvalSupported: false });
  const pages = new Map<number, PageLayout>();
  try {
    const document = await task.promise;
    for (let n = 1; n <= document.numPages; n++) {
      const page = await document.getPage(n);
      const viewport = page.getViewport({ scale: 1 });
      const { width, height } = viewport;
      const { items } = await page.getTextContent();
      const runs = items.flatMap((item) => {
        if (!("str" in item) || !item.str.trim()) return [];
        const [x, y] = viewport.convertToViewportPoint(item.transform[4]!, item.transform[5]!);
        return [{ text: item.str.trim(), x: x!, right: x! + item.width, y: y! }];
      });
      const rows = splitRows(runs);
      const raster: RasterRegion[] = [];
      const { fnArray, argsArray } = await page.getOperatorList();
      const stack: number[][] = [];
      let matrix = [1, 0, 0, 1, 0, 0];
      for (const [i, op] of fnArray.entries()) {
        if (op === OPS.save) stack.push(matrix);
        if (op === OPS.restore) matrix = stack.pop() ?? [1, 0, 0, 1, 0, 0];
        if (op === OPS.transform && argsArray[i]) matrix = Util.transform(matrix, argsArray[i]);
        if (op !== OPS.paintImageXObject && op !== OPS.paintInlineImageXObject) continue;
        const corners = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([x, y]) =>
          viewport.convertToViewportPoint(matrix[0]! * x! + matrix[2]! * y! + matrix[4]!,
            matrix[1]! * x! + matrix[3]! * y! + matrix[5]!));
        const xs = corners.map((point) => point[0]!);
        const ys = corners.map((point) => point[1]!);
        const x = Math.max(0, Math.min(...xs));
        const y = Math.max(0, Math.min(...ys));
        const w = Math.min(width, Math.max(...xs)) - x;
        const h = Math.min(height, Math.max(...ys)) - y;
        if (w < width * .4 || h < 60 || w * h < width * height * .065) continue;
        const nativeInside = runs.filter((run) => run.y >= y && run.y <= y + h && run.right > x && run.x < x + w)
          .map((run) => run.text).join(" ");
        if ((nativeInside.match(/[\p{L}\p{N}]/gu) ?? []).length < 45) raster.push({ x, y, width: w, height: h });
      }
      pages.set(n, { raster, columnText: columnOrder(rows, width) });
      page.cleanup();
    }
    return pages;
  } finally {
    await task.destroy();
  }
}
