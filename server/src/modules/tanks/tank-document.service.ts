import { HTTPException } from "hono/http-exception";
import { Context } from "hono";
import { TankDocumentCategory } from "generated/prisma";
import { pgsql } from "@/lib/database";
import { FileService } from "@/modules/files/file.service";
import { TankAttachmentRepository } from "./tank-attachment.repository";
import { UserRepository } from "@/modules/users/user.repository";
import { tankAction } from "@/config/constant/tank.constant";
import { findTankNo } from "@/utils/audit-log";
import { assertAllowedDocumentFile, extensionOf, fitDocumentName, withExtension } from "@/modules/files/document-file.rules";

const DOCUMENT_STORAGE_MODULE = "TANK_DOCUMENT";
// Drawings and scans run larger than the photos and forms attached elsewhere.
const MAX_DOCUMENT_FILE_SIZE = 50 * 1024 * 1024; // 50 MB
const MAX_FILES_PER_UPLOAD = 20;

// Shop Drawing / Welding And RT Map / NDT Results files of a tank. They live in tank_attachments with a
// category; the files have no per-tank cap, only the per-upload and per-file limits above.
export class TankDocumentService {
  static async upload(c: Context, tankId: string, category: TankDocumentCategory, files: File[], userId: string) {
    const tank = await this.assertTankExists(tankId);

    if (files.length === 0) {
      throw new HTTPException(400, { message: "At least one file is required", cause: "NO_FILE" });
    }
    if (files.length > MAX_FILES_PER_UPLOAD) {
      throw new HTTPException(400, { message: `Upload at most ${MAX_FILES_PER_UPLOAD} files at a time`, cause: "TOO_MANY_FILES" });
    }
    for (const file of files) assertAllowedDocumentFile(file, MAX_DOCUMENT_FILE_SIZE);

    // Store the bytes first (outside the transaction, like the other attachment flows); the rows
    // that make them visible are created together below.
    const fileRecords = await Promise.all(files.map((f) => FileService.generateFileRecord(f, DOCUMENT_STORAGE_MODULE)));
    await Promise.all(fileRecords.map((fr) => FileService.uploadFileToStorage(c, fr)));

    return pgsql.$transaction(async (tx) => {
      const firstSortOrder = await TankAttachmentRepository.nextSortOrder(tx, tankId, category);
      const created = [];
      for (const [idx, fr] of fileRecords.entries()) {
        const stored = await tx.fileStorage.create({
          data: {
            url: fr.url!,
            isUsed: true,
            path: fr.path!,
            meta: fr.metadata!,
            module: DOCUMENT_STORAGE_MODULE,
            size: fr.size!,
            createdBy: userId,
            mimeType: fr.mimeType ?? null,
          },
          select: { id: true, url: true },
        });
        created.push(
          await TankAttachmentRepository.createDocument(tx, {
            tankId,
            fileStorageId: stored.id,
            attachmentUrl: stored.url,
            category,
            name: fitDocumentName(files[idx].name),
            sortOrder: firstSortOrder + idx,
          }),
        );
      }

      await UserRepository.createActivityLog(tx, {
        userId,
        action: tankAction.CREATE_DOCUMENT,
        metadata: {
          tankId,
          tankNo: tank.tankNo,
          category,
          documents: created.map((d) => ({ id: d.id, name: d.name, size: d.size, mimeType: d.mimeType })),
        },
      });
      return created;
    });
  }

  static async rename(tankId: string, id: string, name: string, actorUserId: string) {
    const doc = await TankAttachmentRepository.findDocument(tankId, id);
    if (!doc) throw this.notFound();
    const newName = fitDocumentName(withExtension(name, extensionOf(doc.name ?? "")));

    return pgsql.$transaction(async (tx) => {
      const renamed = await TankAttachmentRepository.rename(id, newName, tx);
      // Saving the name it already has is not a change.
      if (newName !== doc.name) {
        await UserRepository.createActivityLog(tx, {
          userId: actorUserId,
          action: tankAction.UPDATE_DOCUMENT,
          metadata: { tankId, tankNo: await findTankNo(tx, tankId), documentId: id, category: doc.category, previousName: doc.name, newName },
        });
      }
      return renamed;
    });
  }

  // Soft-deletes the document and flags its file unused; the file-cleanup worker removes the
  // stored object later, so nothing is lost if the delete is rolled back.
  static async remove(tankId: string, id: string, actorUserId: string) {
    const doc = await TankAttachmentRepository.findDocument(tankId, id);
    if (!doc) throw this.notFound();
    await pgsql.$transaction(async (tx) => {
      const { fileStorageId } = await TankAttachmentRepository.softDelete(tx, id);
      await tx.fileStorage.update({ where: { id: fileStorageId }, data: { isUsed: false } });
      await UserRepository.createActivityLog(tx, {
        userId: actorUserId,
        action: tankAction.DELETE_DOCUMENT,
        metadata: { tankId, tankNo: await findTankNo(tx, tankId), documentId: id, category: doc.category, name: doc.name, size: doc.fileStorage.size },
      });
    });
  }

  private static async assertTankExists(tankId: string) {
    const tank = await pgsql.tank.findFirst({ where: { id: tankId, deletedAt: null }, select: { id: true, tankNo: true } });
    if (!tank) throw new HTTPException(404, { message: "Tank not found", cause: "TANK_NOT_FOUND" });
    return tank;
  }

  private static notFound() {
    return new HTTPException(404, { message: "Document not found", cause: "TANK_DOCUMENT_NOT_FOUND" });
  }
}
