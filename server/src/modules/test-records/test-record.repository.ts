import { pgsql } from "@/lib/database";
import { Prisma } from "generated/prisma";
import { flattenProcessRefOrNull, processTemplateRefSelect } from "@/modules/tank-processes/process-ref";

const attachmentSelect = {
  id: true,
  fileStorageId: true,
  attachmentUrl: true,
  caption: true,
  sortOrder: true,
  createdAt: true,
} as const;

const baseInclude = {
  inspectionRequest: { select: { id: true, requestNo: true, testType: true, status: true } },
  inspectionRequestItem: { select: { id: true, objectType: true, objectName: true } },
  tankProcess: {
    select: {
      id: true,
      status: true,
      processTemplate: processTemplateRefSelect,
      tank: { select: { id: true, tankNo: true } },
    },
  },
  createdByUser: { select: { id: true, name: true } },
  attachments: {
    where: { deletedAt: null },
    select: attachmentSelect,
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
  },
} satisfies Prisma.TestRecordInclude;

// name / type live on the process template; mapRecordProcess flattens them back.
function mapRecordProcess<T extends { tankProcess: { processTemplate: { name: string; type: any } } | null }>(record: T) {
  return { ...record, tankProcess: flattenProcessRefOrNull(record.tankProcess) };
}

export class TestRecordRepository {
  static async create(data: Prisma.TestRecordCreateInput) {
    return pgsql.testRecord.create({ data });
  }

  static async findById(id: string) {
    const record = await pgsql.testRecord.findUnique({ where: { id }, include: baseInclude });
    return record ? mapRecordProcess(record) : null;
  }

  static async findByRequest(inspectionRequestId: string) {
    const records = await pgsql.testRecord.findMany({
      where: { inspectionRequestId },
      orderBy: { createdAt: "asc" },
      include: baseInclude,
    });
    return records.map(mapRecordProcess);
  }

  static async findByTankProcess(tankProcessId: string) {
    const records = await pgsql.testRecord.findMany({
      where: { tankProcessId },
      orderBy: { createdAt: "desc" },
      include: baseInclude,
    });
    return records.map(mapRecordProcess);
  }

  static async update(id: string, data: Prisma.TestRecordUpdateInput) {
    return pgsql.testRecord.update({ where: { id }, data });
  }

  static async delete(id: string) {
    return pgsql.testRecord.delete({ where: { id } });
  }
}
