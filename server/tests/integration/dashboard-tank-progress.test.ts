// Integration tests for the dashboard's Tank Progress rows: which tank appears, the progress
// percentage, and which process the row names.
//
// Run with the local dev database (see server/CLAUDE.md — bun auto-loads .env.local, which
// points at the wrong DB host; use .env.development instead):
//
//   bun --env-file=.env.development test tests/integration/dashboard-tank-progress.test.ts

import { describe, test, expect, afterAll } from "bun:test";
import { pgsql } from "@/lib/database";
import { ProcessStatusEnum, ProcessType, TankCategoryEnum } from "generated/prisma";
import { DashboardService, resolveDisplayProcess } from "@/modules/dashboard/dashboard.service";
import type { TankProgressProcess } from "@/modules/dashboard/dashboard.types";

const tankIds: string[] = [];
const templateIds: string[] = [];

async function createTemplate(sequenceOrder: number) {
  const template = await pgsql.processTemplate.create({
    data: { code: `TEST-PROGRESS-${crypto.randomUUID()}`, name: `Progress Template ${sequenceOrder}`, type: ProcessType.WORK, sequenceOrder },
  });
  templateIds.push(template.id);
  return template.id;
}

async function createTank(category: TankCategoryEnum = TankCategoryEnum.OVERHAUL) {
  const tank = await pgsql.tank.create({ data: { tankNo: `TEST-TANK-PROGRESS-${crypto.randomUUID()}`, category } });
  tankIds.push(tank.id);
  return tank;
}

async function createProcess(tankId: string, name: string, sequenceOrder: number, status: ProcessStatusEnum, finishDate: Date | null = null) {
  return pgsql.tankProcess.create({
    data: {
      tankId,
      processTemplateId: await createTemplate(sequenceOrder),
      name,
      type: ProcessType.WORK,
      sequenceOrder,
      status,
      startDate: new Date("2026-01-01T08:00:00Z"),
      finishDate,
    },
  });
}

async function rowFor(tankId: string) {
  const rows = await DashboardService.getTankProgress();
  return rows.find((r) => r.id === tankId);
}

afterAll(async () => {
  await pgsql.tank.deleteMany({ where: { id: { in: tankIds } } }); // cascades to processes
  await pgsql.processTemplate.deleteMany({ where: { id: { in: templateIds } } }).catch(() => {});
  await pgsql.$disconnect();
});

describe("resolveDisplayProcess", () => {
  const process = (over: Partial<TankProgressProcess>): TankProgressProcess => ({
    id: "p1",
    name: "Process",
    type: "WORK",
    sequenceOrder: 1,
    status: ProcessStatusEnum.COMPLETED,
    ...over,
  });

  test("picks the highest sequenceOrder once everything is completed (case 3)", () => {
    const result = resolveDisplayProcess([
      process({ id: "a", name: "First", sequenceOrder: 1 }),
      process({ id: "b", name: "Last", sequenceOrder: 12 }),
      process({ id: "c", name: "Middle", sequenceOrder: 7 }),
    ]);
    expect(result).toMatchObject({ id: "b", name: "Last", sequenceOrder: 12 });
  });

  test("breaks ties on a duplicate sequenceOrder deterministically (case 5)", () => {
    const tied = [process({ id: "aaa", name: "Tied A", sequenceOrder: 5 }), process({ id: "zzz", name: "Tied Z", sequenceOrder: 5 })];
    const first = resolveDisplayProcess(tied);
    const reversed = resolveDisplayProcess([...tied].reverse());
    expect(first!.id).toBe(reversed!.id);
    expect(first!.id).toBe("zzz");
  });

  test("tolerates a missing sequenceOrder and prefers a valid one (case 6)", () => {
    const result = resolveDisplayProcess([
      process({ id: "a", name: "No order", sequenceOrder: null as unknown as number }),
      process({ id: "b", name: "Ordered", sequenceOrder: 2 }),
    ]);
    expect(result).toMatchObject({ id: "b", name: "Ordered" });

    // All orders missing: still deterministic, still no crash.
    const allMissing = resolveDisplayProcess([
      process({ id: "a", sequenceOrder: undefined as unknown as number }),
      process({ id: "b", sequenceOrder: null as unknown as number }),
    ]);
    expect(allMissing!.id).toBe("b");
  });

  test("returns null for a tank with no processes (case 7)", () => {
    expect(resolveDisplayProcess([])).toBeNull();
  });

  test("names the running process while work is outstanding, matching the previous behaviour (case 8)", () => {
    const result = resolveDisplayProcess([
      process({ id: "a", name: "Done", sequenceOrder: 1, status: ProcessStatusEnum.COMPLETED }),
      process({ id: "b", name: "Running", sequenceOrder: 2, status: ProcessStatusEnum.IN_PROGRESS }),
      process({ id: "c", name: "Waiting", sequenceOrder: 3, status: ProcessStatusEnum.NOT_STARTED }),
    ]);
    expect(result).toMatchObject({ id: "b", name: "Running" });
  });

  test("returns null when nothing is running and the tank is not finished (case 8)", () => {
    const result = resolveDisplayProcess([
      process({ id: "a", sequenceOrder: 1, status: ProcessStatusEnum.COMPLETED }),
      process({ id: "b", sequenceOrder: 2, status: ProcessStatusEnum.NOT_STARTED }),
    ]);
    expect(result).toBeNull();
  });
});

describe("DashboardService.getTankProgress", () => {
  test("a fully completed tank reports 100% and names its final process", async () => {
    const tank = await createTank();
    await createProcess(tank.id, "Preparation", 1, ProcessStatusEnum.COMPLETED, new Date("2026-03-01T08:00:00Z"));
    await createProcess(tank.id, "Hydrotest", 5, ProcessStatusEnum.COMPLETED, new Date("2026-03-02T08:00:00Z"));
    await createProcess(tank.id, "Final Inspection", 20, ProcessStatusEnum.COMPLETED, new Date("2026-03-03T08:00:00Z"));

    const row = await rowFor(tank.id);

    expect(row).toBeDefined();
    expect(row!.tankNo).toBe(tank.tankNo);
    expect(row!.progress).toBe(100);
    expect(row!.allProcessesCompleted).toBe(true);
    expect(row!.displayProcess).toMatchObject({ name: "Final Inspection", sequenceOrder: 20 });
  });

  test("the final process is chosen by sequenceOrder, not by completion or update time", async () => {
    const tank = await createTank();
    // Highest sequenceOrder finished FIRST and is touched FIRST...
    const last = await createProcess(tank.id, "Final Step", 30, ProcessStatusEnum.COMPLETED, new Date("2026-01-10T08:00:00Z"));
    // ...while a lower-sequence process finished later and is updated most recently.
    const earlier = await createProcess(tank.id, "Earlier Step", 2, ProcessStatusEnum.COMPLETED, new Date("2026-06-30T08:00:00Z"));
    await pgsql.tankProcess.update({ where: { id: earlier.id }, data: { remarks: "touched last" } });

    const row = await rowFor(tank.id);

    const refreshedEarlier = await pgsql.tankProcess.findUniqueOrThrow({ where: { id: earlier.id } });
    const refreshedLast = await pgsql.tankProcess.findUniqueOrThrow({ where: { id: last.id } });
    expect(refreshedEarlier.updatedAt.getTime()).toBeGreaterThan(refreshedLast.updatedAt.getTime());
    expect(refreshedEarlier.finishDate!.getTime()).toBeGreaterThan(refreshedLast.finishDate!.getTime());
    // Neither of those changes the answer.
    expect(row!.displayProcess).toMatchObject({ id: last.id, name: "Final Step", sequenceOrder: 30 });
  });

  test("an unfinished tank keeps naming its running process", async () => {
    const tank = await createTank();
    await createProcess(tank.id, "Preparation", 1, ProcessStatusEnum.COMPLETED, new Date("2026-03-01T08:00:00Z"));
    await createProcess(tank.id, "Welding", 2, ProcessStatusEnum.IN_PROGRESS);
    await createProcess(tank.id, "Final Inspection", 9, ProcessStatusEnum.NOT_STARTED);

    const row = await rowFor(tank.id);

    expect(row!.allProcessesCompleted).toBe(false);
    expect(row!.progress).toBe(33);
    expect(row!.displayProcess).toMatchObject({ name: "Welding" });
  });

  test("an overhaul tank with no processes reports 0% and fabricates no final process", async () => {
    const tank = await createTank();

    const row = await rowFor(tank.id);

    expect(row).toBeDefined();
    expect(row!.progress).toBe(0);
    expect(row!.allProcessesCompleted).toBe(false);
    expect(row!.displayProcess).toBeNull();
  });

  test("a NON_OVERHAUL tank stays out of Tank Progress", async () => {
    const tank = await createTank(TankCategoryEnum.NON_OVERHAUL);
    await createProcess(tank.id, "Unrelated", 1, ProcessStatusEnum.NOT_STARTED);

    expect(await rowFor(tank.id)).toBeUndefined();
  });

  test("a soft-deleted tank stays out of Tank Progress", async () => {
    const tank = await createTank();
    await pgsql.tank.update({ where: { id: tank.id }, data: { deletedAt: new Date() } });

    expect(await rowFor(tank.id)).toBeUndefined();
  });

  // No N+1 is enforced structurally rather than by counting queries: getTankProgress issues a
  // single tank.findMany and pulls processes through its select, and resolveDisplayProcess is a
  // pure function over the rows already fetched. What is asserted here is the observable
  // consequence: every tank resolves fully in one call, no matter how many there are.
  test("many tanks all resolve from a single service call", async () => {
    const created: string[] = [];
    for (let i = 0; i < 4; i++) {
      const tank = await createTank();
      await createProcess(tank.id, `Batch ${i} — done`, 1, ProcessStatusEnum.COMPLETED, new Date("2026-03-01T08:00:00Z"));
      await createProcess(tank.id, `Batch ${i} — running`, 2, ProcessStatusEnum.IN_PROGRESS);
      created.push(tank.id);
    }

    const rows = await DashboardService.getTankProgress();

    for (const tankId of created) {
      const row = rows.find((r) => r.id === tankId);
      expect(row).toBeDefined();
      expect(row!.processes).toHaveLength(2);
      expect(row!.displayProcess!.name).toContain("running");
      expect(row!.progress).toBe(50);
    }
  });
});
