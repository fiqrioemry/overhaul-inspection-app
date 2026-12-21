// src/features/acceptance-criteria/acceptance-criteria.query.ts
import { toast } from "sonner";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  listAcceptanceCriteria,
  getAcceptanceCriteriaById,
  createAcceptanceCriteria,
  updateAcceptanceCriteria,
  deleteAcceptanceCriteria,
  createAcceptanceReference,
  updateAcceptanceReference,
  deleteAcceptanceReference,
  uploadAcceptancePhotos,
  updateAcceptancePhoto,
  deleteAcceptancePhoto,
} from "./acceptance-criteria.api";
import type { ListAcceptanceCriteriaParams, CreateAcceptanceCriteriaPayload, UpdateAcceptanceCriteriaPayload, AcceptanceReferencePayload } from "./acceptance-criteria.api";
import { PROCESS_TEMPLATE_KEYS } from "@/features/process-templates/process-templates.query";

export const ACCEPTANCE_CRITERIA_KEYS = {
  all: ["acceptance-criteria"] as const,
  list: (params: ListAcceptanceCriteriaParams) => ["acceptance-criteria", "list", params] as const,
  detail: (id: string) => ["acceptance-criteria", "detail", id] as const,
};

type MutationError = { message: string };

export function useAcceptanceCriteria(params: ListAcceptanceCriteriaParams) {
  return useQuery({
    queryKey: ACCEPTANCE_CRITERIA_KEYS.list(params),
    queryFn: () => listAcceptanceCriteria(params),
    staleTime: 1000 * 30,
  });
}

export function useAcceptanceCriteriaById(id: string) {
  return useQuery({
    queryKey: ACCEPTANCE_CRITERIA_KEYS.detail(id),
    queryFn: () => getAcceptanceCriteriaById(id),
    enabled: Boolean(id),
    staleTime: 1000 * 30,
  });
}

// Criteria changes also change which process templates are still free (1:1), so those refresh too.
function useInvalidateCriteria() {
  const queryClient = useQueryClient();
  return (withProcesses = false) => {
    queryClient.invalidateQueries({ queryKey: ACCEPTANCE_CRITERIA_KEYS.all });
    if (withProcesses) queryClient.invalidateQueries({ queryKey: PROCESS_TEMPLATE_KEYS.all });
  };
}

export function useCreateAcceptanceCriteria() {
  const invalidate = useInvalidateCriteria();
  return useMutation({
    mutationFn: (data: CreateAcceptanceCriteriaPayload) => createAcceptanceCriteria(data),
    onSuccess: () => {
      toast.success("Acceptance criteria created successfully");
      invalidate(true);
    },
    onError: (err: MutationError) => toast.error(err.message),
  });
}

export function useUpdateAcceptanceCriteria() {
  const invalidate = useInvalidateCriteria();
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: UpdateAcceptanceCriteriaPayload }) => updateAcceptanceCriteria(id, data),
    onSuccess: () => {
      toast.success("Acceptance criteria updated successfully");
      invalidate(true);
    },
    onError: (err: MutationError) => toast.error(err.message),
  });
}

export function useDeleteAcceptanceCriteria() {
  const invalidate = useInvalidateCriteria();
  return useMutation({
    mutationFn: (id: string) => deleteAcceptanceCriteria(id),
    onSuccess: (res) => {
      toast.success(res.message || "Acceptance criteria deleted successfully");
      invalidate(true);
    },
    onError: (err: MutationError) => toast.error(err.message),
  });
}

// ── References ───────────────────────────────────────────────────────────────

export function useCreateAcceptanceReference(criteriaId: string) {
  const invalidate = useInvalidateCriteria();
  return useMutation({
    mutationFn: (data: AcceptanceReferencePayload) => createAcceptanceReference(criteriaId, data),
    onSuccess: () => {
      toast.success("Reference added successfully");
      invalidate();
    },
    onError: (err: MutationError) => toast.error(err.message),
  });
}

export function useUpdateAcceptanceReference(criteriaId: string) {
  const invalidate = useInvalidateCriteria();
  return useMutation({
    mutationFn: ({ referenceId, data }: { referenceId: string; data: Partial<AcceptanceReferencePayload> }) => updateAcceptanceReference(criteriaId, referenceId, data),
    onSuccess: () => {
      toast.success("Reference updated successfully");
      invalidate();
    },
    onError: (err: MutationError) => toast.error(err.message),
  });
}

export function useDeleteAcceptanceReference(criteriaId: string) {
  const invalidate = useInvalidateCriteria();
  return useMutation({
    mutationFn: (referenceId: string) => deleteAcceptanceReference(criteriaId, referenceId),
    onSuccess: (res) => {
      toast.success(res.message || "Reference deleted successfully");
      invalidate();
    },
    onError: (err: MutationError) => toast.error(err.message),
  });
}

// ── Field photos ─────────────────────────────────────────────────────────────

export function useUploadAcceptancePhotos(criteriaId: string, referenceId: string) {
  const invalidate = useInvalidateCriteria();
  return useMutation({
    mutationFn: (files: File[]) => uploadAcceptancePhotos(criteriaId, referenceId, files),
    onSuccess: (photos) => {
      toast.success(photos.length === 1 ? "Photo uploaded" : `${photos.length} photos uploaded`);
      invalidate();
    },
    onError: (err: MutationError) => toast.error(err.message),
  });
}

export function useUpdateAcceptancePhoto(criteriaId: string, referenceId: string) {
  const invalidate = useInvalidateCriteria();
  return useMutation({
    mutationFn: ({ photoId, caption }: { photoId: string; caption: string | null }) => updateAcceptancePhoto(criteriaId, referenceId, photoId, { caption }),
    onSuccess: () => invalidate(),
    onError: (err: MutationError) => toast.error(err.message),
  });
}

export function useDeleteAcceptancePhoto(criteriaId: string, referenceId: string) {
  const invalidate = useInvalidateCriteria();
  return useMutation({
    mutationFn: (photoId: string) => deleteAcceptancePhoto(criteriaId, referenceId, photoId),
    onSuccess: () => {
      toast.success("Photo deleted");
      invalidate();
    },
    onError: (err: MutationError) => toast.error(err.message),
  });
}
