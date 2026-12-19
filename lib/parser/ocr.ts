import path from "node:path";
import { createWorker } from "tesseract.js";

function resolveTesseractPaths() {
  const root = process.cwd();

  return {
    // Next.js otherwise resolves the worker under `.next/worker-script/...` and crashes.
    workerPath: path.join(
      root,
      "node_modules/tesseract.js/src/worker-script/node/index.js",
    ),
    corePath: path.join(root, "node_modules/tesseract.js-core"),
    langPath: process.env.RESUMATE_OCR_LANG_PATH ? path.resolve(process.env.RESUMATE_OCR_LANG_PATH) : path.join(
      root,
      "node_modules/@tesseract.js-data/eng/4.0.0",
    ),
  };
}

export type RecognizedPage = { text: string; uncertainTerms: string[] };

const LOW_CONFIDENCE = 80;
const MAX_TERMS_PER_PAGE = 5;

/**
 * OCR each image independently while sharing one offline Tesseract worker.
 * Failed pages are represented by null so callers can keep native text.
 */
export async function recognizeImageTexts(
  images: Array<Buffer | Uint8Array>,
): Promise<Array<RecognizedPage | null>> {
  if (images.length === 0) return [];

  const { workerPath, corePath, langPath } = resolveTesseractPaths();

  const languages = process.env.RESUMATE_OCR_LANGUAGES?.split("+").map((lang) => lang.trim()).filter(Boolean) ?? ["eng"];
  if (!languages.length || languages.length > 4 || languages.some((lang) => !/^[a-z]{3}(?:_[a-z]{2,8})?$/.test(lang))) {
    throw new Error("Configure one to four valid local OCR language codes.");
  }
  const worker = await createWorker(languages, 1, {
    workerPath,
    corePath,
    langPath,
    gzip: true,
    cachePath: path.join(process.cwd(), ".tess-cache"),
    // Avoid noisy worker logs in the Next.js server console.
    logger: () => undefined,
  });

  try {
    const parts: Array<RecognizedPage | null> = [];

    for (const image of images) {
      try {
        const input = Buffer.isBuffer(image) ? image : Buffer.from(image);
        const { data } = await worker.recognize(input, {}, { text: true, blocks: true });
        const uncertain = (data.blocks ?? [])
          .flatMap((block) => block.paragraphs)
          .flatMap((paragraph) => paragraph.lines)
          .flatMap((line) => line.words)
          .filter((word) => word.confidence < LOW_CONFIDENCE && /[\p{L}\p{N}]{2}/u.test(word.text))
          .sort((a, b) => a.confidence - b.confidence);
        const uncertainTerms = [...new Set(uncertain.map((word) => word.text.trim()))].slice(0, MAX_TERMS_PER_PAGE);
        parts.push({ text: data.text.replace(/\u0000/g, "").trim(), uncertainTerms });
      } catch {
        parts.push(null);
      }
    }

    return parts;
  } finally {
    await worker.terminate();
  }
}
