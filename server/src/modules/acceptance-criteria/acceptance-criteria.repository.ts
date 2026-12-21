import { Prisma } from "generated/prisma";
import { pgsql as database } from "@/lib/database";
import type { ListAcceptanceCriteriaQuery } from "@/modules/acceptance-criteria/acceptance-criteria.schema";
import type { AcceptanceCriteriaDetail, AcceptanceCriteriaListItem, AcceptancePhotoItem, AcceptanceReferenceItem } from "@/modules/acceptance-criteria/acceptance-criteria.types";

const processSelect = { id: true, name: true, sequenceOrder: true } as const;

const listSelect = {
  id: true,
  code: true,
  name: true,
  scope: true,
  createdAt: true,
  updatedAt: true,
  processTemplate: { select: processSelect },
  _count: { select: { references: true } },
} as const;

const photoSelect = {
  id: true,
  caption: true,
  sortOrder: true,
  createdAt: true,
  fileStorage: { select: { url: true, mimeType: true, size: true } },
} as const;

const referenceSelect = {
  id: true,
  name: true,
  referenceNo: true,
  condition: true,
  requirement: true,
  remarks: true,
  sortOrder: true,
  createdAt: true,
  updatedAt: true,
  referenceDocument: {
    select: { id: true, name: true, deletedAt: true, fileStorage: { select: { url: true, mimeType: true, meta: true } } },
  },
  photos: { select: photoSelect, orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] },
} as const satisfies Prisma.AcceptanceReferenceSelect;

const detailSelect = {
  id: true,
  code: true,
  name: true,
  scope: true,
  createdAt: true,
  updatedAt: true,
  processTemplate: { select: processSelect },
  references: { select: referenceSelect, orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] },
} as const satisfies Prisma.AcceptanceCriteriaSelect;

type ListRow = Prisma.AcceptanceCriteriaGetPayload<{ select: typeof listSelect }>;
type ReferenceRow = Prisma.AcceptanceReferenceGetPayload<{ select: typeof referenceSelect }>;
type PhotoRow = ReferenceRow["photos"][number];
type DetailRow = Prisma.AcceptanceCriteriaGetPayload<{ select: typeof detailSelect }>;

function toListItem({ _count, ...row }: ListRow): AcceptanceCriteriaListItem {
  return { ...row, referenceCount: _count.references };
}

export function toPhotoItem({ fileStorage, ...row }: PhotoRow): AcceptancePhotoItem {
  return { ...row, url: fileStorage.url, mimeType: fileStorage.mimeType, size: fileStorage.size };
}

export function toReferenceItem({ referenceDocument, photos, ...row }: ReferenceRow): AcceptanceReferenceItem {
  // A reference document that was deleted after being linked is shown as no link.
  const doc = referenceDocument && !referenceDocument.deletedAt ? referenceDocument : null;
  return {
    ...row,
    referenceDocument: doc && {
      id: doc.id,
      name: doc.name,
      url: doc.fileStorage?.url ?? null,
      mimeType: doc.fileStorage?.mimeType ?? null,
      originalName: (doc.fileStorage?.meta as { originalName?: string } | null)?.originalName ?? null,
    },
    photos: photos.map(toPhotoItem),
  };
}

function toDetail({ references, ...row }: DetailRow): AcceptanceCriteriaDetail {
  return { ...row, references: references.map(toReferenceItem) };
}

export class AcceptanceCriteriaRepository {
  // ── Criteria ───────────────────────────────────────────────────────────────

  static async create(data: { processTemplateId: string; code: string; name: string; scope: string }) {
    const row = await database.acceptanceCriteria.create({ data, select: detailSelect });
    return toDetail(row);
  }

  static async findDetail(id: string) {
    const row = await database.acceptanceCriteria.findFirst({ where: { id, processTemplate: { deletedAt: null } }, select: detailSelect });
    return row ? toDetail(row) : null;
  }

  static async findByCode(code: string) {
    return database.acceptanceCriteria.findUnique({ where: { code }, select: { id: true } });
  }

  static async findByProcessTemplate(processTemplateId: string) {
    return database.acceptanceCriteria.findUnique({ where: { processTemplateId }, select: { id: true } });
  }

  static async findMany(query: ListAcceptanceCriteriaQuery) {
    const { page, limit, search, processTemplateId, orderBy, sortBy } = query;
    const where: Prisma.AcceptanceCriteriaWhereInput = {
      processTemplate: { deletedAt: null },
      ...(processTemplateId && { processTemplateId }),
      ...(search && {
        OR: [
          { code: { contains: search, mode: "insensitive" } },
          { name: { contains: search, mode: "insensitive" } },
          { scope: { contains: search, mode: "insensitive" } },
          { processTemplate: { name: { contains: search, mode: "insensitive" } } },
        ],
      }),
    };

    const [rows, total] = await Promise.all([
      database.acceptanceCriteria.findMany({
        where,
        select: listSelect,
        orderBy: { [orderBy]: sortBy },
        skip: (page - 1) * limit,
        take: limit,
      }),
      database.acceptanceCriteria.count({ where }),
    ]);
    return { criteria: rows.map(toListItem), total };
  }

  static async update(id: string, data: { processTemplateId?: string; code?: string; name?: string; scope?: string }) {
    const row = await database.acceptanceCriteria.update({ where: { id }, data, select: detailSelect });
    return toDetail(row);
  }

  // Photo rows go with the criteria (cascade); the caller flags their files unused first.
  static async delete(tx: Prisma.TransactionClient, id: string) {
    await tx.acceptanceCriteria.delete({ where: { id } });
  }

  static async photoFileIdsOfCriteria(tx: Prisma.TransactionClient, id: string) {
    const rows = await tx.acceptanceReferencePhoto.findMany({ where: { reference: { acceptanceCriteriaId: id } }, select: { fileStorageId: true } });
    return rows.map((r) => r.fileStorageId);
  }

  // ── References ─────────────────────────────────────────────────────────────

  static async findReference(criteriaId: string, referenceId: string) {
    return database.acceptanceReference.findFirst({
      where: { id: referenceId, acceptanceCriteriaId: criteriaId },
      select: { id: true, sortOrder: true },
    });
  }

  static async nextReferenceSortOrder(criteriaId: string) {
    const last = await database.acceptanceReference.aggregate({ where: { acceptanceCriteriaId: criteriaId }, _max: { sortOrder: true } });
    return (last._max.sortOrder ?? -1) + 1;
  }

  static async createReference(criteriaId: string, data: { name: string; referenceNo: string; condition: string | null; requirement: string; remarks: string | null; referenceDocumentId: string | null; sortOrder: number }) {
    const row = await database.acceptanceReference.create({ data: { ...data, acceptanceCriteriaId: criteriaId }, select: referenceSelect });
    return toReferenceItem(row);
  }

  static async updateReference(id: string, data: Prisma.AcceptanceReferenceUncheckedUpdateInput) {
    const row = await database.acceptanceReference.update({ where: { id }, data, select: referenceSelect });
    return toReferenceItem(row);
  }

  static async photoFileIdsOfReference(tx: Prisma.TransactionClient, referenceId: string) {
    const rows = await tx.acceptanceReferencePhoto.findMany({ where: { acceptanceReferenceId: referenceId }, select: { fileStorageId: true } });
    return rows.map((r) => r.fileStorageId);
  }

  static async deleteReference(tx: Prisma.TransactionClient, id: string) {
    await tx.acceptanceReference.delete({ where: { id } });
  }

  static async countProcessTemplateCriteria(processTemplateId: string) {
    return database.acceptanceCriteria.count({ where: { processTemplateId } });
  }
}
