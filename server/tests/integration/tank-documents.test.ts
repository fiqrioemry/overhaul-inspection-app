// Shop Drawing / Welding And RT Map / NDT Results files on a tank: upload, rename, delete, and how they show
// up on the tank detail. Storage is stubbed; the rows are real.
//
//   bun --env-file=.env.development test tests/integration/tank-documents.test.ts

import { describe, test, expect, beforeAll, afterAll, spyOn } from "bun:test";
import { pgsql } from "@/lib/database";
import { FileService } from "@/modules/files/file.service";
import { TankService } from "@/modules/tanks/tank.service";
import { TankDocumentService } from "@/modules/tanks/tank-document.service";
import { extensionOf, fitDocumentName, withExtension } from "@/modules/files/document-file.rules";
import { TankDocumentCategory } from "generated/prisma";
import { tankDocumentCategory } from "@/modules/tanks/tank.schema";

let tankId: string;
let otherTankId: string;
let actorId: string;
const fileIds = new Set<string>();
const uploadSpy = spyOn(FileService, "uploadFileToStorage").mockResolvedValue(undefined as never);

const pdf = (name: string) => new File([new Uint8Array([37, 80, 68, 70])], name, { type: "application/pdf" });
const ctx = {} as never;

async function upload(category: TankDocumentCategory, files: File[], tank = tankId) {
  const docs = await TankDocumentService.upload(ctx, tank, category, files, actorId);
  docs.forEach((d) => fileIds.add(d.fileStorageId));
  return docs;
}

beforeAll(async () => {
  actorId = (await pgsql.user.create({ data: { email: `test-tank-doc-${crypto.randomUUID()}@example.test`, name: "Tank Doc Tester", role: "INSPECTOR" } })).id;
  tankId = (await pgsql.tank.create({ data: { tankNo: `TEST-TANK-DOC-${crypto.randomUUID()}` } })).id;
  otherTankId = (await pgsql.tank.create({ data: { tankNo: `TEST-TANK-DOC2-${crypto.randomUUID()}` } })).id;
});

afterAll(async () => {
  uploadSpy.mockRestore();
  await pgsql.tankAttachment.deleteMany({ where: { tankId: { in: [tankId, otherTankId] } } });
  await pgsql.fileStorage.deleteMany({ where: { id: { in: [...fileIds] } } });
  await pgsql.tank.deleteMany({ where: { id: { in: [tankId, otherTankId] } } });
  await pgsql.user.delete({ where: { id: actorId } }); // cascades its activity logs
  await pgsql.$disconnect();
});

describe("document name rules", () => {
  test("extensionOf / withExtension keep the file type", () => {
    expect(extensionOf("roof-plate.pdf")).toBe(".pdf");
    expect(extensionOf("roof plate")).toBe("");
    expect(withExtension("roof-plate-drawing", ".pdf")).toBe("roof-plate-drawing.pdf");
    expect(withExtension("Roof.PDF", ".pdf")).toBe("Roof.PDF");
    expect(withExtension("roof.v2", ".pdf")).toBe("roof.v2.pdf");
  });

  test("fitDocumentName cuts long names but keeps the extension", () => {
    const fitted = fitDocumentName(`${"a".repeat(300)}.pdf`);
    expect(fitted).toHaveLength(150);
    expect(fitted.endsWith(".pdf")).toBe(true);
  });
});

describe("TankDocumentService.upload", () => {
  test("creates categorised documents, named after the file and listed in upload order", async () => {
    const first = await upload("SHOP_DRAWING", [pdf("roof-plate.pdf"), pdf("shell-plate.pdf")]);
    const second = await upload("SHOP_DRAWING", [pdf("bottom-plate.pdf")]);
    const map = await upload("WELDING_RT_MAP", [pdf("welding-map.pdf")]);

    expect(first.map((d) => d.name)).toEqual(["roof-plate.pdf", "shell-plate.pdf"]);
    expect(first.every((d) => d.category === "SHOP_DRAWING" && d.mimeType === "application/pdf" && d.size === 4)).toBe(true);
    expect(second[0].sortOrder).toBe(2);
    // Sort order is per category.
    expect(map[0].sortOrder).toBe(0);

    const file = await pgsql.fileStorage.findUniqueOrThrow({ where: { id: first[0].fileStorageId } });
    expect(file.module).toBe("TANK_DOCUMENT");
    expect(file.isUsed).toBe(true);
    expect(file.createdBy).toBe(actorId);
  });

  test("NDT Results is its own list, numbered apart from Welding And RT Map", async () => {
    const welding = await upload("WELDING_RT_MAP", [pdf("welding-2.pdf")]);
    const ndt = await upload("NDT_RESULT", [pdf("ut-report.pdf"), pdf("pt-report.pdf")]);

    expect(ndt.map((d) => [d.category, d.sortOrder])).toEqual([["NDT_RESULT", 0], ["NDT_RESULT", 1]]);
    expect(welding[0].category).toBe("WELDING_RT_MAP");

    const tank = await TankService.getTankById(tankId);
    expect(tank.attachments.filter((a) => a.category === "NDT_RESULT").map((a) => a.name)).toEqual(expect.arrayContaining(["ut-report.pdf", "pt-report.pdf"]));
  });

  test("the upload request takes the three list kinds and no longer the separate maps", () => {
    for (const category of ["SHOP_DRAWING", "WELDING_RT_MAP", "NDT_RESULT"]) expect(tankDocumentCategory.safeParse(category).success).toBe(true);
    for (const category of ["WELDING_MAP", "RT_MAP", "OTHER"]) expect(tankDocumentCategory.safeParse(category).success).toBe(false);
  });

  test("an image scan is stored as uploaded, not re-encoded to a small webp", async () => {
    const bytes = new Uint8Array([137, 80, 78, 71, 1, 2, 3, 4, 5, 6]);
    const [doc] = await upload("WELDING_RT_MAP", [new File([bytes], "rt-map.png", { type: "image/png" })]);
    expect(doc.mimeType).toBe("image/png");
    expect(doc.size).toBe(bytes.length);
    expect(doc.attachmentUrl.endsWith(".png")).toBe(true);
  });

  test("rejects unsupported types, no files, and unknown tanks", async () => {
    await expect(TankDocumentService.upload(ctx, tankId, "WELDING_RT_MAP", [new File(["x"], "run.exe", { type: "application/x-msdownload" })], actorId)).rejects.toMatchObject({ status: 400 });
    await expect(TankDocumentService.upload(ctx, tankId, "WELDING_RT_MAP", [], actorId)).rejects.toMatchObject({ status: 400 });
    await expect(TankDocumentService.upload(ctx, "missing-tank", "NDT_RESULT", [pdf("a.pdf")], actorId)).rejects.toMatchObject({ status: 404 });
  });
});

describe("TankDocumentService.rename", () => {
  test("renames the document and keeps its extension", async () => {
    const [doc] = await upload("SHOP_DRAWING", [pdf("old-name.pdf")]);
    expect((await TankDocumentService.rename(tankId, doc.id, "roof-plate-drawing", actorId)).name).toBe("roof-plate-drawing.pdf");
    expect((await TankDocumentService.rename(tankId, doc.id, "final.pdf", actorId)).name).toBe("final.pdf");
    // The stored file and its original name are untouched.
    const file = await pgsql.fileStorage.findUniqueOrThrow({ where: { id: doc.fileStorageId } });
    expect((file.meta as { originalName: string }).originalName).toBe("old-name.pdf");
  });

  test("another tank's document and hidden OTHER files are not found", async () => {
    const [doc] = await upload("SHOP_DRAWING", [pdf("mine.pdf")]);
    await expect(TankDocumentService.rename(otherTankId, doc.id, "x", actorId)).rejects.toMatchObject({ status: 404 });

    const file = await pgsql.fileStorage.create({ data: { url: "https://s.invalid/a.pdf", path: `TANK/${crypto.randomUUID()}.pdf`, module: "TANK", size: 1, isUsed: true, meta: { originalName: "creation.pdf" } } });
    fileIds.add(file.id);
    const hidden = await pgsql.tankAttachment.create({ data: { tankId, fileStorageId: file.id, attachmentUrl: file.url } });
    expect(hidden.category).toBe("OTHER");
    await expect(TankDocumentService.rename(tankId, hidden.id, "x", actorId)).rejects.toMatchObject({ status: 404 });
    await expect(TankDocumentService.remove(tankId, hidden.id, actorId)).rejects.toMatchObject({ status: 404 });
  });
});

describe("TankDocumentService.remove", () => {
  test("soft-deletes the document and releases its file", async () => {
    const [doc] = await upload("NDT_RESULT", [pdf("to-delete.pdf")]);
    await TankDocumentService.remove(tankId, doc.id, actorId);

    expect((await pgsql.tankAttachment.findUniqueOrThrow({ where: { id: doc.id } })).deletedAt).not.toBeNull();
    expect((await pgsql.fileStorage.findUniqueOrThrow({ where: { id: doc.fileStorageId } })).isUsed).toBe(false);
    await expect(TankDocumentService.remove(tankId, doc.id, actorId)).rejects.toMatchObject({ status: 404 });
  });
});

describe("tank detail", () => {
  test("lists live documents with category, name, type and size", async () => {
    const tank = await TankService.getTankById(tankId);
    const live = tank.attachments.filter((a) => a.category !== "OTHER");
    expect(live.map((a) => a.name)).toContain("roof-plate.pdf");
    expect(live.map((a) => a.name)).not.toContain("to-delete.pdf");
    expect(live.every((a) => a.mimeType && a.size > 0)).toBe(true);

    // A file from tank creation has no display name: it falls back to the original upload name.
    const hidden = tank.attachments.find((a) => a.category === "OTHER");
    expect(hidden?.name).toBe("creation.pdf");
  });
});
