// Integration tests for the "Mark as Completed" direct-completion shortcut on TankProcess.
//
// Run with the local dev database (see server/CLAUDE.md — bun auto-loads .env.local, which
// points at the wrong DB host; use .env.development instead):
//
//   bun --env-file=.env.development test tests/integration/tank-process-complete-direct.test.ts
//
// These tests create their own throwaway Tank/TankProcess fixtures (unique cuid-based
// identifiers) and delete them in afterAll, so they do not disturb existing seeded/dev data.

import { describe, test, expect, beforeAll, afterAll } from "bun:test";
import { Hono, Context } from "hono";
import { pgsql } from "@/lib/database";
import { ProcessStatusEnum, ProcessType, RoleEnum } from "generated/prisma";
import { TankProcessService, DIRECT_COMPLETE_ELIGIBLE_STATUSES } from "@/modules/tank-processes/tank-process.service";
import { TankProcessController } from "@/modules/tank-processes/tank-process.controller";
import { requirePermission } from "@/middlewares/permission.middleware";
import { PERMISSIONS, getPermissionsForRole } from "@/config/constant/permission.constant";
import { errorHandler } from "@/middlewares/error.middleware";

// Builds a minimal Hono app mounting the real route wiring for the direct-complete action
// (the same `requirePermission` + controller used by src/routes/v1/tank-processes.route.ts),
// with a stub identity middleware standing in for `protect` so tests don't need a real
// login/session/Redis round trip while still exercising the actual permission check.
function buildTestApp(role: RoleEnum) {
  const app = new Hono();
  app.use("*", async (c: Context, next: () => Promise<void>) => {
    // A real user row, so anything written to user_activity_logs satisfies its foreign key to users.
    c.set("user", { id: actorUserId, role, permissions: getPermissionsForRole(role) });
    await next();
  });
  app.patch("/processes/:id/complete", requirePermission(PERMISSIONS.PROCESS_UPDATE), TankProcessController.completeDirect);
  app.onError(errorHandler);
  return app;
}

const tankIds: string[] = [];
let templateId: string;
let secondTemplateId: string;
let actorUserId: string;

// A tank holds at most one process per template (@@unique([tankId, processTemplateId])), so each
// scenario gets its own throwaway tank.
async function createTank() {
  const tank = await pgsql.tank.create({ data: { tankNo: `TEST-TANK-${crypto.randomUUID()}` } });
  tankIds.push(tank.id);
  return tank;
}

async function createProcess(tankId: string, status: ProcessStatusEnum, startDate: Date | null = null) {
  return pgsql.tankProcess.create({
    data: {
      tankId,
      processTemplateId: templateId,
      name: "Direct Complete Test Process",
      type: ProcessType.WORK,
      sequenceOrder: 1,
      status,
      startDate,
    },
  });
}

async function createTankWithProcess(status: ProcessStatusEnum, startDate: Date | null = null) {
  const tank = await createTank();
  return createProcess(tank.id, status, startDate);
}

beforeAll(async () => {
  const user = await pgsql.user.create({
    data: { email: `test-direct-complete-${crypto.randomUUID()}@example.test`, name: "Direct Complete Tester", role: RoleEnum.ADMIN },
  });
  actorUserId = user.id;

  const template = await pgsql.processTemplate.create({
    data: { name: `Direct Complete Test Template ${crypto.randomUUID()}`, type: ProcessType.WORK, sequenceOrder: 999 },
  });
  templateId = template.id;

  // Second template so a tank can hold two processes (@@unique([tankId, processTemplateId])).
  const template2 = await pgsql.processTemplate.create({
    data: { name: `Direct Complete Test Template 2 ${crypto.randomUUID()}`, type: ProcessType.WORK, sequenceOrder: 1000 },
  });
  secondTemplateId = template2.id;
});

afterAll(async () => {
  await pgsql.tank.deleteMany({ where: { id: { in: tankIds } } }); // cascades TankProcess
  await pgsql.user.delete({ where: { id: actorUserId } }).catch(() => {}); // cascades activity logs
  await pgsql.processTemplate.delete({ where: { id: templateId } }).catch(() => {});
  await pgsql.processTemplate.delete({ where: { id: secondTemplateId } }).catch(() => {});
  await pgsql.$disconnect();
});

describe("DIRECT_COMPLETE_ELIGIBLE_STATUSES", () => {
  test("permits exactly NOT_STARTED and IN_PROGRESS (case 12)", () => {
    expect(new Set(DIRECT_COMPLETE_ELIGIBLE_STATUSES)).toEqual(new Set([ProcessStatusEnum.NOT_STARTED, ProcessStatusEnum.IN_PROGRESS]));
    expect(DIRECT_COMPLETE_ELIGIBLE_STATUSES).not.toContain(ProcessStatusEnum.COMPLETED);
  });
});

describe("TankProcessService.completeDirect", () => {
  test("NOT_STARTED -> COMPLETED succeeds and sets startDate = finishDate (cases 1, 7)", async () => {
    const process = await createTankWithProcess(ProcessStatusEnum.NOT_STARTED, null);

    const updated = await TankProcessService.completeDirect(process.id);

    expect(updated.status).toBe(ProcessStatusEnum.COMPLETED);
    expect(updated.startDate).not.toBeNull();
    expect(updated.finishDate).not.toBeNull();
    expect(updated.startDate!.getTime()).toBe(updated.finishDate!.getTime());
  });

  test("completing one process leaves the tank's other processes untouched", async () => {
    const tank = await createTank();
    const first = await createProcess(tank.id, ProcessStatusEnum.NOT_STARTED, null);
    const other = await pgsql.tankProcess.create({
      data: {
        tankId: tank.id,
        processTemplateId: secondTemplateId,
        name: "Outstanding Process",
        type: ProcessType.WORK,
        sequenceOrder: 2,
        status: ProcessStatusEnum.NOT_STARTED,
      },
    });

    await TankProcessService.completeDirect(first.id);

    const refreshedOther = await pgsql.tankProcess.findUniqueOrThrow({ where: { id: other.id } });
    expect(refreshedOther.status).toBe(ProcessStatusEnum.NOT_STARTED);
  });

  test("IN_PROGRESS -> COMPLETED succeeds and preserves existing startDate (cases 2, 8)", async () => {
    const existingStart = new Date("2026-01-05T08:00:00Z");
    const process = await createTankWithProcess(ProcessStatusEnum.IN_PROGRESS, existingStart);

    const updated = await TankProcessService.completeDirect(process.id);

    expect(updated.status).toBe(ProcessStatusEnum.COMPLETED);
    expect(updated.startDate!.getTime()).toBe(existingStart.getTime());
    expect(updated.finishDate).not.toBeNull();
    expect(updated.finishDate!.getTime()).not.toBe(existingStart.getTime());
  });

  test("succeeds while a blocking finding is still open, which stays open (cases 5, 6)", async () => {
    const process = await createTankWithProcess(ProcessStatusEnum.IN_PROGRESS, new Date());
    const finding = await pgsql.finding.create({
      data: { tankId: process.tankId, tankProcessId: process.id, findingNo: `TEST-FND-${crypto.randomUUID()}`, title: "Open blocking finding", isBlocking: true },
    });

    const updated = await TankProcessService.completeDirect(process.id);
    expect(updated.status).toBe(ProcessStatusEnum.COMPLETED);

    const refreshed = await pgsql.finding.findUniqueOrThrow({ where: { id: finding.id } });
    expect(refreshed.status).toBe("OPEN");
  });

  test("retrying an already-COMPLETED process is idempotent and does not overwrite completedAt (case 11)", async () => {
    const process = await createTankWithProcess(ProcessStatusEnum.IN_PROGRESS, new Date());

    const first = await TankProcessService.completeDirect(process.id);
    const originalFinishDate = first.finishDate!.getTime();

    // Small delay so a bug that re-stamps finishDate would be detectable.
    await new Promise((r) => setTimeout(r, 10));

    const second = await TankProcessService.completeDirect(process.id);
    expect(second.status).toBe(ProcessStatusEnum.COMPLETED);
    expect(second.finishDate!.getTime()).toBe(originalFinishDate);
  });

  test("missing process throws a 404-style HTTPException (case 10)", async () => {
    await expect(TankProcessService.completeDirect("does-not-exist")).rejects.toMatchObject({ status: 404 });
  });
});

describe("TankProcessService.updateStatus — guarded completion", () => {
  test("IN_PROGRESS -> COMPLETED succeeds with no other requirement", async () => {
    const process = await createTankWithProcess(ProcessStatusEnum.IN_PROGRESS, new Date());

    const updated = await TankProcessService.updateStatus(process.id, { status: ProcessStatusEnum.COMPLETED });

    expect(updated.status).toBe(ProcessStatusEnum.COMPLETED);
    expect(updated.finishDate).not.toBeNull();
  });

  test("an open blocking finding blocks completion with 422", async () => {
    const process = await createTankWithProcess(ProcessStatusEnum.IN_PROGRESS, new Date());
    await pgsql.finding.create({
      data: { tankId: process.tankId, tankProcessId: process.id, findingNo: `TEST-FND-${crypto.randomUUID()}`, title: "Blocking", isBlocking: true },
    });

    await expect(TankProcessService.updateStatus(process.id, { status: ProcessStatusEnum.COMPLETED })).rejects.toMatchObject({ status: 422 });

    expect((await pgsql.tankProcess.findUniqueOrThrow({ where: { id: process.id } })).status).toBe(ProcessStatusEnum.IN_PROGRESS);
  });
});

describe("PATCH /processes/:id/complete (HTTP layer)", () => {
  test("authorized role (INSPECTOR, has process.update) succeeds end-to-end", async () => {
    const process = await createTankWithProcess(ProcessStatusEnum.NOT_STARTED, null);

    const app = buildTestApp(RoleEnum.INSPECTOR);
    const res = await app.request(`/processes/${process.id}/complete`, { method: "PATCH" });
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.data.status).toBe(ProcessStatusEnum.COMPLETED);
  });

  test("unauthorized role (USER, lacks process.update) receives 403 (case 9)", async () => {
    const process = await createTankWithProcess(ProcessStatusEnum.NOT_STARTED, null);

    const app = buildTestApp(RoleEnum.USER);
    const res = await app.request(`/processes/${process.id}/complete`, { method: "PATCH" });
    const body = await res.json();

    expect(res.status).toBe(403);
    expect(body.success).toBe(false);

    // Bypass must not have leaked through despite the rejection.
    const refreshed = await pgsql.tankProcess.findUniqueOrThrow({ where: { id: process.id } });
    expect(refreshed.status).toBe(ProcessStatusEnum.NOT_STARTED);
  });

  test("missing process returns the standard not-found envelope (case 10)", async () => {
    const app = buildTestApp(RoleEnum.INSPECTOR);
    const res = await app.request(`/processes/does-not-exist/complete`, { method: "PATCH" });
    const body = await res.json();

    expect(res.status).toBe(404);
    expect(body.success).toBe(false);
  });
});
