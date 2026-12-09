// Integration tests for tank -> process workflow generation (no project layer).
//
// Run with the local dev database (see server/CLAUDE.md — bun auto-loads .env.local, which
// points at the wrong DB host; use .env.development instead):
//
//   bun --env-file=.env.development test tests/integration/tank-process-generation.test.ts
//
// Requires seeded process templates (bunx prisma db seed). Fixtures use unique cuid-based tank
// numbers and are deleted in afterAll.

import { describe, test, expect, beforeAll, afterAll } from "bun:test";
import { pgsql } from "@/lib/database";
import { ProcessStatusEnum, ProcessType, RoleEnum, TankCategoryEnum } from "generated/prisma";
import { TankService } from "@/modules/tanks/tank.service";

const tankIds: string[] = [];
const templateIds: string[] = [];
let actorUserId: string;
let defaultTemplateCount: number;

async function newTank(category: TankCategoryEnum) {
  const tank = await TankService.createTank({ tankNo: `TEST-GEN-${crypto.randomUUID()}`, category }, actorUserId);
  tankIds.push(tank!.id);
  return tank!;
}

beforeAll(async () => {
  const user = await pgsql.user.create({
    data: { email: `test-generation-${crypto.randomUUID()}@example.test`, name: "Generation Tester", role: RoleEnum.ADMIN },
  });
  actorUserId = user.id;

  defaultTemplateCount = await pgsql.processTemplate.count({ where: { isActive: true, deletedAt: null, applicabilityRule: null } });
});

afterAll(async () => {
  await pgsql.tank.deleteMany({ where: { id: { in: tankIds } } }); // cascades processes -> checklist
  await pgsql.processTemplate.deleteMany({ where: { id: { in: templateIds } } }).catch(() => {});
  await pgsql.tank.deleteMany({ where: { createdBy: actorUserId } });
  await pgsql.user.delete({ where: { id: actorUserId } }).catch(() => {});
  await pgsql.$disconnect();
});

describe("TankService.createTank — process generation", () => {
  test("an OVERHAUL tank gets the default workflow, all NOT_STARTED, owned directly by the tank", async () => {
    expect(defaultTemplateCount).toBeGreaterThan(0);
    const tank = await newTank(TankCategoryEnum.OVERHAUL);

    const processes = await pgsql.tankProcess.findMany({ where: { tankId: tank.id }, orderBy: { sequenceOrder: "asc" } });
    expect(processes).toHaveLength(defaultTemplateCount);
    expect(processes.every((p) => p.status === ProcessStatusEnum.NOT_STARTED)).toBe(true);
  });

  test("a NON_OVERHAUL tank starts without processes", async () => {
    const tank = await newTank(TankCategoryEnum.NON_OVERHAUL);
    expect(await pgsql.tankProcess.count({ where: { tankId: tank.id } })).toBe(0);
  });
});

describe("TankService.generateProcesses / getAvailableTemplates", () => {
  test("generating the default set on a bare tank is idempotent", async () => {
    const tank = await newTank(TankCategoryEnum.NON_OVERHAUL);

    const first = await TankService.generateProcesses(tank.id);
    const second = await TankService.generateProcesses(tank.id);

    expect(first.generated).toBe(defaultTemplateCount);
    expect(second.generated).toBe(0);
    expect(await pgsql.tankProcess.count({ where: { tankId: tank.id } })).toBe(defaultTemplateCount);
  });

  test("a single template can be added, and then drops out of the available list", async () => {
    const template = await pgsql.processTemplate.create({
      data: { code: `TEST-GEN-TPL-${crypto.randomUUID()}`, name: "Generation Extra", type: ProcessType.WORK, sequenceOrder: 9999 },
    });
    templateIds.push(template.id);
    const tank = await newTank(TankCategoryEnum.NON_OVERHAUL);

    const before = await TankService.getAvailableTemplates(tank.id);
    expect(before.some((t) => t.id === template.id)).toBe(true);

    const result = await TankService.generateProcesses(tank.id, [template.id]);
    expect(result.generated).toBe(1);

    const after = await TankService.getAvailableTemplates(tank.id);
    expect(after.some((t) => t.id === template.id)).toBe(false);
    expect(await pgsql.tankProcess.count({ where: { tankId: tank.id } })).toBe(1);
  });

  test("an unknown tank is a 404", async () => {
    await expect(TankService.generateProcesses("does-not-exist")).rejects.toMatchObject({ status: 404 });
  });
});
