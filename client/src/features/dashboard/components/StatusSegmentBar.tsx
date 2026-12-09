// src/features/dashboard/components/StatusSegmentBar.tsx
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { PROCESS_STATUS_LABEL } from "@/constants/process.constant";
import { cn } from "@/lib/utils";
import type { ProcessStatus } from "@/features/tank-processes/tank-processes.api";
import type { ProcessStatusCounts } from "../dashboard.api";
import { describeCounts, NOT_STARTED_TRACK, shares, STATUS_FILL } from "../dashboard.utils";

// Done work first, so bars line up on their completed share.
const SEGMENT_ORDER: Array<{
  status: ProcessStatus;
  key: "completed" | "inProgress" | "notStarted";
}> = [
  { status: "COMPLETED", key: "completed" },
  { status: "IN_PROGRESS", key: "inProgress" },
  { status: "NOT_STARTED", key: "notStarted" },
];

interface StatusSegmentBarProps {
  counts: ProcessStatusCounts;
  /**
   * thin: an 8px progress strip; the not-started share is left as the empty track.
   * tall: a 28px part-to-whole figure; every status is a block with its share printed inside.
   */
  variant?: "thin" | "tall";
  className?: string;
}

// Segmented bar of process statuses. Widths are proportional to the counts, parts at zero draw
// nothing, and a 2px gap separates the parts. Hover / focus a tall block for its name and count.
export default function StatusSegmentBar({ counts, variant = "thin", className }: StatusSegmentBarProps) {
  const pct = shares({
    completed: counts.completed,
    inProgress: counts.inProgress,
    notStarted: counts.notStarted,
  });

  if (variant === "thin") {
    return (
      <div role="img" aria-label={describeCounts(counts)} className={cn("flex h-2 w-full gap-[2px] overflow-hidden rounded-full", className)}>
        {SEGMENT_ORDER.map(({ status, key }) =>
          counts[key] > 0 ? (
            <span
              key={status}
              className={cn("h-full min-w-[2px] transition-[flex-grow] duration-500", status === "NOT_STARTED" ? NOT_STARTED_TRACK : STATUS_FILL[status])}
              style={{ flexGrow: counts[key], flexBasis: 0 }}
            />
          ) : null,
        )}
        {counts.total === 0 && <span className={cn("h-full flex-1", NOT_STARTED_TRACK)} />}
      </div>
    );
  }

  if (counts.total === 0) {
    return <div className={cn("flex h-7 items-center justify-center rounded-[4px] bg-muted text-xs text-muted-foreground", className)}>No processes yet</div>;
  }

  return (
    <div role="group" aria-label={describeCounts(counts)} className={cn("flex h-7 w-full gap-[2px]", className)}>
      {SEGMENT_ORDER.map(({ status, key }) => {
        if (counts[key] === 0) return null;
        // Print the share only when it comfortably fits inside the block.
        const showLabel = pct[key] >= 8;
        return (
          <Tooltip key={status}>
            <TooltipTrigger asChild>
              <span
                tabIndex={0}
                aria-label={`${PROCESS_STATUS_LABEL[status]}: ${counts[key]} (${pct[key]}%)`}
                className={cn(
                  "flex h-full min-w-[4px] items-center overflow-visible rounded-[4px] px-2 text-xs font-semibold text-white transition-[flex-grow,filter] duration-500 hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                  STATUS_FILL[status],
                )}
                style={{ flexGrow: counts[key], flexBasis: 0 }}
              >
                {showLabel && `${pct[key]}%`}
              </span>
            </TooltipTrigger>
            <TooltipContent side="top" className="font-ui">
              <span className="font-semibold tabular-nums">{counts[key]}</span>
              <span className="opacity-80">
                {PROCESS_STATUS_LABEL[status]} · {pct[key]}%
              </span>
            </TooltipContent>
          </Tooltip>
        );
      })}
    </div>
  );
}
