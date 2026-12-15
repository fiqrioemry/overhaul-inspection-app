import { HTTPException } from "hono/http-exception";
import { pgsql } from "@/lib/database";
import { Prisma, ProcessStatusEnum } from "generated/prisma";
import { TankProcessRepository } from "./tank-process.repository";
import { flattenProcessRef, withProcessRef } from "./process-ref";
import { UserRepository } from "@/modules/users/user.repository";
import { tankProcessAction, tankProcessErrorMessage } from "@/config/constant/tank-process.constant";
import { UpdateProcessStatusRequest, UpdateProcessDatesRequest, CorrectProcessStatusRequest } from "./tank-process.schema";

const ALLOWED_STATUS_TRANSITIONS: Partial<Record<ProcessStatusEnum, ProcessStatusEnum[]>> = {
  [ProcessStatusEnum.NOT_STARTED]: [ProcessStatusEnum.IN_PROGRESS],
  [ProcessStatusEnum.IN_PROGRESS]: [ProcessStatusEnum.COMPLETED, ProcessStatusEnum.NOT_STARTED],
  [ProcessStatusEnum.COMPLETED]: [],
};

// Statuses that may skip the normal guarded completion and complete a process directly.
// This is an intentional shortcut — it must never be widened to include a status the
// normal ALLOWED_STATUS_TRANSITIONS flow wouldn't eventually allow.
export const DIRECT_COMPLETE_ELIGIBLE_STATUSES: ProcessStatusEnum[] = [ProcessStatusEnum.NOT_STARTED, ProcessStatusEnum.IN_PROGRESS];

/**
 * Timestamps a manually corrected process must end up with, derived entirely on the server —
 * the correction endpoint accepts no dates from the client.
 *
 *   NOT_STARTED -> both cleared, the process never ran
 *   IN_PROGRESS -> keep startDate (or stamp it now), clear finishDate
 *   COMPLETED   -> keep startDate (or stamp it now), finishDate = now
 *
 * `now` is passed in so one timestamp is shared by every field written in the same correction.
 */
export function resolveCorrectedTimestamps(
  targetStatus: ProcessStatusEnum,
  current: { startDate: Date | null; finishDate: Date | null },
  now: Date,
): { startDate: Date | null; finishDate: Date | null } {
  if (targetStatus === ProcessStatusEnum.NOT_STARTED) {
    return { startDate: null, finishDate: null };
  }
  const startDate = current.startDate ?? now;
  if (targetStatus === ProcessStatusEnum.COMPLETED) {
    return { startDate, finishDate: now };
  }
  return { startDate, finishDate: null };
}

export class TankProcessService {
  static async getProcessById(id: string) {
    const process = await TankProcessRepository.findById(id);
    if (!process) {
      throw new HTTPException(404, { message: "Process not found", cause: "PROCESS_NOT_FOUND" });
    }
    return withProcessRef(process);
  }

  static async updateStatus(id: string, data: UpdateProcessStatusRequest) {
    const process = await TankProcessRepository.findById(id);
    if (!process) {
      throw new HTTPException(404, { message: "Process not found", cause: "PROCESS_NOT_FOUND" });
    }

    const allowed = ALLOWED_STATUS_TRANSITIONS[process.status] ?? [];
    if (!allowed.includes(data.status)) {
      throw new HTTPException(422, {
        message: `Cannot transition from ${process.status} to ${data.status}`,
        cause: "INVALID_STATUS_TRANSITION",
      });
    }

    const now = new Date();
    const updated = await TankProcessRepository.updateStatus(id, {
      status: data.status,
      ...(data.status === ProcessStatusEnum.IN_PROGRESS && !process.startDate && { startDate: data.startDate ? new Date(data.startDate) : now }),
      ...(data.finishDate !== undefined ? { finishDate: data.finishDate ? new Date(data.finishDate) : null } : data.status === ProcessStatusEnum.COMPLETED && { finishDate: now }),
      ...(data.remarks && { remarks: data.remarks }),
    });
    return flattenProcessRef(updated);
  }

  // Direct-completion shortcut: transitions NOT_STARTED / IN_PROGRESS
  // straight to COMPLETED in one operation, skipping the normal transition guard.
  static async completeDirect(id: string) {
    const process = await TankProcessRepository.findById(id);
    if (!process) {
      throw new HTTPException(404, { message: "Process not found", cause: "PROCESS_NOT_FOUND" });
    }

    // Idempotent: retrying an already-completed process returns its current state unchanged
    // instead of erroring, so a duplicate/replayed request never overwrites the original completedAt.
    if (process.status === ProcessStatusEnum.COMPLETED) {
      return withProcessRef(process);
    }

    if (!DIRECT_COMPLETE_ELIGIBLE_STATUSES.includes(process.status)) {
      throw new HTTPException(422, {
        message: `Cannot directly complete process: status is ${process.status}.`,
        cause: "INVALID_STATUS_TRANSITION",
      });
    }

    const now = new Date();
    const completed = await TankProcessRepository.updateStatus(id, {
      status: ProcessStatusEnum.COMPLETED,
      startDate: process.startDate ?? now,
      finishDate: now,
    });
    return flattenProcessRef(completed);
  }

  /**
   * Manual status correction for one tank process — an administrative repair for a status that
   * was recorded wrongly, not a workflow step. It intentionally allows any transition between
   * the workflow statuses, including backwards ones such as COMPLETED -> IN_PROGRESS, and
   * therefore skips the dependency guards that updateStatus enforces. Those guards remain in
   * force for the normal workflow.
   *
   * Scope is deliberately narrow: this touches the selected process row and nothing else.
   * Sibling processes are all left as they are.
   */
  static async correctStatusManually(tankId: string, processId: string, data: CorrectProcessStatusRequest, actorUserId: string) {
    const process = await TankProcessRepository.findByIdWithOwner(processId);
    if (!process) {
      throw new HTTPException(404, { message: "Process not found", cause: "PROCESS_NOT_FOUND" });
    }
    // A process reached through the wrong tank, or one whose tank has been soft-deleted,
    // is treated as absent rather than as a different error — from this route it does not exist.
    if (process.tankId !== tankId) {
      throw new HTTPException(404, { message: "Process not found for this tank", cause: "PROCESS_TANK_MISMATCH" });
    }
    if (process.tank.deletedAt) {
      throw new HTTPException(404, { message: "Process not found for this tank", cause: "PROCESS_NOT_ACTIVE" });
    }

    // Stale read: the row moved on after the client rendered the dialog. Reject rather than
    // clobber the newer value; the client refreshes and the operator decides again.
    if (process.status !== data.expectedCurrentStatus) {
      throw new HTTPException(409, {
        message: tankProcessErrorMessage.STALE_PROCESS_STATUS,
        cause: "PROCESS_STATUS_CONFLICT",
      });
    }

    // Duplicate/retried submission of a correction that already landed. Return the row untouched
    // so a replay cannot re-stamp finishDate — same idempotency convention as completeDirect.
    if (process.status === data.targetStatus) {
      return TankProcessService.getProcessById(processId);
    }

    await pgsql.$transaction(async (tx: Prisma.TransactionClient) => {
      const now = new Date();
      const timestamps = resolveCorrectedTimestamps(data.targetStatus, process, now);

      // Compare-and-set: between the read above and this write another request may have changed
      // the status, and updateMany matching zero rows is how that race surfaces.
      const written = await TankProcessRepository.updateStatusIfCurrent(tx, processId, data.expectedCurrentStatus, {
        status: data.targetStatus,
        ...timestamps,
      });
      if (written === 0) {
        throw new HTTPException(409, {
          message: tankProcessErrorMessage.STALE_PROCESS_STATUS,
          cause: "PROCESS_STATUS_CONFLICT",
        });
      }

      // Same transaction as the write: a correction is never recorded without its audit entry,
      // and an audit entry never survives a rolled-back correction.
      await UserRepository.createActivityLog(tx, {
        userId: actorUserId,
        action: tankProcessAction.MANUAL_STATUS_CORRECTION,
        metadata: {
          source: "MANUAL_STATUS_CORRECTION",
          tankProcessId: processId,
          tankId,
          previousStatus: data.expectedCurrentStatus,
          newStatus: data.targetStatus,
          changedAt: now.toISOString(),
        },
      });
    });

    return TankProcessService.getProcessById(processId);
  }

  static async updateDates(id: string, data: UpdateProcessDatesRequest) {
    const process = await TankProcessRepository.findById(id);
    if (!process) {
      throw new HTTPException(404, { message: "Process not found", cause: "PROCESS_NOT_FOUND" });
    }
    if (!process.startDate) {
      throw new HTTPException(422, {
        message: "Cannot set dates before the process has started. Use the Start Process action first.",
        cause: "PROCESS_NOT_STARTED",
      });
    }

    const updated = await TankProcessRepository.updateDates(id, {
      startDate: new Date(data.startDate),
      finishDate: data.finishDate ? new Date(data.finishDate) : null,
    });
    return flattenProcessRef(updated);
  }

  // Removes a mistakenly-added process from a tank's workflow. Only allowed while the
  // process is still NOT_STARTED. Inspection requests/test records/daily reports are additionally checked
  // directly since those only SetNull on delete (they would otherwise be silently orphaned).
  static async deleteProcess(id: string, actorUserId: string) {
    const process = await TankProcessRepository.findById(id);
    if (!process) {
      throw new HTTPException(404, { message: "Process not found", cause: "PROCESS_NOT_FOUND" });
    }

    if (process.status !== ProcessStatusEnum.NOT_STARTED) {
      throw new HTTPException(422, {
        message: `Cannot remove process: status is ${process.status}. Only a process that has not started can be removed.`,
        cause: "PROCESS_ALREADY_STARTED",
      });
    }

    const [inspectionRequestsCount, testRecordsCount, dailyReportsCount] = await Promise.all([
      pgsql.inspectionRequest.count({ where: { tankProcessId: id, deletedAt: null } }),
      pgsql.testRecord.count({ where: { tankProcessId: id } }),
      pgsql.dailyReport.count({ where: { tankProcessId: id, deletedAt: null } }),
    ]);
    const linkedRecords = inspectionRequestsCount + testRecordsCount + dailyReportsCount;
    if (linkedRecords > 0) {
      throw new HTTPException(422, {
        message: "Cannot remove process: it already has inspection requests, test records, or daily reports linked to it.",
        cause: "PROCESS_HAS_LINKED_RECORDS",
      });
    }

    await pgsql.$transaction(async (tx) => {
      await TankProcessRepository.delete(id, tx);
      await UserRepository.createActivityLog(tx, {
        userId: actorUserId,
        action: tankProcessAction.DELETE_PROCESS,
        metadata: {
          tankId: process.tankId,
          tankNo: process.tank.tankNo,
          tankProcessId: id,
          processTemplateId: process.processTemplateId,
          name: process.processTemplate.name,
          sequenceOrder: process.sequenceOrder,
          status: process.status,
        },
      });
    });
  }
}
