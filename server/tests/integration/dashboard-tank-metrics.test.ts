// Integration tests for the dashboard tank metrics: under-overhaul / completed counts and
// the Sungai Gerong / Pladju split of the tanks under overhaul.
//
// Run with the local dev database (see server/CLAUDE.md — bun auto-loads .env.local, which
// points at the wrong DB host; use .env.development instead):
//
//   bun --env-file=.env.development test tests/integration/dashboard-tank-metrics.test.ts
//
// getSummary() counts the whole fleet, so every assertion is a *delta* against a baseline
// captured before the fixtures are inserted. That keeps the tests correct against a seeded
// dev database instead of assuming an empty one. Fixtures use unique cuid-based tank numbers
// and are deleted in afterAll.

import { describe, test, expect, beforeAll, afterAll } from "bun:test";
import { pgsql } from "@/lib/database";
import { ProcessStatusEnum, ProcessType, TankCategoryEnum, TankLocationEnum } from "generated/prisma";
import { DashboardService, foldProcessStatusCounts, foldTankLocationCounts } from "@/modules/dashboard/dashboard.service";
import type { DashboardSummary } from "@/modules/dashboard/dashboard.types";

const createdTankIds: string[] = [];
const createdTemplateIds: string[] = [];

async function createTank(options: {
  category: TankCategoryEnum;
  location?: TankLocationEnum | null;
  deleted?: boolean;
  /** One TankProcess is created per entry, each backed by its own throwaway template. */
  processes?: ProcessStatusEnum[];
}) {
  const tank = await pgsql.tank.create({
    data: {
      tankNo: `TEST-DASH-${crypto.randomUUID()}`,
      category: options.category,
      location: options.location ?? null,
      deletedAt: options.deleted ? new Date() : null,
    },
  });
  createdTankIds.push(tank.id);

  for (const [index, status] of (options.processes ?? []).entries()) {
    const template = await pgsql.processTemplate.create({
      data: { name: `Dash Template ${index} ${crypto.randomUUID()}`, type: ProcessType.WORK, sequenceOrder: index + 1 },
    });
    createdTemplateIds.push(template.id);
    await pgsql.tankProcess.create({
      data: {
        tankId: tank.id,
        processTemplateId: template.id,
        sequenceOrder: index + 1,
        status,
      },
    });
  }
  return tank;
}

let baseline: DashboardSummary;
let after: DashboardSummary;

beforeAll(async () => {
  baseline = await DashboardService.getSummary();

  // 1-2: plainly under overhaul, one per site.
  await createTank({ category: TankCategoryEnum.OVERHAUL, location: TankLocationEnum.SUNGAI_GERONG });
  await createTank({ category: TankCategoryEnum.OVERHAUL, location: TankLocationEnum.PLADJU });
  // 3: overhaul finished — OVERHAUL with every process COMPLETED.
  await createTank({
    category: TankCategoryEnum.OVERHAUL,
    location: TankLocationEnum.SUNGAI_GERONG,
    processes: [ProcessStatusEnum.COMPLETED, ProcessStatusEnum.COMPLETED],
  });
  // 4-5: not under overhaul, but still occupy a site.
  await createTank({ category: TankCategoryEnum.NON_OVERHAUL, location: TankLocationEnum.PLADJU });
  await createTank({ category: TankCategoryEnum.NON_OVERHAUL, location: TankLocationEnum.SUNGAI_GERONG });
  // 6: soft-deleted — must not reach any count, despite matching both metrics.
  await createTank({
    category: TankCategoryEnum.OVERHAUL,
    location: TankLocationEnum.SUNGAI_GERONG,
    deleted: true,
    processes: [ProcessStatusEnum.COMPLETED],
  });
  // 7: completed but sited nowhere — counts as completed and `unassigned`, at neither site.
  await createTank({ category: TankCategoryEnum.OVERHAUL, location: null, processes: [ProcessStatusEnum.COMPLETED] });
  // 8: under overhaul with an unfinished process — in progress, not completed.
  await createTank({
    category: TankCategoryEnum.OVERHAUL,
    location: TankLocationEnum.PLADJU,
    processes: [ProcessStatusEnum.COMPLETED, ProcessStatusEnum.IN_PROGRESS],
  });
  // 9: NON_OVERHAUL with a completed process — not an overhaul, so never "completed".
  await createTank({ category: TankCategoryEnum.NON_OVERHAUL, location: TankLocationEnum.PLADJU, processes: [ProcessStatusEnum.COMPLETED] });
  // 10: under overhaul, no processes yet, sited nowhere — `unassigned`, and not completed.
  await createTank({ category: TankCategoryEnum.OVERHAUL, location: null });

  after = await DashboardService.getSummary();
});

afterAll(async () => {
  // TankProcess cascades from Tank; templates are removed afterwards.
  await pgsql.tank.deleteMany({ where: { id: { in: createdTankIds } } });
  await pgsql.processTemplate.deleteMany({ where: { id: { in: createdTemplateIds } } });
  await pgsql.$disconnect();
});

describe("DashboardService.getSummary — tank metrics", () => {
  test("under-overhaul count includes only tanks whose category is OVERHAUL (case 1)", () => {
    // Fixtures 1, 2, 3, 7, 8 and 10. Fixture 6 matches the category but is soft-deleted.
    expect(after.tanks.underOverhaul - baseline.tanks.underOverhaul).toBe(6);
  });

  test("the 'in progress' figure is the same count as the card's primary value (case 2)", async () => {
    // The card renders tanks.underOverhaul both as the headline number and as "x in progress",
    // so there is a single source for both and it agrees with a direct query.
    const direct = await pgsql.tank.count({ where: { deletedAt: null, category: TankCategoryEnum.OVERHAUL } });
    expect(after.tanks.underOverhaul).toBe(direct);
  });

  test("completed count includes only overhaul tanks whose processes are all completed (case 3)", () => {
    // Fixtures 3 and 7. Fixture 8 is still running, fixture 10 has no processes, fixture 9 is
    // not an overhaul tank and fixture 6 is soft-deleted.
    expect(after.tanks.completed - baseline.tanks.completed).toBe(2);
  });

  test("soft-deleted tanks are excluded from every tank count (case 4)", () => {
    // Ten tanks created, one of them soft-deleted.
    expect(after.tanks.total - baseline.tanks.total).toBe(9);
    // Fixture 6 would otherwise have added to underOverhaul, completed and Sungai Gerong.
    expect(after.tanks.underOverhaul - baseline.tanks.underOverhaul).toBe(6);
    expect(after.tanks.completed - baseline.tanks.completed).toBe(2);
    expect(after.tanks.byLocation.sungaiGerong - baseline.tanks.byLocation.sungaiGerong).toBe(2);
  });

  test("Sungai Gerong count is correct (case 5)", () => {
    // Fixtures 1 and 3 — fixture 5 sits at the same site but is not under overhaul.
    expect(after.tanks.byLocation.sungaiGerong - baseline.tanks.byLocation.sungaiGerong).toBe(2);
  });

  test("Pladju count is correct (case 6)", () => {
    // Fixtures 2 and 8 — fixtures 4 and 9 sit at the same site but are not under overhaul.
    expect(after.tanks.byLocation.pladju - baseline.tanks.byLocation.pladju).toBe(2);
  });

  test("location counts cover only tanks under overhaul (case 7)", async () => {
    const where = { deletedAt: null, category: TankCategoryEnum.OVERHAUL };
    const sungaiGerong = await pgsql.tank.count({ where: { ...where, location: TankLocationEnum.SUNGAI_GERONG } });
    const pladju = await pgsql.tank.count({ where: { ...where, location: TankLocationEnum.PLADJU } });

    expect(after.tanks.byLocation.sungaiGerong).toBe(sungaiGerong);
    expect(after.tanks.byLocation.pladju).toBe(pladju);

    // The fixtures deliberately include NON_OVERHAUL tanks
    // at both sites; none of them may reach the breakdown.
    const sited = await pgsql.tank.count({ where: { deletedAt: null, location: { not: null } } });
    expect(sungaiGerong + pladju).toBeLessThan(sited);
  });

  test("the breakdown sums to the Under Overhaul card's value (case 8)", () => {
    const { sungaiGerong, pladju, unassigned } = after.tanks.byLocation;
    expect(sungaiGerong + pladju + unassigned).toBe(after.tanks.underOverhaul);
  });

  test("a tank under overhaul with no location is kept under `unassigned` (case 9)", () => {
    // Fixtures 7 and 10.
    expect(after.tanks.byLocation.unassigned - baseline.tanks.byLocation.unassigned).toBe(2);
  });

  test("every bucket is always present as a number, including in the live response (case 10)", () => {
    expect(after.tanks.byLocation).toEqual({
      sungaiGerong: expect.any(Number),
      pladju: expect.any(Number),
      unassigned: expect.any(Number),
    });
  });
});

function site(summary: DashboardSummary, location: TankLocationEnum | null) {
  return summary.locations.find((l) => l.location === location) ?? { location, tanks: 0, processes: { total: 0, notStarted: 0, inProgress: 0, completed: 0 } };
}

describe("DashboardService.getSummary — tank states, process status and locations", () => {
  test("tank states partition the tanks under overhaul", () => {
    // Completed: 3, 7. In progress: 8 (one completed, one running). Not started: 1, 2, 10.
    expect(after.tanks.inProgress - baseline.tanks.inProgress).toBe(1);
    expect(after.tanks.notStarted - baseline.tanks.notStarted).toBe(3);
    expect(after.tanks.completed + after.tanks.inProgress + after.tanks.notStarted).toBe(after.tanks.underOverhaul);
  });

  test("process counts cover only live overhaul tanks, split by status", () => {
    // 3 (2 completed), 7 (1 completed), 8 (1 completed, 1 in progress). Fixture 6 is deleted
    // and fixture 9 is not an overhaul, so their processes are left out.
    expect(after.processes.total - baseline.processes.total).toBe(5);
    expect(after.processes.completed - baseline.processes.completed).toBe(4);
    expect(after.processes.inProgress - baseline.processes.inProgress).toBe(1);
    expect(after.processes.notStarted - baseline.processes.notStarted).toBe(0);
    expect(after.processes.notStarted + after.processes.inProgress + after.processes.completed).toBe(after.processes.total);
  });

  test("locations split tanks and processes per site and sum back to the totals", () => {
    const delta = (location: TankLocationEnum | null) => {
      const a = site(after, location);
      const b = site(baseline, location);
      return {
        tanks: a.tanks - b.tanks,
        total: a.processes.total - b.processes.total,
        completed: a.processes.completed - b.processes.completed,
        inProgress: a.processes.inProgress - b.processes.inProgress,
      };
    };
    expect(delta(TankLocationEnum.SUNGAI_GERONG)).toEqual({ tanks: 2, total: 2, completed: 2, inProgress: 0 });
    expect(delta(TankLocationEnum.PLADJU)).toEqual({ tanks: 2, total: 2, completed: 1, inProgress: 1 });
    expect(delta(null)).toEqual({ tanks: 2, total: 1, completed: 1, inProgress: 0 });

    const sum = after.locations.reduce((acc, l) => ({ tanks: acc.tanks + l.tanks, total: acc.total + l.processes.total, completed: acc.completed + l.processes.completed }), { tanks: 0, total: 0, completed: 0 });
    expect(sum).toEqual({ tanks: after.tanks.underOverhaul, total: after.processes.total, completed: after.processes.completed });
    // Both sites are always listed, even with nothing there.
    expect(after.locations.map((l) => l.location)).toEqual(expect.arrayContaining([TankLocationEnum.SUNGAI_GERONG, TankLocationEnum.PLADJU]));
  });
});

describe("foldProcessStatusCounts", () => {
  test("zero-fills missing statuses and derives the total from the parts", () => {
    expect(foldProcessStatusCounts([])).toEqual({ total: 0, notStarted: 0, inProgress: 0, completed: 0 });
    expect(
      foldProcessStatusCounts([
        { status: ProcessStatusEnum.COMPLETED, _count: { _all: 3 } },
        { status: ProcessStatusEnum.NOT_STARTED, _count: { _all: 2 } },
      ]),
    ).toEqual({ total: 5, notStarted: 2, inProgress: 0, completed: 3 });
  });
});

describe("foldTankLocationCounts", () => {
  test("reports zero for a location with no rows instead of dropping it (case 10)", () => {
    expect(foldTankLocationCounts([])).toEqual({ sungaiGerong: 0, pladju: 0, unassigned: 0 });
    expect(foldTankLocationCounts([{ location: TankLocationEnum.PLADJU, _count: { _all: 4 } }])).toEqual({
      sungaiGerong: 0,
      pladju: 4,
      unassigned: 0,
    });
  });

  test("keeps tanks with no location under `unassigned` rather than attributing them to a site", () => {
    expect(
      foldTankLocationCounts([
        { location: null, _count: { _all: 7 } },
        { location: TankLocationEnum.SUNGAI_GERONG, _count: { _all: 2 } },
      ]),
    ).toEqual({ sungaiGerong: 2, pladju: 0, unassigned: 7 });
  });
});
