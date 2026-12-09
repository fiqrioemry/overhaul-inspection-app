import { pgsql } from "@/lib/database";
import { Prisma } from "generated/prisma";
import { flattenProcessRef, flattenProcessRefOrNull, processTemplateRefSelect } from "@/modules/tank-processes/process-ref";

const attachmentSelect = {
  id: true,
  fileStorageId: true,
  attachmentUrl: true,
  caption: true,
  sortOrder: true,
  createdAt: true,
} as const;

// name / type live on the process template; mapReportProcess flattens them back.
const tankProcessSelect = { id: true, processTemplate: processTemplateRefSelect } as const;

function mapReportProcess<T extends { tankProcess: { id: string; processTemplate: { name: string; type: any } } | null }>(report: T) {
  return { ...report, tankProcess: flattenProcessRefOrNull(report.tankProcess) };
}

const tankSelect = {
  id: true,
  tankNo: true,
  location: true,
} as const;

export class DailyReportRepository {
  static async findById(id: string) {
    const report = await pgsql.dailyReport.findFirst({
      where: { id, deletedAt: null },
      include: {
        tank: { select: tankSelect },
        tankProcess: { select: tankProcessSelect },
        inspector: { select: { id: true, name: true } },
        attachments: {
          where: { deletedAt: null },
          select: attachmentSelect,
          orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
        },
      },
    });
    return report ? mapReportProcess(report) : null;
  }

  /**
   * Everything the attachment ZIP needs, in one query: the archive filename fields plus the
   * active attachments joined to their trusted storage metadata (`path` is the object key —
   * `attachmentUrl` is never used to fetch bytes). Ordering matches the report's own order.
   */
  static async findForAttachmentArchive(id: string) {
    return pgsql.dailyReport.findFirst({
      where: { id, deletedAt: null },
      select: {
        id: true,
        reportDate: true,
        tank: { select: { tankNo: true } },
        attachments: {
          where: { deletedAt: null },
          select: {
            id: true,
            sortOrder: true,
            createdAt: true,
            fileStorage: { select: { path: true, mimeType: true, meta: true } },
          },
          orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
        },
      },
    });
  }

  static async findMany(query: {
    tankId?: string;
    tankProcessId?: string;
    reportDate?: string;
    startDate?: string;
    endDate?: string;
    search?: string;
    orderBy?: "reportDate";
    sortBy?: "asc" | "desc";
    page: number;
    limit: number;
  }) {
    const { tankId, tankProcessId, reportDate, startDate, endDate, search, orderBy = "reportDate", sortBy = "desc", page, limit } = query;
    const skip = (page - 1) * limit;
    const where: Prisma.DailyReportWhereInput = {
      deletedAt: null,
      ...(tankId && { tankId }),
      ...(tankProcessId && { tankProcessId }),
      ...(reportDate && { reportDate: new Date(reportDate) }),
      ...((startDate || endDate) && {
        reportDate: {
          ...(startDate && { gte: new Date(startDate) }),
          ...(endDate && { lte: new Date(endDate) }),
        },
      }),
      ...(search && {
        OR: [
          { description: { contains: search, mode: "insensitive" } },
          { remarks: { contains: search, mode: "insensitive" } },
          { tank: { tankNo: { contains: search, mode: "insensitive" } } },
        ],
      }),
    };
    const [reports, total] = await Promise.all([
      pgsql.dailyReport.findMany({
        where,
        skip,
        take: limit,
        orderBy: [{ [orderBy]: sortBy }, { createdAt: sortBy }],
        include: {
          tank: { select: tankSelect },
          tankProcess: { select: tankProcessSelect },
          inspector: { select: { id: true, name: true } },
          attachments: {
            where: { deletedAt: null },
            select: attachmentSelect,
            orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
          },
        },
      }),
      pgsql.dailyReport.count({ where }),
    ]);
    return { reports: reports.map(mapReportProcess), total };
  }

  // The inspecting organisation is effectively a singleton in this internal SSIE app, so
  // report headers carry the active INSPECTOR_COMPANY as the inspector brand.
  static async findDefaultInspectionCompany() {
    return pgsql.company.findFirst({
      where: { type: "INSPECTOR_COMPANY", isActive: true, deletedAt: null },
      select: { id: true, name: true, logoFile: { select: { url: true } } },
      orderBy: { createdAt: "asc" },
    });
  }

  static async findByTankAndDate(tankId: string, date: string) {
    const reports = await pgsql.dailyReport.findMany({
      where: { tankId, reportDate: new Date(date), deletedAt: null },
      include: {
        tank: { select: tankSelect },
        tankProcess: { select: tankProcessSelect },
        inspector: { select: { id: true, name: true } },
        attachments: {
          where: { deletedAt: null },
          select: attachmentSelect,
          orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
        },
      },
      orderBy: { createdAt: "asc" },
    });
    return reports.map(mapReportProcess);
  }

  static async update(id: string, data: Prisma.DailyReportUpdateInput) {
    return pgsql.dailyReport.update({ where: { id }, data });
  }

  static async softDelete(id: string, tx?: Prisma.TransactionClient) {
    return (tx ?? pgsql).dailyReport.update({ where: { id }, data: { deletedAt: new Date() } });
  }

  static async findTankOptions() {
    return pgsql.tank.findMany({
      where: { deletedAt: null },
      select: { id: true, tankNo: true },
      orderBy: { tankNo: "asc" },
    });
  }

  static async findTankProcessOptions(tankId: string) {
    const processes = await pgsql.tankProcess.findMany({
      where: { tankId },
      select: { id: true, status: true, processTemplate: processTemplateRefSelect },
      orderBy: { sequenceOrder: "asc" },
    });
    return processes.map(flattenProcessRef);
  }
}
