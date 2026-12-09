// src/features/process-templates/process-templates.query.ts
import { toast } from "sonner";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  listProcessTemplates,
  createProcessTemplate,
  updateProcessTemplate,
  deleteProcessTemplate,
} from "./process-templates.api";
import type {
  ListProcessTemplatesParams,
  CreateProcessTemplatePayload,
  UpdateProcessTemplatePayload,
} from "./process-templates.api";

export const PROCESS_TEMPLATE_KEYS = {
  all: ["process-templates"] as const,
  list: (params: ListProcessTemplatesParams) => ["process-templates", "list", params] as const,
};

export function useProcessTemplates(params: ListProcessTemplatesParams) {
  return useQuery({
    queryKey: PROCESS_TEMPLATE_KEYS.list(params),
    queryFn: () => listProcessTemplates(params),
    staleTime: 1000 * 30,
  });
}

export function useCreateProcessTemplate() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: CreateProcessTemplatePayload) => createProcessTemplate(data),
    onSuccess: () => {
      toast.success("Process template created successfully");
      queryClient.invalidateQueries({ queryKey: PROCESS_TEMPLATE_KEYS.all });
    },
    onError: (err: { message: string }) => {
      toast.error(err.message);
    },
  });
}

export function useUpdateProcessTemplate() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: UpdateProcessTemplatePayload }) => updateProcessTemplate(id, data),
    onSuccess: () => {
      toast.success("Process template updated successfully");
      queryClient.invalidateQueries({ queryKey: PROCESS_TEMPLATE_KEYS.all });
    },
    onError: (err: { message: string }) => {
      toast.error(err.message);
    },
  });
}

export function useDeleteProcessTemplate() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => deleteProcessTemplate(id),
    onSuccess: (res) => {
      toast.success(res.message || "Process template deleted successfully");
      queryClient.invalidateQueries({ queryKey: PROCESS_TEMPLATE_KEYS.all });
    },
    onError: (err: { message: string }) => {
      toast.error(err.message);
    },
  });
}
