// Integration tests for the 7-day sliding session: login sets a persistent cookie, and using the
// app before the session runs out restarts the full lifetime.
//
//   bun --env-file=.env.development test tests/integration/session-sliding-expiry.test.ts
//
// Creates its own throwaway User and removes it in afterAll (sessions and logs cascade).

import { describe, test, expect, beforeAll, afterAll } from "bun:test";
import { Hono } from "hono";
import { pgsql } from "@/lib/database";
import authRoutes from "@/routes/v1/auth.route";
import { redisConfig } from "@/config/env";
import { hashPassword } from "@/utils/hash";
import { RoleEnum, StatusEnum } from "generated/prisma";
import { errorHandler } from "@/middlewares/error.middleware";

const app = new Hono();
app.route("/auth", authRoutes);
app.onError(errorHandler);

const email = `test-session-${crypto.randomUUID()}@example.test`;
const password = "Session-Test-123!";
const lifetimeMs = redisConfig.SESSION_EXP_IN * 1000;
const DAY = 24 * 60 * 60 * 1000;
let userId: string;

beforeAll(async () => {
  const user = await pgsql.user.create({
    data: {
      email,
      name: "Session Tester",
      role: RoleEnum.INSPECTOR,
      status: StatusEnum.ACTIVE,
      verifiedAt: new Date(),
      passwordHash: await hashPassword(password),
    },
  });
  userId = user.id;
});

afterAll(async () => {
  await pgsql.user.delete({ where: { id: userId } });
  await pgsql.$disconnect();
});

async function login(headers: Record<string, string> = {}) {
  const res = await app.request("/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify({ email, password }),
  });
  expect(res.status).toBe(200);
  // The login rate limiter also sets a guest_id cookie, so pick the session one by name.
  const setCookie = res.headers.getSetCookie().find((c) => c.startsWith(`${redisConfig.TOKEN_PREFIX_DEFAULT}=`))!;
  const session = await pgsql.session.findFirstOrThrow({ where: { userId }, orderBy: { createdAt: "desc" } });
  return { setCookie, cookie: setCookie.split(";")[0], session };
}

const me = (cookie: string) => app.request("/auth/me", { headers: { Cookie: cookie } });
const setExpiry = (id: string, msFromNow: number) => pgsql.session.update({ where: { id }, data: { expiresAt: new Date(Date.now() + msFromNow) } });
const remainingMs = async (id: string) => (await pgsql.session.findUniqueOrThrow({ where: { id } })).expiresAt.getTime() - Date.now();

describe("session IP address", () => {
  const CLIENT = "203.0.113.7";
  const EDGE = "198.51.100.1";

  test("login stores the Cloudflare visitor address, not the proxy, and the list returns it", async () => {
    const { cookie, session } = await login({ "CF-Connecting-IP": CLIENT, "X-Forwarded-For": EDGE });

    expect(session.ipAddress).toBe(CLIENT);
    const res = await app.request("/auth/sessions", { headers: { Cookie: cookie } });
    const { data } = (await res.json()) as { data: { id: string; ipAddress: string | null }[] };
    expect(data.find((s) => s.id === session.id)?.ipAddress).toBe(CLIENT);
  });

  test("the list marks only the session the request was made with as current", async () => {
    const first = await login();
    const second = await login();
    const res = await app.request("/auth/sessions", { headers: { Cookie: second.cookie } });
    const { data } = (await res.json()) as { data: { id: string; isCurrent: boolean }[] };

    expect(data.find((s) => s.id === second.session.id)?.isCurrent).toBe(true);
    expect(data.find((s) => s.id === first.session.id)?.isCurrent).toBe(false);
  });

  test("a session can be revoked by its owner but not by another user", async () => {
    const owner = await login();
    const other = await pgsql.user.create({
      data: { email: `test-other-${crypto.randomUUID()}@example.test`, name: "Other User", role: RoleEnum.INSPECTOR, status: StatusEnum.ACTIVE, verifiedAt: new Date(), passwordHash: await hashPassword(password) },
    });
    try {
      const otherLogin = await app.request("/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: other.email, password }) });
      expect(otherLogin.status).toBe(200);
      const otherCookie = otherLogin.headers.getSetCookie().find((c) => c.startsWith(`${redisConfig.TOKEN_PREFIX_DEFAULT}=`))!.split(";")[0];

      const stolen = await app.request(`/auth/sessions/${owner.session.id}`, { method: "DELETE", headers: { Cookie: otherCookie } });
      expect(stolen.status).toBe(404);
      expect(await pgsql.session.findUnique({ where: { id: owner.session.id } })).not.toBeNull();

      const own = await app.request(`/auth/sessions/${owner.session.id}`, { method: "DELETE", headers: { Cookie: owner.cookie } });
      expect(own.status).toBe(200);
      expect(await pgsql.session.findUnique({ where: { id: owner.session.id } })).toBeNull();
    } finally {
      await pgsql.user.delete({ where: { id: other.id } });
    }
  });

  test("without Cloudflare the first X-Forwarded-For entry is used and junk is ignored", async () => {
    expect((await login({ "X-Forwarded-For": `${CLIENT}, ${EDGE}` })).session.ipAddress).toBe(CLIENT);
    expect((await login({ "X-Forwarded-For": "not-an-ip" })).session.ipAddress).toBeNull();
  });

  test("the login audit entry records the address, the device and how the user signed in", async () => {
    const ua = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120.0.0.0 Safari/537.36";
    const before = await pgsql.userActivityLog.count({ where: { userId, action: "login" } });
    await login({ "CF-Connecting-IP": CLIENT, "User-Agent": ua });

    const logs = await pgsql.userActivityLog.findMany({ where: { userId, action: "login" }, orderBy: { createdAt: "desc" } });
    expect(logs.length).toBe(before + 1);
    expect(logs[0].metadata).toEqual({ ipAddress: CLIENT, userAgent: ua, method: "password" });
  });

  test("logout removes the session and writes a logout audit entry with address and device", async () => {
    const ua = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Mobile Safari/604.1";
    const { cookie, session } = await login();

    const res = await app.request("/auth/logout", { method: "POST", headers: { Cookie: cookie, "CF-Connecting-IP": CLIENT, "User-Agent": ua } });
    expect(res.status).toBe(200);

    expect(await pgsql.session.findUnique({ where: { id: session.id } })).toBeNull();
    const log = await pgsql.userActivityLog.findFirstOrThrow({ where: { userId, action: "logout" }, orderBy: { createdAt: "desc" } });
    expect(log.metadata).toEqual({ ipAddress: CLIENT, userAgent: ua });
  });

  test("a session without an address gets one on its next request", async () => {
    const { cookie, session } = await login();
    expect(session.ipAddress).toBeNull();

    await app.request("/auth/me", { headers: { Cookie: cookie, "CF-Connecting-IP": CLIENT } });

    expect((await pgsql.session.findUniqueOrThrow({ where: { id: session.id } })).ipAddress).toBe(CLIENT);
  });
});

describe("sliding session", () => {
  test("login stores a 7-day session in a persistent, http-only cookie", async () => {
    const { setCookie, session } = await login();

    expect(lifetimeMs).toBe(7 * DAY);
    expect(setCookie).toContain(`Max-Age=${redisConfig.SESSION_EXP_IN}`);
    expect(setCookie).toContain("HttpOnly");
    expect(Math.abs((await remainingMs(session.id)) - lifetimeMs)).toBeLessThan(60_000);
  });

  test("using the app before expiry restarts the 7 days and reissues the cookie", async () => {
    const { cookie, session } = await login();
    await setExpiry(session.id, DAY);

    const res = await me(cookie);

    expect(res.status).toBe(200);
    expect(res.headers.get("set-cookie")).toContain(`Max-Age=${redisConfig.SESSION_EXP_IN}`);
    expect(Math.abs((await remainingMs(session.id)) - lifetimeMs)).toBeLessThan(60_000);
  });

  test("a session renewed moments ago is not written again", async () => {
    const { cookie, session } = await login();

    const res = await me(cookie);

    expect(res.status).toBe(200);
    expect(res.headers.get("set-cookie")).toBeNull();
    expect((await pgsql.session.findUniqueOrThrow({ where: { id: session.id } })).expiresAt).toEqual(session.expiresAt);
  });

  test("an expired session is rejected and not revived", async () => {
    const { cookie, session } = await login();
    await setExpiry(session.id, -1000);

    const res = await me(cookie);

    expect(res.status).toBe(401);
    expect(await remainingMs(session.id)).toBeLessThan(0);
  });

  test("logout still removes the cookie when the same request renewed the session", async () => {
    const { cookie, session } = await login();
    await setExpiry(session.id, DAY);

    const res = await app.request("/auth/logout", { method: "POST", headers: { Cookie: cookie } });

    expect(res.status).toBe(200);
    expect(res.headers.getSetCookie().at(-1)).toContain("Max-Age=0");
    expect(await pgsql.session.findUnique({ where: { id: session.id } })).toBeNull();
  });
});
