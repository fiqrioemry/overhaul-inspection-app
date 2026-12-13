import { HTTPException } from "hono/http-exception";

// File kinds accepted as documents (tank drawings and maps, reference documents): PDFs, scans or Word/Excel files.
export const ALLOWED_DOCUMENT_MIME_TYPES = new Set([
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "image/jpeg",
  "image/png",
  "image/webp",
]);

// Checks one uploaded file against the allowed types and a per-file size cap (bytes).
export function assertAllowedDocumentFile(file: File, maxSizeBytes: number) {
  if (!ALLOWED_DOCUMENT_MIME_TYPES.has(file.type)) {
    throw new HTTPException(400, {
      message: `File "${file.name}" has unsupported type ${file.type || "unknown"}. Allowed: pdf, doc, docx, xls, xlsx, jpeg, png, webp.`,
      cause: "INVALID_FILE_TYPE",
    });
  }
  if (file.size > maxSizeBytes) {
    throw new HTTPException(400, {
      message: `File "${file.name}" exceeds the ${Math.round(maxSizeBytes / (1024 * 1024))} MB size limit.`,
      cause: "FILE_TOO_LARGE",
    });
  }
}

// "roof-plate.pdf" -> ".pdf"; "" when the name has no usable extension.
export function extensionOf(name: string): string {
  return /\.[A-Za-z0-9]{1,8}$/.exec(name)?.[0] ?? "";
}

// A rename edits the name, not the file type: a name that does not already end in the file's
// extension (case-insensitive) gets it appended, so "roof-plate-drawing" stays a ".pdf".
export function withExtension(name: string, extension: string): string {
  if (!extension || name.toLowerCase().endsWith(extension.toLowerCase())) return name;
  return `${name}${extension}`;
}

export const MAX_DOCUMENT_NAME_LENGTH = 150;

// Trims a name to the display limit without cutting off its extension.
export function fitDocumentName(name: string): string {
  const trimmed = name.trim();
  if (trimmed.length <= MAX_DOCUMENT_NAME_LENGTH) return trimmed;
  const extension = extensionOf(trimmed);
  return trimmed.slice(0, MAX_DOCUMENT_NAME_LENGTH - extension.length) + extension;
}
