import { HTTPException } from "hono/http-exception";
import { Context } from "hono";
import { Prisma, TankCategoryEnum } from "generated/prisma";
import { pgsql } from "@/lib/database";
import { TankRepository } from "./tank.repository";
import { TankAttachmentRepository } from "./tank-attachment.repository";
import { assertAllowedDocumentFile } from "@/modules/files/document-file.rules";
import { FileService } from "@/modules/files/file.service";
import { ProcessGenerationService } from "@/services/process-generation.service";
import { UserRepository } from "@/modules/users/user.repository";
import { diffFields } from "@/utils/audit-log";
import { tankAction } from "@/config/constant/tank.constant";
import { withProcessRef } from "@/modules/tank-processes/process-ref";
import { CreateTankRequest, ListTanksQuery, UpdateTankRequest } from "./tank.schema";
import type { TankListItem, TankListResult } from "./tank.types";

const MAX_ATTACHMENTS = 10;
const MAX_FILE_SIZE = 15 * 1024 * 1024; // 15 MB

function validateDocumentFiles(files: File[]) {
  if (files.length > MAX_ATTACHMENTS) {
    throw new HTTPException(400, {
      message: `Maximum ${MAX_ATTACHMENTS} document attachments are allowed per tank`,
      cause: "TANK_ATTACHMENT_LIMIT_EXCEEDED",
    });
  }
  for (const file of files) assertAllowedDocumentFile(file, MAX_FILE_SIZE);
}

function assertYearRange(startYear: number | null | undefined, endYear: number | null | undefined) {
  if (startYear != null && endYear != null && endYear < startYear) {
    throw new HTTPException(422, { message: "End year cannot be earlier than start year", cause: "INVALID_YEAR_RANGE" });
  }
}

// Maps the DB-level partial unique index violation (tanks_tank_no_active_unique) — which can
// still fire under a concurrent create/update race — to a clear 409 instead of a 500.
function rethrowTankNoConflict(err: unknown): never {
  if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
    throw new HTTPException(409, { message: "Tank No sudah digunakan oleh tank aktif", cause: "TANK_NO_EXISTS" });
  }
  throw err;
}

export class TankService {
  // Creates the tank. An OVERHAUL tank also gets its default process workflow (TankProcess rows)
  // in the same transaction; a NON_OVERHAUL tank starts without one, and
  // processes can be generated or added later from the tank page.
  static async createTank(data: CreateTankRequest, createdBy: string, c?: Context, files: File[] = []) {
    // Only active tanks (deleted_at IS NULL) block a tank_no; soft-deleted numbers are reusable.
    const existing = await TankRepository.findActiveByTankNo(data.tankNo);
    if (existing) {
      throw new HTTPException(409, { message: "Tank No sudah digunakan oleh tank aktif", cause: "TANK_NO_EXISTS" });
    }

    validateDocumentFiles(files);
    assertYearRange(data.startYear, data.endYear);

    // Process + upload document attachments to MinIO outside the transaction.
    const fileRecords = files.length > 0 && c
      ? await Promise.all(files.map((f) => FileService.generateFileRecord(f, "TANK")))
      : [];
    if (fileRecords.length > 0 && c) {
      await Promise.all(fileRecords.map((fr) => FileService.uploadFileToStorage(c, fr)));
    }

    const tank = await pgsql.$transaction(async (tx) => {
      const newTank = await tx.tank.create({
        data: {
          tankNo: data.tankNo, // uniqueness re-checked at DB level by tanks_tank_no_active_unique
          location: data.location,
          capacityM3: data.capacityM3,
          service: data.service,
          diameterMm: data.diameterMm,
          heightMm: data.heightMm,
          shellCourseCount: data.shellCourseCount,
          category: data.category,
          qcInspector: data.qcInspector,
          contractorName: data.contractorName,
          startYear: data.startYear,
          endYear: data.endYear,
          createdBy,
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
                module: "TANK",
                size: fr.size!,
                createdBy,
                mimeType: fr.mimeType ?? null,
              },
              select: { id: true, url: true },
            }),
          ),
        );

        await TankAttachmentRepository.createMany(
          tx,
          storedFiles.map((f, idx) => ({
            tankId: newTank.id,
            fileStorageId: f.id,
            attachmentUrl: f.url,
            sortOrder: idx,
            caption: data.newFileCaptions?.[idx] ?? undefined,
          })),
        );
      }

      if (data.shellCourses && data.shellCourses.length > 0) {
        await tx.tankShellCourse.createMany({
          data: data.shellCourses.map((sc) => ({
            tankId: newTank.id,
            courseNo: sc.courseNo,
            thicknessMm: sc.thicknessMm,
            plateDimension: sc.plateDimension,
            remarks: sc.remarks,
          })),
        });
      }

      if (data.category === TankCategoryEnum.OVERHAUL) {
        await ProcessGenerationService.generateProcessesForTank(tx, newTank.id);
      }

      return newTank;
    }).catch(rethrowTankNoConflict);

    return TankRepository.findById(tank.id);
  }

  static async listTanks(query: ListTanksQuery): Promise<TankListResult> {
    const { tanks, total } = await TankRepository.findMany(query);
    const totalPages = total > 0 ? Math.ceil(total / query.limit) : 0;

    const data: TankListItem[] = tanks.map((t) => ({
      id: t.id,
      tankNo: t.tankNo,
      category: t.category,
      qcInspector: t.qcInspector,
      contractorName: t.contractorName,
      startYear: t.startYear,
      endYear: t.endYear,
      location: t.location,
      capacityM3: t.capacityM3,
      service: t.service,
      diameterMm: t.diameterMm,
      heightMm: t.heightMm,
      shellCourseCount: t.shellCourseCount,
      createdAt: t.createdAt,
      updatedAt: t.updatedAt,
      _count: t._count,
    }));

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

  static async getTankById(id: string) {
    const tank = await TankRepository.findById(id);
    if (!tank) {
      throw new HTTPException(404, { message: "Tank not found", cause: "TANK_NOT_FOUND" });
    }
    return tank;
  }

  static async getTankProcesses(id: string) {
    await this.getTankById(id);
    const processes = await TankRepository.findProcesses(id);
    return processes.map(withProcessRef);
  }

  // Populates missing processes on an existing tank. Idempotent (unique [tankId,
  // processTemplateId]). With processTemplateIds omitted it generates the default set; with it
  // provided it generates exactly those templates (any number of them, in one transaction) —
  // this backs the "Add Process" action. Templates that are unknown, inactive or already on the
  // tank are skipped, so `generated` can be lower than `requested`.
  static async generateProcesses(id: string, processTemplateIds: string[] | undefined, actorUserId: string) {
    const tank = await this.getTankById(id);
    if (processTemplateIds && processTemplateIds.length === 0) {
      throw new HTTPException(422, { message: "Select at least one process", cause: "NO_PROCESS_SELECTED" });
    }
    const generated = await pgsql.$transaction(async (tx) => {
      const before = await tx.tankProcess.findMany({ where: { tankId: id }, select: { id: true } });
      const count = await ProcessGenerationService.generateProcessesForTank(tx, id, processTemplateIds);

      // Nothing new on the tank (everything already there) means nothing to record.
      if (count > 0) {
        const added = await tx.tankProcess.findMany({
          where: { tankId: id, id: { notIn: before.map((p) => p.id) } },
          select: { id: true, sequenceOrder: true, processTemplate: { select: { name: true } } },
          orderBy: { sequenceOrder: "asc" },
        });
        await UserRepository.createActivityLog(tx, {
          userId: actorUserId,
          action: tankAction.GENERATE_PROCESSES,
          metadata: {
            tankId: id,
            tankNo: tank.tankNo,
            requested: processTemplateIds ? new Set(processTemplateIds).size : null,
            generated: count,
            processes: added.map((p) => ({ id: p.id, name: p.processTemplate.name, sequenceOrder: p.sequenceOrder })),
          },
        });
      }
      return count;
    });
    return { generated, requested: processTemplateIds ? new Set(processTemplateIds).size : null };
  }

  // Candidate templates for the "Add Process" action: active templates not already on the tank.
  static async getAvailableTemplates(id: string) {
    await this.getTankById(id);
    return TankRepository.findAvailableTemplates(id);
  }

  static async updateTank(id: string, data: UpdateTankRequest, actorUserId: string) {
    const tank = await TankRepository.findById(id);
    if (!tank) {
      throw new HTTPException(404, { message: "Tank not found", cause: "TANK_NOT_FOUND" });
    }

    if (data.tankNo && data.tankNo !== tank.tankNo) {
      // Ignore soft-deleted rows and exclude this tank itself; only an active duplicate blocks.
      const existing = await TankRepository.findActiveByTankNo(data.tankNo, id);
      if (existing) {
        throw new HTTPException(409, { message: "Tank No sudah digunakan oleh tank aktif", cause: "TANK_NO_EXISTS" });
      }
    }

    // A field left out of the PATCH keeps its stored value, so the range is checked on the result.
    assertYearRange(data.startYear !== undefined ? data.startYear : tank.startYear, data.endYear !== undefined ? data.endYear : tank.endYear);

    const { shellCourses, ...scalars } = data;

    // What this request really changes, for the audit entry. A tank whose shell courses are replaced
    // gets shellCourseCount from the new set (see the write below), so that is the value compared.
    const changes = diffFields(
      {
        tankNo: tank.tankNo,
        location: tank.location,
        service: tank.service,
        category: tank.category,
        capacityM3: tank.capacityM3,
        diameterMm: tank.diameterMm,
        heightMm: tank.heightMm,
        shellCourseCount: tank.shellCourseCount,
        qcInspector: tank.qcInspector,
        contractorName: tank.contractorName,
        startYear: tank.startYear,
        endYear: tank.endYear,
      },
      { ...scalars, ...(shellCourses !== undefined && { shellCourseCount: shellCourses.length }) },
    );
    const changedFields = Object.keys(changes);
    const courseRows = (rows: Array<{ thicknessMm?: number | null; plateDimension?: string | null; remarks?: string | null }>) =>
      rows.map((r, idx) => ({ courseNo: idx + 1, thicknessMm: r.thicknessMm ?? null, plateDimension: r.plateDimension ?? null, remarks: r.remarks ?? null }));
    const coursesBefore = courseRows(tank.shellCourses);
    const coursesAfter = shellCourses && courseRows(shellCourses);
    const coursesChanged = coursesAfter !== undefined && JSON.stringify(coursesBefore) !== JSON.stringify(coursesAfter);
    if (coursesChanged) changedFields.push("shellCourses");

    // When shellCourses is omitted, leave the existing set untouched. When provided,
    // replace it wholesale (add / edit / remove) and keep shellCourseCount in sync.
    const updated = await pgsql
      .$transaction(async (tx) => {
        if (shellCourses !== undefined) {
          await tx.tankShellCourse.deleteMany({ where: { tankId: id } });
          if (shellCourses.length > 0) {
            await tx.tankShellCourse.createMany({
              data: shellCourses.map((sc, idx) => ({
                tankId: id,
                // Normalise course numbering so removals don't leave gaps.
                courseNo: idx + 1,
                thicknessMm: sc.thicknessMm,
                plateDimension: sc.plateDimension,
                remarks: sc.remarks,
              })),
            });
          }
        }
        const row = await tx.tank.update({
          where: { id },
          data: shellCourses === undefined ? scalars : { ...scalars, shellCourseCount: shellCourses.length },
        });

        // A PATCH that leaves everything as it was is not a change worth recording.
        if (changedFields.length > 0) {
          await UserRepository.createActivityLog(tx, {
            userId: actorUserId,
            action: tankAction.UPDATE_TANK,
            metadata: {
              tankId: id,
              tankNo: row.tankNo,
              changedFields,
              changes,
              ...(coursesChanged && { shellCourses: { from: coursesBefore, to: coursesAfter } }),
            },
          });
        }
        return row;
      })
      .catch(rethrowTankNoConflict);

    return shellCourses === undefined ? updated : TankRepository.findById(id);
  }

  static async deleteTank(id: string) {
    const tank = await TankRepository.findById(id);
    if (!tank) {
      throw new HTTPException(404, { message: "Tank not found", cause: "TANK_NOT_FOUND" });
    }
    await TankRepository.softDelete(id);
  }
}
