// src/schemas/tanks.schema.ts
import { z } from "zod";

export const TANK_LOCATION_OPTIONS = [
  { label: "Sungai Gerong", value: "SUNGAI_GERONG" },
  { label: "Pladju", value: "PLADJU" },
] as const;

export const TANK_SERVICE_OPTIONS = [
  { label: "Avtur", value: "AVTUR" },
  { label: "Naptha", value: "NAPTHA" },
  { label: "Premium", value: "PREMIUM" },
  { label: "Pertalite", value: "PERTALITE" },
  { label: "Pertamax", value: "PERTAMAX" },
  { label: "Pertamax Turbo", value: "PERTAMAX_TURBO" },
  { label: "Solar", value: "SOLAR" },
  { label: "Dexlite", value: "DEXLITE" },
  { label: "Pertamina Dex", value: "PERTAMINA_DEX" },
  { label: "Kerosene", value: "KEROSENE" },
  { label: "Crude Oil", value: "CRUDE_OIL" },
  { label: "Fuel Oil", value: "FUEL_OIL" },
  { label: "Lubricating Oil", value: "LUBRICATING_OIL" },
  { label: "LPG", value: "LPG" },
  { label: "Condensate", value: "CONDENSATE" },
  { label: "Slop Oil", value: "SLOP_OIL" },
  { label: "Other", value: "OTHER" },
] as const;

export const TANK_CATEGORY_OPTIONS = [
  { label: "Overhaul", value: "OVERHAUL" },
  { label: "Non Overhaul", value: "NON_OVERHAUL" },
] as const;

export const TANK_LOCATION_LABEL: Record<string, string> = {
  SUNGAI_GERONG: "Sungai Gerong",
  PLADJU: "Pladju",
};

export const TANK_SERVICE_LABEL: Record<string, string> = {
  AVTUR: "Avtur",
  NAPTHA: "Naptha",
  PREMIUM: "Premium",
  PERTALITE: "Pertalite",
  PERTAMAX: "Pertamax",
  PERTAMAX_TURBO: "Pertamax Turbo",
  SOLAR: "Solar",
  DEXLITE: "Dexlite",
  PERTAMINA_DEX: "Pertamina Dex",
  KEROSENE: "Kerosene",
  CRUDE_OIL: "Crude Oil",
  FUEL_OIL: "Fuel Oil",
  LUBRICATING_OIL: "Lubricating Oil",
  LPG: "LPG",
  CONDENSATE: "Condensate",
  SLOP_OIL: "Slop Oil",
  OTHER: "Other",
};

const shellCourseSchema = z.object({
  courseNo: z.coerce.number().int().positive("Course number must be positive"),
  thicknessMm: z.coerce.number().positive("Thickness must be positive"),
  plateDimension: z.string().optional(),
  remarks: z.string().optional(),
});

const CATEGORY_ENUM = z.enum(["OVERHAUL", "NON_OVERHAUL"]);
const personNameSchema = z.string().trim().max(150, "Maximum 150 characters").optional();
const SERVICE_ENUM = z.enum(["AVTUR","NAPTHA","PREMIUM","PERTALITE","PERTAMAX","PERTAMAX_TURBO","SOLAR","DEXLITE","PERTAMINA_DEX","KEROSENE","CRUDE_OIL","FUEL_OIL","LUBRICATING_OIL","LPG","CONDENSATE","SLOP_OIL","OTHER"]);

// Optional year, kept as the typed text; "" means not set. Converted to a number on submit.
const yearSchema = z
  .string()
  .trim()
  .refine((value) => value === "" || (/^\d{4}$/.test(value) && Number(value) >= 1900 && Number(value) <= 2100), "Enter a year between 1900 and 2100");

const endNotBeforeStart = (values: { startYear?: string; endYear?: string }) => !values.startYear || !values.endYear || Number(values.endYear) >= Number(values.startYear);
const END_BEFORE_START = { message: "End year cannot be earlier than start year", path: ["endYear"] };

// A tank is a physical asset that owns its own process workflow. Contractor name and QC
// inspector are plain tank fields; there is no project layer.
export const createTankSchema = z.object({
  tankNo: z.string().min(1, "Tank number is required"),
  location: z.enum(["SUNGAI_GERONG", "PLADJU"]).optional(),
  capacityM3: z.coerce.number().positive().optional().or(z.literal("")),
  service: SERVICE_ENUM.optional(),
  diameterMm: z.coerce.number().positive().optional().or(z.literal("")),
  heightMm: z.coerce.number().positive().optional().or(z.literal("")),
  shellCourseCount: z.coerce.number().int().min(1, "At least 1 shell course required"),
  category: CATEGORY_ENUM,
  qcInspector: personNameSchema,
  contractorName: personNameSchema,
  startYear: yearSchema,
  endYear: yearSchema,
  shellCourses: z.array(shellCourseSchema).optional(),
}).refine(endNotBeforeStart, END_BEFORE_START);

export type CreateTankFormValues = z.infer<typeof createTankSchema>;

export const updateTankSchema = z.object({
  tankNo: z.string().min(1, "Tank number is required").optional(),
  location: z.enum(["SUNGAI_GERONG", "PLADJU"]).optional(),
  capacityM3: z.coerce.number().positive().optional().or(z.literal("")),
  service: SERVICE_ENUM.optional(),
  diameterMm: z.coerce.number().positive().optional().or(z.literal("")),
  heightMm: z.coerce.number().positive().optional().or(z.literal("")),
  category: CATEGORY_ENUM.optional(),
  qcInspector: personNameSchema,
  contractorName: personNameSchema,
  startYear: yearSchema,
  endYear: yearSchema,
  shellCourses: z.array(shellCourseSchema).optional(),
}).refine(endNotBeforeStart, END_BEFORE_START);

export type UpdateTankFormValues = z.infer<typeof updateTankSchema>;
