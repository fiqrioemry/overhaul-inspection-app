// Deleting a daily report (Last Progress delete button on /tanks/:id) soft-deletes the report,
// its photos, and releases the photo files for the cleanup worker.
//
//   bun --env-file=.env.development test tests/integration/daily-report-delete.test.ts

import { describe, test, expect, beforeAll, afterAll } from "bun:test";
import { pgsql } from "@/lib/database";
import { DailyReportService } from "@/modules/daily-reports/daily-report.service";

let tankId: string;
let actorId: string;
const reportIds: string[] = [];
const fileIds: string[] = [];

async function createReport(withPhotos: number) {
  const report = await pgsql.dailyReport.create({
    data: { tankId, reportDate: new Date("2026-09-01"), description: "<p>to delete</p>", remarks: "<p>r</p>" },
  });
  reportIds.push(report.id);
  const attachmentFileIds: string[] = [];
  for (let i = 0; i < withPhotos; i++) {
    const path = `DAILY_REPORT/${crypto.randomUUID()}.webp`;
    const file = await pgsql.fileStorage.create({
      data: { url: `https://storage.example.invalid/${path}`, path, module: "DAILY_REPORT", mimeType: "image/webp", size: 1, isUsed: true, meta: {} },
    });
    fileIds.push(file.id);
    attachmentFileIds.push(file.id);
    await pgsql.dailyReportAttachment.create({ data: { dailyReportId: report.id, fileStorageId: file.id, attachmentUrl: file.url, sortOrder: i } });
  }
  return { id: report.id, attachmentFileIds };
}

beforeAll(async () => {
  actorId = (await pgsql.user.create({ data: { email: `test-rdel-${crypto.randomUUID()}@example.test`, name: "Report Delete Tester", role: "INSPECTOR" } })).id;
  tankId = (await pgsql.tank.create({ data: { tankNo: `TEST-TANK-RDEL-${crypto.randomUUID()}` } })).id;
});

afterAll(async () => {
  await pgsql.dailyReportAttachment.deleteMany({ where: { dailyReportId: { in: reportIds } } });
  await pgsql.fileStorage.deleteMany({ where: { id: { in: fileIds } } });
  await pgsql.dailyReport.deleteMany({ where: { id: { in: reportIds } } });
  await pgsql.tank.delete({ where: { id: tankId } });
  await pgsql.user.delete({ where: { id: actorId } });
  await pgsql.$disconnect();
});

describe("DailyReportService.deleteReport", () => {
  test("soft-deletes the report and its photos and flags their files unused", async () => {
    const { id, attachmentFileIds } = await createReport(2);
    const untouched = await createReport(1);

    await DailyReportService.deleteReport(id, actorId);

    expect((await pgsql.dailyReport.findUnique({ where: { id } }))?.deletedAt).not.toBeNull();
    const attachments = await pgsql.dailyReportAttachment.findMany({ where: { dailyReportId: id } });
    expect(attachments).toHaveLength(2);
    expect(attachments.every((a) => a.deletedAt !== null)).toBe(true);
    const files = await pgsql.fileStorage.findMany({ where: { id: { in: attachmentFileIds } } });
    expect(files.every((f) => f.isUsed === false)).toBe(true);

    // Another report's photos are left alone.
    expect((await pgsql.dailyReport.findUnique({ where: { id: untouched.id } }))?.deletedAt).toBeNull();
    const other = await pgsql.fileStorage.findMany({ where: { id: { in: untouched.attachmentFileIds } } });
    expect(other.every((f) => f.isUsed === true)).toBe(true);
  });

  test("a report without photos can be deleted", async () => {
    const { id } = await createReport(0);
    await DailyReportService.deleteReport(id, actorId);
    expect((await pgsql.dailyReport.findUnique({ where: { id } }))?.deletedAt).not.toBeNull();
  });

  test("deleting twice, or an unknown id, is a 404", async () => {
    const { id } = await createReport(0);
    await DailyReportService.deleteReport(id, actorId);
    await expect(DailyReportService.deleteReport(id, actorId)).rejects.toMatchObject({ status: 404 });
    await expect(DailyReportService.deleteReport("does-not-exist", actorId)).rejects.toMatchObject({ status: 404 });
  });

  test("a deleted report no longer shows up in the list", async () => {
    const { id } = await createReport(0);
    await DailyReportService.deleteReport(id, actorId);
    const listed = await pgsql.dailyReport.findMany({ where: { tankId, deletedAt: null }, select: { id: true } });
    expect(listed.some((r) => r.id === id)).toBe(false);
  });
});
