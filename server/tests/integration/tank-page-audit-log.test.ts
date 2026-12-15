// Audit log for the write endpoints behind /tanks/:id and /tanks/:id/edit: the tank itself (PATCH),
// tank documents (upload / rename / delete),
// processes (generate / delete) and the Last Progress daily reports (create / update / delete).
// Every change writes one UserActivityLog entry under the acting user, in the same transaction as
// the change, and a request that changes nothing writes none.
//
//   bun --env-file=.env.development test tests/integration/tank-page-audit-log.test.ts
//
// Storage is stubbed; the rows are real. Fixtures are throwaway and removed in afterAll.

import { describe, test, expect, beforeAll, afterAll, spyOn } from "bun:test";
import { pgsql } from "@/lib/database";
import { ProcessStatusEnum, ProcessType, RoleEnum } from "generated/prisma";
import { FileService } from "@/modules/files/file.service";
import { TankService } from "@/modules/tanks/tank.service";
import { updateTankRequest } from "@/modules/tanks/tank.schema";
import { TankDocumentService } from "@/modules/tanks/tank-document.service";
import { TankProcessService } from "@/modules/tank-processes/tank-process.service";
import { DailyReportService } from "@/modules/daily-reports/daily-report.service";
import { tankAction } from "@/config/constant/tank.constant";
import { tankProcessAction } from "@/config/constant/tank-process.constant";
import { dailyReportAction } from "@/config/constant/daily-report.constant";

let actorId: string;
let otherUserId: string;
let tankId: string;
let tankNo: string;
const templateIds: string[] = [];
const reportIds: string[] = [];
const fileIds = new Set<string>();
const uploadSpy = spyOn(FileService, "uploadFileToStorage").mockResolvedValue(undefined as never);
const ctx = {} as never;
const pdf = (name: string) => new File([new Uint8Array([37, 80, 68, 70])], name, { type: "application/pdf" });

type Meta = Record<string, any>;
async function logs(action: string): Promise<Meta[]> {
  const rows = await pgsql.userActivityLog.findMany({ where: { userId: actorId, action }, orderBy: { createdAt: "asc" } });
  return rows.map((r) => r.metadata as Meta);
}
const countAll = () => pgsql.userActivityLog.count({ where: { userId: actorId } });

async function newTemplate(sequenceOrder: number) {
  const t = await pgsql.processTemplate.create({ data: { name: `Audit Template ${crypto.randomUUID()}`, type: ProcessType.WORK, sequenceOrder } });
  templateIds.push(t.id);
  return t;
}

beforeAll(async () => {
  actorId = (await pgsql.user.create({ data: { email: `test-audit-actor-${crypto.randomUUID()}@example.test`, name: "Audit Actor", role: RoleEnum.INSPECTOR } })).id;
  otherUserId = (await pgsql.user.create({ data: { email: `test-audit-other-${crypto.randomUUID()}@example.test`, name: "Audit Other", role: RoleEnum.INSPECTOR } })).id;
  tankNo = `TEST-AUDIT-${crypto.randomUUID().slice(0, 8)}`;
  tankId = (await pgsql.tank.create({ data: { tankNo } })).id;
});

afterAll(async () => {
  uploadSpy.mockRestore();
  await pgsql.dailyReportAttachment.deleteMany({ where: { dailyReportId: { in: reportIds } } });
  await pgsql.dailyReport.deleteMany({ where: { id: { in: reportIds } } });
  await pgsql.tankAttachment.deleteMany({ where: { tankId } });
  await pgsql.fileStorage.deleteMany({ where: { id: { in: [...fileIds] } } });
  await pgsql.tank.deleteMany({ where: { id: tankId } }); // cascades processes
  await pgsql.processTemplate.deleteMany({ where: { id: { in: templateIds } } });
  await pgsql.user.deleteMany({ where: { id: { in: [actorId, otherUserId] } } }); // cascades logs
  await pgsql.$disconnect();
});

describe("tank edit (PATCH /tanks/:id)", () => {
  const update = (body: Record<string, unknown>) => TankService.updateTank(tankId, updateTankRequest.parse(body), actorId);
  const updates = () => logs(tankAction.UPDATE_TANK);

  test("records each changed field with its old and new value; clearing a field records null", async () => {
    await pgsql.tank.update({ where: { id: tankId }, data: { startYear: 2024, qcInspector: "Old QC" } });

    await update({ qcInspector: "New QC", capacityM3: 5000, startYear: null, category: "OVERHAUL", contractorName: undefined });

    const [entry] = await updates();
    expect(entry).toMatchObject({ tankId, tankNo });
    expect([...entry.changedFields].sort()).toEqual(["capacityM3", "category", "qcInspector", "startYear"]);
    expect(entry.changes).toEqual({
      qcInspector: { from: "Old QC", to: "New QC" },
      capacityM3: { from: null, to: 5000 },
      startYear: { from: 2024, to: null },
      category: { from: "NON_OVERHAUL", to: "OVERHAUL" },
    });
    expect(entry.shellCourses).toBeUndefined();
  });

  test("saving the values it already has records nothing", async () => {
    const before = await countAll();
    await update({ qcInspector: "New QC", capacityM3: 5000, category: "OVERHAUL" });
    expect(await countAll()).toBe(before);
  });

  test("replacing the shell courses records the old and new set and the new count", async () => {
    await update({ shellCourses: [{ courseNo: 1, thicknessMm: 10 }, { courseNo: 2, thicknessMm: 12, plateDimension: "2000x6000", remarks: "thicker" }] });

    const entry = (await updates())[1];
    expect(entry.changedFields.sort()).toEqual(["shellCourseCount", "shellCourses"]);
    expect(entry.changes).toEqual({ shellCourseCount: { from: null, to: 2 } });
    expect(entry.shellCourses.from).toEqual([]);
    expect(entry.shellCourses.to).toEqual([
      { courseNo: 1, thicknessMm: 10, plateDimension: null, remarks: null },
      { courseNo: 2, thicknessMm: 12, plateDimension: "2000x6000", remarks: "thicker" },
    ]);

    // Sending the same set again changes nothing; dropping course 2 does.
    const before = await countAll();
    await update({ shellCourses: [{ courseNo: 1, thicknessMm: 10 }, { courseNo: 2, thicknessMm: 12, plateDimension: "2000x6000", remarks: "thicker" }] });
    expect(await countAll()).toBe(before);

    await update({ shellCourses: [{ courseNo: 1, thicknessMm: 10 }] });
    const last = (await updates()).at(-1)!;
    expect(last.changes).toEqual({ shellCourseCount: { from: 2, to: 1 } });
    expect(last.shellCourses.to).toHaveLength(1);
  });

  test("a renumbered tank number is recorded under the new number", async () => {
    const newNo = `${tankNo}-B`;
    await update({ tankNo: newNo });
    const last = (await updates()).at(-1)!;
    expect(last).toMatchObject({ tankNo: newNo, changes: { tankNo: { from: tankNo, to: newNo } } });
    await update({ tankNo });
  });

  test("a rejected update records nothing", async () => {
    const before = await countAll();
    await expect(update({ startYear: 2030, endYear: 2020 })).rejects.toMatchObject({ status: 422 });

    const other = await pgsql.tank.create({ data: { tankNo: `TEST-AUDIT-O-${crypto.randomUUID().slice(0, 8)}` } });
    try {
      await expect(TankService.updateTank(other.id, updateTankRequest.parse({ tankNo }), actorId)).rejects.toMatchObject({ status: 409 });
      await expect(TankService.updateTank("missing-tank", updateTankRequest.parse({ qcInspector: "x" }), actorId)).rejects.toMatchObject({ status: 404 });
    } finally {
      await pgsql.tank.delete({ where: { id: other.id } });
    }
    expect(await countAll()).toBe(before);
  });
});

describe("tank documents", () => {
  let doc: { id: string; fileStorageId: string };

  test("upload records the category and every file", async () => {
    const created = await TankDocumentService.upload(ctx, tankId, "NDT_RESULT", [pdf("ut-1.pdf"), pdf("ut-2.pdf")], actorId);
    created.forEach((d) => fileIds.add(d.fileStorageId));
    doc = created[0];

    const [entry] = await logs(tankAction.CREATE_DOCUMENT);
    expect(entry).toMatchObject({ tankId, tankNo, category: "NDT_RESULT" });
    expect(entry.documents.map((d: Meta) => d.name)).toEqual(["ut-1.pdf", "ut-2.pdf"]);
    expect(entry.documents[0]).toMatchObject({ id: doc.id, size: 4, mimeType: "application/pdf" });
  });

  test("a rejected upload leaves no entry", async () => {
    const before = await countAll();
    await expect(TankDocumentService.upload(ctx, tankId, "NDT_RESULT", [], actorId)).rejects.toMatchObject({ status: 400 });
    await expect(TankDocumentService.upload(ctx, "missing-tank", "NDT_RESULT", [pdf("a.pdf")], actorId)).rejects.toMatchObject({ status: 404 });
    expect(await countAll()).toBe(before);
  });

  test("rename records the old and new name, and saving the same name records nothing", async () => {
    await TankDocumentService.rename(tankId, doc.id, "ut-final", actorId);
    expect(await logs(tankAction.UPDATE_DOCUMENT)).toEqual([expect.objectContaining({ tankId, tankNo, documentId: doc.id, category: "NDT_RESULT", previousName: "ut-1.pdf", newName: "ut-final.pdf" })]);

    await TankDocumentService.rename(tankId, doc.id, "ut-final.pdf", actorId);
    expect(await logs(tankAction.UPDATE_DOCUMENT)).toHaveLength(1);
  });

  test("delete records the document that went away", async () => {
    await TankDocumentService.remove(tankId, doc.id, actorId);
    expect(await logs(tankAction.DELETE_DOCUMENT)).toEqual([expect.objectContaining({ tankId, tankNo, documentId: doc.id, category: "NDT_RESULT", name: "ut-final.pdf", size: 4 })]);

    const before = await countAll();
    await expect(TankDocumentService.remove(tankId, doc.id, actorId)).rejects.toMatchObject({ status: 404 });
    expect(await countAll()).toBe(before);
  });
});

describe("tank processes", () => {
  test("generate lists only the processes that were really added; an idempotent repeat records nothing", async () => {
    const [a, b] = [await newTemplate(9001), await newTemplate(9002)];
    // b is already on the tank, so only a is new.
    await pgsql.tankProcess.create({ data: { tankId, processTemplateId: b.id, sequenceOrder: b.sequenceOrder, status: ProcessStatusEnum.NOT_STARTED } });

    const result = await TankService.generateProcesses(tankId, [a.id, b.id], actorId);
    expect(result).toEqual({ generated: 1, requested: 2 });

    const entries = await logs(tankAction.GENERATE_PROCESSES);
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ tankId, tankNo, requested: 2, generated: 1 });
    expect(entries[0].processes).toEqual([expect.objectContaining({ name: a.name, sequenceOrder: 9001 })]);

    await TankService.generateProcesses(tankId, [a.id, b.id], actorId);
    expect(await logs(tankAction.GENERATE_PROCESSES)).toHaveLength(1);
  });

  test("delete records the removed process; a refused delete records nothing", async () => {
    const t = await newTemplate(9003);
    const removable = await pgsql.tankProcess.create({ data: { tankId, processTemplateId: t.id, sequenceOrder: 9003, status: ProcessStatusEnum.NOT_STARTED } });
    const started = await pgsql.tankProcess.create({
      data: { tankId, processTemplateId: (await newTemplate(9004)).id, sequenceOrder: 9004, status: ProcessStatusEnum.IN_PROGRESS },
    });

    const before = await countAll();
    await expect(TankProcessService.deleteProcess(started.id, actorId)).rejects.toMatchObject({ status: 422 });
    expect(await countAll()).toBe(before);

    await TankProcessService.deleteProcess(removable.id, actorId);
    expect(await logs(tankProcessAction.DELETE_PROCESS)).toEqual([
      expect.objectContaining({ tankId, tankNo, tankProcessId: removable.id, processTemplateId: t.id, name: t.name, sequenceOrder: 9003, status: "NOT_STARTED" }),
    ]);
    expect(await pgsql.tankProcess.count({ where: { id: removable.id } })).toBe(0);
  });
});

describe("daily reports", () => {
  let reportId: string;

  test("create records the report, its tank and the inspector", async () => {
    const report = await DailyReportService.createReport(ctx, { tankId, reportDate: "2026-12-01", description: "<p>Welding of shell course 2</p>" } as never, [], actorId);
    reportId = report!.id;
    reportIds.push(reportId);

    expect(await logs(dailyReportAction.CREATE_REPORT)).toEqual([
      expect.objectContaining({ dailyReportId: reportId, tankId, tankNo, tankProcessId: null, reportDate: "2026-12-01", inspectorId: actorId, attachmentsAdded: 0 }),
    ]);
  });

  test("update records the changed fields with before/after for the plain ones", async () => {
    await DailyReportService.updateReport(ctx, reportId, { description: "<p>Welding of shell course 3</p>", reportDate: "2026-12-02", pertaminaPicId: otherUserId } as never, [], actorId);

    const [entry] = await logs(dailyReportAction.UPDATE_REPORT);
    expect(entry).toMatchObject({ dailyReportId: reportId, tankId, tankNo, attachmentsAdded: 0, attachmentsRemoved: 0 });
    expect([...entry.changedFields].sort()).toEqual(["description", "pertaminaPicId", "reportDate"]);
    expect(entry.changes).toEqual({ reportDate: { from: "2026-12-01", to: "2026-12-02" }, pertaminaPicId: { from: null, to: otherUserId } });
    // The rich text itself is not copied into the log.
    expect(JSON.stringify(entry)).not.toContain("shell course 3");
  });

  test("an update that changes nothing records nothing", async () => {
    const before = await countAll();
    await DailyReportService.updateReport(ctx, reportId, { description: "<p>Welding of shell course 3</p>", reportDate: "2026-12-02", pertaminaPicId: otherUserId } as never, [], actorId);
    expect(await countAll()).toBe(before);
  });

  test("adding a photo records an attachments change", async () => {
    const png = new File([new Uint8Array([137, 80, 78, 71])], "photo.png", { type: "image/png" });
    const generate = spyOn(FileService, "generateFileRecord").mockResolvedValue({ url: "https://s.invalid/p.webp", path: `DAILY_REPORT/${crypto.randomUUID()}.webp`, metadata: {}, size: 1, mimeType: "image/webp" } as never);
    try {
      await DailyReportService.updateReport(ctx, reportId, {} as never, [png], actorId);
    } finally {
      generate.mockRestore();
    }
    const attachments = await pgsql.dailyReportAttachment.findMany({ where: { dailyReportId: reportId } });
    attachments.forEach((a) => fileIds.add(a.fileStorageId));

    const entries = await logs(dailyReportAction.UPDATE_REPORT);
    expect(entries).toHaveLength(2);
    expect(entries[1]).toMatchObject({ changedFields: ["attachments"], attachmentsAdded: 1, attachmentsRemoved: 0, changes: {} });
  });

  test("delete records the report and how many photos went with it", async () => {
    await DailyReportService.deleteReport(reportId, actorId);
    expect(await logs(dailyReportAction.DELETE_REPORT)).toEqual([
      expect.objectContaining({ dailyReportId: reportId, tankId, tankNo, reportDate: "2026-12-02", attachmentsRemoved: 1 }),
    ]);

    const before = await countAll();
    await expect(DailyReportService.deleteReport(reportId, actorId)).rejects.toMatchObject({ status: 404 });
    expect(await countAll()).toBe(before);
  });

  test("entries belong to the acting user only", async () => {
    expect(await pgsql.userActivityLog.count({ where: { userId: otherUserId } })).toBe(0);
  });
});
