// src/components/common/FileTypeIcon.tsx
import { FileSpreadsheet, FileText, ImageIcon } from "lucide-react";

// Icon for a document by its mime type: image, spreadsheet, or (PDF, Word and anything else) text.
export default function FileTypeIcon({ mimeType }: { mimeType: string | null | undefined }) {
  const type = mimeType ?? "";
  if (type.startsWith("image/")) return <ImageIcon className="size-4 shrink-0 text-blue-500" aria-hidden />;
  if (type.includes("spreadsheet") || type.includes("excel")) return <FileSpreadsheet className="size-4 shrink-0 text-green-600" aria-hidden />;
  return <FileText className="size-4 shrink-0 text-red-500" aria-hidden />;
}
