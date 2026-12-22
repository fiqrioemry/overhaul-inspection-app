// Turns the audit entries written by the server into short readable lines. Only the user-management
// actions, login and logout are spelled out; any other action (tank and daily report edits, ...) returns null
// and the page falls back to showing its raw metadata.

import { describeDevice } from "@/utils/userAgent";
import type { UserActivityLogItem } from "./users.api";

type Meta = Record<string, unknown>;

export function humanize(value: unknown): string {
  return String(value)
    .split("_")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(" ");
}

export function formatActionLabel(action: string): string {
  return action
    .split("_")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

const show = (value: unknown) => (value === null || value === undefined || value === "" ? "—" : String(value));

const FIELD_LABEL: Record<string, string> = { name: "Name", role: "Role", position: "Position", companyId: "Company", avatar: "Avatar" };

function describeUserChanges(changes: unknown): string[] {
  if (!changes || typeof changes !== "object") return [];
  return Object.entries(changes as Meta).map(([field, change]) => {
    const label = FIELD_LABEL[field] ?? humanize(field);
    // The avatar is logged as `true`, the company as ids that mean nothing on screen.
    if (field === "avatar" || field === "companyId") return `${label} changed`;
    const { from, to } = (change ?? {}) as { from?: unknown; to?: unknown };
    const text = (v: unknown) => (field === "role" ? (v ? humanize(v) : "—") : show(v));
    return `${label}: ${text(from)} → ${text(to)}`;
  });
}

export function describeAuditEntry(log: Pick<UserActivityLogItem, "action" | "metadata">): string[] | null {
  const meta = (log.metadata ?? {}) as Meta;
  switch (log.action) {
    case "create_user": {
      const lines = [`Created ${show(meta.email)} as ${meta.role ? humanize(meta.role) : "—"}`];
      if (meta.status) lines.push(`Status: ${humanize(meta.status)}`);
      if (meta.position) lines.push(`Position: ${show(meta.position)}`);
      return lines;
    }
    case "update_user": {
      const lines = describeUserChanges(meta.changes);
      return lines.length > 0 ? lines : ["Updated"];
    }
    case "update_status":
      return [`Status: ${show(meta.previousStatus ? humanize(meta.previousStatus) : null)} → ${show(meta.newStatus ? humanize(meta.newStatus) : null)}`];
    case "update_user_password":
      return ["Password set by an administrator"];
    case "login": {
      // Entries from before the IP was recorded only carry the user agent.
      const method = meta.method === "two_factor" ? "password and 2FA code" : meta.method === "password" || !meta.method ? "password" : humanize(meta.method);
      return [`Signed in with ${method}`, `IP address: ${meta.ipAddress ? String(meta.ipAddress) : "not recorded"}`, `Device: ${describeDevice(meta.userAgent as string | undefined)}`];
    }
    case "logout":
      return ["Signed out", `IP address: ${meta.ipAddress ? String(meta.ipAddress) : "not recorded"}`, `Device: ${describeDevice(meta.userAgent as string | undefined)}`];
    case "delete_user":
      return [`Deleted ${show(meta.email)}`];
    default:
      return null;
  }
}
