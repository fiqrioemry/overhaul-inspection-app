// src/features/process-templates/process-templates.api.ts
import api from "@/lib/axios";
import type { PaginatedResponse } from "@/types/pagination.type";
import type { ResponseSuccess, ResponseList, ResponseOK } from "@/types/response.type";

export interface ProcessTemplate {
  id: string;
  name: string;
  type: string;
  sequenceOrder: number;
  isOptional: boolean;
  applicabilityRule: string | null;
  isActive: boolean;
  /** The acceptance criteria of this process (1:1), or null while it has none. */
  acceptanceCriteria: { id: string; code: string; name: string; scope: string } | null;
  createdAt: string;
}

export interface ListProcessTemplatesParams {
  page?: number;
  limit?: number;
  search?: string;
  type?: string;
  isActive?: boolean;
}

export interface CreateProcessTemplatePayload {
  name: string;
  type: string;
  sequenceOrder: number;
  isOptional?: boolean;
  applicabilityRule?: string;
  isActive?: boolean;
}

export type UpdateProcessTemplatePayload = Partial<CreateProcessTemplatePayload>;

export async function listProcessTemplates(params: ListProcessTemplatesParams): Promise<PaginatedResponse<ProcessTemplate>> {
  const res = await api.get<ResponseList<ProcessTemplate>>("/process-templates", { params });
  return { items: res.data.data, meta: res.data.meta };
}

export async function createProcessTemplate(data: CreateProcessTemplatePayload): Promise<ProcessTemplate> {
  const res = await api.post<ResponseSuccess<ProcessTemplate>>("/process-templates", data);
  return res.data.data!;
}

export async function updateProcessTemplate(id: string, data: UpdateProcessTemplatePayload): Promise<ProcessTemplate> {
  const res = await api.patch<ResponseSuccess<ProcessTemplate>>(`/process-templates/${id}`, data);
  return res.data.data!;
}

export async function deleteProcessTemplate(id: string): Promise<ResponseOK> {
  const res = await api.delete<ResponseOK>(`/process-templates/${id}`);
  return res.data;
}
