// src/features/dashboard/components/ActivityTimeline.tsx
import { Link } from "react-router-dom";
import { ChevronRight, Paperclip } from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import SectionHeader from "@/components/common/SectionHeader";
import { ROUTES } from "@/constants/route.constant";
import { cn } from "@/lib/utils";
import { htmlToPlainText } from "@/utils/richText";
import type { DailyActivitySummary } from "../dashboard.api";

export const VIEW_ALL_LINK = "inline-flex items-center gap-0.5 rounded text-xs text-primary hover:underline focus-visible:outline-2 focus-visible:outline-ring";

// Today's daily reports as a timeline, newest first: what was done, on which tank, by whom, when.
export default function ActivityTimeline({ activities, className }: { activities: DailyActivitySummary | undefined; className?: string }) {
  const items = activities?.items ?? [];
  const more = activities ? activities.total - items.length : 0;

  return (
    <section aria-label="Today's activity" className={cn("space-y-3", className)}>
      <SectionHeader
        title="Today's activity"
        description={activities ? `${activities.total} daily ${activities.total === 1 ? "report" : "reports"} today` : undefined}
        action={
          <Link to={ROUTES.DAILY_REPORTS} className={VIEW_ALL_LINK}>
            View all <ChevronRight className="h-3 w-3" />
          </Link>
        }
      />
      {items.length === 0 ? (
        <p className="border-y py-6 text-center text-xs text-muted-foreground">No daily activity recorded today.</p>
      ) : (
        <ol className="relative border-y py-1">
          {items.map((a, index) => (
            <li key={a.id} className="relative pl-6">
              {/* Rail and marker; the rail stops at the last item. */}
              {index < items.length - 1 && <span className="absolute top-5 bottom-0 left-[7px] w-px bg-border" aria-hidden />}
              <span className="absolute top-[14px] left-[3px] size-[9px] rounded-full bg-primary ring-2 ring-background" aria-hidden />
              <Link
                to={ROUTES.DAILY_REPORT_DETAIL.replace(":id", a.id)}
                className="block rounded-md px-2 py-2.5 transition-colors hover:bg-muted/40 focus-visible:outline-2 focus-visible:outline-ring"
              >
                <p className="flex items-center gap-2 text-xs text-muted-foreground">
                  {a.tank && <span className="font-mono font-semibold text-foreground">{a.tank.tankNo}</span>}
                  <time dateTime={a.createdAt} className="ml-auto whitespace-nowrap">
                    {formatDistanceToNow(new Date(a.createdAt), {
                      addSuffix: true,
                    })}
                  </time>
                </p>
                <p className="mt-1 line-clamp-2 text-sm">{htmlToPlainText(a.description)}</p>
                <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
                  {a.inspector && <span>{a.inspector.name}</span>}
                  {a.tankProcess && <span className="line-clamp-1">· {a.tankProcess.name}</span>}
                  {a.attachmentCount > 0 && (
                    <span className="inline-flex items-center gap-0.5" title={`${a.attachmentCount} photo(s)`}>
                      <Paperclip className="h-3 w-3" />
                      {a.attachmentCount}
                    </span>
                  )}
                </p>
              </Link>
            </li>
          ))}
          {more > 0 && <li className="py-2 pl-8 text-[11px] text-muted-foreground">+{more} more today</li>}
        </ol>
      )}
    </section>
  );
}
