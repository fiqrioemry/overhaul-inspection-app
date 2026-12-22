import cuid from "cuid";
import { Context } from "hono";
import { cache } from "@/utils/cache";
import { pgsql } from "@/lib/database";
import { pgsql as db } from "@/lib/database";
import { clearSessionToken, generateSessionToken, setSessionToken } from "@/utils/jwt";
import { RoleEnum } from "generated/prisma";
import { HTTPException } from "hono/http-exception";
import { sendVerificationLink } from "@/utils/mailer";
import { userAction } from "@/config/constant/user.constant";
import { UserRepository } from "@/modules/users/user.repository";
import { sessionResponse } from "@/modules/sessions/sessions.types";
import { SessionService } from "@/modules/sessions/sessions.service";
import { hashPassword, hashToken, verifyPassword } from "@/utils/hash";
import { SessionRepository } from "@/modules/sessions/sessions.repository";
import { NotificationRepository } from "@/modules/notifications/notification.repository";
import { loginResponse, userResponse, verificationType } from "@/modules/users/user.types";
import { authErrorCode, authErrorMessage, authLimit } from "@/config/constant/auth.constant";
import { buildTOTPUri, generateBackupCodes, generateTOTPSecret, verifyTOTP } from "@/utils/totp";
import { generateRandomAvatarURL, generateRandomToken } from "@/utils/generator";
import { getClientIp } from "@/utils/client-ip";
import { getPermissionsForRole } from "@/config/constant/permission.constant";
import { mailConfig, databaseConfig, OAuthProviderKey, getOAuthProvider } from "@/config/env";
import { NotificationChannel, NotificationStatus, NotificationType, OAuthProvider, Prisma } from "generated/prisma/edge";
import { ChangePasswordRequest, LoginRequest, ResetPasswordRequest, SetPasswordRequest } from "@/modules/auth/auth.schema";

const oauthStateKey = (provider: OAuthProviderKey, state: string) => `oauth:state:${provider}:${state}`;

export class AuthService {
  static async verifyEmail(c: Context, token: string) {
    if (!token) {
      throw new HTTPException(400, { message: authErrorMessage.TOKEN_REQUIRED, cause: authErrorCode.TOKEN_REQUIRED });
    }
    const hashedToken = await hashToken(token);

    const isValid = await UserRepository.findUserVerification(hashedToken, "EMAIL_VERIFICATION");

    if (!isValid) {
      throw new HTTPException(400, { message: authErrorMessage.INVALID_TOKEN, cause: authErrorCode.INVALID_TOKEN });
    }

    await db.$transaction(async (tx: Prisma.TransactionClient) => {
      await UserRepository.updateUserVerification(tx, isValid.id, new Date());
      await UserRepository.updateUserActive(tx, { userId: isValid.userId, status: "ACTIVE" });
    });
  }

  static async login(c: Context, request: LoginRequest): Promise<loginResponse | { requiresTwoFactor: true; challengeToken: string }> {
    const isEmailExist = await UserRepository.findByEmail(request.email);

    if (!isEmailExist || !isEmailExist.passwordHash) {
      throw new HTTPException(400, { message: authErrorMessage.INVALID_CREDENTIALS, cause: authErrorCode.INVALID_CREDENTIALS });
    }

    if (isEmailExist.status === "INACTIVE" || !isEmailExist.verifiedAt) {
      throw new HTTPException(400, { message: authErrorMessage.EMAIL_NOT_VERIFIED, cause: authErrorCode.EMAIL_NOT_VERIFIED });
    }

    if (isEmailExist.status === "BANNED") {
      throw new HTTPException(403, { message: authErrorMessage.ACCOUNT_BANNED, cause: authErrorCode.ACCOUNT_BANNED });
    }

    const isValid = await verifyPassword({ password: request.password, hash: isEmailExist.passwordHash });
    if (!isValid) {
      throw new HTTPException(400, { message: authErrorMessage.INVALID_CREDENTIALS, cause: authErrorCode.INVALID_CREDENTIALS });
    }

    if (isEmailExist.twoFactorEnabled) {
      const challengeToken = generateRandomToken();
      const cacheKey = `2fa:challenge:${challengeToken}`;
      await cache.set(cacheKey, JSON.stringify({ userId: isEmailExist.id, userAgent: c.req.header("user-agent") || "unknown" }), authLimit.TWO_FACTOR_CHALLENGE_TTL);
      return { requiresTwoFactor: true, challengeToken };
    }

    return this._createSession(c, isEmailExist);
  }

  private static async _createSession(
    c: Context,
    user: { id: string; name: string; role: string; email: string },
    userAgent?: string,
    // How the user signed in, kept in the audit log: "password", "two_factor" or the OAuth provider name.
    method: string = "password",
  ): Promise<loginResponse> {
    const randomToken = generateRandomToken();
    const hashedToken = await hashToken(randomToken);
    const agent = userAgent ?? c.req.header("user-agent") ?? "unknown";

    const ipAddress = getClientIp(c);
    const sessionPayload = {
      id: cuid(),
      userId: user.id,
      token: hashedToken,
      userAgent: agent,
      ipAddress,
      expiresAt: SessionService.newExpiry(),
    };

    const newSession = await db.$transaction(async (tx: Prisma.TransactionClient) => {
      await UserRepository.updateLastLogin(tx, user.id, new Date());
      const session = await SessionRepository.createSession(tx, sessionPayload);
      await UserRepository.createActivityLog(tx, { userId: user.id, action: userAction.LOGIN, metadata: { ipAddress, userAgent: agent, method } });
      return session;
    });

    const sessionToken = await generateSessionToken({ sub: user.id, sid: newSession.id });
    setSessionToken(c, sessionToken);

    return {
      token: sessionToken,
      expiredAt: sessionPayload.expiresAt,
      user: { id: user.id, name: user.name, role: user.role, email: user.email },
    };
  }

  static async refreshToken(c: Context, sessionId: string, userId: string): Promise<{ token: string; expiredAt: Date }> {
    return SessionService.renew(c, sessionId, userId);
  }

  static async setup2FA(userId: string): Promise<{ otpauthUrl: string; secret: string }> {
    const user = await UserRepository.findByIdWithTwoFactor(userId);
    if (!user) throw new HTTPException(404, { message: authErrorMessage.USER_NOT_FOUND, cause: authErrorCode.USER_NOT_FOUND });
    if (user.twoFactorEnabled) throw new HTTPException(409, { message: authErrorMessage.TWO_FACTOR_ALREADY_ENABLED, cause: authErrorCode.TWO_FACTOR_ALREADY_ENABLED });

    const secret = generateTOTPSecret();
    await cache.set(`2fa:setup:${userId}`, secret, authLimit.TWO_FACTOR_SETUP_TTL);

    return { otpauthUrl: buildTOTPUri(secret, user.email, "TankMonitor"), secret };
  }

  static async verify2FA(userId: string, code: string): Promise<{ backupCodes: string[] }> {
    const secret = await cache.get(`2fa:setup:${userId}`);
    if (!secret) throw new HTTPException(400, { message: authErrorMessage.TWO_FACTOR_SETUP_REQUIRED, cause: authErrorCode.TWO_FACTOR_SETUP_REQUIRED });

    if (!verifyTOTP(secret, code)) throw new HTTPException(400, { message: authErrorMessage.TWO_FACTOR_INVALID_CODE, cause: authErrorCode.TWO_FACTOR_INVALID_CODE });

    const rawCodes = generateBackupCodes();
    const hashedCodes = await Promise.all(rawCodes.map((c) => hashPassword(c)));

    await db.$transaction(async (tx) => {
      await UserRepository.updateTwoFactor(userId, { twoFactorEnabled: true, twoFactorSecret: secret, twoFactorBackupCodes: hashedCodes }, tx);
      await cache.del(`2fa:setup:${userId}`);
    });

    return { backupCodes: rawCodes };
  }

  static async disable2FA(userId: string, code: string): Promise<void> {
    const user = await UserRepository.findByIdWithTwoFactor(userId);
    if (!user) throw new HTTPException(404, { message: authErrorMessage.USER_NOT_FOUND, cause: authErrorCode.USER_NOT_FOUND });
    if (!user.twoFactorEnabled || !user.twoFactorSecret) throw new HTTPException(400, { message: authErrorMessage.TWO_FACTOR_NOT_ENABLED, cause: authErrorCode.TWO_FACTOR_NOT_ENABLED });

    const totpValid = verifyTOTP(user.twoFactorSecret, code);
    let backupValid = false;
    if (!totpValid) {
      for (const hashed of user.twoFactorBackupCodes) {
        if (await verifyPassword({ password: code, hash: hashed })) {
          backupValid = true;
          break;
        }
      }
    }

    if (!totpValid && !backupValid) throw new HTTPException(400, { message: authErrorMessage.TWO_FACTOR_INVALID_CODE, cause: authErrorCode.TWO_FACTOR_INVALID_CODE });

    await UserRepository.updateTwoFactor(userId, { twoFactorEnabled: false, twoFactorSecret: null, twoFactorBackupCodes: [] });
  }

  static async challenge2FA(c: Context, challengeToken: string, code: string): Promise<loginResponse> {
    const cacheKey = `2fa:challenge:${challengeToken}`;
    const raw = await cache.get(cacheKey);
    if (!raw) throw new HTTPException(400, { message: authErrorMessage.TWO_FACTOR_CHALLENGE_INVALID, cause: authErrorCode.TWO_FACTOR_CHALLENGE_INVALID });

    const { userId, userAgent } = JSON.parse(raw) as { userId: string; userAgent: string };

    const user = await UserRepository.findByIdWithTwoFactor(userId);
    if (!user || !user.twoFactorEnabled || !user.twoFactorSecret) throw new HTTPException(400, { message: authErrorMessage.TWO_FACTOR_CHALLENGE_INVALID, cause: authErrorCode.TWO_FACTOR_CHALLENGE_INVALID });

    const totpValid = verifyTOTP(user.twoFactorSecret, code);
    let backupValid = false;
    let usedBackupIndex = -1;

    if (!totpValid) {
      for (let i = 0; i < user.twoFactorBackupCodes.length; i++) {
        if (await verifyPassword({ password: code, hash: user.twoFactorBackupCodes[i] })) {
          backupValid = true;
          usedBackupIndex = i;
          break;
        }
      }
    }

    if (!totpValid && !backupValid) throw new HTTPException(400, { message: authErrorMessage.TWO_FACTOR_INVALID_CODE, cause: authErrorCode.TWO_FACTOR_INVALID_CODE });

    if (backupValid && usedBackupIndex >= 0) {
      const remaining = user.twoFactorBackupCodes.filter((_, i) => i !== usedBackupIndex);
      await UserRepository.updateTwoFactor(userId, { twoFactorEnabled: true, twoFactorBackupCodes: remaining });
    }

    await cache.del(cacheKey);

    return this._createSession(c, { id: user.id, name: user.name, role: user.role, email: user.email }, userAgent, "two_factor");
  }

  static async resendVerificationEmail(c: Context, email: string) {
    const user = await UserRepository.findByEmail(email);
    if (!user) {
      return;
    }

    if (user.verifiedAt) {
      throw new HTTPException(400, { message: authErrorMessage.EMAIL_ALREADY_VERIFIED, cause: authErrorCode.EMAIL_ALREADY_VERIFIED });
    }

    const randomToken = generateRandomToken();
    const hashedToken = await hashToken(randomToken);

    const userVerificationData = {
      userId: user.id,
      token: hashedToken,
      type: "EMAIL_VERIFICATION" as verificationType,
      expiresAt: new Date(Date.now() + authLimit.VERIFY_EMAIL_EXP),
    };

    await UserRepository.createUserVerification(db, userVerificationData);

    const mailSetup = {
      to: email,
      subject: mailConfig.EMAIL_VERIFICATION_SUBJECT,
      url: `${databaseConfig.CLIENT_URL}/verify-email?token=${randomToken}`,
    };

    sendVerificationLink(mailSetup);
  }

  static async getMe(c: Context, userId: string) {
    const result = await UserRepository.findByIdWithTwoFactor(userId);

    if (!result) {
      throw new HTTPException(404, { message: authErrorMessage.USER_NOT_FOUND, cause: authErrorCode.USER_NOT_FOUND });
    }

    const user = c.get("user");
    const permissions = user?.permissions ?? getPermissionsForRole(result.role as RoleEnum);

    return {
      user: {
        id: result.id,
        email: result.email,
        name: result.name,
        role: result.role,
        status: result.status,
        avatar: result.avatarFile?.url ?? null,
        verifiedAt: result.verifiedAt,
        lastLogin: result.lastLogin,
      },
      permissions,
    };
  }

  static async logout(c: Context, sessionId: string, userId: string): Promise<void> {
    // The session is removed and the audit entry written together: no entry for a logout that failed.
    await db.$transaction(async (tx: Prisma.TransactionClient) => {
      await SessionRepository.deleteSessionBySessionId(sessionId, tx);
      await UserRepository.createActivityLog(tx, {
        userId,
        action: userAction.LOGOUT,
        metadata: { ipAddress: getClientIp(c), userAgent: c.req.header("user-agent") ?? "unknown" },
      });
    });
    clearSessionToken(c);
  }

  static async logoutAll(c: Context, userId: string): Promise<void> {
    await SessionRepository.deleteSessionsByUserId(userId);
    clearSessionToken(c);
  }

  static async getSessions(c: Context, userId: string, currentSessionId: string): Promise<sessionResponse[]> {
    const result = await SessionRepository.findSessionsByUserId(userId);

    return result.map((session: any) => ({
      id: session.id,
      userId: session.userId,
      userAgent: session.userAgent,
      ipAddress: session.ipAddress,
      expiresAt: session.expiresAt,
      loginAt: session.createdAt,
      isCurrent: session.id === currentSessionId,
    }));
  }

  static async deleteSession(c: Context, userId: string, sessionId: string): Promise<void> {
    // A session that belongs to someone else gets the same 404 as one that does not exist, so ids
    // cannot be probed and nobody can sign another user out.
    const deleted = await SessionRepository.deleteSessionByIdAndUserId(sessionId, userId);

    if (deleted === 0) {
      throw new HTTPException(404, { message: authErrorMessage.SESSION_NOT_FOUND, cause: authErrorCode.SESSION_NOT_FOUND });
    }
  }

  static async changePassword(c: Context, userId: string, request: ChangePasswordRequest): Promise<void> {
    const passwordHash = await UserRepository.getPasswordByUserId(userId);

    if (passwordHash === null) {
      throw new HTTPException(404, { message: authErrorMessage.USER_NOT_FOUND, cause: authErrorCode.USER_NOT_FOUND });
    }

    if (!passwordHash) {
      throw new HTTPException(400, { message: authErrorMessage.NO_PASSWORD_SET, cause: authErrorCode.NO_PASSWORD_SET });
    }

    const isValid = await verifyPassword({ password: request.currentPassword, hash: passwordHash });

    if (!isValid) {
      throw new HTTPException(400, { message: authErrorMessage.INVALID_CREDENTIALS, cause: authErrorCode.INVALID_CREDENTIALS });
    }

    const hashedPassword = await hashPassword(request.newPassword);

    await UserRepository.updatePassword(userId, hashedPassword);
    await SessionRepository.deleteSessionsByUserId(userId);
    clearSessionToken(c);
  }

  static async setPassword(c: Context, userId: string, request: SetPasswordRequest): Promise<void> {
    const passwordHash = await UserRepository.getPasswordByUserId(userId);

    if (passwordHash === null) {
      throw new HTTPException(404, { message: authErrorMessage.USER_NOT_FOUND, cause: authErrorCode.USER_NOT_FOUND });
    }

    if (passwordHash) {
      throw new HTTPException(400, { message: authErrorMessage.PASSWORD_ALREADY_SET, cause: authErrorCode.PASSWORD_ALREADY_SET });
    }

    const hashedPassword = await hashPassword(request.newPassword);
    await UserRepository.updatePassword(userId, hashedPassword);
  }

  static async forgotPassword(c: Context, email: string): Promise<void> {
    const user = await UserRepository.findByEmail(email);
    if (!user) {
      return;
    }

    const randomToken = generateRandomToken();
    const hashedToken = await hashToken(randomToken);

    const userVerificationData = {
      userId: user.id,
      token: hashedToken,
      type: "PASSWORD_RESET" as verificationType,
      expiresAt: new Date(Date.now() + authLimit.RESET_PASSWORD_EXP),
    };

    await UserRepository.createUserVerification(db, userVerificationData);

    const mailSetup = {
      to: email,
      subject: mailConfig.PASSWORD_RESET_SUBJECT,
      url: `${databaseConfig.CLIENT_URL}/reset-password?token=${randomToken}`,
    };

    sendVerificationLink(mailSetup);
  }

  static async resetPassword(c: Context, token: string, request: ResetPasswordRequest): Promise<void> {
    const hashedToken = await hashToken(token);

    const verification = await UserRepository.findUserVerification(hashedToken, "PASSWORD_RESET");

    if (!verification) {
      throw new HTTPException(400, { message: authErrorMessage.INVALID_TOKEN, cause: authErrorCode.INVALID_TOKEN });
    }

    const hashedPassword = await hashPassword(request.password);

    await db.$transaction(async (tx) => {
      await UserRepository.updateUserVerification(tx, verification.id, new Date());
      await UserRepository.updatePassword(verification.userId, hashedPassword);
      await SessionRepository.deleteSessionsByUserId(verification.userId);
    });
  }

  static async getOAuthURL(c: Context, providerKey: OAuthProviderKey): Promise<string> {
    const provider = getOAuthProvider(providerKey);

    const state = generateRandomToken();

    await cache.set(oauthStateKey(providerKey, state), "1", authLimit.OAUTH_STATE_TTL);

    return provider.getAuthURL(state);
  }

  static async handleOAuthCallback(c: Context, providerKey: OAuthProviderKey, code: string, state: string): Promise<loginResponse> {
    const stateKey = oauthStateKey(providerKey, state);
    const isValidState = await cache.get(stateKey);

    if (!isValidState) {
      throw new HTTPException(400, {
        message: authErrorMessage.OAUTH_STATE_INVALID,
        cause: authErrorCode.OAUTH_STATE_INVALID,
      });
    }

    await cache.del(stateKey);

    const oauthProvider = getOAuthProvider(providerKey);
    const providerEnumKey = providerKey.toUpperCase() as keyof typeof OAuthProvider;

    let tokens: Awaited<ReturnType<typeof oauthProvider.exchangeCode>>;
    let oauthUser: Awaited<ReturnType<typeof oauthProvider.getUserInfo>>;

    try {
      tokens = await oauthProvider.exchangeCode(code);
      oauthUser = await oauthProvider.getUserInfo(tokens.accessToken);
    } catch (err) {
      console.error(`[OAuth:${providerKey}] Error:`, err);
      throw new HTTPException(400, {
        message: authErrorMessage.OAUTH_FAILED,
        cause: authErrorCode.OAUTH_FAILED,
      });
    }

    if (!oauthUser.email) {
      throw new HTTPException(400, {
        message: authErrorMessage.OAUTH_EMAIL_NOT_PROVIDED,
        cause: authErrorCode.OAUTH_EMAIL_NOT_PROVIDED,
      });
    }

    const provider = OAuthProvider[providerEnumKey];

    let user = await UserRepository.findByOAuthProvider(provider, oauthUser.providerAccountId);

    if (!user) {
      const existingUser = await UserRepository.findByEmail(oauthUser.email);

      if (existingUser) {
        user = existingUser;
      } else {
        // OAuth auto-registration is disabled for this internal app
        throw new HTTPException(403, {
          message: "Registration is not allowed. Please contact your administrator.",
          cause: authErrorCode.FORBIDDEN,
        });
      }
    }

    if (user?.status === "BANNED") {
      throw new HTTPException(403, {
        message: authErrorMessage.ACCOUNT_BANNED,
        cause: authErrorCode.ACCOUNT_BANNED,
      });
    }

    await UserRepository.upsertOAuthAccount(null, {
      userId: user?.id!,
      provider,
      providerAccountId: oauthUser.providerAccountId,
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      expiresAt: tokens.expiresAt,
    });

    return this._createSession(c, {
      id: user?.id!,
      name: user?.name!,
      role: user?.role!,
      email: user?.email!,
    }, undefined, providerKey);
  }
}
