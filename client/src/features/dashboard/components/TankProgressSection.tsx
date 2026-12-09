// src/features/dashboard/components/TankProgressSection.tsx
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Container } from "lucide-react";
import EmptyState from "@/components/common/EmptyState";
import SectionHeader from "@/components/common/SectionHeader";
import FilterPills, { type FilterPill } from "@/components/common/FilterPills";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { PROCESS_STATUS_LABEL, PROCESS_STATUS_ORDER } from "@/constants/process.constant";
import { ROUTES } from "@/constants/route.constant";
import type { ProcessStatus } from "@/features/tank-processes/tank-processes.api";
import type { TankProgressRow } from "../dashboard.api";
import { NOT_STARTED_TRACK, tankProcessCounts, tankWorkflowStatus } from "../dashboard.utils";
import StatusSegmentBar from "./StatusSegmentBar";

type StatusFilter = ProcessStatus | "ALL";
type SortKey = "progress-desc" | "progress-asc" | "tank-no";

const SORT_OPTIONS: Array<{ value: SortKey; label: string }> = [
  { value: "progress-desc", label: "Highest progress" },
  { value: "progress-asc", label: "Lowest progress" },
  { value: "tank-no", label: "Tank number" },
];

const COLLAPSED_ROWS = 10;

function sortTanks(rows: TankProgressRow[], sort: SortKey): TankProgressRow[] {
  const byTankNo = (a: TankProgressRow, b: TankProgressRow) => a.tankNo.localeCompare(b.tankNo, undefined, { numeric: true });
  const sorted = [...rows];
  if (sort === "tank-no") return sorted.sort(byTankNo);
  const dir = sort === "progress-desc" ? -1 : 1;
  return sorted.sort((a, b) => (a.progress - b.progress) * dir || byTankNo(a, b));
}

function TankRow({ row }: { row: TankProgressRow }) {
  const status = tankWorkflowStatus(row);
  const counts = tankProcessCounts(row);
  const detailPath = ROUTES.TANK_DETAIL.replace(":tankId", row.id);
  // Running process while work is under way, the final one once done, else the tank's state.
  const caption = status === "IN_PROGRESS" && row.displayProcess ? row.displayProcess.name : PROCESS_STATUS_LABEL[status];

  return (
    <li>
      <Link
        to={detailPath}
        className="grid grid-cols-[minmax(0,1fr)_2.75rem] items-center gap-x-4 gap-y-1.5 rounded-md px-2 py-2.5 transition-colors hover:bg-muted/40 focus-visible:outline-2 focus-visible:outline-ring sm:grid-cols-[minmax(0,13rem)_minmax(0,1fr)_2.75rem] sm:gap-y-0"
      >
        <span className="min-w-0">
          <span className="block truncate font-mono text-sm font-semibold">{row.tankNo}</span>
          <span className="block truncate text-xs text-muted-foreground" title={caption}>
            {caption}
          </span>
        </span>
        <Tooltip>
          <TooltipTrigger asChild>
            <span className="col-span-2 row-start-2 block py-1 sm:col-span-1 sm:row-start-auto sm:py-2">
              <StatusSegmentBar counts={counts} />
            </span>
          </TooltipTrigger>
          <TooltipContent side="top" className="font-ui">
            <span className="font-semibold tabular-nums">{row.progress}%</span>
            <span className="opacity-80">
              {counts.completed} done · {counts.inProgress} in progress · {counts.notStarted} not started
            </span>
          </TooltipContent>
        </Tooltip>
        <span className="col-start-2 row-start-1 text-right text-sm font-medium tabular-nums sm:col-start-3">{row.progress}%</span>
      </Link>
    </li>
  );
}

interface TankProgressSectionProps {
  tanks: TankProgressRow[];
  /** Every tank under overhaul; the list holds only the most recent ones when this is larger. */
  totalUnderOverhaul: number;
  className?: string;
}

// Progress of every tank under overhaul as comparable bars: completed (green) and in-progress
// (blue) share of its processes, the rest is the empty track. Rows open the tank.
export default function TankProgressSection({ tanks, totalUnderOverhaul, className }: TankProgressSectionProps) {
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("ALL");
  const [sort, setSort] = useState<SortKey>("progress-desc");
  const [expanded, setExpanded] = useState(false);

  const statusCounts = useMemo(() => {
    const counts: Record<ProcessStatus, number> = {
      NOT_STARTED: 0,
      IN_PROGRESS: 0,
      COMPLETED: 0,
    };
    tanks.forEach((t) => (counts[tankWorkflowStatus(t)] += 1));
    return counts;
  }, [tanks]);

  const visible = useMemo(() => {
    const filtered = statusFilter === "ALL" ? tanks : tanks.filter((t) => tankWorkflowStatus(t) === statusFilter);
    return sortTanks(filtered, sort);
  }, [tanks, statusFilter, sort]);

  const pills: FilterPill<StatusFilter>[] = [
    { value: "ALL", label: "All tanks", count: tanks.length },
    ...PROCESS_STATUS_ORDER.map((status) => ({
      value: status,
      label: PROCESS_STATUS_LABEL[status],
      count: statusCounts[status],
    })),
  ];
  const rows = expanded ? visible : visible.slice(0, COLLAPSED_ROWS);
  const truncated = totalUnderOverhaul > tanks.length;

  return (
    <section aria-label="Tank progress" className={className}>
      <SectionHeader title="Tank progress" description={truncated ? `The ${tanks.length} most recent of ${totalUnderOverhaul} tanks under overhaul` : "Share of each tank's processes completed"} />

      {tanks.length === 0 ? (
        <EmptyState compact icon={Container} title="No overhaul tanks yet" description="Tanks in the Overhaul category show their progress here." />
      ) : (
        <>
          {/* One control row above the list: status filter, then sort. */}
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <FilterPills
              pills={pills}
              value={statusFilter}
              onChange={(v) => {
                setStatusFilter(v);
                setExpanded(false);
              }}
              ariaLabel="Tank status"
            />
            <Select value={sort} onValueChange={(v) => setSort(v as SortKey)}>
              <SelectTrigger size="sm" className="w-44" aria-label="Sort tanks">
                <SelectValue />
              </SelectTrigger>
              <SelectContent align="end" className="font-ui">
                {SORT_OPTIONS.map((o) => (
                  <SelectItem key={o.value} value={o.value}>
                    {o.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="mt-3 border-y">
            {visible.length === 0 ? (
              <p className="py-8 text-center text-xs text-muted-foreground">No tanks with this status.</p>
            ) : (
              <ul className="divide-y">
                {rows.map((row) => (
                  <TankRow key={row.id} row={row} />
                ))}
              </ul>
            )}
          </div>

          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
            <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground" aria-label="Bar legend">
              <li className="flex items-center gap-1.5">
                <span className="size-2.5 rounded-[3px] bg-status-completed" aria-hidden /> Completed
              </li>
              <li className="flex items-center gap-1.5">
                <span className="size-2.5 rounded-[3px] bg-status-in-progress" aria-hidden /> In progress
              </li>
              <li className="flex items-center gap-1.5">
                <span className={`size-2.5 rounded-[3px] ${NOT_STARTED_TRACK}`} aria-hidden /> Not started
              </li>
            </ul>
            {visible.length > COLLAPSED_ROWS && (
              <Button variant="ghost" size="sm" onClick={() => setExpanded((v) => !v)}>
                {expanded ? "Show fewer" : `Show all ${visible.length}`}
              </Button>
            )}
          </div>
        </>
      )}
    </section>
  );
}
