// src/features/tanks/tanks.api.ts
import api from "@/lib/axios";
import type { PaginatedResponse } from "@/types/pagination.type";
import type { ResponseSuccess, ResponseList, ResponseOK } from "@/types/response.type";

export interface TankCompany {
  id: string;
  name: string;
  role: string;
}

export interface ShellCourse {
  id: string;
  courseNo: number;
  thicknessMm: number;
  plateDimension: string | null;
  remarks: string | null;
}

// OTHER is the files uploaded while creating a tank; the tank page does not list them.
export type TankDocumentCategory = "SHOP_DRAWING" | "WELDING_RT_MAP" | "NDT_RESULT" | "OTHER";

export interface TankAttachment {
  id: string;
  fileStorageId: string;
  attachmentUrl: string;
  caption: string | null;
  category: TankDocumentCategory;
  /** Display name (editable); falls back to the original upload name. */
  name: string | null;
  mimeType: string | null;
  size: number;
  sortOrder: number;
  createdAt: string;
}

export type TankLocation = "SUNGAI_GERONG" | "PLADJU";
export type TankService =
  | "AVTUR" | "NAPTHA" | "PREMIUM" | "PERTALITE" | "PERTAMAX" | "PERTAMAX_TURBO"
  | "SOLAR" | "DEXLITE" | "PERTAMINA_DEX" | "KEROSENE" | "CRUDE_OIL"
  | "FUEL_OIL" | "LUBRICATING_OIL" | "LPG" | "CONDENSATE" | "SLOP_OIL" | "OTHER";

export type TankCategory = "OVERHAUL" | "NON_OVERHAUL";

export interface TankSummary {
  id: string;
  tankNo: string;
  location: TankLocation | null;
  capacityM3: number | null;
  service: TankService | null;
  diameterMm: number | null;
  heightMm: number | null;
  shellCourseCount: number;
  category: TankCategory;
  qcInspector: string | null;
  contractorName: string | null;
  startYear: number | null;
  endYear: number | null;
  createdAt: string;
  _count: { processes: number };
}

export interface TankDetail extends TankSummary {
  shellCourses: ShellCourse[];
  attachments: TankAttachment[];
  _count: { processes: number; dailyReports: number };
}

export interface TankExtractResult {
  tankNo: string | null;
  location: TankLocation | null;
  capacityM3: number | null;
  service: TankService | null;
  diameterMm: number | null;
  heightMm: number | null;
  shellCourseCount: number | null;
  qcInspector: string | null;
  contractorName: string | null;
  shellCourses: Array<{ courseNo: number; thicknessMm?: number; plateDimension?: string; remarks?: string }>;
  relevanceWarning: boolean;
}

export interface ListTanksParams {
  page?: number;
  limit?: number;
  search?: string;
  category?: TankCategory;
}

export interface ShellCourseInput {
  courseNo: number;
  thicknessMm: number;
  plateDimension?: string;
  remarks?: string;
}

export interface CreateTankPayload {
  tankNo: string;
  location?: TankLocation;
  capacityM3?: number;
  service?: TankService;
  diameterMm?: number;
  heightMm?: number;
  shellCourseCount: number;
  category?: TankCategory;
  qcInspector?: string;
  contractorName?: string;
  startYear?: number;
  endYear?: number;
  shellCourses?: ShellCourseInput[];
  files?: File[];
  newFileCaptions?: string[];
}

export interface UpdateTankPayload {
  tankNo?: string;
  location?: TankLocation;
  capacityM3?: number;
  service?: TankService;
  diameterMm?: number;
  heightMm?: number;
  category?: TankCategory;
  qcInspector?: string;
  contractorName?: string;
  /** null clears the stored year. */
  startYear?: number | null;
  endYear?: number | null;
  // When provided, fully replaces the tank's shell course set (add / edit / remove).
  shellCourses?: ShellCourseInput[];
}

export async function listTanks(params: ListTanksParams): Promise<PaginatedResponse<TankSummary>> {
  const res = await api.get<ResponseList<TankSummary>>("/tanks", { params });
  return { items: res.data.data, meta: res.data.meta };
}

export async function getTankById(id: string): Promise<TankDetail> {
  const res = await api.get<ResponseSuccess<TankDetail>>(`/tanks/${id}`);
  return res.data.data!;
}

export async function createTank(data: CreateTankPayload): Promise<TankDetail> {
  const { files, newFileCaptions, ...rest } = data;

  // When document attachments are present, send multipart/form-data; otherwise JSON.
  if (files && files.length > 0) {
    const formData = new FormData();
    formData.append("tankNo", rest.tankNo);
    if (rest.location) formData.append("location", rest.location);
    if (rest.capacityM3 !== undefined) formData.append("capacityM3", String(rest.capacityM3));
    if (rest.service) formData.append("service", rest.service);
    if (rest.diameterMm !== undefined) formData.append("diameterMm", String(rest.diameterMm));
    if (rest.heightMm !== undefined) formData.append("heightMm", String(rest.heightMm));
    formData.append("shellCourseCount", String(rest.shellCourseCount));
    if (rest.category) formData.append("category", rest.category);
    if (rest.qcInspector) formData.append("qcInspector", rest.qcInspector);
    if (rest.contractorName) formData.append("contractorName", rest.contractorName);
    if (rest.startYear !== undefined) formData.append("startYear", String(rest.startYear));
    if (rest.endYear !== undefined) formData.append("endYear", String(rest.endYear));
    if (rest.shellCourses && rest.shellCourses.length > 0) {
      formData.append("shellCourses", JSON.stringify(rest.shellCourses));
    }
    if (newFileCaptions && newFileCaptions.length > 0) {
      formData.append("newFileCaptions", JSON.stringify(newFileCaptions));
    }
    files.forEach((file) => formData.append("attachments", file));
    const res = await api.post<ResponseSuccess<TankDetail>>("/tanks", formData);
    return res.data.data!;
  }

  const res = await api.post<ResponseSuccess<TankDetail>>("/tanks", rest);
  return res.data.data!;
}

export async function extractTankDocument(files: File[]): Promise<TankExtractResult> {
  const formData = new FormData();
  files.forEach((file) => formData.append("attachments", file));
  const res = await api.post<ResponseSuccess<TankExtractResult>>("/tanks/ai/extract", formData);
  return res.data.data!;
}

export async function updateTank(id: string, data: UpdateTankPayload): Promise<TankDetail> {
  const res = await api.patch<ResponseSuccess<TankDetail>>(`/tanks/${id}`, data);
  return res.data.data!;
}

export async function deleteTank(id: string): Promise<ResponseOK> {
  const res = await api.delete<ResponseOK>(`/tanks/${id}`);
  return res.data;
}

export interface AvailableProcessTemplate {
  id: string;
  name: string;
  type: string;
  sequenceOrder: number;
  isOptional: boolean;
  applicabilityRule: string | null;
}

// Active process templates the tank does not have yet — backs the "Add Process" action.
export async function getAvailableProcessTemplates(tankId: string): Promise<AvailableProcessTemplate[]> {
  const res = await api.get<ResponseSuccess<AvailableProcessTemplate[]>>(`/tanks/${tankId}/processes/available-templates`);
  return res.data.data!;
}

export interface GenerateTankProcessesResult {
  generated: number;
  /** How many distinct templates were asked for; null when the default set was generated. */
  requested: number | null;
}

// Idempotent. Without processTemplateIds the server generates the default workflow; with it, exactly
// those templates (any number at once for "Add Process"; an empty list is rejected).
export async function generateTankProcesses(tankId: string, processTemplateIds?: string[]): Promise<GenerateTankProcessesResult> {
  const res = await api.post<ResponseSuccess<GenerateTankProcessesResult>>(`/tanks/${tankId}/processes/generate`, { processTemplateIds });
  return res.data.data!;
}

// Shop Drawing / Welding And RT Map / NDT Results files. Listing rides on getTankById (TankDetail.attachments).
export async function uploadTankDocuments(tankId: string, category: Exclude<TankDocumentCategory, "OTHER">, files: File[]): Promise<TankAttachment[]> {
  const formData = new FormData();
  formData.append("category", category);
  files.forEach((file) => formData.append("documents", file));
  const res = await api.post<ResponseSuccess<TankAttachment[]>>(`/tanks/${tankId}/documents`, formData);
  return res.data.data!;
}

export async function renameTankDocument(tankId: string, documentId: string, name: string): Promise<TankAttachment> {
  const res = await api.patch<ResponseSuccess<TankAttachment>>(`/tanks/${tankId}/documents/${documentId}`, { name });
  return res.data.data!;
}

export async function deleteTankDocument(tankId: string, documentId: string): Promise<ResponseOK> {
  const res = await api.delete<ResponseOK>(`/tanks/${tankId}/documents/${documentId}`);
  return res.data;
}
