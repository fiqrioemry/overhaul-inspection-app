// src/features/reference-documents/reference-documents.api.ts
import api from "@/lib/axios";
import type { PaginatedResponse } from "@/types/pagination.type";
import type { ResponseSuccess, ResponseList, ResponseOK } from "@/types/response.type";

export interface ReferenceDocumentFile {
  id: string;
  url: string;
  mimeType: string | null;
  size: number;
  /** The name the file had when it was uploaded. */
  originalName: string | null;
}

export interface ReferenceDocument {
  id: string;
  name: string;
  /** Null only for documents that predate the upload flow. */
  file: ReferenceDocumentFile | null;
  createdAt: string;
  updatedAt: string;
}

export interface ListReferenceDocumentsParams {
  page?: number;
  limit?: number;
  search?: string;
}

export interface CreateReferenceDocumentPayload {
  name: string;
  file: File;
}

export interface UpdateReferenceDocumentPayload {
  name?: string;
  file?: File;
}

function toFormData(data: { name?: string; file?: File }): FormData {
  const formData = new FormData();
  if (data.name !== undefined) formData.append("name", data.name);
  if (data.file) formData.append("file", data.file);
  return formData;
}

export async function listReferenceDocuments(params: ListReferenceDocumentsParams): Promise<PaginatedResponse<ReferenceDocument>> {
  const res = await api.get<ResponseList<ReferenceDocument>>("/reference-documents", { params });
  return { items: res.data.data, meta: res.data.meta };
}

export async function createReferenceDocument(data: CreateReferenceDocumentPayload): Promise<ReferenceDocument> {
  const res = await api.post<ResponseSuccess<ReferenceDocument>>("/reference-documents", toFormData(data));
  return res.data.data!;
}

export async function updateReferenceDocument(id: string, data: UpdateReferenceDocumentPayload): Promise<ReferenceDocument> {
  const res = await api.patch<ResponseSuccess<ReferenceDocument>>(`/reference-documents/${id}`, toFormData(data));
  return res.data.data!;
}

export async function deleteReferenceDocument(id: string): Promise<ResponseOK> {
  const res = await api.delete<ResponseOK>(`/reference-documents/${id}`);
  return res.data;
}
