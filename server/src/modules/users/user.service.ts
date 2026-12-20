import { Context } from "hono";
import { pgsql } from "@/lib/database";
import { Prisma } from "generated/prisma";
import { HTTPException } from "hono/http-exception";
import { hashPassword } from "@/utils/hash";
import { generateRandomToken } from "@/utils/generator";
import { hashToken } from "@/utils/hash";
import { sendVerificationLink } from "@/utils/mailer";
import { FileService } from "@/modules/files/file.service";
import { userAction } from "@/config/constant/user.constant";
import { UserRepository } from "@/modules/users/user.repository";
import { FileRepository } from "@/modules/files/file.repository";
import { authLimit } from "@/config/constant/auth.constant";
import { mailConfig, databaseConfig } from "@/config/env";
import { userResponse, userActivityLogResponse } from "@/modules/users/user.types";
import { CreateUserRequest, ListUserActivityLogQuery, ListUsersQuery, UpdateUserPasswordRequest, UpdateUserRequest, UpdateUserStatusRequest, UpdateProfileRequest, UserOptionsQuery } from "@/modules/users/user.schema";

export class UserService {
  private static async assertCompanyExists(companyId: string) {
    const company = await pgsql.company.findFirst({
      where: { id: companyId, deletedAt: null, isActive: true },
      select: { id: true },
    });
    if (!company) {
      throw new HTTPException(404, { message: "Company not found", cause: "COMPANY_NOT_FOUND" });
    }
  }

  static async createUser(request: CreateUserRequest, actorUserId: string) {
    const existing = await UserRepository.findByEmail(request.email);
    if (existing) {
      throw new HTTPException(409, { message: "Email already exists", cause: "EMAIL_EXISTS" });
    }

    if (request.companyId) await this.assertCompanyExists(request.companyId);

    let passwordHash: string | undefined;

    if (request.password) {
      passwordHash = await hashPassword(request.password);
    }

    return await pgsql.$transaction(async (tx: Prisma.TransactionClient) => {
      const user = await UserRepository.create(tx, {
        email: request.email,
        name: request.name,
        role: request.role,
        status: request.isVerified ? "ACTIVE" : "INACTIVE",
        position: request.position ?? null,
        companyId: request.companyId ?? null,
        isVerified: request.isVerified,
        passwordHash,
      });

      if (!request.isVerified) {
        const rawToken = generateRandomToken();
        const hashedToken = await hashToken(rawToken);

        await UserRepository.createUserVerification(tx, {
          userId: user.id,
          token: hashedToken,
          type: "EMAIL_VERIFICATION",
          expiresAt: new Date(Date.now() + authLimit.VERIFY_EMAIL_EXP),
        });

        sendVerificationLink({
          to: request.email,
          subject: mailConfig.EMAIL_VERIFICATION_SUBJECT,
          url: `${databaseConfig.CLIENT_URL}/verify-email?token=${rawToken}`,
        });
      }

      await UserRepository.createActivityLog(tx, {
        userId: user.id,
        action: userAction.CREATE_USER,
        metadata: {
          actorUserId,
          email: user.email,
          name: user.name,
          role: user.role,
          status: user.status,
          position: request.position ?? null,
          companyId: request.companyId ?? null,
          isVerified: request.isVerified,
        },
      });

      return user;
    });
  }

  static async listUsers(query: ListUsersQuery): Promise<{ data: userResponse[]; meta: { page: number; limit: number; total: number; totalPages: number } }> {
    const { users, total } = await UserRepository.findMany(query);

    const responseData = users.map((user) => ({
      id: user.id,
      email: user.email,
      name: user.name,
      avatar: user.avatarFile?.url ?? null,
      role: user.role,
      status: user.status,
      position: user.position ?? null,
      companyId: user.companyId ?? null,
      company: user.company ?? null,
      verifiedAt: user.verifiedAt,
      lastLogin: user.lastLogin,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
    }));

    return {
      data: responseData,
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.ceil(total / query.limit),
      },
    };
  }

  static async listUserOptions(query: UserOptionsQuery) {
    const users = await UserRepository.findOptions(query);
    return users.map((user) => ({
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      position: user.position ?? null,
      companyId: user.companyId ?? null,
      company: user.company ?? null,
    }));
  }

  static async getUserById(id: string): Promise<userResponse> {
    const result = await UserRepository.findById(id);
    if (!result) {
      throw new HTTPException(404, { message: "User not found", cause: "USER_NOT_FOUND" });
    }

    const user = {
      id: result.id,
      email: result.email,
      name: result.name,
      avatar: result.avatarFile?.url ?? null,
      role: result.role,
      status: result.status,
      position: result.position ?? null,
      companyId: result.companyId ?? null,
      company: result.company ?? null,
      verifiedAt: result.verifiedAt,
      lastLogin: result.lastLogin,
      createdAt: result.createdAt,
      updatedAt: result.updatedAt,
    };
    return user;
  }

  static async updateUser(c: Context, id: string, request: UpdateUserRequest, avatarFile?: File) {
    const user = await UserRepository.findById(id);
    if (!user) {
      throw new HTTPException(404, { message: "User not found", cause: "USER_NOT_FOUND" });
    }

    if (request.companyId) await this.assertCompanyExists(request.companyId);

    const actorUserId = c.get("user").userId as string;

    const changes: Record<string, unknown> = {};
    if (request.name !== undefined && request.name !== user.name) changes.name = { from: user.name, to: request.name };
    if (request.role !== undefined && request.role !== user.role) changes.role = { from: user.role, to: request.role };
    if (request.position !== undefined && request.position !== (user.position ?? null)) changes.position = { from: user.position ?? null, to: request.position };
    if (request.companyId !== undefined && request.companyId !== (user.companyId ?? null)) changes.companyId = { from: user.companyId ?? null, to: request.companyId };
    if (avatarFile) changes.avatar = true;

    return await pgsql.$transaction(async (tx: Prisma.TransactionClient) => {
      let avatarFileStorageId = user.avatarFileStorageId!;

      if (avatarFile) {
        if (user.avatarFileStorageId) {
          await FileRepository.markFilesAsUnused(tx, [user.avatarFileStorageId!]);
        }
        const fileDataRecord = await FileService.generateFileRecord(avatarFile!, "USER_AVATAR");
        await FileService.uploadFileToStorage(c, fileDataRecord);
        const newFileRecord = await FileService.saveRecordToDatabase(fileDataRecord, tx);
        avatarFileStorageId = newFileRecord.id!;
      }

      const updated = await UserRepository.update(
        id,
        {
          name: request.name,
          role: request.role,
          ...(request.position !== undefined && { position: request.position }),
          ...(request.companyId !== undefined && { companyId: request.companyId }),
          avatarFileStorageId,
        },
        tx,
      );

      if (Object.keys(changes).length > 0) {
        await UserRepository.createActivityLog(tx, {
          userId: id,
          action: userAction.UPDATE_USER,
          metadata: { actorUserId, changes },
        });
      }

      return updated;
    });
  }

  static async updateUserStatus(c: Context, id: string, request: UpdateUserStatusRequest) {
    const user = await UserRepository.findById(id);
    if (!user) {
      throw new HTTPException(404, { message: "User not found", cause: "USER_NOT_FOUND" });
    }

    const actorUserId = c.get("user").userId as string;

    return await pgsql.$transaction(async (tx: Prisma.TransactionClient) => {
      const updated = await UserRepository.updateStatus(id, request.status, tx);

      await UserRepository.createActivityLog(tx, {
        userId: id,
        action: userAction.UPDATE_STATUS,
        metadata: { actorUserId, previousStatus: user.status, newStatus: request.status },
      });

      return updated;
    });
  }

  static async updateUserPassword(id: string, request: UpdateUserPasswordRequest, actorUserId: string) {
    const user = await UserRepository.findById(id);
    if (!user) {
      throw new HTTPException(404, { message: "User not found", cause: "USER_NOT_FOUND" });
    }
    const hashed = await hashPassword(request.password);
    await pgsql.$transaction(async (tx: Prisma.TransactionClient) => {
      await UserRepository.updatePassword(id, hashed, tx);
      // Never the password itself, only the fact that an admin set a new one.
      await UserRepository.createActivityLog(tx, {
        userId: id,
        action: userAction.UPDATE_PASSWORD,
        metadata: { actorUserId, email: user.email },
      });
    });
  }

  static async listUserActivityLogs(id: string, query: ListUserActivityLogQuery) {
    const user = await UserRepository.findById(id);
    if (!user) {
      throw new HTTPException(404, { message: "User not found", cause: "USER_NOT_FOUND" });
    }

    const { logs, total } = await UserRepository.findActivityLogsByUserId(id, query);
    const totalPages = total > 0 ? Math.ceil(total / query.limit) : 0;

    // One lookup for every name shown: the owner of each entry and the actor named in its metadata.
    const actorIdOf = (log: { userId: string; metadata: unknown }) => {
      const actorUserId = (log.metadata as { actorUserId?: unknown } | null)?.actorUserId;
      return typeof actorUserId === "string" ? actorUserId : log.userId;
    };
    const people = new Map((await UserRepository.findNamesByIds([...new Set(logs.flatMap((l) => [l.userId, actorIdOf(l)]))])).map((u) => [u.id, u]));
    const items: userActivityLogResponse[] = logs.map(({ userId, ...log }) => ({
      ...log,
      metadata: log.metadata as Record<string, any> | null,
      user: people.get(userId) ?? null,
      actor: people.get(actorIdOf({ userId, metadata: log.metadata })) ?? null,
    }));

    return {
      data: items,
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages,
        hasNextPage: query.page < totalPages,
        hasPreviousPage: query.page > 1,
      },
    };
  }

  static async deleteUser(c: Context, id: string) {
    const user = await UserRepository.findById(id);
    if (!user) {
      throw new HTTPException(404, { message: "User not found", cause: "USER_NOT_FOUND" });
    }

    const actorUserId = c.get("user").userId as string;

    await pgsql.$transaction(async (tx: Prisma.TransactionClient) => {
      await UserRepository.softDelete(id, tx);

      await UserRepository.createActivityLog(tx, {
        userId: id,
        action: userAction.DELETE_USER,
        metadata: { actorUserId, email: user.email, name: user.name, role: user.role },
      });
    });
  }

  static async updateProfile(c: Context, payload: UpdateProfileRequest) {
    const { userId, ...request } = payload;

    return await pgsql.$transaction(async (tx: Prisma.TransactionClient) => {
      await UserRepository.updateProfile(userId!, request, tx);
      await UserRepository.createActivityLog(tx, {
        userId: userId!,
        action: userAction.UPDATE_PROFILE,
        metadata: { name: request.name },
      });
    });
  }

  static async updateAvatar(c: Context, userId: string, avatar: File) {
    const user = await UserRepository.findById(userId);
    if (!user) {
      throw new HTTPException(404, { message: "User not found", cause: "USER_NOT_FOUND" });
    }

    let fileRecord = null;
    if (user.avatarFileStorageId) {
      fileRecord = await FileService.getFileRecordById(user.avatarFileStorageId!);
    }

    return await pgsql.$transaction(async (tx: Prisma.TransactionClient) => {
      const fileDataRecord = await FileService.generateFileRecord(avatar, "USER_AVATAR");

      if (fileRecord) {
        await FileRepository.markFilesAsUnused(tx, [fileRecord.id]);
      }

      await FileService.uploadFileToStorage(c, fileDataRecord);

      const uploadedFile = await FileService.saveRecordToDatabase(fileDataRecord, tx);

      await UserRepository.updateAvatar(userId, uploadedFile.id, tx);

      await UserRepository.createActivityLog(tx, {
        userId,
        action: userAction.UPDATE_AVATAR,
        metadata: { fileId: uploadedFile.id, fileUrl: uploadedFile.url },
      });
    });
  }
}
