import { z } from "zod";

export const ALLOWED_MIME_TYPES = [
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "text/plain",
  "application/rtf",
  "application/vnd.oasis.opendocument.text",
  "image/png",
  "image/jpeg",
] as const;

export type AllowedMimeType = (typeof ALLOWED_MIME_TYPES)[number];

export const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024;

export const UploadSchema = z.object({
  mimeType: z.enum(ALLOWED_MIME_TYPES),
  sizeBytes: z
    .number()
    .int()
    .positive()
    .max(MAX_FILE_SIZE_BYTES, {
      message: `File size must be at most ${MAX_FILE_SIZE_BYTES} bytes`,
    }),
});

export type UploadInput = z.infer<typeof UploadSchema>;

const typesByExtension: Record<string, AllowedMimeType> = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  txt: "text/plain",
  rtf: "application/rtf",
  odt: "application/vnd.oasis.opendocument.text",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
};

export const UPLOAD_ACCEPT = Object.keys(typesByExtension).map((extension) => `.${extension}`).join(",");

export function inferUploadType(file: Pick<File, "name" | "type">): string {
  const extension = file.name.toLowerCase().split(".").at(-1) ?? "";
  if (file.type === "text/rtf") return "application/rtf";
  return !file.type || file.type === "application/octet-stream" ? (typesByExtension[extension] ?? file.type) : file.type;
}
