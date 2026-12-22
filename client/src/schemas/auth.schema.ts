// src/schemas/auth.schema.ts
/* eslint-disable no-useless-escape */
import { z } from "zod";
import i18n from "@/i18n";

const t = (key: string, opts?: Record<string, unknown>): string => (opts !== undefined ? i18n.t(`validation:${key}`, opts) : i18n.t(`validation:${key}`));

export const passwordValidation = () =>
  z
    .string()
    .min(10, t("passwordMin", { count: 10 }))
    .refine((p) => /[A-Z]/.test(p), { message: t("passwordUppercase") })
    .refine((p) => /[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>/?]/.test(p), { message: t("passwordSpecialChar") });

export const loginSchema = () =>
  z.object({
    email: z.string().email(t("emailInvalid")),
    password: z.string().min(1, t("passwordRequired")),
  });

export const forgotPasswordSchema = () =>
  z.object({
    email: z.string().email(t("emailInvalid")),
  });

export const resetPasswordSchema = () =>
  z
    .object({
      password: z
        .string()
        .min(8, t("passwordMin", { count: 8 }))
        .regex(/[A-Z]/, t("passwordUppercase"))
        .regex(/[0-9]/, t("passwordNumber")),
      confirmPassword: z.string().min(1, t("confirmPasswordRequired")),
    })
    .refine((data) => data.password === data.confirmPassword, {
      message: t("passwordsDoNotMatch"),
      path: ["confirmPassword"],
    });

// Same rules as the server's changePasswordRequest (passwordValidation + matching confirmation).
// "Different from the current password" is an extra client-side nudge the server does not enforce.
export const changePasswordSchema = () =>
  z
    .object({
      currentPassword: z.string().min(1, t("currentPasswordRequired")),
      newPassword: passwordValidation(),
      confirmPassword: z.string().min(1, t("confirmPasswordRequired")),
    })
    .refine((data) => data.newPassword === data.confirmPassword, {
      message: t("newPasswordsDoNotMatch"),
      path: ["confirmPassword"],
    })
    .refine((data) => !data.newPassword || data.newPassword !== data.currentPassword, {
      message: t("newPasswordSameAsCurrent"),
      path: ["newPassword"],
    });

export const updateProfileSchema = () =>
  z.object({
    name: z.string().trim().min(1, t("nameRequired")).max(100, t("nameMax", { count: 100 })),
  });

export type ChangePasswordFormValues = z.infer<ReturnType<typeof changePasswordSchema>>;
export type UpdateProfileFormValues = z.infer<ReturnType<typeof updateProfileSchema>>;
export type LoginFormValues = z.infer<ReturnType<typeof loginSchema>>;
export type ForgotPasswordFormValues = z.infer<ReturnType<typeof forgotPasswordSchema>>;
export type ResetPasswordFormValues = z.infer<ReturnType<typeof resetPasswordSchema>>;
