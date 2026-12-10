// src/features/daily-reports/daily-reports.query.ts
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { listDailyReports, getDailyReportById, createDailyReport, updateDailyReport, deleteDailyReport, downloadDailyReportAttachments, generateAIDailyReport, listTankOptions, listTankProcessOptions } from "./daily-reports.api";
import type { ListDailyReportsParams, CreateDailyReportPayload, UpdateDailyReportPayload, AIGeneratePayload } from "./daily-reports.api";
import { triggerBrowserDownload } from "@/utils/downloadFile";

export const DAILY_REPORT_KEYS = {
  all: ["daily-reports"] as const,
  list: (params: ListDailyReportsParams) => ["daily-reports", "list", params] as const,
  detail: (id: string) => ["daily-reports", "detail", id] as const,
  tankOptions: () => ["daily-reports", "tank-options"] as const,
  tankProcessOptions: (tankId: string) => ["daily-reports", "tank-process-options", tankId] as const,
};

export function useTankOptions() {
  return useQuery({
    queryKey: DAILY_REPORT_KEYS.tankOptions(),
    queryFn: () => listTankOptions(),
  });
}

export function useTankProcessOptions(tankId: string) {
  return useQuery({
    queryKey: DAILY_REPORT_KEYS.tankProcessOptions(tankId),
    queryFn: () => listTankProcessOptions(tankId),
    enabled: Boolean(tankId),
  });
}

export function useDailyReports(params: ListDailyReportsParams) {
  return useQuery({
    queryKey: DAILY_REPORT_KEYS.list(params),
    queryFn: () => listDailyReports(params),
  });
}

export function useDailyReport(id: string) {
  return useQuery({
    queryKey: DAILY_REPORT_KEYS.detail(id),
    queryFn: () => getDailyReportById(id),
    enabled: Boolean(id),
  });
}

export function useCreateDailyReport() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: CreateDailyReportPayload) => createDailyReport(data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: DAILY_REPORT_KEYS.all });
      toast.success("Daily report created successfully");
    },
    onError: (err: { message: string }) => {
      toast.error(err.message || "Failed to create daily report");
    },
  });
}

export function useUpdateDailyReport() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: UpdateDailyReportPayload }) => updateDailyReport(id, data),
    onSuccess: (_, { id }) => {
      qc.invalidateQueries({ queryKey: DAILY_REPORT_KEYS.all });
      qc.invalidateQueries({ queryKey: DAILY_REPORT_KEYS.detail(id) });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
      toast.success("Daily report updated successfully");
    },
    onError: (err: { message: string }) => {
      toast.error(err.message || "Failed to update daily report");
    },
  });
}

/**
 * Silent single-field update for spreadsheet-style inline editing: saves without a success toast
 * (every auto-save would otherwise toast), and reports failures so the cell can show them.
 */
export function useInlineUpdateDailyReport() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: UpdateDailyReportPayload }) => updateDailyReport(id, data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: DAILY_REPORT_KEYS.all });
    },
    onError: (err: { message: string }) => {
      toast.error(err.message || "Failed to save daily report");
    },
  });
}

/** Appends photos to an existing report (PATCH multipart `attachments`). */
export function useAddDailyReportPhotos() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, files }: { id: string; files: File[] }) => updateDailyReport(id, { newFiles: files }),
    onSuccess: (_, { files }) => {
      qc.invalidateQueries({ queryKey: DAILY_REPORT_KEYS.all });
      toast.success(files.length === 1 ? "Photo added" : `${files.length} photos added`);
    },
    onError: (err: { message: string }) => {
      toast.error(err.message || "Failed to add photos");
    },
  });
}

export function useDeleteDailyReport() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => deleteDailyReport(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: DAILY_REPORT_KEYS.all });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
      toast.success("Daily report deleted");
    },
    onError: () => {
      toast.error("Failed to delete daily report");
    },
  });
}

/**
 * Downloads one report's attachments as a ZIP. Nothing is cached: the blob is handed to the
 * browser and dropped, and `variables` carries the report id so the list can disable only
 * the row being downloaded.
 */
export function useDownloadDailyReportAttachments() {
  return useMutation({
    mutationFn: (id: string) => downloadDailyReportAttachments(id),
    onSuccess: ({ blob, filename }) => {
      triggerBrowserDownload(blob, filename);
      toast.success("Attachments downloaded");
    },
    onError: (err: { message: string }) => {
      toast.error(err.message || "Failed to download attachments");
    },
  });
}

export function useGenerateAIDailyReport() {
  return useMutation({
    mutationFn: (payload: AIGeneratePayload) => generateAIDailyReport(payload),
    onError: (err: { message: string }) => {
      toast.error(err.message || "Gagal generate konten AI");
    },
  });
}
