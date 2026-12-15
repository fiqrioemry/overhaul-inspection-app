import { z } from "zod";
import { TankCategoryEnum, TankLocationEnum, TankServiceEnum } from "generated/prisma";

// Optional free-text field where an empty string clears the stored value.
const optionalName = z
  .string()
  .trim()
  .max(150)
  .transform((value) => value || null)
  .optional();

// Optional calendar year; null clears a stored one. The end >= start rule is checked in the service,
// where an update can be compared with the stored values.
const year = z.number().int().min(1900, "Year must be 1900 or later").max(2100, "Year must be 2100 or earlier").nullable().optional();

export const shellCourseInput = z.object({
  courseNo: z.number().int().min(1),
  thicknessMm: z.number().positive().optional(),
  plateDimension: z.string().max(100).optional(),
  remarks: z.string().optional(),
});
export type ShellCourseInput = z.infer<typeof shellCourseInput>;

// A tank owns its own process workflow (TankProcess); there is no project layer.
export const createTankRequest = z.object({
  tankNo: z.string().min(1).max(50),
  location: z.nativeEnum(TankLocationEnum).optional(),
  capacityM3: z.number().positive().optional(),
  service: z.nativeEnum(TankServiceEnum).optional(),
  diameterMm: z.number().positive().optional(),
  heightMm: z.number().positive().optional(),
  shellCourseCount: z.number().int().min(1).optional(),
  // No Zod default: updateTankRequest derives from this schema, and a default would
  // overwrite the stored category on every PATCH that omits it. Prisma owns the default.
  category: z.nativeEnum(TankCategoryEnum).optional(),
  qcInspector: optionalName,
  contractorName: optionalName,
  startYear: year,
  endYear: year,
  shellCourses: z.array(shellCourseInput).optional(),
  newFileCaptions: z.array(z.string().max(300)).optional(),
});
export type CreateTankRequest = z.infer<typeof createTankRequest>;

// shellCourses is accepted on update too: when provided it fully replaces the tank's
// shell course set (supports add / edit / remove in one payload). newFileCaptions is
// create-only (attachments are managed elsewhere).
export const updateTankRequest = createTankRequest.omit({ newFileCaptions: true }).partial();
export type UpdateTankRequest = z.infer<typeof updateTankRequest>;

export const listTanksQuery = z.object({
  search: z.string().optional(),
  category: z.nativeEnum(TankCategoryEnum).optional(),
  page: z.string().default("1").transform(Number),
  limit: z.string().default("10").transform(Number),
});
export type ListTanksQuery = z.infer<typeof listTanksQuery>;

export const generateTankProcessesRequest = z.object({
  // Omitted = generate the default set (templates without an applicabilityRule).
  // Provided = generate exactly these templates — one or many at once ("Add Process" with
  // several boxes ticked). An explicit empty list is rejected rather than read as "defaults",
  // so an empty selection can never silently add the whole default workflow.
  processTemplateIds: z
    .array(z.string().min(1))
    .min(1, "Select at least one process")
    .transform((ids) => [...new Set(ids)])
    .optional(),
});
export type GenerateTankProcessesRequest = z.infer<typeof generateTankProcessesRequest>;

// Document kinds a user can upload to a tank (OTHER is reserved for files from tank creation).
export const tankDocumentCategory = z.enum(["SHOP_DRAWING", "WELDING_RT_MAP", "NDT_RESULT"]);

export const uploadTankDocumentsRequest = z.object({
  category: tankDocumentCategory,
});
export type UploadTankDocumentsRequest = z.infer<typeof uploadTankDocumentsRequest>;

export const renameTankDocumentRequest = z.object({
  // No path separators or control characters: the name is only a label, but it also becomes the
  // download file name.
  name: z
    .string()
    .trim()
    .min(1, "Name is required")
    .max(150)
    .regex(/^[^\\/\u0000-\u001f]+$/, "Name cannot contain slashes or control characters"),
});
export type RenameTankDocumentRequest = z.infer<typeof renameTankDocumentRequest>;
