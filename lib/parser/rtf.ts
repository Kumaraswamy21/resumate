import type { Extraction } from "./extraction";

const ignoredGroups = new Set([
  "fonttbl", "colortbl", "stylesheet", "info", "pict", "object", "header", "footer",
  "listtable", "listoverridetable", "themedata", "datastore", "xmlnstbl", "generator", "field",
]);
const breaks = new Set(["par", "line", "row"]);
const decoder = new TextDecoder("windows-1252");

export function parseRtf(buffer: Buffer): Extraction {
  const source = buffer.toString("latin1").trim();
  if (!source.startsWith("{\\rtf")) throw new Error("This is not a valid RTF document.");
  const chunks: string[] = [];
  const stack: Array<{ skip: boolean; unicodeFallback: number }> = [];
  let state = { skip: false, unicodeFallback: 1 };
  let fallback = 0;
  let skippedImages = false;
  const emit = (value: string) => {
    if (fallback > 0) fallback--;
    else if (!state.skip) chunks.push(value);
  };
  for (const match of source.matchAll(/([{}])|\\(?:'([\da-fA-F]{2})|([A-Za-z]+)(-?\d+)? ?|([^\r\n]))|([^{}\\\r\n])/g)) {
    const [, brace, hex, word, parameter, symbol, literal] = match;
    if (brace === "{") {
      if (stack.length >= 200) throw new Error("The RTF document is nested too deeply.");
      stack.push({ ...state });
    } else if (brace === "}") {
      const parent = stack.pop();
      if (!parent) throw new Error("This RTF document contains unmatched groups.");
      state = parent;
      fallback = 0;
    } else if (hex) {
      emit(decoder.decode(Uint8Array.of(Number.parseInt(hex, 16))));
    } else if (word === "pict" || word === "object") {
      state.skip = true;
      skippedImages = true;
    } else if (word && ignoredGroups.has(word)) {
      state.skip = true;
    } else if (word === "bin") {
      // This text-only parser never interprets opaque embedded binary streams.
      throw new Error("This RTF contains embedded binary data. Export it as a PDF or DOCX.");
    } else if (word === "uc" && parameter !== undefined) {
      state.unicodeFallback = Math.min(16, Math.max(0, Number(parameter)));
    } else if (word === "u" && parameter !== undefined) {
      if (!state.skip) chunks.push(String.fromCharCode(Number(parameter) & 0xffff));
      fallback = state.unicodeFallback;
    } else if (word && breaks.has(word)) {
      if (!state.skip) chunks.push("\n");
    } else if (word === "tab" || word === "cell") {
      if (!state.skip) chunks.push("\t");
    } else if (symbol === "*") {
      state.skip = true;
    } else if (symbol === "{" || symbol === "}" || symbol === "\\") {
      emit(symbol);
    } else if (symbol === "~") {
      emit(" ");
    } else if (literal !== undefined) {
      emit(literal.charCodeAt(0) >= 128 ? decoder.decode(Uint8Array.of(literal.charCodeAt(0))) : literal);
    }
  }
  const text = chunks.join("").trim();
  if (stack.length || !text) throw new Error("Could not read selectable text from this RTF.");
  return { text, warnings: skippedImages ? ["Embedded RTF pictures and objects were skipped. Export to PDF to use OCR."] : [] };
}
