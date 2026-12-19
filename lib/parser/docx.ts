import mammoth from "mammoth";
import { DOMParser } from "@xmldom/xmldom";
import JSZip from "jszip";
import { recognizeImageTexts } from "./ocr";
import type { Extraction } from "./extraction";

const MAX_IMAGES = 8;
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const RELATIONSHIPS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const WORD = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";

async function readPageFurniture(buffer: Buffer): Promise<string[]> {
  const zip = await JSZip.loadAsync(buffer);
  const document = await zip.file("word/document.xml")?.async("string");
  const relationships = await zip.file("word/_rels/document.xml.rels")?.async("string");
  if (!document || !relationships) return [];
  const xml = new DOMParser();
  const body = xml.parseFromString(document, "text/xml");
  const refs = new Set(["headerReference", "footerReference"].flatMap((tag) =>
    Array.from(body.getElementsByTagNameNS(WORD, tag)).map((node) => node.getAttributeNS(RELATIONSHIPS, "id")),
  ));
  const entries = Array.from(xml.parseFromString(relationships, "text/xml").getElementsByTagName("Relationship"));
  const output: string[] = [];
  for (const entry of entries) {
    if (!refs.has(entry.getAttribute("Id")) || entry.getAttribute("TargetMode") === "External") continue;
    const target = entry.getAttribute("Target") ?? "";
    const filename = /^(?:\/word\/)?((?:header|footer)[^/]*\.xml)$/i.exec(target)?.[1];
    if (!filename) continue;
    const source = await zip.file("word/" + filename)?.async("string");
    if (!source) continue;
    const part = xml.parseFromString(source, "text/xml");
    for (const paragraph of Array.from(part.getElementsByTagNameNS(WORD, "p"))) {
      const text = Array.from(paragraph.getElementsByTagNameNS(WORD, "t")).map((run) => run.textContent).join("").trim();
      if (text) output.push(text);
    }
  }
  return [...new Set(output)];
}

function withImageText(html: string, images: Array<string | undefined>): string {
  const document = new DOMParser().parseFromString(`<document>${html}</document>`, "text/html");
  function read(node: Node): string {
    if (node.nodeType === 3) return node.nodeValue ?? "";
    if (node.nodeType !== 1) return "";
    const element = node as Element;
    const tag = element.tagName.toLowerCase();
    if (tag === "img") {
      const index = /^resumate-image-(\d+)$/.exec(element.getAttribute("src") ?? "")?.[1];
      return index === undefined ? "" : "\n" + (images[Number(index)] ?? "") + "\n";
    }
    if (tag === "br") return "\n";
    const content = Array.from(element.childNodes).map(read).join("");
    return /^(?:p|div|li|h[1-6]|tr|table)$/.test(tag) ? content + "\n" : tag === "td" ? content + " | " : content;
  }
  return read(document.documentElement).trim();
}

export async function parseDocx(buffer: Buffer): Promise<Extraction> {
  const input = { buffer };
  const images: Array<Buffer | undefined> = [];
  let skipped = 0;
  const html = await mammoth.convertToHtml(input, {
    externalFileAccess: false,
    convertImage: mammoth.images.imgElement(async (image) => {
      if (images.length >= MAX_IMAGES || !/^image\/(?:png|jpe?g|tiff|bmp)$/i.test(image.contentType)) {
        skipped++;
        return { src: "" };
      }
      const i = images.length;
      images.push(undefined);
      try {
        const bytes = await image.readAsBuffer();
        if (bytes.length <= MAX_IMAGE_BYTES) images[i] = bytes;
        else skipped++;
      } catch {
        skipped++;
      }
      return { src: `resumate-image-${i}` };
    }),
  });
  let body = (await mammoth.extractRawText(input)).value.trim();
  const valid = images.flatMap((image, index) => image ? [{ image, index }] : []);
  const warnings: string[] = [];
  if (valid.length) {
    try {
      const scans = await recognizeImageTexts(valid.map(({ image }) => image));
      const inline: string[] = [];
      valid.forEach(({ index }, i) => {
        const scan = scans[i];
        if (!scan?.text) { skipped++; return; }
        inline[index] = scan.text;
        if (scan.uncertainTerms.length) warnings.push(`Verify uncertain OCR text in DOCX image ${index + 1}, including ${scan.uncertainTerms.join(", ")}.`);
      });
      if (inline.some(Boolean)) body = withImageText(html.value, inline) || body;
    } catch {
      skipped += valid.length;
    }
  }
  const furniture = await readPageFurniture(buffer).catch(() => []);
  const text = [...furniture.filter((line) => !body.includes(line)), body].filter(Boolean).join("\n\n").trim();
  if (skipped) warnings.push("Some DOCX images could not be read. Check the original or export it as a PDF.");
  if (text.length < 20) throw new Error("Could not recover enough text from this DOCX. Try a clearer copy or export it as a PDF.");
  return { text, warnings };
}
