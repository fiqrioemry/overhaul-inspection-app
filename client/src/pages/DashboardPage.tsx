// src/pages/DashboardPage.tsx
import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Container, ChevronRight, Paperclip } from "lucide-react";
import PageHeader from "@/components/common/PageHeader";
import LoadingState from "@/components/common/LoadingState";
import EmptyState from "@/components/common/EmptyState";
import SectionHeader from "@/components/common/SectionHeader";
import FilterPills, { type FilterPill } from "@/components/common/FilterPills";
import ProcessStatusBadge from "@/components/common/ProcessStatusBadge";
import { useDashboardSummary, useTankProgress, useDashboardDailyActivities, useDashboardInspectionRequests } from "@/features/dashboard/dashboard.query";
import type { DashboardInspectionRequestObject, TankProgressRow } from "@/features/dashboard/dashboard.api";
import type { ProcessStatus } from "@/features/tank-processes/tank-processes.api";
import { PROCESS_STATUS_LABEL } from "@/constants/process.constant";
import { ROUTES } from "@/constants/route.constant";
import { TANK_LOCATION_LABEL } from "@/schemas/tanks.schema";
import { formatDistanceToNow } from "date-fns";
import { htmlToPlainText } from "@/utils/richText";

// Overall status of a tank's workflow, derived from its processes: all completed -> COMPLETED,
// any started work -> IN_PROGRESS, otherwise NOT_STARTED.
function tankWorkflowStatus(row: TankProgressRow): ProcessStatus {
  if (row.allProcessesCompleted) return "COMPLETED";
  const started = row.processes.some((p) => p.status === "IN_PROGRESS" || p.status === "COMPLETED");
  return started ? "IN_PROGRESS" : "NOT_STARTED";
}

// "Manhole 24 - 2 Unit - Shell plate course 1" — object · qty+unit · location, skipping blanks.
function formatRequestObject(item: DashboardInspectionRequestObject): string {
  const name = item.objectName?.trim() || item.objectType.replace(/_/g, " ");
  const qty = `${item.quantity} ${item.unit?.trim() || "Pcs"}`;
  return [name, qty, item.locationDetail?.trim()].filter(Boolean).join(" - ");
}

// One figure of the summary strip. The strip is a single ruled band, not a row of cards.
function Stat({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0 lg:px-6 lg:first:pl-0 lg:last:pr-0">
      <p className="text-xs text-muted-foreground">{label}</p>
      <div className="mt-1">{children}</div>
    </div>
  );
}

function StatValue({ value, sub }: { value: number; sub?: string }) {
  return (
    <>
      <p className="text-2xl font-semibold tabular-nums leading-tight">{value}</p>
      {sub && <p className="mt-0.5 text-xs text-muted-foreground">{sub}</p>}
    </>
  );
}

function ProgressBar({ value }: { value: number }) {
  return (
    <div className="flex items-center gap-2">
      <div className="h-1.5 w-28 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={value} aria-valuemin={0} aria-valuemax={100} aria-label="Progress">
        <div className={`h-full rounded-full transition-all ${value >= 100 ? "bg-green-500" : "bg-primary"}`} style={{ width: `${Math.min(value, 100)}%` }} />
      </div>
      <span className="w-9 text-right text-xs tabular-nums text-muted-foreground">{value}%</span>
    </div>
  );
}

const VIEW_ALL_LINK = "inline-flex items-center gap-0.5 rounded text-xs text-primary hover:underline focus-visible:outline-2 focus-visible:outline-ring";
const TH = "px-2 py-2 text-left text-xs font-medium uppercase tracking-wide text-muted-foreground";

export default function DashboardPage() {
  const navigate = useNavigate();
  const { data: summary, isLoading: summaryLoading } = useDashboardSummary();
  const { data: tanks, isLoading: tanksLoading } = useTankProgress();
  const { data: dailyActivities } = useDashboardDailyActivities();
  const { data: inspectionRequests } = useDashboardInspectionRequests();

  const [statusFilter, setStatusFilter] = useState<string>("ALL");

  // Distinct workflow statuses present in the progress list, with counts, for the filter bar.
  const statusFilters = useMemo(() => {
    const counts = new Map<string, number>();
    (tanks ?? []).forEach((t) => {
      const status = tankWorkflowStatus(t);
      counts.set(status, (counts.get(status) ?? 0) + 1);
    });
    return Array.from(counts.entries()).map(([status, count]) => ({ status, count }));
  }, [tanks]);

  const filteredTanks = useMemo(() => {
    if (!tanks) return [];
    return statusFilter === "ALL" ? tanks : tanks.filter((t) => tankWorkflowStatus(t) === statusFilter);
  }, [tanks, statusFilter]);

  if (summaryLoading || tanksLoading) return <LoadingState />;

  const processCompletionRate = summary ? Math.round((summary.processes.completed / Math.max(summary.processes.total, 1)) * 100) : 0;

  const statusPills: FilterPill<string>[] = [{ value: "ALL", label: "All", count: tanks?.length ?? 0 }, ...statusFilters.map(({ status, count }) => ({ value: status, label: PROCESS_STATUS_LABEL[status as ProcessStatus] ?? status.replace(/_/g, " "), count }))];

  return (
    <div className="mx-auto w-full max-w-7xl space-y-10">
      <PageHeader title="Dashboard" description="Tank overhaul progress overview — SSIE Internal Monitoring" />

      {/* Summary: one ruled band; the headline is the tanks under overhaul, not the fleet-wide total */}
      {summary && (
        <section aria-label="Summary" className="grid grid-cols-2 gap-x-6 gap-y-6 border-y py-5 lg:grid-cols-4 lg:gap-x-0 lg:divide-x">
          <Stat label="Under Overhaul">
            <StatValue value={summary.tanks.underOverhaul} sub={`${summary.tanks.underOverhaul} in progress · ${summary.tanks.completed} completed`} />
          </Stat>
          <Stat label="Tanks by Location">
            <dl className="space-y-1">
              {[
                { label: TANK_LOCATION_LABEL.SUNGAI_GERONG, value: summary.tanks.byLocation.sungaiGerong },
                { label: TANK_LOCATION_LABEL.PLADJU, value: summary.tanks.byLocation.pladju },
                // Only shown when a tank under overhaul has no location, so the rows still add up.
                ...(summary.tanks.byLocation.unassigned > 0 ? [{ label: "No location", value: summary.tanks.byLocation.unassigned }] : []),
              ].map((location) => (
                <div key={location.label} className="flex items-baseline justify-between gap-3">
                  <dt className="truncate text-sm text-muted-foreground">{location.label}</dt>
                  <dd className="text-lg font-semibold tabular-nums leading-none">{location.value}</dd>
                </div>
              ))}
            </dl>
          </Stat>
          <Stat label="Process Completion">
            <StatValue value={summary.processes.completed} sub={`${processCompletionRate}% of ${summary.processes.total} total processes`} />
          </Stat>
          <Stat label="Pending Requests">
            <StatValue value={summary.inspectionRequests.pending} sub="inspection requests not yet passed" />
          </Stat>
        </section>
      )}

      <div className="grid grid-cols-1 gap-10 lg:grid-cols-3">
        {/* Tank Progress — the main work area */}
        <section aria-label="Tank Progress" className="space-y-3 lg:col-span-2">
          <SectionHeader
            title="Tank Progress"
            action={
              <span className="text-xs tabular-nums text-muted-foreground">
                {filteredTanks.length}
                {statusFilter !== "ALL" && ` / ${tanks?.length ?? 0}`} tanks
              </span>
            }
          />
          {/* Status filter — narrows both the table and its count */}
          {tanks && tanks.length > 0 && <FilterPills pills={statusPills} value={statusFilter} onChange={setStatusFilter} ariaLabel="Workflow status" />}

          {!tanks || tanks.length === 0 ? (
            <EmptyState compact icon={Container} title="No overhaul tanks yet" description="Tanks in the Overhaul category show their progress here." />
          ) : (
            <div className="overflow-x-auto border-y">
              <table className="w-full text-sm">
                <thead>
                  <tr>
                    <th className={TH}>Tank</th>
                    <th className={TH}>Status</th>
                    {/* Holds the running process, or the final one once the workflow is done. */}
                    <th className={`${TH} hidden md:table-cell`}>Process</th>
                    <th className={`${TH} w-44`}>Progress</th>
                  </tr>
                </thead>
                <tbody className="divide-y border-t">
                  {filteredTanks.length === 0 && (
                    <tr>
                      <td colSpan={4} className="px-2 py-8 text-center text-xs text-muted-foreground">
                        No tanks match this status.
                      </td>
                    </tr>
                  )}
                  {filteredTanks.map((row) => {
                    // Resolved server-side: the running process, or the final one (highest
                    // sequenceOrder) once every process is completed.
                    const displayProcess = row.displayProcess;
                    const detailPath = ROUTES.TANK_DETAIL.replace(":tankId", row.id);
                    return (
                      <tr key={row.id} className="cursor-pointer transition-colors hover:bg-muted/40" onClick={() => navigate(detailPath)}>
                        <td className="px-2 py-3">
                          <Link to={detailPath} onClick={(e) => e.stopPropagation()} className="rounded font-mono text-sm font-semibold hover:underline focus-visible:outline-2 focus-visible:outline-ring">
                            {row.tankNo}
                          </Link>
                          {row.contractorName && <p className="mt-0.5 hidden text-xs text-muted-foreground sm:block">{row.contractorName}</p>}
                          {/* The Process column is hidden on narrow screens; keep it here. */}
                          {displayProcess && <p className="mt-0.5 line-clamp-1 text-xs text-muted-foreground md:hidden">{displayProcess.name}</p>}
                        </td>
                        <td className="px-2 py-3">
                          <ProcessStatusBadge status={tankWorkflowStatus(row)} />
                        </td>
                        <td className="hidden px-2 py-3 md:table-cell">
                          <span className="line-clamp-1 text-xs text-muted-foreground">{displayProcess?.name ?? "—"}</span>
                        </td>
                        <td className="px-2 py-3">
                          <ProgressBar value={row.progress} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Today's Activity — latest 3 daily reports of today */}
        <section aria-label="Today's Activity" className="space-y-3">
          <SectionHeader
            title="Today's Activity"
            action={
              <Link to={ROUTES.DAILY_REPORTS} className={VIEW_ALL_LINK}>
                View all <ChevronRight className="h-3 w-3" />
              </Link>
            }
          />
          {!dailyActivities || dailyActivities.items.length === 0 ? (
            <p className="border-y py-6 text-center text-xs text-muted-foreground">No daily activity recorded today.</p>
          ) : (
            <ul className="divide-y border-y">
              {dailyActivities.items.map((a) => (
                <li key={a.id}>
                  <Link to={ROUTES.DAILY_REPORT_DETAIL.replace(":id", a.id)} className="block px-2 py-3 transition-colors hover:bg-muted/40 focus-visible:outline-2 focus-visible:outline-ring">
                    <p className="line-clamp-2 text-sm font-medium">{htmlToPlainText(a.description)}</p>
                    <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
                      {a.tank && <span className="font-mono">{a.tank.tankNo}</span>}
                      {a.tankProcess && <span className="line-clamp-1">{a.tankProcess.name}</span>}
                      {a.inspector && <span>{a.inspector.name}</span>}
                      {a.attachmentCount > 0 && (
                        <span className="inline-flex items-center gap-0.5" title={`${a.attachmentCount} attachment(s)`}>
                          <Paperclip className="h-3 w-3" />
                          {a.attachmentCount}
                        </span>
                      )}
                      <span className="ml-auto whitespace-nowrap">{formatDistanceToNow(new Date(a.createdAt), { addSuffix: true })}</span>
                    </p>
                  </Link>
                </li>
              ))}
              {dailyActivities.total > dailyActivities.items.length && <li className="px-2 py-2 text-[11px] text-muted-foreground">+{dailyActivities.total - dailyActivities.items.length} more today</li>}
            </ul>
          )}
        </section>
      </div>

      {/* In-Process Inspection Requests */}
      {inspectionRequests && inspectionRequests.items.length > 0 && (
        <section aria-label="Inspection requests in process" className="space-y-3">
          <SectionHeader
            title={`Inspection Requests — In Process (${inspectionRequests.total})`}
            action={
              <Link to={ROUTES.INSPECTION_REQUESTS} className={VIEW_ALL_LINK}>
                View all <ChevronRight className="h-3 w-3" />
              </Link>
            }
          />
          <div className="overflow-x-auto border-y">
            <table className="w-full text-sm">
              <thead>
                <tr>
                  <th className={TH}>Request No</th>
                  <th className={TH}>Test Type</th>
                  <th className={`${TH} hidden md:table-cell`}>Tank</th>
                  <th className={`${TH} hidden md:table-cell`}>Object &amp; Location</th>
                  <th className={`${TH} text-right`}>Requested</th>
                </tr>
              </thead>
              <tbody className="divide-y border-t">
                {inspectionRequests.items.map((req) => {
                  const detailPath = ROUTES.INSPECTION_REQUEST_DETAIL.replace(":id", req.id);
                  return (
                    <tr key={req.id} className="cursor-pointer transition-colors hover:bg-muted/40" onClick={() => navigate(detailPath)}>
                      <td className="px-2 py-3">
                        <Link to={detailPath} onClick={(e) => e.stopPropagation()} className="rounded font-mono text-sm font-semibold hover:underline focus-visible:outline-2 focus-visible:outline-ring">
                          {req.requestNo}
                        </Link>
                        {/* Tank column is hidden on narrow screens; keep it here. */}
                        {req.tank && <p className="mt-0.5 font-mono text-xs text-muted-foreground md:hidden">{req.tank.tankNo}</p>}
                      </td>
                      <td className="px-2 py-3 text-xs font-medium">{req.testType.replace(/_/g, " ")}</td>
                      <td className="hidden px-2 py-3 md:table-cell">{req.tank ? <span className="font-mono text-xs">{req.tank.tankNo}</span> : <span className="text-xs text-muted-foreground">—</span>}</td>
                      <td className="hidden px-2 py-3 md:table-cell">
                        {req.items.length > 0 ? (
                          <div className="space-y-0.5">
                            {req.items.map((item) => (
                              <p key={item.id} className="line-clamp-1 text-xs text-muted-foreground">
                                {formatRequestObject(item)}
                              </p>
                            ))}
                          </div>
                        ) : (
                          <span className="text-xs text-muted-foreground">—</span>
                        )}
                      </td>
                      <td className="px-2 py-3 text-right">
                        <span className="whitespace-nowrap text-xs text-muted-foreground">{formatDistanceToNow(new Date(req.createdAt), { addSuffix: true })}</span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
