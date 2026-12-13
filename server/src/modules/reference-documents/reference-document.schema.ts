import { z } from "zod";

export const MAX_REFERENCE_DOCUMENT_NAME_LENGTH = 200;

const name = z.string().trim().min(1, "Name is required").max(MAX_REFERENCE_DOCUMENT_NAME_LENGTH);

// Both create and update arrive as multipart/form-data: a name and, on create, the file.
export const createReferenceDocumentRequest = z.object({ name });

export const updateReferenceDocumentRequest = z.object({ name: name.optional() });

export const listReferenceDocumentsQuery = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(1000).default(10),
  search: z.string().optional(),
  orderBy: z.enum(["name", "createdAt"]).default("createdAt"),
  sortBy: z.enum(["asc", "desc"]).default("desc"),
});

export type CreateReferenceDocumentRequest = z.infer<typeof createReferenceDocumentRequest>;
export type UpdateReferenceDocumentRequest = z.infer<typeof updateReferenceDocumentRequest>;
export type ListReferenceDocumentsQuery = z.infer<typeof listReferenceDocumentsQuery>;
