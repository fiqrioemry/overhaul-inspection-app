import { pgsql } from "@/lib/database";
import {
  FindingStatusEnum,
  InspectionRequestStatusEnum,
  ProcessStatusEnum,
  TankCategoryEnum,
  TankLocationEnum,
} from "generated/prisma";
import type {
  DailyActivitySummary,
  DashboardSummary,
  FindingSummary,
  InProcessInspectionRequests,
  TankProgressDisplayProcess,
  TankProgressItem,
  TankProgressProcess,
  TanksByLocation,
  TestSummary,
} from "./dashboard.types";

/**
 * The process a Tank Progress row names, resolved server-side so the client renders one value
 * rather than re-deriving it.
 *
 * - Every process completed -> the process with the highest sequenceOrder, i.e. the last step
 *   of the workflow. Ties break on id so the pick is stable across requests; ordering never
 *   depends on updatedAt, completion time or the order the database happened to return.
 * - Otherwise -> the first process still in progress, in sequence order. This is exactly the
 *   rule the dashboard already applied client-side.
 * - No processes, or none in progress -> null, and the row renders its existing empty state.
 *
 * sequenceOrder is NOT NULL on tank_processes, but a missing value is still sorted last rather
 * than allowed to poison the comparison.
 */
export function resolveDisplayProcess(processes: TankProgressProcess[]): TankProgressDisplayProcess | null {
  if (processes.length === 0) return null;

  const toDisplay = (p: TankProgressProcess): TankProgressDisplayProcess => ({
    id: p.id,
    name: p.name,
    sequenceOrder: p.sequenceOrder,
    status: p.status,
  });

  const allCompleted = processes.every((p) => p.status === ProcessStatusEnum.COMPLETED);
  if (allCompleted) {
    const final = processes.reduce((best, candidate) => {
      const bestOrder = Number.isFinite(best.sequenceOrder) ? best.sequenceOrder : -Infinity;
      const candidateOrder = Number.isFinite(candidate.sequenceOrder) ? candidate.sequenceOrder : -Infinity;
      if (candidateOrder !== bestOrder) return candidateOrder > bestOrder ? candidate : best;
      return candidate.id > best.id ? candidate : best;
    });
    return toDisplay(final);
  }

  const current = processes.find((p) => p.status === ProcessStatusEnum.IN_PROGRESS);
  return current ? toDisplay(current) : null;
}

/** Response key per TankLocationEnum member. Drives the zero-filled default below. */
const LOCATION_RESPONSE_KEY: Record<TankLocationEnum, keyof TanksByLocation> = {
  [TankLocationEnum.SUNGAI_GERONG]: "sungaiGerong",
  [TankLocationEnum.PLADJU]: "pladju",
};

/**
 * Fold grouped rows onto a zero-filled record, so a location with no tanks still reports 0
 * rather than dropping out of the response entirely. Rows with a NULL location land on
 * `unassigned` so no tank is lost from the breakdown.
 */
export function foldTankLocationCounts(rows: Array<{ location: TankLocationEnum | null; _count: { _all: number } }>): TanksByLocation {
  const byLocation: TanksByLocation = { sungaiGerong: 0, pladju: 0, unassigned: 0 };
  for (const row of rows) {
    if (!row.location) {
      byLocation.unassigned = row._count._all;
      continue;
    }
    byLocation[LOCATION_RESPONSE_KEY[row.location]] = row._count._all;
  }
  return byLocation;
}

/**
 * One grouped query instead of a count per location. Scoped to category OVERHAUL so the
 * breakdown is the `tanks.underOverhaul` figure split per site — the dashboard shows the two
 * side by side and they must agree. Tanks with a NULL location are kept under `unassigned`
 * rather than dropped, so the values always sum back to `underOverhaul`.
 */
async function countUnderOverhaulTanksByLocation(): Promise<TanksByLocation> {
  const grouped = await pgsql.tank.groupBy({
    by: ["location"],
    where: { deletedAt: null, category: TankCategoryEnum.OVERHAUL },
    _count: { _all: true },
  });
  return foldTankLocationCounts(grouped);
}

export class DashboardService {
  static async getSummary(): Promise<DashboardSummary> {
    const [
      totalTanks,
      operationalTanks,
      underOverhaulTanks,
      completedTanks,
      underOverhaulByLocation,
      openFindings,
      criticalFindings,
      pendingRequests,
      totalProcesses,
      completedProcesses,
    ] = await Promise.all([
      pgsql.tank.count({ where: { deletedAt: null } }),
      pgsql.tank.count({ where: { deletedAt: null, category: TankCategoryEnum.NON_OVERHAUL } }),
      pgsql.tank.count({ where: { deletedAt: null, category: TankCategoryEnum.OVERHAUL } }),
      // Overhaul tanks with at least one process where no process is left unfinished.
      pgsql.tank.count({
        where: {
          deletedAt: null,
          category: TankCategoryEnum.OVERHAUL,
          processes: { some: {}, none: { status: { not: ProcessStatusEnum.COMPLETED } } },
        },
      }),
      countUnderOverhaulTanksByLocation(),
      pgsql.finding.count({ where: { status: FindingStatusEnum.OPEN, deletedAt: null } }),
      pgsql.finding.count({ where: { status: FindingStatusEnum.OPEN, severity: "CRITICAL", deletedAt: null } }),
      pgsql.inspectionRequest.count({ where: { status: { not: InspectionRequestStatusEnum.PASSED }, deletedAt: null } }),
      pgsql.tankProcess.count({}),
      pgsql.tankProcess.count({ where: { status: ProcessStatusEnum.COMPLETED } }),
    ]);

    return {
      tanks: {
        total: totalTanks,
        operational: operationalTanks,
        underOverhaul: underOverhaulTanks,
        completed: completedTanks,
        byLocation: underOverhaulByLocation,
      },
      processes: { total: totalProcesses, completed: completedProcesses },
      findings: { open: openFindings, critical: criticalFindings },
      inspectionRequests: { pending: pendingRequests },
    };
  }

  static async getTankProgress(): Promise<TankProgressItem[]> {
    const tanks = await pgsql.tank.findMany({
      where: { deletedAt: null, category: TankCategoryEnum.OVERHAUL },
      orderBy: { createdAt: "desc" },
      take: 50,
      select: {
        id: true,
        tankNo: true,
        location: true,
        service: true,
        category: true,
        qcInspector: true,
        contractorName: true,
        createdAt: true,
        processes: {
          orderBy: { sequenceOrder: "asc" },
          select: { id: true, name: true, type: true, sequenceOrder: true, status: true },
        },
        _count: { select: { findings: { where: { deletedAt: null } } } },
      },
    });

    return tanks.map((tank) => {
      const total = tank.processes.length;
      const completed = tank.processes.filter((p) => p.status === ProcessStatusEnum.COMPLETED).length;
      const progress = total > 0 ? Math.round((completed / total) * 100) : 0;
      const allProcessesCompleted = total > 0 && completed === total;
      return {
        ...tank,
        progress,
        allProcessesCompleted,
        displayProcess: resolveDisplayProcess(tank.processes),
      };
    });
  }

  static async getFindingSummary(): Promise<FindingSummary> {
    const [byStatus, bySeverity, recentFindings] = await Promise.all([
      pgsql.finding.groupBy({
        by: ["status"],
        where: { deletedAt: null },
        _count: { id: true },
      }),
      pgsql.finding.groupBy({
        by: ["severity"],
        where: { status: FindingStatusEnum.OPEN, deletedAt: null },
        _count: { id: true },
      }),
      pgsql.finding.findMany({
        where: { deletedAt: null, status: { in: [FindingStatusEnum.OPEN, FindingStatusEnum.IN_REPAIR] } },
        orderBy: { createdAt: "desc" },
        take: 10,
        include: {
          tank: { select: { id: true, tankNo: true } },
          tankProcess: { select: { id: true, name: true } },
        },
      }),
    ]);

    return {
      byStatus: byStatus.map((g) => ({ status: g.status, count: g._count.id })),
      bySeverity: bySeverity.map((g) => ({ severity: g.severity, count: g._count.id })),
      recent: recentFindings,
    };
  }

  static async getTodayDailyActivities(limit = 3): Promise<DailyActivitySummary> {
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    const end = new Date();
    end.setHours(23, 59, 59, 999);

    const where = {
      deletedAt: null,
      reportDate: { gte: start, lte: end },
    };

    const [total, reports] = await Promise.all([
      pgsql.dailyReport.count({ where }),
      pgsql.dailyReport.findMany({
        where,
        orderBy: { createdAt: "desc" },
        take: limit,
        include: {
          tank: { select: { id: true, tankNo: true } },
          tankProcess: { select: { id: true, name: true } },
          inspector: { select: { id: true, name: true } },
          _count: { select: { attachments: true } },
        },
      }),
    ]);

    return {
      date: start.toISOString().slice(0, 10),
      total,
      items: reports.map((r) => ({
        id: r.id,
        title: r.title,
        activityType: r.activityType,
        reportDate: r.reportDate,
        createdAt: r.createdAt,
        attachmentCount: r._count.attachments,
        tank: r.tank,
        tankProcess: r.tankProcess,
        inspector: r.inspector,
      })),
    };
  }

  static async getInProcessInspectionRequests(limit = 8): Promise<InProcessInspectionRequests> {
    const where = {
      deletedAt: null,
      status: InspectionRequestStatusEnum.IN_PROCESS,
    };

    const [total, requests] = await Promise.all([
      pgsql.inspectionRequest.count({ where }),
      pgsql.inspectionRequest.findMany({
        where,
        orderBy: { createdAt: "desc" },
        take: limit,
        include: {
          tank: { select: { id: true, tankNo: true } },
          tankProcess: { select: { id: true, name: true } },
          items: {
            orderBy: { sortOrder: "asc" },
            select: { id: true, objectType: true, objectName: true, quantity: true, unit: true, locationDetail: true },
          },
        },
      }),
    ]);

    return {
      total,
      items: requests.map((r) => ({
        id: r.id,
        requestNo: r.requestNo,
        testType: r.testType,
        status: r.status,
        requestDate: r.requestDate,
        createdAt: r.createdAt,
        executionParty: r.executionParty,
        tank: r.tank,
        tankProcess: r.tankProcess,
        items: r.items,
      })),
    };
  }

  static async getTestSummary(): Promise<TestSummary> {
    const [recentTestRecords, recentRequests, byType] = await Promise.all([
      pgsql.testRecord.findMany({
        orderBy: { createdAt: "desc" },
        take: 10,
        include: {
          inspectionRequest: { select: { id: true, requestNo: true, testType: true } },
          tankProcess: {
            select: { id: true, name: true, tank: { select: { id: true, tankNo: true } } },
          },
          createdByUser: { select: { id: true, name: true } },
        },
      }),
      pgsql.inspectionRequest.findMany({
        where: { deletedAt: null },
        orderBy: { createdAt: "desc" },
        take: 10,
        include: { tank: { select: { id: true, tankNo: true } } },
      }),
      pgsql.inspectionRequest.groupBy({
        by: ["testType"],
        where: { deletedAt: null },
        _count: { id: true },
      }),
    ]);

    const [passedTests, repairTests, notStartedTests, reqNotStarted, reqInProcess, reqRepair, reqPassed] = await Promise.all([
      pgsql.testRecord.count({ where: { status: "PASSED" } }),
      pgsql.testRecord.count({ where: { status: "REPAIR" } }),
      pgsql.testRecord.count({ where: { status: "NOT_STARTED" } }),
      pgsql.inspectionRequest.count({ where: { status: "NOT_STARTED", deletedAt: null } }),
      pgsql.inspectionRequest.count({ where: { status: "IN_PROCESS", deletedAt: null } }),
      pgsql.inspectionRequest.count({ where: { status: "REPAIR", deletedAt: null } }),
      pgsql.inspectionRequest.count({ where: { status: "PASSED", deletedAt: null } }),
    ]);

    return {
      testRecords: { passed: passedTests, repair: repairTests, notStarted: notStartedTests, recent: recentTestRecords },
      inspectionRequests: {
        notStarted: reqNotStarted,
        inProcess: reqInProcess,
        repair: reqRepair,
        passed: reqPassed,
        byType: byType.map((g) => ({ testType: g.testType, count: g._count.id })),
        recent: recentRequests.map((r) => ({
          id: r.id,
          requestNo: r.requestNo,
          testType: r.testType,
          status: r.status,
          createdAt: r.createdAt,
          tank: r.tank,
        })),
      },
    };
  }
}
