// src/schemas/acceptance-criteria.schema.ts
import { z } from "zod";

export const acceptanceCriteriaSchema = z.object({
  processTemplateId: z.string().min(1, "Process is required"),
  code: z.string().trim().min(1, "Code is required").max(50, "Code is too long"),
  name: z.string().trim().min(2, "Name is required").max(300, "Name is too long"),
  scope: z.string().trim().min(1, "Scope is required").max(300, "Scope is too long"),
});

export type AcceptanceCriteriaFormValues = z.infer<typeof acceptanceCriteriaSchema>;

/** Select value that stands for "no reference document". */
export const NO_REFERENCE_DOCUMENT = "__none__";

export const acceptanceReferenceSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(200, "Name is too long"),
  referenceNo: z.string().trim().min(1, "Reference number is required").max(300, "Reference number is too long"),
  condition: z.string().trim().max(300, "Condition is too long"),
  requirement: z.string().trim().min(1, "Requirement is required").max(1000, "Requirement is too long"),
  remarks: z.string().trim().max(1000, "Remarks are too long"),
  referenceDocumentId: z.string(),
});

export type AcceptanceReferenceFormValues = z.infer<typeof acceptanceReferenceSchema>;
