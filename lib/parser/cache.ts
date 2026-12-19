import { createHash } from "node:crypto";
import type { AllowedMimeType } from "@/lib/validators/upload";
import type { Extraction } from "./extraction";
import { extractDocument } from "./index";

type CachedExtraction = { document: Extraction; expiresAt: number };
const store = globalThis as typeof globalThis & { resumateDocumentCache?: Map<string, CachedExtraction> };
const cache = store.resumateDocumentCache ?? (store.resumateDocumentCache = new Map());
const TTL_MS = 15 * 60 * 1000;

export async function extractCached(buffer: Buffer, mimeType: AllowedMimeType): Promise<Extraction> {
  const key = createHash("sha256").update(mimeType).update(buffer).digest("hex");
  const cached = cache.get(key);
  if (cached && cached.expiresAt > Date.now()) return cached.document;
  const document = await extractDocument(buffer, mimeType);
  for (const [hash, entry] of cache) if (entry.expiresAt <= Date.now()) cache.delete(hash);
  if (cache.size >= 50) cache.delete(cache.keys().next().value!);
  cache.set(key, { document, expiresAt: Date.now() + TTL_MS });
  return document;
}
