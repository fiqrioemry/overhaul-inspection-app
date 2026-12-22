import { Prisma } from "generated/prisma/edge";
import { pgsql as database } from "@/lib/database";
import { createSessionData } from "@/modules/sessions/sessions.types";

export class SessionRepository {
  static async findSessionWithUser(sessionId: string) {
    return await database.session.findUnique({
      where: { id: sessionId },
      select: {
        id: true,
        userId: true,
        userAgent: true,
        ipAddress: true,
        expiresAt: true,
        createdAt: true,
        user: {
          select: {
            email: true,
            name: true,
            role: true,
            status: true,
          },
        },
      },
    });
  }

  static async createSession(tx: Prisma.TransactionClient | null, sessions: createSessionData): Promise<{ id: string }> {
    const db = tx ?? database;
    const session = await db.session.create({
      data: {
        id: sessions.id,
        userId: sessions.userId,
        token: sessions.token,
        userAgent: sessions.userAgent,
        ipAddress: sessions.ipAddress,
        expiresAt: sessions.expiresAt,
      },
    });

    return { id: session.id };
  }

  // updateMany: a session revoked while this request was running must not turn into an error.
  // A null ipAddress (not determinable for this request) keeps the stored one.
  static async updateExpiry(sessionId: string, expiresAt: Date, ipAddress: string | null): Promise<void> {
    await database.session.updateMany({
      where: { id: sessionId },
      data: { expiresAt, ipAddress: ipAddress ?? undefined },
    });
  }

  static async findSessionByToken(token: string) {
    return await database.session.findUnique({
      where: { token },
      select: {
        id: true,
        userId: true,
        userAgent: true,
        createdAt: true,
        expiresAt: true,
        user: {
          select: {
            email: true,
            name: true,
            role: true,
            status: true,
          },
        },
      },
    });
  }

  static async findSessionsByUserId(userId: string) {
    return await database.session.findMany({
      where: { userId },
      select: {
        id: true,
        userId: true,
        userAgent: true,
        ipAddress: true,
        expiresAt: true,
        createdAt: true,
      },
    });
  }

  static async deleteSessionsByUserId(userId: string): Promise<void> {
    await database.session.deleteMany({
      where: { userId },
    });
  }

  // Scoped to the owner in the same statement, so there is no gap between "is it theirs?" and
  // the delete. Returns how many rows were removed (0 = no such session for this user).
  static async deleteSessionByIdAndUserId(sessionId: string, userId: string): Promise<number> {
    const { count } = await database.session.deleteMany({
      where: { id: sessionId, userId },
    });
    return count;
  }

  static async deleteSessionBySessionId(sessionId: string, tx: Prisma.TransactionClient | null = null): Promise<void> {
    const db = tx ?? database;
    await db.session.delete({
      where: { id: sessionId },
    });
  }
}
