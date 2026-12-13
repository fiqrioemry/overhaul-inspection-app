import { Prisma } from "generated/prisma";
import { pgsql as database } from "@/lib/database";
import type { ListReferenceDocumentsQuery } from "@/modules/reference-documents/reference-document.schema";
import type { ReferenceDocumentItem } from "@/modules/reference-documents/reference-document.types";

const refDocSelect = {
  id: true,
  name: true,
  createdAt: true,
  updatedAt: true,
  fileStorage: { select: { id: true, url: true, mimeType: true, size: true, meta: true } },
} as const;

type ReferenceDocumentRow = Prisma.ReferenceDocumentGetPayload<{ select: typeof refDocSelect }>;

// Shapes a row for the API: the file's metadata sits under `file`, with the upload name lifted out of meta.
export function toReferenceDocumentItem(row: ReferenceDocumentRow): ReferenceDocumentItem {
  const { fileStorage, ...rest } = row;
  return {
    ...rest,
    file: fileStorage
      ? {
          id: fileStorage.id,
          url: fileStorage.url,
          mimeType: fileStorage.mimeType,
          size: fileStorage.size,
          originalName: (fileStorage.meta as { originalName?: string } | null)?.originalName ?? null,
        }
      : null,
  };
}

export class ReferenceDocumentRepository {
  static async create(tx: Prisma.TransactionClient, data: { name: string; fileStorageId: string }) {
    const row = await tx.referenceDocument.create({ data, select: refDocSelect });
    return toReferenceDocumentItem(row);
  }

  static async findById(id: string) {
    const row = await database.referenceDocument.findFirst({ where: { id, deletedAt: null }, select: refDocSelect });
    return row ? toReferenceDocumentItem(row) : null;
  }

  static async findMany(query: ListReferenceDocumentsQuery) {
    const { page, limit, search, orderBy, sortBy } = query;
    const where: Prisma.ReferenceDocumentWhereInput = {
      deletedAt: null,
      ...(search && { name: { contains: search, mode: "insensitive" } }),
    };

    const [rows, total] = await Promise.all([
      database.referenceDocument.findMany({
        where,
        select: refDocSelect,
        orderBy: { [orderBy]: sortBy },
        skip: (page - 1) * limit,
        take: limit,
      }),
      database.referenceDocument.count({ where }),
    ]);

    return { documents: rows.map(toReferenceDocumentItem), total };
  }

  static async update(tx: Prisma.TransactionClient, id: string, data: { name?: string; fileStorageId?: string }) {
    const row = await tx.referenceDocument.update({ where: { id }, data, select: refDocSelect });
    return toReferenceDocumentItem(row);
  }

  static async softDelete(tx: Prisma.TransactionClient, id: string) {
    return tx.referenceDocument.update({ where: { id }, data: { deletedAt: new Date() }, select: { fileStorageId: true } });
  }

  static async fileIdOf(id: string) {
    const row = await database.referenceDocument.findFirst({ where: { id, deletedAt: null }, select: { fileStorageId: true } });
    return row?.fileStorageId ?? null;
  }
}
