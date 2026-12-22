// Acceptance criteria are 1:1 with a process template and carry their requirements as references
// (a standard or drawing, optional reference document, optional field photos).
// Storage is stubbed; the rows are real.
//
//   bun --env-file=.env.development test tests/integration/acceptance-criteria.test.ts

import { describe, test, expect, afterAll, spyOn } from "bun:test";
import sharp from "sharp";
import { pgsql } from "@/lib/database";
import { FileService } from "@/modules/files/file.service";
import { FileRepository } from "@/modules/files/file.repository";
import { ReferenceDocumentService } from "@/modules/reference-documents/reference-document.service";
import { ProcessTemplateService } from "@/modules/process-templates/process-template.service";
import { AcceptanceCriteriaService } from "@/modules/acceptance-criteria/acceptance-criteria.service";
import { AcceptanceReferencePhotoService } from "@/modules/acceptance-criteria/acceptance-reference-photo.service";
import { createAcceptanceReferenceRequest, updateAcceptancePhotoRequest, updateAcceptanceReferenceRequest } from "@/modules/acceptance-criteria/acceptance-criteria.schema";

const uploadSpy = spyOn(FileService, "uploadFileToStorage").mockResolvedValue(undefined as never);
const ctx = {} as never;
const tag = crypto.randomUUID().slice(0, 8);
const templateIds: string[] = [];
const criteriaIds: string[] = [];
const docIds: string[] = [];
const fileIds = new Set<string>();

async function newTemplate(label: string) {
  const t = await ProcessTemplateService.createTemplate({ name: `${label} ${tag}`, type: "WORK", sequenceOrder: 9000 + templateIds.length, isOptional: false, isActive: true });
  templateIds.push(t.id);
  return t;
}

async function newCriteria(label = "Overlap") {
  const t = await newTemplate(label);
  const c = await AcceptanceCriteriaService.createCriteria({ processTemplateId: t.id, code: `AC-${tag}-${criteriaIds.length}`, name: `${label} pelat bottom`, scope: "Bottom plate" });
  criteriaIds.push(c.id);
  return { template: t, criteria: c };
}

const png = async (name: string) => new File([new Uint8Array(await sharp({ create: { width: 8, height: 8, channels: 3, background: "#888" } }).png().toBuffer())], name, { type: "image/png" });

async function photos(criteriaId: string, referenceId: string, count: number) {
  const files = await Promise.all(Array.from({ length: count }, (_, i) => png(`field-${i}.png`)));
  const created = await AcceptanceReferencePhotoService.upload(ctx, criteriaId, referenceId, files, "user-1");
  for (const p of created) {
    const row = await pgsql.acceptanceReferencePhoto.findUniqueOrThrow({ where: { id: p.id } });
    fileIds.add(row.fileStorageId);
  }
  return created;
}

afterAll(async () => {
  uploadSpy.mockRestore();
  await pgsql.acceptanceCriteria.deleteMany({ where: { id: { in: criteriaIds } } });
  await pgsql.processTemplate.deleteMany({ where: { id: { in: templateIds } } });
  await pgsql.referenceDocument.deleteMany({ where: { id: { in: docIds } } });
  await pgsql.fileStorage.deleteMany({ where: { id: { in: [...fileIds] } } });
  await pgsql.$disconnect();
});

describe("criteria 1:1 with a process template", () => {
  test("is created for a process template and starts with no references", async () => {
    const { template, criteria } = await newCriteria();
    expect(criteria).toMatchObject({ scope: "Bottom plate", processTemplate: { id: template.id }, references: [] });

    const process = await ProcessTemplateService.getTemplateById(template.id);
    expect(process.acceptanceCriteria).toMatchObject({ id: criteria.id, code: criteria.code });
  });

  test("a process template can only have one criteria, and a code can only be used once", async () => {
    const { template, criteria } = await newCriteria();
    await expect(AcceptanceCriteriaService.createCriteria({ processTemplateId: template.id, code: `AC-${tag}-other`, name: "Second", scope: "x" })).rejects.toMatchObject({ status: 409, cause: "PROCESS_TEMPLATE_HAS_CRITERIA" });

    const other = await newTemplate("Other");
    await expect(AcceptanceCriteriaService.createCriteria({ processTemplateId: other.id, code: criteria.code, name: "Dup code", scope: "x" })).rejects.toMatchObject({ status: 409, cause: "CRITERIA_CODE_EXISTS" });
    await expect(AcceptanceCriteriaService.createCriteria({ processTemplateId: "missing", code: `AC-${tag}-m`, name: "No process", scope: "x" })).rejects.toMatchObject({ status: 404, cause: "PROCESS_TEMPLATE_NOT_FOUND" });
  });

  test("can be moved to another free process template, not to a taken one", async () => {
    const a = await newCriteria("A");
    const b = await newCriteria("B");
    await expect(AcceptanceCriteriaService.updateCriteria(a.criteria.id, { processTemplateId: b.template.id })).rejects.toMatchObject({ status: 409 });

    const free = await newTemplate("Free");
    const moved = await AcceptanceCriteriaService.updateCriteria(a.criteria.id, { processTemplateId: free.id, scope: "Annular plate" });
    expect(moved).toMatchObject({ scope: "Annular plate", processTemplate: { id: free.id } });
  });

  test("lists with a reference count and filters by process template or text", async () => {
    const { template, criteria } = await newCriteria("Listed");
    await AcceptanceCriteriaService.createReference(criteria.id, createAcceptanceReferenceRequest.parse({ name: "API 650", referenceNo: "API 650, 14th Ed.", requirement: "Min 25 mm" }));

    const byProcess = await AcceptanceCriteriaService.listCriteria({ page: 1, limit: 10, processTemplateId: template.id, orderBy: "code", sortBy: "asc" });
    expect(byProcess.data).toHaveLength(1);
    expect(byProcess.data[0]).toMatchObject({ id: criteria.id, referenceCount: 1, processTemplate: { id: template.id } });

    const byText = await AcceptanceCriteriaService.listCriteria({ page: 1, limit: 10, search: `Listed pelat bottom`, orderBy: "code", sortBy: "asc" });
    expect(byText.data.map((c) => c.id)).toContain(criteria.id);
  });

  test("a process template that still has criteria cannot be deleted until the criteria is removed", async () => {
    const { template, criteria } = await newCriteria("Guarded");
    await expect(ProcessTemplateService.deleteTemplate(template.id)).rejects.toMatchObject({ status: 409, cause: "PROCESS_TEMPLATE_HAS_CRITERIA" });

    await AcceptanceCriteriaService.deleteCriteria(criteria.id);
    await expect(AcceptanceCriteriaService.getCriteriaById(criteria.id)).rejects.toMatchObject({ status: 404 });
    await ProcessTemplateService.deleteTemplate(template.id);

    // The 1:1 slot is free again for a new criteria on another process (code reusable too).
    const next = await newTemplate("Next");
    const reused = await AcceptanceCriteriaService.createCriteria({ processTemplateId: next.id, code: criteria.code, name: "Reused code", scope: "x" });
    criteriaIds.push(reused.id);
  });
});

describe("references", () => {
  test("hold a standard, its full reference number, a condition and the requirement, in order", async () => {
    const { criteria } = await newCriteria();
    const single = await AcceptanceCriteriaService.createReference(criteria.id, createAcceptanceReferenceRequest.parse({
      name: "API 650",
      referenceNo: "API 650, 14th Edition (2025)",
      condition: "Single-welded lap joint",
      requirement: "Minimum 5 x tebal pelat tipis, maksimum 25 mm",
    }));
    const shop = await AcceptanceCriteriaService.createReference(criteria.id, createAcceptanceReferenceRequest.parse({ name: "Shop Drawing Pertamina", referenceNo: "SD-001 rev.2", requirement: "Overlap 50 mm" }));
    expect(single).toMatchObject({ condition: "Single-welded lap joint", sortOrder: 0, remarks: null, referenceDocument: null, photos: [] });
    expect(shop).toMatchObject({ condition: null, sortOrder: 1 });

    const detail = await AcceptanceCriteriaService.getCriteriaById(criteria.id);
    expect(detail.references.map((r) => r.name)).toEqual(["API 650", "Shop Drawing Pertamina"]);
  });

  test("update changes only the sent fields; an empty condition or null document clears it", async () => {
    const { criteria } = await newCriteria();
    const ref = await AcceptanceCriteriaService.createReference(criteria.id, createAcceptanceReferenceRequest.parse({ name: "API 650", referenceNo: "no", condition: "Double-welded", requirement: "Min 40 mm", remarks: "see 5.1.5" }));

    const renamed = await AcceptanceCriteriaService.updateReference(criteria.id, ref.id, updateAcceptanceReferenceRequest.parse({ requirement: "Min 50 mm" }));
    expect(renamed).toMatchObject({ requirement: "Min 50 mm", condition: "Double-welded", remarks: "see 5.1.5" });

    const cleared = await AcceptanceCriteriaService.updateReference(criteria.id, ref.id, updateAcceptanceReferenceRequest.parse({ condition: "", remarks: null }));
    expect(cleared).toMatchObject({ condition: null, remarks: null, requirement: "Min 50 mm" });

    await expect(AcceptanceCriteriaService.updateReference(criteria.id, "missing", updateAcceptanceReferenceRequest.parse({ name: "x" }))).rejects.toMatchObject({ status: 404, cause: "ACCEPTANCE_REFERENCE_NOT_FOUND" });
  });

  test("link a reference document, and lose the link when that document is deleted", async () => {
    const { criteria } = await newCriteria();
    const doc = await ReferenceDocumentService.createDocument(ctx, { name: `API 650 ${tag}` }, new File([new Uint8Array([37, 80, 68, 70])], "api-650.pdf", { type: "application/pdf" }), "user-1");
    docIds.push(doc.id);
    fileIds.add(doc.file!.id);

    const ref = await AcceptanceCriteriaService.createReference(criteria.id, createAcceptanceReferenceRequest.parse({ name: "API 650", referenceNo: "no", requirement: "x", referenceDocumentId: doc.id }));
    expect(ref.referenceDocument).toMatchObject({ id: doc.id, name: `API 650 ${tag}`, mimeType: "application/pdf", originalName: "api-650.pdf" });

    await expect(AcceptanceCriteriaService.createReference(criteria.id, createAcceptanceReferenceRequest.parse({ name: "n", referenceNo: "r", requirement: "x", referenceDocumentId: "missing" }))).rejects.toMatchObject({ status: 404, cause: "REF_DOC_NOT_FOUND" });

    await ReferenceDocumentService.deleteDocument(doc.id);
    const detail = await AcceptanceCriteriaService.getCriteriaById(criteria.id);
    expect(detail.references[0].referenceDocument).toBeNull();
  });
});

describe("field photos", () => {
  test("upload stores re-encoded images in order, with the reference's module and the uploader", async () => {
    const { criteria } = await newCriteria();
    const ref = await AcceptanceCriteriaService.createReference(criteria.id, createAcceptanceReferenceRequest.parse({ name: "API 650", referenceNo: "no", requirement: "x" }));

    const first = await photos(criteria.id, ref.id, 2);
    const second = await photos(criteria.id, ref.id, 1);
    expect(first.map((p) => p.sortOrder)).toEqual([0, 1]);
    expect(second[0].sortOrder).toBe(2);
    expect(first[0]).toMatchObject({ mimeType: "image/webp", caption: null });

    const stored = await pgsql.fileStorage.findUniqueOrThrow({ where: { id: (await pgsql.acceptanceReferencePhoto.findUniqueOrThrow({ where: { id: first[0].id } })).fileStorageId } });
    expect(stored).toMatchObject({ module: "ACCEPTANCE_REFERENCE", isUsed: true, createdBy: "user-1" });
    expect((await AcceptanceCriteriaService.getCriteriaById(criteria.id)).references[0].photos).toHaveLength(3);
  });

  test("rejects non-images, oversized files and more than 10 photos per reference", async () => {
    const { criteria } = await newCriteria();
    const ref = await AcceptanceCriteriaService.createReference(criteria.id, createAcceptanceReferenceRequest.parse({ name: "API 650", referenceNo: "no", requirement: "x" }));

    const pdf = new File([new Uint8Array([37, 80, 68, 70])], "a.pdf", { type: "application/pdf" });
    await expect(AcceptanceReferencePhotoService.upload(ctx, criteria.id, ref.id, [pdf], "user-1")).rejects.toMatchObject({ status: 400, cause: "INVALID_FILE_TYPE" });
    await expect(AcceptanceReferencePhotoService.upload(ctx, criteria.id, ref.id, [], "user-1")).rejects.toMatchObject({ status: 400, cause: "NO_FILE" });

    const huge = new File([new Uint8Array(10 * 1024 * 1024 + 1)], "big.png", { type: "image/png" });
    await expect(AcceptanceReferencePhotoService.upload(ctx, criteria.id, ref.id, [huge], "user-1")).rejects.toMatchObject({ status: 400, cause: "FILE_TOO_LARGE" });

    await photos(criteria.id, ref.id, 10);
    await expect(AcceptanceReferencePhotoService.upload(ctx, criteria.id, ref.id, [await png("eleventh.png")], "user-1")).rejects.toMatchObject({ status: 400, cause: "PHOTO_LIMIT_EXCEEDED" });
  });

  test("a reference of another criteria cannot be uploaded to", async () => {
    const a = await newCriteria("A");
    const b = await newCriteria("B");
    const ref = await AcceptanceCriteriaService.createReference(a.criteria.id, createAcceptanceReferenceRequest.parse({ name: "API 650", referenceNo: "no", requirement: "x" }));
    await expect(AcceptanceReferencePhotoService.upload(ctx, b.criteria.id, ref.id, [await png("x.png")], "user-1")).rejects.toMatchObject({ status: 404, cause: "ACCEPTANCE_REFERENCE_NOT_FOUND" });
  });

  test("caption can be set and cleared; removing a photo deletes the row and flags the file unused", async () => {
    const { criteria } = await newCriteria();
    const ref = await AcceptanceCriteriaService.createReference(criteria.id, createAcceptanceReferenceRequest.parse({ name: "API 650", referenceNo: "no", requirement: "x" }));
    const [photo] = await photos(criteria.id, ref.id, 1);

    expect((await AcceptanceReferencePhotoService.updateCaption(criteria.id, ref.id, photo.id, { caption: "Overlap di lapangan" })).caption).toBe("Overlap di lapangan");
    expect((await AcceptanceReferencePhotoService.updateCaption(criteria.id, ref.id, photo.id, updateAcceptancePhotoRequest.parse({ caption: "" }))).caption).toBeNull();

    const fileId = (await pgsql.acceptanceReferencePhoto.findUniqueOrThrow({ where: { id: photo.id } })).fileStorageId;
    await AcceptanceReferencePhotoService.remove(criteria.id, ref.id, photo.id);
    expect(await pgsql.acceptanceReferencePhoto.findUnique({ where: { id: photo.id } })).toBeNull();
    expect((await pgsql.fileStorage.findUniqueOrThrow({ where: { id: fileId } })).isUsed).toBe(false);
    await expect(AcceptanceReferencePhotoService.remove(criteria.id, ref.id, photo.id)).rejects.toMatchObject({ status: 404, cause: "ACCEPTANCE_PHOTO_NOT_FOUND" });
  });

  test("deleting a reference or the whole criteria flags every photo file unused", async () => {
    const { criteria } = await newCriteria();
    const ref1 = await AcceptanceCriteriaService.createReference(criteria.id, createAcceptanceReferenceRequest.parse({ name: "API 650", referenceNo: "no", requirement: "x" }));
    const ref2 = await AcceptanceCriteriaService.createReference(criteria.id, createAcceptanceReferenceRequest.parse({ name: "Shop Drawing", referenceNo: "no", requirement: "y" }));
    const [p1] = await photos(criteria.id, ref1.id, 1);
    const [p2] = await photos(criteria.id, ref2.id, 1);
    const f1 = (await pgsql.acceptanceReferencePhoto.findUniqueOrThrow({ where: { id: p1.id } })).fileStorageId;
    const f2 = (await pgsql.acceptanceReferencePhoto.findUniqueOrThrow({ where: { id: p2.id } })).fileStorageId;

    await AcceptanceCriteriaService.deleteReference(criteria.id, ref1.id);
    expect((await pgsql.fileStorage.findUniqueOrThrow({ where: { id: f1 } })).isUsed).toBe(false);
    expect((await pgsql.fileStorage.findUniqueOrThrow({ where: { id: f2 } })).isUsed).toBe(true);

    await AcceptanceCriteriaService.deleteCriteria(criteria.id);
    expect((await pgsql.fileStorage.findUniqueOrThrow({ where: { id: f2 } })).isUsed).toBe(false);
    expect(await pgsql.acceptanceReference.count({ where: { acceptanceCriteriaId: criteria.id } })).toBe(0);
  });
});

describe("file cleanup", () => {
  test("keeps a photo file that a photo row still uses, reclaims it once the photo is removed", async () => {
    const { criteria } = await newCriteria();
    const ref = await AcceptanceCriteriaService.createReference(criteria.id, createAcceptanceReferenceRequest.parse({ name: "API 650", referenceNo: "no", requirement: "x" }));
    const [photo] = await photos(criteria.id, ref.id, 1);
    const fileId = (await pgsql.acceptanceReferencePhoto.findUniqueOrThrow({ where: { id: photo.id } })).fileStorageId;

    const old = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000);
    await pgsql.fileStorage.update({ where: { id: fileId }, data: { isUsed: false, createdAt: old } });
    expect((await FileRepository.findExpiredUnusedFiles()).map((f) => f.id)).not.toContain(fileId);

    await AcceptanceReferencePhotoService.remove(criteria.id, ref.id, photo.id);
    await pgsql.fileStorage.update({ where: { id: fileId }, data: { createdAt: old } });
    expect((await FileRepository.findExpiredUnusedFiles()).map((f) => f.id)).toContain(fileId);
  });
});
