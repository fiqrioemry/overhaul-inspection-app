import { Prisma } from "generated/prisma";

// Helpers for the audit entries written next to a mutation (UserActivityLog, via
// UserRepository.createActivityLog). The entry is always created with the same transaction
// client as the write it describes, so one is never saved without the other.

/** The human-readable tank number for log metadata, or null when there is no (live) tank. */
export async function findTankNo(tx: Prisma.TransactionClient, tankId: string | null | undefined): Promise<string | null> {
  if (!tankId) return null;
  const tank = await tx.tank.findUnique({ where: { id: tankId }, select: { tankNo: true } });
  return tank?.tankNo ?? null;
}

/**
 * { field: { from, to } } for the fields whose value actually changes. `after` holds only what the
 * request touches: a key missing or undefined means "left as it was". Values are compared with
 * ===, so pass strings/numbers/null (e.g. a date as YYYY-MM-DD), not Date objects.
 */
export function diffFields<T extends Record<string, string | number | boolean | null>>(before: T, after: Partial<T>): Record<string, { from: unknown; to: unknown }> {
  const changes: Record<string, { from: unknown; to: unknown }> = {};
  for (const key of Object.keys(after)) {
    const to = after[key];
    if (to !== undefined && to !== before[key]) changes[key] = { from: before[key], to };
  }
  return changes;
}
