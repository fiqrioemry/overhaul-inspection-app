// Optional start / end year on a tank, and the 35-photo cap of a daily report. Storage is stubbed;
// the rows are real.
//
//   bun --env-file=.env.development test tests/integration/tank-years-and-photo-limit.test.ts

import { describe, test, expect, beforeAll, afterAll, spyOn } from "bun:test";
import sharp from "sharp";
import { pgsql } from "@/lib/database";
import { FileService } from "@/modules/files/file.service";
import { TankService } from "@/modules/tanks/tank.service";
import { createTankRequest, updateTankRequest } from "@/modules/tanks/tank.schema";
import { DailyReportService } from "@/modules/daily-reports/daily-report.service";

const tankIds: string[] = [];
let actorId: string;
const uploadSpy = spyOn(FileService, "uploadFileToStorage").mockResolvedValue(undefined as never);
const ctx = {} as never;

async function createTank(extra: Record<string, unknown> = {}) {
  const tank = await TankService.createTank(createTankRequest.parse({ tankNo: `TEST-YEAR-${crypto.randomUUID()}`.slice(0, 50), ...extra }), null as never);
  tankIds.push(tank!.id);
  return tank!;
}

beforeAll(async () => {
  actorId = (await pgsql.user.create({ data: { email: `test-years-${crypto.randomUUID()}@example.test`, name: "Years Tester", role: "INSPECTOR" } })).id;
});

afterAll(async () => {
  uploadSpy.mockRestore();
  const reports = await pgsql.dailyReport.findMany({ where: { tankId: { in: tankIds } }, select: { id: true } });
  const attachments = await pgsql.dailyReportAttachment.findMany({ where: { dailyReportId: { in: reports.map((r) => r.id) } }, select: { fileStorageId: true } });
  await pgsql.dailyReportAttachment.deleteMany({ where: { dailyReportId: { in: reports.map((r) => r.id) } } });
  await pgsql.fileStorage.deleteMany({ where: { id: { in: attachments.map((a) => a.fileStorageId) } } });
  await pgsql.dailyReport.deleteMany({ where: { tankId: { in: tankIds } } });
  await pgsql.tank.deleteMany({ where: { id: { in: tankIds } } });
  await pgsql.user.delete({ where: { id: actorId } }); // cascades its activity logs
  await pgsql.$disconnect();
});

describe("tank start / end year", () => {
  test("is optional, stored on create and listed", async () => {
    const without = await createTank();
    expect([without.startYear, without.endYear]).toEqual([null, null]);

    const tank = await createTank({ startYear: 2025, endYear: 2026 });
    expect([tank.startYear, tank.endYear]).toEqual([2025, 2026]);

    const listed = await TankService.listTanks({ search: tank.tankNo, page: 1, limit: 5 });
    expect(listed.data[0]).toMatchObject({ startYear: 2025, endYear: 2026 });
  });

  test("an end before the start is rejected, also against the stored value", async () => {
    await expect(createTank({ startYear: 2026, endYear: 2025 })).rejects.toMatchObject({ status: 422 });

    const tank = await createTank({ startYear: 2025 });
    await expect(TankService.updateTank(tank.id, updateTankRequest.parse({ endYear: 2024 }), actorId)).rejects.toMatchObject({ status: 422 });
    expect((await TankService.updateTank(tank.id, updateTankRequest.parse({ endYear: 2025 }), actorId))!.endYear).toBe(2025);
  });

  test("an update leaves omitted years alone and null clears them", async () => {
    const tank = await createTank({ startYear: 2024, endYear: 2025 });
    const renamed = await TankService.updateTank(tank.id, updateTankRequest.parse({ qcInspector: "A" }), actorId);
    expect([renamed!.startYear, renamed!.endYear]).toEqual([2024, 2025]);

    const cleared = await TankService.updateTank(tank.id, updateTankRequest.parse({ startYear: null, endYear: null }), actorId);
    expect([cleared!.startYear, cleared!.endYear]).toEqual([null, null]);
  });

  test("years outside 1900-2100 or with decimals are invalid", () => {
    for (const startYear of [1899, 2101, 2025.5]) expect(createTankRequest.safeParse({ tankNo: "x", startYear }).success).toBe(false);
  });
});

describe("daily report photo limit", () => {
  test("35 photos are accepted, 36 are not", async () => {
    const png = await sharp({ create: { width: 2, height: 2, channels: 3, background: "#fff" } }).png().toBuffer();
    const photos = (n: number) => Array.from({ length: n }, (_, i) => new File([new Uint8Array(png)], `p${i}.png`, { type: "image/png" }));
    const tank = await createTank();
    // The report's inspector defaults to the uploader, so it has to be a real user.
    const { id: userId } = await pgsql.user.findFirstOrThrow({ select: { id: true } });
    const data = { tankId: tank.id, reportDate: "2026-09-01", description: "<p>photos</p>" };

    await expect(DailyReportService.createReport(ctx, data, photos(36), userId)).rejects.toMatchObject({ status: 400 });
    const report = await DailyReportService.createReport(ctx, data, photos(35), userId);
    expect(report!.attachments).toHaveLength(35);
    await expect(DailyReportService.updateReport(ctx, report!.id, {}, photos(1), userId)).rejects.toMatchObject({ status: 400 });
  });
});
