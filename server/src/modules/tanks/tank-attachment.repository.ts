import { Prisma, TankDocumentCategory } from "generated/prisma";
import { pgsql } from "@/lib/database";
import type { TankAttachment } from "./tank.types";

export const tankAttachmentSelect = {
  id: true,
  fileStorageId: true,
  attachmentUrl: true,
  caption: true,
  category: true,
  name: true,
  sortOrder: true,
  createdAt: true,
  fileStorage: { select: { mimeType: true, size: true, meta: true } },
} as const;

type TankAttachmentRow = Prisma.TankAttachmentGetPayload<{ select: typeof tankAttachmentSelect }>;

// Flattens the file's mime type and size next to the attachment, and falls back to the original
// upload name for rows that never had a display name.
export function flattenTankAttachment(row: TankAttachmentRow): TankAttachment {
  const { fileStorage, ...rest } = row;
  const originalName = (fileStorage.meta as { originalName?: string } | null)?.originalName ?? null;
  return { ...rest, name: row.name ?? originalName, mimeType: fileStorage.mimeType, size: fileStorage.size };
}

export class TankAttachmentRepository {
  static async createMany(
    tx: Prisma.TransactionClient,
    items: Array<{ tankId: string; fileStorageId: string; attachmentUrl: string; sortOrder?: number; caption?: string }>,
  ) {
    const db = tx ?? pgsql;
    return db.tankAttachment.createMany({
      data: items.map((item) => ({
        tankId: item.tankId,
        fileStorageId: item.fileStorageId,
        attachmentUrl: item.attachmentUrl,
        sortOrder: item.sortOrder ?? 0,
        caption: item.caption ?? null,
      })),
    });
  }

  static async findActiveByTankId(tankId: string) {
    const rows = await pgsql.tankAttachment.findMany({
      where: { tankId, deletedAt: null },
      select: tankAttachmentSelect,
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    });
    return rows.map(flattenTankAttachment);
  }

  /** Creates one categorised document (Shop Drawing / Welding And RT Map / NDT Results) and returns it. */
  static async createDocument(
    tx: Prisma.TransactionClient,
    data: { tankId: string; fileStorageId: string; attachmentUrl: string; category: TankDocumentCategory; name: string; sortOrder: number },
  ) {
    const row = await tx.tankAttachment.create({ data, select: tankAttachmentSelect });
    return flattenTankAttachment(row);
  }

  /** Next sortOrder in a category, so new files list after the existing ones. */
  static async nextSortOrder(tx: Prisma.TransactionClient, tankId: string, category: TankDocumentCategory) {
    const last = await tx.tankAttachment.aggregate({ where: { tankId, category, deletedAt: null }, _max: { sortOrder: true } });
    return (last._max.sortOrder ?? -1) + 1;
  }

  /** A live document of this tank in a user-managed category (OTHER files are not editable). */
  static async findDocument(tankId: string, id: string) {
    return pgsql.tankAttachment.findFirst({
      where: { id, tankId, deletedAt: null, category: { not: TankDocumentCategory.OTHER } },
      select: tankAttachmentSelect,
    });
  }

  static async rename(id: string, name: string, tx: Prisma.TransactionClient | null = null) {
    const row = await (tx ?? pgsql).tankAttachment.update({ where: { id }, data: { name }, select: tankAttachmentSelect });
    return flattenTankAttachment(row);
  }

  static async softDelete(tx: Prisma.TransactionClient, id: string) {
    return tx.tankAttachment.update({ where: { id }, data: { deletedAt: new Date() }, select: { fileStorageId: true } });
  }
}
