import type { AllowedMimeType } from "@/lib/validators/upload";
import { parseDocx } from "./docx";
import type { Extraction } from "./extraction";
import { recognizeImageTexts } from "./ocr";
import { parseRtf } from "./rtf";
import { parseOdt } from "./odt";
import { parsePdf } from "./pdf";

export async function extractDocument(buffer: Buffer, mimeType: AllowedMimeType): Promise<Extraction> {
  if (mimeType === "application/pdf") return parsePdf(buffer);
  if (mimeType === "application/vnd.openxmlformats-officedocument.wordprocessingml.document") return parseDocx(buffer);
  if (mimeType === "application/vnd.oasis.opendocument.text") return parseOdt(buffer);
  if (mimeType === "application/rtf") return parseRtf(buffer);
  if (mimeType === "text/plain") {
    let text: string;
    try {
      const utf16 = buffer[0] === 255 && buffer[1] === 254 ? "utf-16le"
        : buffer[0] === 254 && buffer[1] === 255 ? "utf-16be" : "utf-8";
      text = new TextDecoder(utf16, { fatal: true }).decode(buffer).trim();
    } catch {
      throw new Error("Save the text file as UTF-8 and upload it again.");
    }
    if (!text || text.includes("\u0000")) throw new Error("This file did not contain readable plain text.");
    return { text, warnings: [] };
  }
  const valid = mimeType === "image/png"
    ? buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
    : buffer[0] === 255 && buffer[1] === 216 && buffer[2] === 255;
  if (!valid) throw new Error("The image content does not match its file type.");
  const [page] = await recognizeImageTexts([buffer]);
  if (!page?.text) throw new Error("Could not read text from this image. Try a sharper scan.");
  return { text: page.text, warnings: page.uncertainTerms.length
    ? [`Compare uncertain OCR text with the image, including ${page.uncertainTerms.join(", ")}.`] : [] };

}

export async function extractText(buffer: Buffer, mimeType: AllowedMimeType): Promise<string> {
  return (await extractDocument(buffer, mimeType)).text;
}
