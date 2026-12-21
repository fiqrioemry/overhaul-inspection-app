import { Context } from "hono";
import { HTTPException } from "hono/http-exception";
import { pgsql } from "@/lib/database";
import { FileService } from "@/modules/files/file.service";
import { AcceptanceCriteriaRepository, toPhotoItem } from "@/modules/acceptance-criteria/acceptance-criteria.repository";
import { MAX_PHOTOS_PER_REFERENCE, type UpdateAcceptancePhotoRequest } from "@/modules/acceptance-criteria/acceptance-criteria.schema";

const STORAGE_MODULE = "ACCEPTANCE_REFERENCE";
const MAX_PHOTO_SIZE = 10 * 1024 * 1024; // 10 MB, before the upload is re-encoded
const ALLOWED_PHOTO_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

const photoInclude = { id: true, caption: true, sortOrder: true, createdAt: true, fileStorage: { select: { url: true, mimeType: true, size: true } } } as const;

// Photos of how a reference's requirement is applied in the field. Images are re-encoded like other
// inspection photos; rows are hard-deleted and their files flagged unused for the cleanup worker.
export class AcceptanceReferencePhotoService {
  static async upload(c: Context, criteriaId: string, referenceId: string, files: File[], userId: string) {
    await this.assertReferenceExists(criteriaId, referenceId);

    if (files.length === 0) throw new HTTPException(400, { message: "At least one photo is required", cause: "NO_FILE" });
    for (const file of files) this.assertPhoto(file);

    const existing = await pgsql.acceptanceReferencePhoto.count({ where: { acceptanceReferenceId: referenceId } });
    if (existing + files.length > MAX_PHOTOS_PER_REFERENCE) {
      throw new HTTPException(400, { message: `A reference can have at most ${MAX_PHOTOS_PER_REFERENCE} photos`, cause: "PHOTO_LIMIT_EXCEEDED" });
    }

    // Bytes first, outside the transaction (like the other attachment flows); the rows that make
    // them visible are created together afterwards.
    const records = await Promise.all(files.map((f) => FileService.generateFileRecord(f, STORAGE_MODULE)));
    await Promise.all(records.map((r) => FileService.uploadFileToStorage(c, r)));

    return pgsql.$transaction(async (tx) => {
      const last = await tx.acceptanceReferencePhoto.aggregate({ where: { acceptanceReferenceId: referenceId }, _max: { sortOrder: true } });
      const firstSortOrder = (last._max.sortOrder ?? -1) + 1;

      const created = [];
      for (const [idx, fr] of records.entries()) {
        const stored = await tx.fileStorage.create({
          data: {
            url: fr.url!,
            isUsed: true,
            path: fr.path!,
            meta: fr.metadata!,
            module: STORAGE_MODULE,
            size: fr.size!,
            createdBy: userId,
            mimeType: fr.mimeType ?? null,
          },
          select: { id: true },
        });
        const row = await tx.acceptanceReferencePhoto.create({
          data: { acceptanceReferenceId: referenceId, fileStorageId: stored.id, sortOrder: firstSortOrder + idx },
          select: photoInclude,
        });
        created.push(toPhotoItem(row));
      }
      return created;
    });
  }

  static async updateCaption(criteriaId: string, referenceId: string, photoId: string, request: UpdateAcceptancePhotoRequest) {
    await this.assertPhotoExists(criteriaId, referenceId, photoId);
    const row = await pgsql.acceptanceReferencePhoto.update({
      where: { id: photoId },
      data: { ...(request.caption !== undefined && { caption: request.caption }) },
      select: photoInclude,
    });
    return toPhotoItem(row);
  }

  static async remove(criteriaId: string, referenceId: string, photoId: string) {
    const photo = await this.assertPhotoExists(criteriaId, referenceId, photoId);
    await pgsql.$transaction(async (tx) => {
      await tx.acceptanceReferencePhoto.delete({ where: { id: photoId } });
      await tx.fileStorage.update({ where: { id: photo.fileStorageId }, data: { isUsed: false } });
    });
  }

  private static assertPhoto(file: File) {
    if (!ALLOWED_PHOTO_TYPES.has(file.type)) {
      throw new HTTPException(400, { message: `File "${file.name}" is not a supported image. Allowed: jpeg, png, webp.`, cause: "INVALID_FILE_TYPE" });
    }
    if (file.size > MAX_PHOTO_SIZE) {
      throw new HTTPException(400, { message: `File "${file.name}" exceeds the ${MAX_PHOTO_SIZE / (1024 * 1024)} MB size limit.`, cause: "FILE_TOO_LARGE" });
    }
  }

  private static async assertReferenceExists(criteriaId: string, referenceId: string) {
    if (!(await AcceptanceCriteriaRepository.findReference(criteriaId, referenceId))) {
      throw new HTTPException(404, { message: "Acceptance reference not found", cause: "ACCEPTANCE_REFERENCE_NOT_FOUND" });
    }
  }

  private static async assertPhotoExists(criteriaId: string, referenceId: string, photoId: string) {
    const photo = await pgsql.acceptanceReferencePhoto.findFirst({
      where: { id: photoId, acceptanceReferenceId: referenceId, reference: { acceptanceCriteriaId: criteriaId } },
      select: { id: true, fileStorageId: true },
    });
    if (!photo) throw new HTTPException(404, { message: "Photo not found", cause: "ACCEPTANCE_PHOTO_NOT_FOUND" });
    return photo;
  }
}
