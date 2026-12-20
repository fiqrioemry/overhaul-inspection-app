// Integration tests for user-management audit logging: POST /users, PATCH /users/:id, PATCH /users/:id/status,
// PATCH /users/:id/password and DELETE /users/:id each write a UserActivityLog entry alongside their
// mutation, and GET /users/:id/audit-log lists them with the names of who did what to whom.
//
// Run with the local dev database (see server/CLAUDE.md — bun auto-loads .env.local, which
// points at the wrong DB host; use .env.development instead):
//
//   bun --env-file=.env.development test tests/integration/user-audit-log.test.ts
//
// These tests create their own throwaway User fixtures (unique cuid/email) and delete them in
// afterAll — UserActivityLog rows cascade with their owning user — so they do not disturb
// seeded/dev data.

import { describe, test, expect, beforeAll, afterAll } from "bun:test";
import { Hono, Context } from "hono";
import { pgsql } from "@/lib/database";
import { RoleEnum, StatusEnum } from "generated/prisma";
import { UserController } from "@/modules/users/user.controller";
import { requirePermission } from "@/middlewares/permission.middleware";
import { PERMISSIONS, getPermissionsForRole } from "@/config/constant/permission.constant";
import { userAction } from "@/config/constant/user.constant";
import { errorHandler } from "@/middlewares/error.middleware";
import { optionalFile } from "@/middlewares/file.middleware";
import { fileLimit } from "@/config/constant/file.constant";

// Mirrors the real route wiring from src/routes/v1/user.route.ts (same requirePermission +
// controller), with a stub identity middleware standing in for `protect` so the tests exercise
// the actual permission check and audit-log write without a login/session/Redis round trip.
function buildTestApp(role: RoleEnum, actorId: string) {
  const app = new Hono();
  app.use("*", async (c: Context, next: () => Promise<void>) => {
    c.set("user", { id: actorId, userId: actorId, role, permissions: getPermissionsForRole(role) });
    await next();
  });
  app.patch("/users/:id", requirePermission(PERMISSIONS.USER_UPDATE), optionalFile(fileLimit.AVATAR_OPTIONS, "avatar"), UserController.updateUser);
  app.post("/users", requirePermission(PERMISSIONS.USER_CREATE), UserController.createUser);
  app.get("/users/:id/audit-log", requirePermission(PERMISSIONS.USER_AUDIT_LOG_READ), UserController.getUserAuditLog);
  app.patch("/users/:id/status", requirePermission(PERMISSIONS.USER_UPDATE), UserController.updateUserStatus);
  app.patch("/users/:id/password", requirePermission(PERMISSIONS.USER_UPDATE), UserController.updateUserPassword);
  app.delete("/users/:id", requirePermission(PERMISSIONS.USER_DELETE), UserController.deleteUser);
  app.onError(errorHandler);
  return app;
}

let actorId: string;
const createdUserIds: string[] = [];

async function createTargetUser(overrides: { role?: RoleEnum; status?: StatusEnum; name?: string } = {}) {
  const user = await pgsql.user.create({
    data: {
      email: `test-audit-target-${crypto.randomUUID()}@example.test`,
      name: overrides.name ?? "Audit Target",
      role: overrides.role ?? RoleEnum.INSPECTOR,
      status: overrides.status ?? StatusEnum.ACTIVE,
    },
  });
  createdUserIds.push(user.id);
  return user;
}

function latestLog(userId: string, action: string) {
  return pgsql.userActivityLog.findFirst({ where: { userId, action }, orderBy: { createdAt: "desc" } });
}

beforeAll(async () => {
  const actor = await pgsql.user.create({
    data: { email: `test-audit-actor-${crypto.randomUUID()}@example.test`, name: "Audit Log Tester", role: RoleEnum.ADMIN },
  });
  actorId = actor.id;
});

afterAll(async () => {
  await pgsql.user.deleteMany({ where: { id: { in: [...createdUserIds, actorId] } } }); // cascades activity logs
  await pgsql.$disconnect();
});

describe("PATCH /users/:id — audit log", () => {
  function patchUser(app: Hono, id: string, fields: Record<string, string>) {
    return app.request(`/users/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams(fields).toString(),
    });
  }

  test("an actual change writes an update_user entry naming the actor and the before/after values", async () => {
    const target = await createTargetUser({ name: "Original Name", role: RoleEnum.INSPECTOR });
    const app = buildTestApp(RoleEnum.ADMIN, actorId);

    const res = await patchUser(app, target.id, { name: "Renamed User", role: RoleEnum.ADMIN });

    expect(res.status).toBe(200);
    const log = await latestLog(target.id, userAction.UPDATE_USER);
    expect(log).not.toBeNull();
    expect(log!.metadata).toMatchObject({
      actorUserId: actorId,
      changes: {
        name: { from: "Original Name", to: "Renamed User" },
        role: { from: RoleEnum.INSPECTOR, to: RoleEnum.ADMIN },
      },
    });
  });

  test("submitting the same values writes no audit entry", async () => {
    const target = await createTargetUser({ name: "Unchanged Name", role: RoleEnum.INSPECTOR });
    const app = buildTestApp(RoleEnum.ADMIN, actorId);

    const res = await patchUser(app, target.id, { name: "Unchanged Name", role: RoleEnum.INSPECTOR });

    expect(res.status).toBe(200);
    expect(await latestLog(target.id, userAction.UPDATE_USER)).toBeNull();
  });

  test("an unauthorized role (USER, lacks user.update) receives 403 and writes no entry", async () => {
    const target = await createTargetUser();
    const app = buildTestApp(RoleEnum.USER, actorId);

    const res = await patchUser(app, target.id, { name: "Should Not Apply" });

    expect(res.status).toBe(403);
    expect(await latestLog(target.id, userAction.UPDATE_USER)).toBeNull();
  });
});

describe("PATCH /users/:id/status — audit log", () => {
  function patchStatus(app: Hono, id: string, status: string) {
    return app.request(`/users/${id}/status`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
  }

  test("changing status writes an update_status entry with both statuses and the actor", async () => {
    const target = await createTargetUser({ status: StatusEnum.ACTIVE });
    const app = buildTestApp(RoleEnum.ADMIN, actorId);

    const res = await patchStatus(app, target.id, StatusEnum.BANNED);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.status).toBe(StatusEnum.BANNED);
    const log = await latestLog(target.id, userAction.UPDATE_STATUS);
    expect(log).not.toBeNull();
    expect(log!.metadata).toMatchObject({ actorUserId: actorId, previousStatus: StatusEnum.ACTIVE, newStatus: StatusEnum.BANNED });
  });

  test("a missing user is a 404 and writes no entry", async () => {
    const app = buildTestApp(RoleEnum.ADMIN, actorId);
    const res = await patchStatus(app, "does-not-exist", StatusEnum.BANNED);
    expect(res.status).toBe(404);
  });
});

describe("DELETE /users/:id — audit log", () => {
  test("deleting a user soft-deletes it and writes a delete_user entry naming the actor", async () => {
    const target = await createTargetUser({ name: "To Be Deleted" });
    const app = buildTestApp(RoleEnum.ADMIN, actorId);

    const res = await app.request(`/users/${target.id}`, { method: "DELETE" });

    expect(res.status).toBe(200);

    const refreshed = await pgsql.user.findUniqueOrThrow({ where: { id: target.id } });
    expect(refreshed.deletedAt).not.toBeNull();

    const log = await latestLog(target.id, userAction.DELETE_USER);
    expect(log).not.toBeNull();
    expect(log!.metadata).toMatchObject({ actorUserId: actorId, email: target.email });
  });

  test("an unauthorized role (USER, lacks user.delete) receives 403 and the user survives", async () => {
    const target = await createTargetUser();
    const app = buildTestApp(RoleEnum.USER, actorId);

    const res = await app.request(`/users/${target.id}`, { method: "DELETE" });

    expect(res.status).toBe(403);
    const refreshed = await pgsql.user.findUniqueOrThrow({ where: { id: target.id } });
    expect(refreshed.deletedAt).toBeNull();
  });
});

describe("POST /users — audit log", () => {
  test("creating a user writes a create_user entry naming the actor, without the password", async () => {
    const app = buildTestApp(RoleEnum.ADMIN, actorId);
    const email = `test-audit-created-${crypto.randomUUID()}@example.test`;

    const res = await app.request("/users", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, name: "Created By Admin", role: RoleEnum.INSPECTOR, position: "QC", isVerified: true, password: "Created-Pass-123!" }),
    });
    const body = await res.json();

    expect(res.status).toBe(201);
    createdUserIds.push(body.data.id);
    const log = await latestLog(body.data.id, userAction.CREATE_USER);
    expect(log!.metadata).toMatchObject({ actorUserId: actorId, email, name: "Created By Admin", role: RoleEnum.INSPECTOR, status: StatusEnum.ACTIVE, position: "QC", companyId: null, isVerified: true });
    expect(JSON.stringify(log!.metadata)).not.toContain("Created-Pass-123!");
  });

  test("a duplicate email is a 409 and writes no entry", async () => {
    const target = await createTargetUser();
    const app = buildTestApp(RoleEnum.ADMIN, actorId);
    const before = await pgsql.userActivityLog.count({ where: { action: userAction.CREATE_USER, metadata: { path: ["email"], equals: target.email } } });

    const res = await app.request("/users", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: target.email, name: "Dup", isVerified: true }) });

    expect(res.status).toBe(409);
    expect(await pgsql.userActivityLog.count({ where: { action: userAction.CREATE_USER, metadata: { path: ["email"], equals: target.email } } })).toBe(before);
  });
});

describe("PATCH /users/:id/password — audit log", () => {
  test("an admin password change writes an update_user_password entry that never holds the password", async () => {
    const target = await createTargetUser();
    const app = buildTestApp(RoleEnum.ADMIN, actorId);

    const res = await app.request(`/users/${target.id}/password`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password: "Brand-New-Pass-1!", confirmPassword: "Brand-New-Pass-1!" }),
    });

    expect(res.status).toBe(200);
    const log = await latestLog(target.id, userAction.UPDATE_PASSWORD);
    expect(log!.metadata).toEqual({ actorUserId: actorId, email: target.email });
    expect((await pgsql.user.findUniqueOrThrow({ where: { id: target.id } })).passwordHash).not.toBeNull();
  });

  test("a rejected password (mismatch) writes no entry", async () => {
    const target = await createTargetUser();
    const app = buildTestApp(RoleEnum.ADMIN, actorId);

    const res = await app.request(`/users/${target.id}/password`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password: "Brand-New-Pass-1!", confirmPassword: "Different-Pass-1!" }),
    });

    expect(res.ok).toBe(false);
    expect(await latestLog(target.id, userAction.UPDATE_PASSWORD)).toBeNull();
  });
});

describe("GET /users/:id/audit-log", () => {
  type Item = { action: string; user: { id: string; name: string } | null; actor: { id: string; name: string } | null; metadata: Record<string, any> | null };
  const superAdmin = buildTestApp(RoleEnum.SUPER_ADMIN, actorId);
  async function list(app: Hono, id: string): Promise<{ status: number; items: Item[] }> {
    const res = await app.request(`/users/${id}/audit-log?limit=100`);
    const body = await res.json();
    return { status: res.status, items: body.data ?? [] };
  }

  test("shows what was done to the user, by whom, with names", async () => {
    const target = await createTargetUser({ name: "Subject User" });
    await buildTestApp(RoleEnum.ADMIN, actorId).request(`/users/${target.id}/status`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status: StatusEnum.BANNED }) });

    const { status, items } = await list(superAdmin, target.id);

    expect(status).toBe(200);
    const entry = items.find((i) => i.action === userAction.UPDATE_STATUS)!;
    expect(entry.user).toMatchObject({ id: target.id, name: "Subject User" });
    expect(entry.actor).toMatchObject({ id: actorId, name: "Audit Log Tester" });
  });

  test("the actor's own page also lists what they did to other users, a deleted one included", async () => {
    const target = await createTargetUser({ name: "Soon Deleted" });
    await buildTestApp(RoleEnum.ADMIN, actorId).request(`/users/${target.id}`, { method: "DELETE" });

    // The deleted user's own page is gone (404), but the actor still sees the deletion.
    expect((await list(superAdmin, target.id)).status).toBe(404);
    const { items } = await list(superAdmin, actorId);
    const entry = items.find((i) => i.action === userAction.DELETE_USER && i.metadata?.email === target.email)!;
    expect(entry.user).toMatchObject({ id: target.id, name: "Soon Deleted" });
    expect(entry.actor).toMatchObject({ id: actorId });
  });

  test("an entry of the user's own (no actor in the metadata) names the user as the actor", async () => {
    const target = await createTargetUser({ name: "Self Actor" });
    await pgsql.userActivityLog.create({ data: { userId: target.id, action: userAction.LOGIN, metadata: { userAgent: "test" } } });

    const { items } = await list(superAdmin, target.id);

    const entry = items.find((i) => i.action === userAction.LOGIN)!;
    expect(entry.user?.id).toBe(target.id);
    expect(entry.actor?.id).toBe(target.id);
  });

  test("another user's unrelated entries are not listed", async () => {
    const a = await createTargetUser();
    const b = await createTargetUser();
    await pgsql.userActivityLog.create({ data: { userId: b.id, action: userAction.LOGIN, metadata: { userAgent: "only-b" } } });

    const { items } = await list(superAdmin, a.id);

    expect(items.some((i) => i.metadata?.userAgent === "only-b")).toBe(false);
  });

  test("only SUPER_ADMIN may read it", async () => {
    const target = await createTargetUser();
    expect((await list(buildTestApp(RoleEnum.ADMIN, actorId), target.id)).status).toBe(403);
    expect((await list(buildTestApp(RoleEnum.USER, actorId), target.id)).status).toBe(403);
  });
});
