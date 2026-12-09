// src/features/dashboard/components/OverviewSection.tsx
import type { ReactNode } from "react";
import { PROCESS_STATUS_LABEL } from "@/constants/process.constant";
import { cn } from "@/lib/utils";
import type { ProcessStatus } from "@/features/tank-processes/tank-processes.api";
import type { DashboardSummary } from "../dashboard.api";
import { percent, shares, STATUS_FILL } from "../dashboard.utils";
import StatusSegmentBar from "./StatusSegmentBar";

const RING_SIZE = 184;
const RING_STROKE = 12;

// Overall completion as a ring: the completed share of every process under overhaul. The
// percentage in the middle is the one hero figure of the dashboard.
function CompletionRing({ completed, total }: { completed: number; total: number }) {
  const value = percent(completed, total);
  const radius = (RING_SIZE - RING_STROKE) / 2;
  const circumference = 2 * Math.PI * radius;
  const arc = total > 0 ? (completed / total) * circumference : 0;

  return (
    <div className="relative shrink-0" style={{ width: RING_SIZE, height: RING_SIZE }}>
      <svg width={RING_SIZE} height={RING_SIZE} viewBox={`0 0 ${RING_SIZE} ${RING_SIZE}`} className="-rotate-90" aria-hidden>
        <circle cx={RING_SIZE / 2} cy={RING_SIZE / 2} r={radius} fill="none" strokeWidth={RING_STROKE} className="stroke-status-not-started/25" />
        {arc > 0 && (
          <circle
            cx={RING_SIZE / 2}
            cy={RING_SIZE / 2}
            r={radius}
            fill="none"
            strokeWidth={RING_STROKE}
            strokeLinecap="round"
            strokeDasharray={`${arc} ${circumference}`}
            className="stroke-status-completed transition-[stroke-dasharray] duration-700 ease-out motion-reduce:transition-none"
          />
        )}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-5xl font-semibold leading-none tracking-tight">{value}%</span>
        <span className="mt-2 text-xs text-muted-foreground">overall completion</span>
        <span className="mt-0.5 text-xs font-medium">
          {completed} / {total} processes
        </span>
      </div>
    </div>
  );
}

function Figure({ label, value, sub, status }: { label: string; value: number; sub?: ReactNode; status?: ProcessStatus }) {
  return (
    <div className="min-w-0">
      <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
        {status && <span className={cn("size-2 shrink-0 rounded-full", STATUS_FILL[status])} aria-hidden />}
        {label}
      </p>
      <p className="mt-1 text-2xl font-semibold leading-tight">{value}</p>
      {sub && <p className="mt-0.5 text-xs text-muted-foreground">{sub}</p>}
    </div>
  );
}

// Legend for the status bar: the names in block order, with the counts (the blocks print shares).
function StatusLegend({ counts }: { counts: DashboardSummary["processes"] }) {
  const pct = shares({
    completed: counts.completed,
    inProgress: counts.inProgress,
    notStarted: counts.notStarted,
  });
  const rows: Array<{ status: ProcessStatus; value: number; share: number }> = [
    { status: "COMPLETED", value: counts.completed, share: pct.completed },
    { status: "IN_PROGRESS", value: counts.inProgress, share: pct.inProgress },
    { status: "NOT_STARTED", value: counts.notStarted, share: pct.notStarted },
  ];
  return (
    <ul className="flex flex-wrap gap-x-5 gap-y-1.5 text-xs">
      {rows.map((row) => (
        <li key={row.status} className="flex items-center gap-1.5">
          <span className={cn("size-2.5 rounded-[3px]", STATUS_FILL[row.status])} aria-hidden />
          <span className="text-muted-foreground">{PROCESS_STATUS_LABEL[row.status]}</span>
          <span className="font-medium tabular-nums">{row.value}</span>
          <span className="tabular-nums text-muted-foreground">({row.share}%)</span>
        </li>
      ))}
    </ul>
  );
}

// Executive overview: overall completion (hero), the tank and process figures, and how every
// process under overhaul splits by status — one ruled band, not a row of cards.
export default function OverviewSection({ summary }: { summary: DashboardSummary }) {
  const { tanks, processes } = summary;
  const remaining = processes.total - processes.completed;

  return (
    <section aria-label="Overview" className="grid grid-cols-1 items-center gap-8 border-y py-6 lg:grid-cols-[auto_minmax(0,1fr)] lg:gap-12">
      <div className="flex justify-center lg:justify-start">
        <CompletionRing completed={processes.completed} total={processes.total} />
      </div>

      <div className="min-w-0 space-y-6">
        <div className="grid grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-4 sm:gap-x-0 sm:divide-x">
          <div className="sm:pr-6">
            <Figure label="Tanks under overhaul" value={tanks.underOverhaul} sub={`${tanks.notStarted} not started`} />
          </div>
          <div className="sm:px-6">
            <Figure label="In progress" value={tanks.inProgress} sub="tanks under way" status="IN_PROGRESS" />
          </div>
          <div className="sm:px-6">
            <Figure label="Completed" value={tanks.completed} sub="tanks fully done" status="COMPLETED" />
          </div>
          <div className="sm:pl-6">
            <Figure label="Processes" value={processes.total} sub={`${remaining} remaining`} />
          </div>
        </div>

        <div className="space-y-2.5">
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="text-sm font-semibold tracking-wide">Process status</h2>
            <span className="text-xs tabular-nums text-muted-foreground">{processes.total} processes</span>
          </div>
          <StatusSegmentBar counts={processes} variant="tall" />
          <StatusLegend counts={processes} />
        </div>
      </div>
    </section>
  );
}
