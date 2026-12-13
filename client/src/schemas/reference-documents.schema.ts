// src/schemas/reference-documents.schema.ts
import { z } from "zod";

// A reference document is a name and one file. The file is required when adding (checked on
// submit) and optional when editing, where it replaces the current one.
export const referenceDocumentFormSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(200, "Name is too long (max 200 characters)"),
  file: z.instanceof(File).optional(),
});

export type ReferenceDocumentFormValues = z.infer<typeof referenceDocumentFormSchema>;
