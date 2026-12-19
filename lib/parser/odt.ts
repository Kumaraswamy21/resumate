import { DOMParser } from "@xmldom/xmldom";
import JSZip from "jszip";
import type { Extraction } from "./extraction";

const OFFICE = "urn:oasis:names:tc:opendocument:xmlns:office:1.0";
const TEXT = "urn:oasis:names:tc:opendocument:xmlns:text:1.0";
const DRAWING = "urn:oasis:names:tc:opendocument:xmlns:drawing:1.0";

export async function parseOdt(buffer: Buffer): Promise<Extraction> {
  const zip = await JSZip.loadAsync(buffer);
  const mime = await zip.file("mimetype")?.async("string");
  if (mime !== "application/vnd.oasis.opendocument.text") throw new Error("The file is not a valid OpenDocument text file.");
  const xml = await zip.file("content.xml")?.async("string");
  if (!xml) throw new Error("The OpenDocument file has no readable content.");
  const doc = new DOMParser().parseFromString(xml, "text/xml");
  const body = doc.getElementsByTagNameNS(OFFICE, "text").item(0);
  function read(node: Node): string {
    if (node.nodeType === 3) return node.nodeValue ?? "";
    if (node.nodeType !== 1) return "";
    const element = node as Element;
    const content = Array.from(element.childNodes).map(read).join("");
    return element.namespaceURI === TEXT && /^(p|h)$/.test(element.localName) ? content + "\n" : content;
  }
  const text = body ? read(body).trim() : "";
  if (!text) throw new Error("Could not extract selectable text from this OpenDocument file. Export it as a PDF to use OCR.");
  return { text, warnings: doc.getElementsByTagNameNS(DRAWING, "image").length
    ? ["Images in this OpenDocument file were skipped. Export it as a PDF to read scanned content."] : [] };
}
