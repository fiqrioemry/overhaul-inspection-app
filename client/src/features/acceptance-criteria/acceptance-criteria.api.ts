// src/features/acceptance-criteria/acceptance-criteria.api.ts
import api from "@/lib/axios";
import type { PaginatedResponse } from "@/types/pagination.type";
import type { ResponseSuccess, ResponseList, ResponseOK } from "@/types/response.type";

export interface AcceptanceCriteriaProcess {
  id: string;
  name: string;
  sequenceOrder: number;
}

/** A row of the criteria list. */
export interface AcceptanceCriteria {
  id: string;
  code: string;
  name: string;
  scope: string;
  processTemplate: AcceptanceCriteriaProcess;
  referenceCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface AcceptancePhoto {
  id: string;
  caption: string | null;
  sortOrder: number;
  url: string;
  mimeType: string | null;
  size: number;
  createdAt: string;
}

export interface AcceptanceReferenceDocumentLink {
  id: string;
  name: string;
  url: string | null;
  mimeType: string | null;
  originalName: string | null;
}

export interface AcceptanceReference {
  id: string;
  name: string;
  referenceNo: string;
  condition: string | null;
  requirement: string;
  remarks: string | null;
  sortOrder: number;
  referenceDocument: AcceptanceReferenceDocumentLink | null;
  photos: AcceptancePhoto[];
  createdAt: string;
  updatedAt: string;
}

export interface AcceptanceCriteriaDetail {
  id: string;
  code: string;
  name: string;
  scope: string;
  processTemplate: AcceptanceCriteriaProcess;
  references: AcceptanceReference[];
  createdAt: string;
  updatedAt: string;
}

export interface ListAcceptanceCriteriaParams {
  page?: number;
  limit?: number;
  search?: string;
  processTemplateId?: string;
}

export interface CreateAcceptanceCriteriaPayload {
  processTemplateId: string;
  code: string;
  name: string;
  scope: string;
}

export type UpdateAcceptanceCriteriaPayload = Partial<CreateAcceptanceCriteriaPayload>;

export interface AcceptanceReferencePayload {
  name: string;
  referenceNo: string;
  condition: string | null;
  requirement: string;
  remarks: string | null;
  referenceDocumentId: string | null;
}

export async function listAcceptanceCriteria(params: ListAcceptanceCriteriaParams): Promise<PaginatedResponse<AcceptanceCriteria>> {
  const res = await api.get<ResponseList<AcceptanceCriteria>>("/acceptance-criteria", { params });
  return { items: res.data.data, meta: res.data.meta };
}

export async function getAcceptanceCriteriaById(id: string): Promise<AcceptanceCriteriaDetail> {
  const res = await api.get<ResponseSuccess<AcceptanceCriteriaDetail>>(`/acceptance-criteria/${id}`);
  return res.data.data!;
}

export async function createAcceptanceCriteria(data: CreateAcceptanceCriteriaPayload): Promise<AcceptanceCriteriaDetail> {
  const res = await api.post<ResponseSuccess<AcceptanceCriteriaDetail>>("/acceptance-criteria", data);
  return res.data.data!;
}

export async function updateAcceptanceCriteria(id: string, data: UpdateAcceptanceCriteriaPayload): Promise<AcceptanceCriteriaDetail> {
  const res = await api.patch<ResponseSuccess<AcceptanceCriteriaDetail>>(`/acceptance-criteria/${id}`, data);
  return res.data.data!;
}

export async function deleteAcceptanceCriteria(id: string): Promise<ResponseOK> {
  const res = await api.delete<ResponseOK>(`/acceptance-criteria/${id}`);
  return res.data;
}

// ── References ───────────────────────────────────────────────────────────────

export async function createAcceptanceReference(criteriaId: string, data: AcceptanceReferencePayload): Promise<AcceptanceReference> {
  const res = await api.post<ResponseSuccess<AcceptanceReference>>(`/acceptance-criteria/${criteriaId}/references`, data);
  return res.data.data!;
}

export async function updateAcceptanceReference(criteriaId: string, referenceId: string, data: Partial<AcceptanceReferencePayload>): Promise<AcceptanceReference> {
  const res = await api.patch<ResponseSuccess<AcceptanceReference>>(`/acceptance-criteria/${criteriaId}/references/${referenceId}`, data);
  return res.data.data!;
}

export async function deleteAcceptanceReference(criteriaId: string, referenceId: string): Promise<ResponseOK> {
  const res = await api.delete<ResponseOK>(`/acceptance-criteria/${criteriaId}/references/${referenceId}`);
  return res.data;
}

// ── Field photos ─────────────────────────────────────────────────────────────

export async function uploadAcceptancePhotos(criteriaId: string, referenceId: string, files: File[]): Promise<AcceptancePhoto[]> {
  const formData = new FormData();
  for (const file of files) formData.append("photos", file);
  const res = await api.post<ResponseSuccess<AcceptancePhoto[]>>(`/acceptance-criteria/${criteriaId}/references/${referenceId}/photos`, formData);
  return res.data.data!;
}

export async function updateAcceptancePhoto(criteriaId: string, referenceId: string, photoId: string, data: { caption: string | null }): Promise<AcceptancePhoto> {
  const res = await api.patch<ResponseSuccess<AcceptancePhoto>>(`/acceptance-criteria/${criteriaId}/references/${referenceId}/photos/${photoId}`, data);
  return res.data.data!;
}

export async function deleteAcceptancePhoto(criteriaId: string, referenceId: string, photoId: string): Promise<ResponseOK> {
  const res = await api.delete<ResponseOK>(`/acceptance-criteria/${criteriaId}/references/${referenceId}/photos/${photoId}`);
  return res.data;
}
