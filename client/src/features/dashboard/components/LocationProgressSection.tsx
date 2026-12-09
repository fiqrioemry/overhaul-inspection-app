// src/features/dashboard/components/LocationProgressSection.tsx
import SectionHeader from "@/components/common/SectionHeader";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { TANK_LOCATION_LABEL } from "@/schemas/tanks.schema";
import type { LocationProgress } from "../dashboard.api";
import { percent } from "../dashboard.utils";
import StatusSegmentBar from "./StatusSegmentBar";

// Sites side by side on the same 0-100% scale: how far each one's processes have come, with the
// tank and process counts as text so no second scale is needed.
export default function LocationProgressSection({ locations }: { locations: LocationProgress[] }) {
  return (
    <section aria-label="Progress by location" className="space-y-3">
      <SectionHeader title="Progress by location" description="Completed share of each site's processes" />
      <ul className="divide-y border-y">
        {locations.map((site) => {
          const name = site.location ? TANK_LOCATION_LABEL[site.location] : "No location";
          const value = percent(site.processes.completed, site.processes.total);
          return (
            <li key={site.location ?? "none"} className="space-y-2 py-3">
              <div className="flex items-baseline justify-between gap-3">
                <span className="min-w-0 truncate text-sm font-medium">{name}</span>
                <span className="text-lg font-semibold leading-none">{value}%</span>
              </div>
              <Tooltip>
                <TooltipTrigger asChild>
                  <span className="block py-1">
                    <StatusSegmentBar counts={site.processes} />
                  </span>
                </TooltipTrigger>
                <TooltipContent side="top" className="font-ui">
                  <span className="font-semibold tabular-nums">{value}%</span>
                  <span className="opacity-80">
                    {site.processes.completed} done · {site.processes.inProgress} in progress · {site.processes.notStarted} not started
                  </span>
                </TooltipContent>
              </Tooltip>
              <p className="text-xs text-muted-foreground">
                {site.tanks} {site.tanks === 1 ? "tank" : "tanks"} · {site.processes.completed} of {site.processes.total} processes completed
              </p>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
