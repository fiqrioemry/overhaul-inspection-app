import { HTTPException } from "hono/http-exception";
import { Context } from "hono";
import { pgsql } from "@/lib/database";
import { ProcessStatusEnum } from "generated/prisma";
import { DailyReportRepository } from "./daily-report.repository";
import { DailyReportAttachmentRepository } from "./daily-report-attachment.repository";
import { FileService } from "@/modules/files/file.service";
import {
  assertArchiveEntriesReadable,
  buildArchiveEntryName,
  buildArchiveFileName,
  buildAttachmentsArchiveBuffer,
  minioAttachmentStorage,
  sortAttachmentsForArchive,
  type ArchiveEntry,
  type AttachmentObjectStorage,
} from "./daily-report-attachment-archive";
import { sanitizeHtml } from "@/utils/sanitize-html";
import { UserRepository } from "@/modules/users/user.repository";
import { dailyReportAction } from "@/config/constant/daily-report.constant";
import { diffFields, findTankNo } from "@/utils/audit-log";
import type { CreateDailyReportRequest, UpdateDailyReportRequest, ListDailyReportsQuery } from "./daily-report.schema";
import type { DailyReportAttachmentItem, DailyReportListItem, DailyReportListResult } from "./daily-report.types";

const MAX_ATTACHMENTS = 35;
const MAX_FILE_SIZE = 8 * 1024 * 1024; // 8 MB
const ALLOWED_MIME_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const DAILY_REPORT_BLOCKED_STATUSES: ProcessStatusEnum[] = [ProcessStatusEnum.NOT_STARTED, ProcessStatusEnum.COMPLETED];

// Description is rich text: sanitize it like remarks, and reject one that has no text at all
// (an empty editor still produces "<p></p>", which would pass a plain length check).
export function cleanDescription(html: string): string {
  const clean = sanitizeHtml(html) ?? "";
  if (clean.replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").trim() === "") {
    throw new HTTPException(400, { message: "Description is required.", cause: "DESCRIPTION_REQUIRED" });
  }
  return clean;
}

function validateFiles(files: File[]) {
  for (const file of files) {
    if (!ALLOWED_MIME_TYPES.has(file.type)) {
      throw new HTTPException(400, {
        message: `File "${file.name}" has unsupported type ${file.type}. Allowed: jpeg, png, webp.`,
        cause: "INVALID_FILE_TYPE",
      });
    }
    if (file.size > MAX_FILE_SIZE) {
      throw new HTTPException(400, {
        message: `File "${file.name}" exceeds the 8 MB size limit.`,
        cause: "FILE_TOO_LARGE",
      });
    }
  }
}

export class DailyReportService {
  static async createReport(c: Context, data: CreateDailyReportRequest, files: File[], userId: string) {
    // A daily report can be: routine monitoring (tank only), a process report (tank + process),
    // or a general record with no tank at all. The tank is derived from the process when one is
    // supplied so the two columns stay consistent.
    let tankId = data.tankId ?? null;
    const tankProcessId = data.tankProcessId ?? null;

    if (tankProcessId) {
      const tankProcess = await pgsql.tankProcess.findUnique({
        where: { id: tankProcessId },
        select: { tankId: true, status: true },
      });
      if (!tankProcess) throw new HTTPException(404, { message: "Tank process not found", cause: "PROCESS_NOT_FOUND" });

      if (tankId && tankId !== tankProcess.tankId) {
        throw new HTTPException(422, { message: "Tank process does not belong to the provided tank", cause: "PROCESS_TANK_MISMATCH" });
      }
      tankId = tankProcess.tankId;

      if (DAILY_REPORT_BLOCKED_STATUSES.includes(tankProcess.status)) {
        throw new HTTPException(422, {
          message: `Cannot add daily report when process is ${tankProcess.status}`,
          cause: "INVALID_PROCESS_STATUS_FOR_DAILY_REPORT",
        });
      }
    } else if (tankId) {
      const tank = await pgsql.tank.findFirst({ where: { id: tankId, deletedAt: null } });
      if (!tank) throw new HTTPException(404, { message: "Tank not found", cause: "TANK_NOT_FOUND" });
    }

    if (files.length > MAX_ATTACHMENTS) {
      throw new HTTPException(400, {
        message: `Maximum ${MAX_ATTACHMENTS} image attachments are allowed per daily report`,
        cause: "DAILY_REPORT_ATTACHMENT_LIMIT_EXCEEDED",
      });
    }
    validateFiles(files);

    // Process + upload to MinIO outside transaction
    const fileRecords = files.length > 0 ? await Promise.all(files.map((f) => FileService.generateFileRecord(f, "DAILY_REPORT"))) : [];
    if (fileRecords.length > 0) {
      await Promise.all(fileRecords.map((fr) => FileService.uploadFileToStorage(c, fr)));
    }

    const report = await pgsql.$transaction(async (tx) => {
      const created = await tx.dailyReport.create({
        data: {
          tankId,
          tankProcessId,
          reportDate: new Date(data.reportDate),
          description: cleanDescription(data.description),
          remarks: sanitizeHtml(data.remarks),
          inspectorId: data.inspectorId ?? userId,
          pertaminaPicId: data.pertaminaPicId ?? null,
        },
      });

      if (fileRecords.length > 0) {
        const storedFiles = await Promise.all(
          fileRecords.map((fr) =>
            tx.fileStorage.create({
              data: {
                url: fr.url!,
                isUsed: true,
                path: fr.path!,
                meta: fr.metadata!,
                module: "DAILY_REPORT",
                size: fr.size!,
                createdBy: userId,
                mimeType: fr.mimeType ?? null,
              },
              select: { id: true, url: true },
            }),
          ),
        );

        await DailyReportAttachmentRepository.createMany(
          tx,
          storedFiles.map((f, idx) => ({
            dailyReportId: created.id,
            fileStorageId: f.id,
            attachmentUrl: f.url,
            sortOrder: idx,
            caption: data.newFileCaptions?.[idx] ?? undefined,
          })),
        );
      }

      await UserRepository.createActivityLog(tx, {
        userId,
        action: dailyReportAction.CREATE_REPORT,
        metadata: {
          dailyReportId: created.id,
          tankId,
          tankNo: await findTankNo(tx, tankId),
          tankProcessId,
          reportDate: data.reportDate,
          inspectorId: created.inspectorId,
          attachmentsAdded: fileRecords.length,
        },
      });

      return created;
    });

    return DailyReportRepository.findById(report.id);
  }

  static async listReports(query: ListDailyReportsQuery): Promise<DailyReportListResult> {
    const { reports, total } = await DailyReportRepository.findMany(query);
    const totalPages = total > 0 ? Math.ceil(total / query.limit) : 0;

    // Resolved inspector brand for report headers (see repository note).
    const defaultInspectionCompany = await DailyReportRepository.findDefaultInspectionCompany();

    const data: DailyReportListItem[] = reports.map((r) => {
      // The repository already eager-loads the active attachments in the same query,
      // so the availability metadata costs no extra round trip (and no per-row lookup).
      const attachments: DailyReportAttachmentItem[] = (r as any).attachments ?? [];
      return {
        id: r.id,
        tankId: r.tankId,
        tankProcessId: r.tankProcessId,
        reportDate: r.reportDate,
        description: r.description,
        remarks: r.remarks,
        inspectorId: r.inspectorId,
        pertaminaPicId: r.pertaminaPicId,
        aiSuggestedDescription: (r as any).aiSuggestedDescription ?? null,
        createdAt: r.createdAt,
        updatedAt: r.updatedAt,
        inspectionCompany: defaultInspectionCompany,
        tank: r.tank,
        tankProcess: r.tankProcess ?? null,
        inspector: r.inspector ?? null,
        attachments,
        attachmentCount: attachments.length,
        hasAttachments: attachments.length > 0,
      };
    });

    return {
      data,
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages,
        hasNextPage: query.page < totalPages,
        hasPreviousPage: query.page > 1,
      },
    };
  }

  static async getReportById(id: string) {
    const report = await DailyReportRepository.findById(id);
    if (!report) throw new HTTPException(404, { message: "Daily report not found", cause: "REPORT_NOT_FOUND" });

    // Surface the inspector brand at the top level so the report header renders it.
    const inspectionCompany = await DailyReportRepository.findDefaultInspectionCompany();
    return { ...report, inspectionCompany };
  }

  /**
   * Build the attachment ZIP for one daily report.
   *
   * Attachments are resolved through their own `fileStorageId` -> FileStorage.path, so the
   * archive only ever reads objects this report actually owns and never dereferences the
   * stored `attachmentUrl`.
   *
   * The archive is fully assembled before the handler responds, so a storage failure is still
   * a reportable JSON error rather than a half-written download — see
   * buildAttachmentsArchiveBuffer for why this is not streamed.
   */
  static async buildAttachmentsArchive(id: string, storage: AttachmentObjectStorage = minioAttachmentStorage): Promise<{ filename: string; bytes: Uint8Array<ArrayBuffer> }> {
    const report = await DailyReportRepository.findForAttachmentArchive(id);
    if (!report) throw new HTTPException(404, { message: "Daily report not found", cause: "REPORT_NOT_FOUND" });

    const attachments = sortAttachmentsForArchive(report.attachments);
    if (attachments.length === 0) {
      throw new HTTPException(422, {
        message: "This daily report has no attachments to download",
        cause: "NO_DOWNLOADABLE_ATTACHMENTS",
      });
    }

    const entries: ArchiveEntry[] = [];
    for (const [index, attachment] of attachments.entries()) {
      const storageKey = attachment.fileStorage?.path;
      if (!storageKey) {
        console.error(`Daily report attachment is missing storage metadata: reportId=${id} attachmentId=${attachment.id}`);
        throw new HTTPException(422, {
          message: "One or more attachments are missing storage metadata",
          cause: "ATTACHMENT_STORAGE_METADATA_MISSING",
        });
      }
      entries.push({ name: buildArchiveEntryName(attachment, index), storageKey });
    }

    // stat first so an obviously-missing object fails fast, then assemble; a read that dies
    // partway through is caught by the same handler and still becomes a clean 502.
    let bytes: Uint8Array<ArrayBuffer>;
    try {
      await assertArchiveEntriesReadable(entries, storage);
      bytes = await buildAttachmentsArchiveBuffer(entries, storage);
    } catch (err) {
      // Log the object keys (not credentials or signed URLs) so a missing object is traceable.
      console.error(`Daily report attachment storage unavailable: reportId=${id} keys=${entries.map((e) => e.storageKey).join(",")}`, err);
      throw new HTTPException(502, {
        message: "Attachment storage is currently unavailable",
        cause: "ATTACHMENT_STORAGE_UNAVAILABLE",
      });
    }

    return {
      filename: buildArchiveFileName(report.tank?.tankNo, report.reportDate, report.id),
      bytes,
    };
  }

  static async updateReport(c: Context, id: string, data: UpdateDailyReportRequest, newFiles: File[], userId: string) {
    const report = await DailyReportRepository.findById(id);
    if (!report) throw new HTTPException(404, { message: "Daily report not found", cause: "REPORT_NOT_FOUND" });

    // Resolve report context (tank/process) when the caller edits it.
    // undefined = untouched, null = explicitly cleared. The tank is derived from the process
    // so the two columns stay consistent (same rules as create).
    let contextUpdate: { tankId: string | null; tankProcessId: string | null } | undefined;
    if (data.tankId !== undefined || data.tankProcessId !== undefined) {
      const nextTankId = data.tankId !== undefined ? data.tankId : report.tankId;
      const nextProcessId = data.tankProcessId !== undefined ? data.tankProcessId : report.tankProcessId;

      if (nextProcessId) {
        const tankProcess = await pgsql.tankProcess.findUnique({
          where: { id: nextProcessId },
          select: { tankId: true, status: true },
        });
        if (!tankProcess) throw new HTTPException(404, { message: "Tank process not found", cause: "PROCESS_NOT_FOUND" });
        if (nextTankId && nextTankId !== tankProcess.tankId) {
          throw new HTTPException(422, { message: "Tank process does not belong to the provided tank", cause: "PROCESS_TANK_MISMATCH" });
        }
        // only enforce the status gate when assigning a different process
        if (nextProcessId !== report.tankProcessId && DAILY_REPORT_BLOCKED_STATUSES.includes(tankProcess.status)) {
          throw new HTTPException(422, {
            message: `Cannot add daily report when process is ${tankProcess.status}`,
            cause: "INVALID_PROCESS_STATUS_FOR_DAILY_REPORT",
          });
        }
        contextUpdate = { tankId: tankProcess.tankId, tankProcessId: nextProcessId };
      } else if (nextTankId) {
        const tank = await pgsql.tank.findFirst({ where: { id: nextTankId, deletedAt: null } });
        if (!tank) throw new HTTPException(404, { message: "Tank not found", cause: "TANK_NOT_FOUND" });
        contextUpdate = { tankId: nextTankId, tankProcessId: null };
      } else {
        contextUpdate = { tankId: null, tankProcessId: null };
      }
    }

    const activeAttachments = await DailyReportAttachmentRepository.findActiveByDailyReportId(id);
    const removedIds = data.removedAttachmentIds ?? [];
    const captions = data.captions ?? [];
    const sortOrders = data.sortOrders ?? [];

    const countAfterRemoval = activeAttachments.length - removedIds.filter((rid) => activeAttachments.some((a) => a.id === rid)).length;
    const newTotal = countAfterRemoval + newFiles.length;

    if (newTotal > MAX_ATTACHMENTS) {
      throw new HTTPException(400, {
        message: `Maximum ${MAX_ATTACHMENTS} image attachments are allowed per daily report`,
        cause: "DAILY_REPORT_ATTACHMENT_LIMIT_EXCEEDED",
      });
    }
    validateFiles(newFiles);

    // Get fileStorageIds for files being removed
    const removedAttachments = removedIds.length > 0 ? await DailyReportAttachmentRepository.findActiveByIds(removedIds, id) : [];
    const removedFileStorageIds = removedAttachments.map((a) => a.fileStorageId);

    // Process + upload new files outside transaction
    const fileRecords = newFiles.length > 0 ? await Promise.all(newFiles.map((f) => FileService.generateFileRecord(f, "DAILY_REPORT"))) : [];
    if (fileRecords.length > 0) {
      await Promise.all(fileRecords.map((fr) => FileService.uploadFileToStorage(c, fr)));
    }

    await pgsql.$transaction(async (tx) => {
      // What this request really changes, for the audit entry written at the end.
      const description = data.description !== undefined ? cleanDescription(data.description) : undefined;
      const remarks = data.remarks !== undefined ? sanitizeHtml(data.remarks) : undefined;
      const scalarChanges = diffFields(
        {
          reportDate: report.reportDate.toISOString().slice(0, 10),
          tankId: report.tankId,
          tankProcessId: report.tankProcessId,
          inspectorId: report.inspectorId,
          pertaminaPicId: report.pertaminaPicId,
        },
        {
          reportDate: data.reportDate ? new Date(data.reportDate).toISOString().slice(0, 10) : undefined,
          tankId: contextUpdate?.tankId,
          tankProcessId: contextUpdate?.tankProcessId,
          inspectorId: data.inspectorId,
          pertaminaPicId: data.pertaminaPicId,
        },
      );
      const changedFields = Object.keys(scalarChanges);
      if (description !== undefined && description !== report.description) changedFields.push("description");
      if (remarks !== undefined && (remarks ?? null) !== (report.remarks ?? null)) changedFields.push("remarks");
      if (removedAttachments.length > 0 || fileRecords.length > 0) changedFields.push("attachments");
      if (captions.some((cap) => activeAttachments.some((a) => a.id === cap.attachmentId && (a.caption ?? "") !== (cap.caption ?? "")))) changedFields.push("captions");
      if (sortOrders.some((so) => activeAttachments.some((a) => a.id === so.attachmentId && a.sortOrder !== so.sortOrder))) changedFields.push("photoOrder");

      // Soft-delete removed attachments + mark files as unused
      if (removedIds.length > 0) {
        await DailyReportAttachmentRepository.softDeleteByIds(tx, removedIds, id);
        if (removedFileStorageIds.length > 0) {
          await tx.fileStorage.updateMany({
            where: { id: { in: removedFileStorageIds } },
            data: { isUsed: false },
          });
        }
      }

      // Create new FileStorage + DailyReportAttachment records
      if (fileRecords.length > 0) {
        const nextSortOrder = countAfterRemoval;
        const storedFiles = await Promise.all(
          fileRecords.map((fr) =>
            tx.fileStorage.create({
              data: {
                url: fr.url!,
                isUsed: true,
                path: fr.path!,
                meta: fr.metadata!,
                module: "DAILY_REPORT",
                size: fr.size!,
                createdBy: userId,
                mimeType: fr.mimeType ?? null,
              },
              select: { id: true, url: true },
            }),
          ),
        );

        await DailyReportAttachmentRepository.createMany(
          tx,
          storedFiles.map((f, idx) => ({
            dailyReportId: id,
            fileStorageId: f.id,
            attachmentUrl: f.url,
            sortOrder: nextSortOrder + idx,
          })),
        );
      }

      // Update captions for existing attachments
      if (captions.length > 0) {
        await DailyReportAttachmentRepository.updateCaptions(tx, captions, id);
      }

      // Update sort orders for drag-reordered attachments
      if (sortOrders.length > 0) {
        await DailyReportAttachmentRepository.updateSortOrders(tx, sortOrders, id);
      }

      // Update DailyReport fields
      await tx.dailyReport.update({
        where: { id },
        data: {
          ...(contextUpdate ?? {}),
          ...(data.reportDate && { reportDate: new Date(data.reportDate) }),
          ...(description !== undefined && { description }),
          ...(remarks !== undefined && { remarks }),
          ...(data.inspectorId !== undefined && { inspectorId: data.inspectorId }),
          ...(data.pertaminaPicId !== undefined && { pertaminaPicId: data.pertaminaPicId }),
        },
      });

      // A PATCH that leaves everything as it was is not a change worth recording.
      if (changedFields.length > 0) {
        const tankId = contextUpdate ? contextUpdate.tankId : report.tankId;
        await UserRepository.createActivityLog(tx, {
          userId,
          action: dailyReportAction.UPDATE_REPORT,
          metadata: {
            dailyReportId: id,
            tankId,
            tankNo: await findTankNo(tx, tankId),
            changedFields,
            changes: scalarChanges,
            attachmentsAdded: fileRecords.length,
            attachmentsRemoved: removedAttachments.length,
          },
        });
      }
    });

    return DailyReportRepository.findById(id);
  }

  static async deleteReport(id: string, actorUserId: string) {
    const report = await DailyReportRepository.findById(id);
    if (!report) throw new HTTPException(404, { message: "Daily report not found", cause: "REPORT_NOT_FOUND" });

    // One transaction: the report, its photos and the files' "in use" flag change together. The
    // files are only flagged unused here; the file-cleanup worker removes them from storage later,
    // so nothing is lost if the delete is rolled back.
    await pgsql.$transaction(async (tx) => {
      await DailyReportRepository.softDelete(id, tx);
      const fileStorageIds = await DailyReportAttachmentRepository.softDeleteAllForReport(tx, id);
      if (fileStorageIds.length > 0) {
        await tx.fileStorage.updateMany({ where: { id: { in: fileStorageIds } }, data: { isUsed: false } });
      }
      await UserRepository.createActivityLog(tx, {
        userId: actorUserId,
        action: dailyReportAction.DELETE_REPORT,
        metadata: {
          dailyReportId: id,
          tankId: report.tankId,
          tankNo: report.tank?.tankNo ?? null,
          tankProcessId: report.tankProcessId,
          reportDate: report.reportDate.toISOString().slice(0, 10),
          attachmentsRemoved: fileStorageIds.length,
        },
      });
    });
  }

  static async listTankOptions() {
    return DailyReportRepository.findTankOptions();
  }

  static async listTankProcessOptions(tankId: string) {
    const tank = await pgsql.tank.findFirst({ where: { id: tankId, deletedAt: null }, select: { id: true } });
    if (!tank) throw new HTTPException(404, { message: "Tank not found", cause: "TANK_NOT_FOUND" });
    return DailyReportRepository.findTankProcessOptions(tankId);
  }
}
