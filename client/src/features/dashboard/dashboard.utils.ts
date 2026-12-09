// src/features/dashboard/dashboard.utils.ts
import type { ProcessStatus } from "@/features/tank-processes/tank-processes.api";
import type { ProcessStatusCounts, TankProgressRow } from "./dashboard.api";

/** Whole-number percentage; 0 when there is nothing to divide by. */
export function percent(part: number, whole: number): number {
  return whole > 0 ? Math.round((part / whole) * 100) : 0;
}

/**
 * Shares of a whole that add up to exactly 100 (largest-remainder rounding), so the parts of a
 * segmented bar never read 33 + 33 + 33. All zeros when the whole is zero.
 */
export function shares<K extends string>(counts: Record<K, number>): Record<K, number> {
  const keys = Object.keys(counts) as K[];
  const total = keys.reduce((sum, k) => sum + counts[k], 0);
  const result = {} as Record<K, number>;
  if (total === 0) {
    keys.forEach((k) => (result[k] = 0));
    return result;
  }
  const exact = keys.map((k) => ({ k, value: (counts[k] / total) * 100 }));
  exact.forEach(({ k, value }) => (result[k] = Math.floor(value)));
  let left = 100 - keys.reduce((sum, k) => sum + result[k], 0);
  [...exact]
    .sort((a, b) => (b.value % 1) - (a.value % 1))
    .forEach(({ k }) => {
      if (left > 0 && counts[k] > 0) {
        result[k] += 1;
        left -= 1;
      }
    });
  return result;
}

/** Status counts of one tank's processes. */
export function tankProcessCounts(row: TankProgressRow): ProcessStatusCounts {
  const counts = {
    total: row.processes.length,
    notStarted: 0,
    inProgress: 0,
    completed: 0,
  };
  for (const p of row.processes) {
    if (p.status === "COMPLETED") counts.completed += 1;
    else if (p.status === "IN_PROGRESS") counts.inProgress += 1;
    else counts.notStarted += 1;
  }
  return counts;
}

/**
 * A tank's overall state, the same rule the server uses for the summary figures: every process
 * completed -> COMPLETED, anything started -> IN_PROGRESS, otherwise NOT_STARTED.
 */
export function tankWorkflowStatus(row: TankProgressRow): ProcessStatus {
  if (row.allProcessesCompleted) return "COMPLETED";
  const started = row.processes.some((p) => p.status === "IN_PROGRESS" || p.status === "COMPLETED");
  return started ? "IN_PROGRESS" : "NOT_STARTED";
}

// One status, one color, everywhere on the dashboard (tokens in index.css).
export const STATUS_FILL: Record<ProcessStatus, string> = {
  NOT_STARTED: "bg-status-not-started",
  IN_PROGRESS: "bg-status-in-progress",
  COMPLETED: "bg-status-completed",
};

// In a thin progress strip the not-started share is the track: a light step of the same gray.
export const NOT_STARTED_TRACK = "bg-status-not-started/25";

export function describeCounts(counts: ProcessStatusCounts): string {
  return `${counts.completed} completed, ${counts.inProgress} in progress, ${counts.notStarted} not started — of ${counts.total} processes`;
}
