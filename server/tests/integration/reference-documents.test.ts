// Reference documents are a name plus one uploaded file; acceptance criteria no longer need them.
// Storage is stubbed; the rows are real.
//
//   bun --env-file=.env.development test tests/integration/reference-documents.test.ts

import { describe, test, expect, afterAll, spyOn } from "bun:test";
import { pgsql } from "@/lib/database";
import { FileService } from "@/modules/files/file.service";
import { FileRepository } from "@/modules/files/file.repository";
import { ReferenceDocumentService } from "@/modules/reference-documents/reference-document.service";
import { AcceptanceCriteriaService } from "@/modules/acceptance-criteria/acceptance-criteria.service";

const uploadSpy = spyOn(FileService, "uploadFileToStorage").mockResolvedValue(undefined as never);
const ctx = {} as never;
const tag = crypto.randomUUID().slice(0, 8);
const docIds: string[] = [];
const fileIds = new Set<string>();
let criteriaId: string | undefined;

const pdf = (name: string) => new File([new Uint8Array([37, 80, 68, 70])], name, { type: "application/pdf" });

async function create(name: string, file: File | undefined = pdf("spec.pdf")) {
  const doc = await ReferenceDocumentService.createDocument(ctx, { name }, file, "user-1");
  docIds.push(doc.id);
  if (doc.file) fileIds.add(doc.file.id);
  return doc;
}

afterAll(async () => {
  uploadSpy.mockRestore();
  if (criteriaId) await pgsql.acceptanceCriteria.deleteMany({ where: { id: criteriaId } });
  await pgsql.referenceDocument.deleteMany({ where: { id: { in: docIds } } });
  await pgsql.fileStorage.deleteMany({ where: { id: { in: [...fileIds] } } });
  await pgsql.$disconnect();
});

describe("ReferenceDocumentService.createDocument", () => {
  test("stores the name and one file, exposing the upload name, type and size", async () => {
    const doc = await create(`API 650 ${tag}`, pdf("api-650-13th.pdf"));
    expect(doc.name).toBe(`API 650 ${tag}`);
    expect(doc.file).toMatchObject({ mimeType: "application/pdf", size: 4, originalName: "api-650-13th.pdf" });

    const stored = await pgsql.fileStorage.findUniqueOrThrow({ where: { id: doc.file!.id } });
    expect(stored.module).toBe("REFERENCE_DOCUMENT");
    expect(stored.isUsed).toBe(true);
    expect(stored.createdBy).toBe("user-1");
  });

  test("an image is stored as uploaded, not re-encoded", async () => {
    const bytes = new Uint8Array([137, 80, 78, 71, 1, 2, 3, 4, 5, 6]);
    const doc = await create(`Scan ${tag}`, new File([bytes], "scan.png", { type: "image/png" }));
    expect(doc.file).toMatchObject({ mimeType: "image/png", size: bytes.length });
  });

  test("accepts Word and Excel files", async () => {
    const docx = await create(`Word ${tag}`, new File(["x"], "a.docx", { type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" }));
    const xlsx = await create(`Excel ${tag}`, new File(["x"], "a.xlsx", { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
    expect(docx.file).not.toBeNull();
    expect(xlsx.file).not.toBeNull();
  });

  test("rejects a missing file and unsupported types", async () => {
    await expect(ReferenceDocumentService.createDocument(ctx, { name: "x" }, undefined, "u")).rejects.toMatchObject({ status: 400 });
    await expect(ReferenceDocumentService.createDocument(ctx, { name: "x" }, new File(["x"], "run.exe", { type: "application/x-msdownload" }), "u")).rejects.toMatchObject({ status: 400 });
  });
});

describe("ReferenceDocumentService.listDocuments", () => {
  test("searches by name and paginates", async () => {
    const result = await ReferenceDocumentService.listDocuments({ page: 1, limit: 2, search: tag.toUpperCase(), orderBy: "name", sortBy: "asc" });
    expect(result.meta.total).toBe(4);
    expect(result.meta.totalPages).toBe(2);
    expect(result.data).toHaveLength(2);
    expect(result.data[0].name <= result.data[1].name).toBe(true);
  });
});

describe("ReferenceDocumentService.updateDocument", () => {
  test("renames without touching the file", async () => {
    const doc = await create(`Rename me ${tag}`);
    const updated = await ReferenceDocumentService.updateDocument(ctx, doc.id, { name: `Renamed ${tag}` }, undefined, "user-2");
    expect(updated.name).toBe(`Renamed ${tag}`);
    expect(updated.file!.id).toBe(doc.file!.id);
  });

  test("replacing the file flags the old one unused", async () => {
    const doc = await create(`Replace me ${tag}`, pdf("old.pdf"));
    const updated = await ReferenceDocumentService.updateDocument(ctx, doc.id, {}, pdf("new.pdf"), "user-2");
    fileIds.add(updated.file!.id);

    expect(updated.name).toBe(`Replace me ${tag}`);
    expect(updated.file!.id).not.toBe(doc.file!.id);
    expect(updated.file!.originalName).toBe("new.pdf");
    expect((await pgsql.fileStorage.findUniqueOrThrow({ where: { id: doc.file!.id } })).isUsed).toBe(false);
    expect((await pgsql.fileStorage.findUniqueOrThrow({ where: { id: updated.file!.id } })).isUsed).toBe(true);
  });

  test("unknown id is a 404", async () => {
    await expect(ReferenceDocumentService.updateDocument(ctx, "missing", { name: "x" }, undefined, "u")).rejects.toMatchObject({ status: 404 });
  });
});

describe("ReferenceDocumentService.deleteDocument", () => {
  test("soft-deletes the document and flags its file unused", async () => {
    const doc = await create(`Delete me ${tag}`);
    await ReferenceDocumentService.deleteDocument(doc.id);

    await expect(ReferenceDocumentService.getDocumentById(doc.id)).rejects.toMatchObject({ status: 404 });
    expect((await pgsql.referenceDocument.findUniqueOrThrow({ where: { id: doc.id } })).deletedAt).not.toBeNull();
    expect((await pgsql.fileStorage.findUniqueOrThrow({ where: { id: doc.file!.id } })).isUsed).toBe(false);
  });
});

describe("file cleanup", () => {
  test("keeps a file a live reference document still points at, reclaims it once the document is deleted", async () => {
    const doc = await create(`Cleanup ${tag}`);
    const old = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000);
    // Flagged unused and past the TTL, but still held by a live document.
    await pgsql.fileStorage.update({ where: { id: doc.file!.id }, data: { isUsed: false, createdAt: old } });
    expect((await FileRepository.findExpiredUnusedFiles()).map((f) => f.id)).not.toContain(doc.file!.id);

    await pgsql.referenceDocument.update({ where: { id: doc.id }, data: { deletedAt: new Date() } });
    expect((await FileRepository.findExpiredUnusedFiles()).map((f) => f.id)).toContain(doc.file!.id);

    await FileRepository.deleteExpiredFile(doc.file!.id);
    expect(await pgsql.fileStorage.findUnique({ where: { id: doc.file!.id } })).toBeNull();
    expect(await pgsql.referenceDocument.findUnique({ where: { id: doc.id } })).toBeNull();
  });
});

describe("acceptance criteria without reference documents", () => {
  test("can be created and activated with no reference at all", async () => {
    const created = await AcceptanceCriteriaService.createCriteria({
      code: `TEST-AC-${tag}`,
      name: "Visual check",
      acceptanceType: "PASS_FAIL",
      isRequired: true,
      severity: "MAJOR",
      status: "DRAFT",
    });
    criteriaId = created.id;
    const activated = await AcceptanceCriteriaService.updateCriteria(created.id, { status: "ACTIVE" });
    expect(activated.status).toBe("ACTIVE");
    expect("criteriaRefs" in (await AcceptanceCriteriaService.getCriteriaById(created.id))).toBe(false);
  });
});
