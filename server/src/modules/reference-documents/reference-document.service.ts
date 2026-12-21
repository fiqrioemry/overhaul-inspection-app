import { Context } from "hono";
import { HTTPException } from "hono/http-exception";
import { Prisma } from "generated/prisma";
import { pgsql } from "@/lib/database";
import { FileService } from "@/modules/files/file.service";
import { assertAllowedDocumentFile } from "@/modules/files/document-file.rules";
import { ReferenceDocumentRepository } from "@/modules/reference-documents/reference-document.repository";
import type { ListReferenceDocumentsQuery } from "@/modules/reference-documents/reference-document.schema";
import type { ReferenceDocumentListResult } from "@/modules/reference-documents/reference-document.types";

const STORAGE_MODULE = "REFERENCE_DOCUMENT";
const MAX_FILE_SIZE = 50 * 1024 * 1024; // 50 MB

// A reference document is a name plus one uploaded file (PDF, Word, Excel or an image).
export class ReferenceDocumentService {
  static async createDocument(c: Context, request: { name: string }, file: File | undefined, userId: string) {
    if (!file) throw new HTTPException(400, { message: "A file is required", cause: "NO_FILE" });
    assertAllowedDocumentFile(file, MAX_FILE_SIZE);

    const stored = await this.storeFile(c, file);
    return pgsql.$transaction(async (tx) => {
      const fileStorageId = await this.createFileRecord(tx, stored, userId);
      return ReferenceDocumentRepository.create(tx, { name: request.name, fileStorageId });
    });
  }

  static async listDocuments(query: ListReferenceDocumentsQuery): Promise<ReferenceDocumentListResult> {
    const { documents, total } = await ReferenceDocumentRepository.findMany(query);
    const totalPages = total > 0 ? Math.ceil(total / query.limit) : 0;
    return {
      data: documents,
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages,
        hasNextPage: query.page < totalPages,
        hasPreviousPage: query.page > 1,
      },
    };
  }

  static async getDocumentById(id: string) {
    const doc = await ReferenceDocumentRepository.findById(id);
    if (!doc) throw this.notFound();
    return doc;
  }

  // Renames the document and/or replaces its file. The replaced file is flagged unused so the
  // cleanup worker reclaims it later.
  static async updateDocument(c: Context, id: string, request: { name?: string }, file: File | undefined, userId: string) {
    const existing = await ReferenceDocumentRepository.findById(id);
    if (!existing) throw this.notFound();
    if (file) assertAllowedDocumentFile(file, MAX_FILE_SIZE);

    const stored = file ? await this.storeFile(c, file) : null;
    return pgsql.$transaction(async (tx) => {
      const fileStorageId = stored ? await this.createFileRecord(tx, stored, userId) : undefined;
      const updated = await ReferenceDocumentRepository.update(tx, id, { name: request.name, fileStorageId });
      if (fileStorageId && existing.file) {
        await tx.fileStorage.update({ where: { id: existing.file.id }, data: { isUsed: false } });
      }
      return updated;
    });
  }

  // Soft-deletes the document and flags its file unused; the file-cleanup worker removes the
  // stored object later. Acceptance references that linked it simply lose the link.
  static async deleteDocument(id: string) {
    const existing = await ReferenceDocumentRepository.findById(id);
    if (!existing) throw this.notFound();
    await pgsql.$transaction(async (tx) => {
      const { fileStorageId } = await ReferenceDocumentRepository.softDelete(tx, id);
      await tx.acceptanceReference.updateMany({ where: { referenceDocumentId: id }, data: { referenceDocumentId: null } });
      if (fileStorageId) await tx.fileStorage.update({ where: { id: fileStorageId }, data: { isUsed: false } });
    });
  }

  // Bytes go to storage first, outside the transaction (like the other attachment flows); the
  // rows that make the file visible are created together afterwards.
  private static async storeFile(c: Context, file: File) {
    const record = await FileService.generateFileRecord(file, STORAGE_MODULE);
    await FileService.uploadFileToStorage(c, record);
    return record;
  }

  private static async createFileRecord(tx: Prisma.TransactionClient, fr: Awaited<ReturnType<typeof FileService.generateFileRecord>>, userId: string) {
    const created = await tx.fileStorage.create({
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
    return created.id;
  }

  private static notFound() {
    return new HTTPException(404, { message: "Reference document not found", cause: "REF_DOC_NOT_FOUND" });
  }
}
