import { pgsql } from "@/lib/database";
import { Prisma, TankCategoryEnum } from "generated/prisma";
import { flattenTankAttachment, tankAttachmentSelect } from "./tank-attachment.repository";

export class TankRepository {
  static async create(data: Prisma.TankCreateInput) {
    return pgsql.tank.create({ data });
  }

  static async findById(id: string) {
    const tank = await pgsql.tank.findFirst({
      where: { id, deletedAt: null },
      include: {
        createdByUser: { select: { id: true, name: true } },
        shellCourses: { orderBy: { courseNo: "asc" } },
        attachments: {
          where: { deletedAt: null },
          orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
          select: tankAttachmentSelect,
        },
        _count: { select: { processes: true, dailyReports: true } },
      },
    });
    return tank && { ...tank, attachments: tank.attachments.map(flattenTankAttachment) };
  }

  // Finds an ACTIVE tank (deleted_at IS NULL) with the given tank_no. Soft-deleted tanks are
  // ignored so their number can be reused. On update, pass excludeId to skip the tank itself.
  static async findActiveByTankNo(tankNo: string, excludeId?: string) {
    return pgsql.tank.findFirst({
      where: {
        tankNo,
        deletedAt: null,
        ...(excludeId ? { id: { not: excludeId } } : {}),
      },
    });
  }

  static async findMany(query: { search?: string; category?: TankCategoryEnum; page: number; limit: number }) {
    const { search, category, page, limit } = query;
    const skip = (page - 1) * limit;
    const where: Prisma.TankWhereInput = {
      deletedAt: null,
      ...(category && { category }),
      ...(search && { tankNo: { contains: search, mode: "insensitive" } }),
    };
    const [tanks, total] = await Promise.all([
      pgsql.tank.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: "desc" },
        include: {
          _count: { select: { processes: true } },
        },
      }),
      pgsql.tank.count({ where }),
    ]);
    return { tanks, total };
  }

  static async update(id: string, data: Prisma.TankUpdateInput) {
    return pgsql.tank.update({ where: { id }, data });
  }

  static async softDelete(id: string) {
    return pgsql.tank.update({ where: { id }, data: { deletedAt: new Date() } });
  }

  /** The tank's workflow, in sequence order (/tanks/:id/processes). */
  static async findProcesses(tankId: string) {
    return pgsql.tankProcess.findMany({
      where: { tankId },
      orderBy: { sequenceOrder: "asc" },
      include: {
        processTemplate: { select: { name: true, type: true, isOptional: true, applicabilityRule: true } },
      },
    });
  }

  // Active process templates not yet added as a TankProcess on this tank — the candidate set
  // for the "add a single process" action.
  static async findAvailableTemplates(tankId: string) {
    return pgsql.processTemplate.findMany({
      where: { isActive: true, deletedAt: null, tankProcesses: { none: { tankId } } },
      orderBy: { sequenceOrder: "asc" },
      select: { id: true, name: true, type: true, sequenceOrder: true, isOptional: true, applicabilityRule: true },
    });
  }
}
