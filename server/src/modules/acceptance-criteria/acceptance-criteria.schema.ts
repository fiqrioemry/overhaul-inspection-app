import { z } from "zod";

export const MAX_PHOTOS_PER_REFERENCE = 10;

// Optional text: "" and null both clear the value, undefined leaves it alone.
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((v) => (v === undefined ? undefined : v === null || v === "" ? null : v));

const code = z.string().trim().min(1).max(50);
const name = z.string().trim().min(2).max(300);
const scope = z.string().trim().min(1).max(300);

export const createAcceptanceCriteriaRequest = z.object({
  processTemplateId: z.string().min(1),
  code,
  name,
  scope,
});

export const updateAcceptanceCriteriaRequest = z.object({
  processTemplateId: z.string().min(1).optional(),
  code: code.optional(),
  name: name.optional(),
  scope: scope.optional(),
});

export const listAcceptanceCriteriaQuery = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(10),
  search: z.string().optional(),
  processTemplateId: z.string().optional(),
  orderBy: z.enum(["code", "name", "scope", "createdAt"]).default("code"),
  sortBy: z.enum(["asc", "desc"]).default("asc"),
});

export const createAcceptanceReferenceRequest = z.object({
  name: z.string().trim().min(1).max(200),
  referenceNo: z.string().trim().min(1).max(300),
  condition: optionalText(300),
  requirement: z.string().trim().min(1).max(1000),
  remarks: optionalText(1000),
  referenceDocumentId: z.string().min(1).nullish(),
});

export const updateAcceptanceReferenceRequest = z.object({
  name: z.string().trim().min(1).max(200).optional(),
  referenceNo: z.string().trim().min(1).max(300).optional(),
  condition: optionalText(300),
  requirement: z.string().trim().min(1).max(1000).optional(),
  remarks: optionalText(1000),
  referenceDocumentId: z.string().min(1).nullish(),
});

export const updateAcceptancePhotoRequest = z.object({
  caption: optionalText(300),
});

export type CreateAcceptanceCriteriaRequest = z.infer<typeof createAcceptanceCriteriaRequest>;
export type UpdateAcceptanceCriteriaRequest = z.infer<typeof updateAcceptanceCriteriaRequest>;
export type ListAcceptanceCriteriaQuery = z.infer<typeof listAcceptanceCriteriaQuery>;
export type CreateAcceptanceReferenceRequest = z.infer<typeof createAcceptanceReferenceRequest>;
export type UpdateAcceptanceReferenceRequest = z.infer<typeof updateAcceptanceReferenceRequest>;
export type UpdateAcceptancePhotoRequest = z.infer<typeof updateAcceptancePhotoRequest>;
