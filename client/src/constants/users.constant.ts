// src/constants/users.constant.ts
export const USERS_ENDPOINTS = {
  getUsers: "/users",
  createUser: "/users",
} as const;

export const ROLE_LABELS: Record<string, string> = {
  USER: "User",
  INSPECTOR: "Inspector",
  ADMIN: "Admin",
  SUPER_ADMIN: "Super Admin",
};
