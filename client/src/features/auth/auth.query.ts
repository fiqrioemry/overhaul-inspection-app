/* eslint-disable react-hooks/exhaustive-deps */
// src/features/auth/auth.query.ts
import { toast } from "sonner";
import i18n from "@/i18n";
import { useEffect } from "react";
import { useAuthStore } from "@/stores/auth.store";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  fetchMe,
  logout,
  forgotPassword,
  resetPassword,
  verifyEmail,
  updateProfile,
  updateAvatar,
  changePassword,
  getSessions,
  deleteSession,
  revokeAllSessions,
} from "./auth.api";
import type { ResponseError } from "@/types/response.type";
import type { ForgotPasswordFormValues, ResetPasswordFormValues } from "@/schemas/auth.schema";
import type { UpdateProfilePayload, ChangePasswordPayload } from "./auth.api";

export const AUTH_KEYS = {
  me: ["auth", "me"] as const,
  sessions: ["auth", "sessions"] as const,
};

// Only a 401/403 from /auth/me means the session is gone. A network error or a 5xx (the API is
// restarting during a deploy, a proxy answered 502) says nothing about the session, so it must
// not log the user out.
export function isAuthRejection(error: unknown): boolean {
  const status = (error as ResponseError | null | undefined)?.status;
  return status === 401 || status === 403;
}

const ME_MAX_RETRIES = 5;

export function useMe() {
  const setAuth = useAuthStore((s) => s.setAuth);
  const clearAuth = useAuthStore((s) => s.clearAuth);

  const query = useQuery({
    queryKey: AUTH_KEYS.me,
    queryFn: fetchMe,
    staleTime: 1000 * 60 * 5,
    // Keep trying through a short outage (1s, 2s, 4s, 8s, 8s ≈ 23s) while the app shows its
    // loading screen, instead of bouncing the user to the login page.
    retry: (failureCount, error) => !isAuthRejection(error) && failureCount < ME_MAX_RETRIES,
    retryDelay: (attempt) => Math.min(1000 * 2 ** attempt, 8000),
  });

  useEffect(() => {
    if (query.isSuccess && query.data) setAuth(query.data);
    if (query.isError && isAuthRejection(query.error)) clearAuth();
  }, [query.isSuccess, query.isError, query.data, query.error]);

  return query;
}

export function useLogout() {
  const queryClient = useQueryClient();
  const clearAuth = useAuthStore((s) => s.clearAuth);
  return useMutation({
    mutationFn: logout,
    onSuccess: () => {
      clearAuth();
      queryClient.clear();
    },
  });
}

export function useForgotPassword() {
  return useMutation({
    mutationFn: (data: ForgotPasswordFormValues) => forgotPassword(data),
  });
}

export function useResetPassword(token: string) {
  return useMutation({
    mutationFn: (data: ResetPasswordFormValues) => resetPassword(token, data),
    onSuccess: () => {
      toast.success(i18n.t("api:RESET_PASSWORD_SUCCESS"));
    },
  });
}

export function useVerifyEmail() {
  return useMutation({
    mutationFn: (token: string) => verifyEmail(token),
  });
}

// The profile and avatar endpoints answer with a message only, so the store is updated from what was
// sent (name) or re-fetched from /auth/me (avatar URL) rather than from the response body.
export function useUpdateProfile() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: UpdateProfilePayload) => updateProfile(data),
    onSuccess: (_res, variables) => {
      const { user, permissions, setAuth } = useAuthStore.getState();
      if (user) setAuth({ user: { ...user, name: variables.name }, permissions });
      queryClient.invalidateQueries({ queryKey: AUTH_KEYS.me });
      toast.success("Profile updated successfully");
    },
    onError: (err: { message: string }) => {
      toast.error(err.message);
    },
  });
}

export function useUpdateAvatar() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (file: File) => updateAvatar(file),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: AUTH_KEYS.me });
      toast.success("Avatar updated successfully");
    },
    onError: (err: { message: string }) => {
      toast.error(err.message);
    },
  });
}

// The server ends every session of the user when the password changes (this device included), so
// the local auth state and cached data are dropped too; the caller sends the user to the login page.
export function useChangePassword() {
  const queryClient = useQueryClient();
  const clearAuth = useAuthStore((s) => s.clearAuth);
  return useMutation({
    mutationFn: (data: ChangePasswordPayload) => changePassword(data),
    onSuccess: () => {
      clearAuth();
      queryClient.clear();
      toast.success("Password changed. Please sign in again with your new password.");
    },
    onError: (err: { message: string }) => {
      toast.error(err.message);
    },
  });
}

export function useSessions() {
  return useQuery({
    queryKey: AUTH_KEYS.sessions,
    queryFn: getSessions,
    staleTime: 1000 * 30,
  });
}

export function useDeleteSession() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (sessionId: string) => deleteSession(sessionId),
    onSuccess: () => {
      toast.success("Session revoked");
      queryClient.invalidateQueries({ queryKey: AUTH_KEYS.sessions });
    },
    onError: (err: { message: string }) => {
      toast.error(err.message);
    },
  });
}

export function useRevokeAllSessions() {
  const queryClient = useQueryClient();
  const clearAuth = useAuthStore((s) => s.clearAuth);
  return useMutation({
    mutationFn: revokeAllSessions,
    onSuccess: () => {
      clearAuth();
      queryClient.clear();
    },
    onError: (err: { message: string }) => {
      toast.error(err.message);
    },
  });
}
