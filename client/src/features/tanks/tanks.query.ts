// src/features/tanks/tanks.query.ts
import { toast } from "sonner";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { listTanks, getTankById, createTank, updateTank, deleteTank, extractTankDocument, getAvailableProcessTemplates, generateTankProcesses, uploadTankDocuments, renameTankDocument, deleteTankDocument } from "./tanks.api";
import { PROCESS_KEYS } from "@/features/tank-processes/tank-processes.query";
import type { ListTanksParams, CreateTankPayload, UpdateTankPayload, TankDocumentCategory } from "./tanks.api";

export const TANK_KEYS = {
  all: ["tanks"] as const,
  list: (params: ListTanksParams) => ["tanks", "list", params] as const,
  detail: (id: string) => ["tanks", "detail", id] as const,
  availableTemplates: (id: string) => ["tanks", "detail", id, "available-templates"] as const,
};

export function useTanks(params: ListTanksParams) {
  return useQuery({
    queryKey: TANK_KEYS.list(params),
    queryFn: () => listTanks(params),
    staleTime: 1000 * 30,
  });
}

export function useTank(id: string) {
  return useQuery({
    queryKey: TANK_KEYS.detail(id),
    queryFn: () => getTankById(id),
    enabled: Boolean(id),
    staleTime: 1000 * 60,
  });
}

export function useCreateTank() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: CreateTankPayload) => createTank(data),
    onSuccess: (tank) => {
      toast.success(tank.category === "OVERHAUL" ? "Tank created with its overhaul workflow." : "Tank created.");
      queryClient.invalidateQueries({ queryKey: TANK_KEYS.all });
    },
    onError: (err: { message: string }) => {
      toast.error(err.message);
    },
  });
}

export function useExtractTankDocument() {
  return useMutation({
    mutationFn: (files: File[]) => extractTankDocument(files),
    onError: (err: { message: string }) => {
      toast.error(err.message || "Gagal mengekstrak data dokumen");
    },
  });
}

export function useUpdateTank() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: UpdateTankPayload }) => updateTank(id, data),
    onSuccess: (_, { id }) => {
      toast.success("Tank updated successfully");
      queryClient.invalidateQueries({ queryKey: TANK_KEYS.all });
      queryClient.invalidateQueries({ queryKey: TANK_KEYS.detail(id) });
    },
    onError: (err: { message: string }) => {
      toast.error(err.message);
    },
  });
}

export function useDeleteTank() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => deleteTank(id),
    onSuccess: (res) => {
      toast.success(res.message || "Tank deleted successfully");
      queryClient.invalidateQueries({ queryKey: TANK_KEYS.all });
    },
    onError: (err: { message: string }) => {
      toast.error(err.message);
    },
  });
}

export function useAvailableProcessTemplates(tankId?: string | null) {
  return useQuery({
    queryKey: TANK_KEYS.availableTemplates(tankId ?? ""),
    queryFn: () => getAvailableProcessTemplates(tankId!),
    enabled: Boolean(tankId),
    staleTime: 1000 * 10,
  });
}

export function useGenerateTankProcesses() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, processTemplateIds }: { id: string; processTemplateIds?: string[] }) => generateTankProcesses(id, processTemplateIds),
    onSuccess: (res) => {
      if (res.generated === 0) {
        toast.info("No new process was added — they may already be on the tank.");
      } else if (res.requested !== null && res.generated < res.requested) {
        toast.success(`${res.generated} of ${res.requested} processes added; the rest were already on the tank or are no longer available.`);
      } else {
        toast.success(res.generated === 1 ? "1 process added." : `${res.generated} processes added.`);
      }
      queryClient.invalidateQueries({ queryKey: TANK_KEYS.all });
      queryClient.invalidateQueries({ queryKey: PROCESS_KEYS.all });
      queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    },
    onError: (err: { message: string }) => {
      toast.error(err.message);
    },
  });
}

// The documents are part of the tank detail, so each change refreshes that one query.
export function useUploadTankDocuments(tankId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ category, files }: { category: Exclude<TankDocumentCategory, "OTHER">; files: File[] }) => uploadTankDocuments(tankId, category, files),
    onSuccess: (documents) => {
      toast.success(documents.length === 1 ? "1 file uploaded." : `${documents.length} files uploaded.`);
      queryClient.invalidateQueries({ queryKey: TANK_KEYS.detail(tankId) });
    },
    onError: (err: { message: string }) => {
      toast.error(err.message);
    },
  });
}

export function useRenameTankDocument(tankId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ documentId, name }: { documentId: string; name: string }) => renameTankDocument(tankId, documentId, name),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: TANK_KEYS.detail(tankId) });
    },
    onError: (err: { message: string }) => {
      toast.error(err.message);
    },
  });
}

export function useDeleteTankDocument(tankId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (documentId: string) => deleteTankDocument(tankId, documentId),
    onSuccess: () => {
      toast.success("File deleted.");
      queryClient.invalidateQueries({ queryKey: TANK_KEYS.detail(tankId) });
    },
    onError: (err: { message: string }) => {
      toast.error(err.message);
    },
  });
}
