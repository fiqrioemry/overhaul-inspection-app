// src/pages/DashboardPage.tsx
import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Container, AlertTriangle, CheckCircle, MapPin, Activity, TrendingUp, Flame, ChevronRight, ClipboardList, ClipboardCheck, Paperclip, User } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import PageHeader from "@/components/common/PageHeader";
import LoadingState from "@/components/common/LoadingState";
import ProcessStatusBadge from "@/components/common/ProcessStatusBadge";
import { useDashboardSummary, useTankProgress, useDashboardFindings, useDashboardDailyActivities, useDashboardInspectionRequests } from "@/features/dashboard/dashboard.query";
import type { DashboardInspectionRequestObject, TankProgressRow } from "@/features/dashboard/dashboard.api";
import type { ProcessStatus } from "@/features/tank-processes/tank-processes.api";
import { PROCESS_STATUS_LABEL } from "@/constants/process.constant";
import { ROUTES } from "@/constants/route.constant";
import { TANK_LOCATION_LABEL } from "@/schemas/tanks.schema";
import { formatDistanceToNow } from "date-fns";

const SEVERITY_CONFIG: Record<string, { label: string; color: string; dot: string }> = {
  CRITICAL: { label: "Critical", color: "text-red-600", dot: "bg-red-500" },
  MAJOR: { label: "Major", color: "text-orange-600", dot: "bg-orange-500" },
  MINOR: { label: "Minor", color: "text-yellow-600", dot: "bg-yellow-500" },
  OBSERVATION: { label: "Observation", color: "text-blue-600", dot: "bg-blue-500" },
};

const FINDING_STATUS_CONFIG: Record<string, { label: string; color: string }> = {
  OPEN: { label: "Open", color: "bg-red-100 text-red-700" },
  IN_REPAIR: { label: "In Repair", color: "bg-yellow-100 text-yellow-700" },
  REPAIRED: { label: "Repaired", color: "bg-blue-100 text-blue-700" },
  VERIFIED: { label: "Verified", color: "bg-purple-100 text-purple-700" },
  CLOSED: { label: "Closed", color: "bg-green-100 text-green-700" },
};

// Overall status of a tank's workflow, derived from its processes: all completed -> COMPLETED,
// any started work -> IN_PROGRESS, otherwise NOT_STARTED.
function tankWorkflowStatus(row: TankProgressRow): ProcessStatus {
  if (row.allProcessesCompleted) return "COMPLETED";
  const started = row.processes.some((p) => p.status === "IN_PROGRESS" || p.status === "COMPLETED");
  return started ? "IN_PROGRESS" : "NOT_STARTED";
}

const ACTIVITY_TYPE_CONFIG: Record<string, { label: string; color: string }> = {
  MONITORING: { label: "Monitoring", color: "bg-blue-100 text-blue-700" },
  INSPECTION: { label: "Inspection", color: "bg-violet-100 text-violet-700" },
};

// "Manhole 24 - 2 Unit - Shell plate course 1" — object · qty+unit · location, skipping blanks.
function formatRequestObject(item: DashboardInspectionRequestObject): string {
  const name = item.objectName?.trim() || item.objectType.replace(/_/g, " ");
  const qty = `${item.quantity} ${item.unit?.trim() || "Pcs"}`;
  return [name, qty, item.locationDetail?.trim()].filter(Boolean).join(" - ");
}

function SummaryCard({ title, value, sub, icon: Icon, iconBg, iconColor, highlight }: { title: string; value: number; sub?: string; icon: React.ElementType; iconBg: string; iconColor: string; highlight?: boolean }) {
  return (
    <Card className={highlight ? "border-red-200 bg-red-50/30" : ""}>
      <CardContent className="p-5">
        <div className="flex items-center justify-between mb-3">
          <span className="text-sm font-medium text-muted-foreground">{title}</span>
          <div className={`rounded-lg p-2 ${iconBg}`}>
            <Icon className={`h-4 w-4 ${iconColor}`} />
          </div>
        </div>
        <p className={`text-3xl font-bold ${highlight ? "text-red-600" : ""}`}>{value}</p>
        {sub && <p className="text-xs text-muted-foreground mt-1">{sub}</p>}
      </CardContent>
    </Card>
  );
}

// Per-site split of the tanks under overhaul; the rows sum to the "Under Overhaul" card.
// Both locations always render, including at zero, so the pair reads as a fixed summary
// rather than a list that shrinks when a site empties out.
function LocationCard({ title, locations, icon: Icon, iconBg, iconColor }: { title: string; locations: Array<{ label: string; value: number }>; icon: React.ElementType; iconBg: string; iconColor: string }) {
  return (
    <Card>
      <CardContent className="p-5">
        <div className="flex items-center justify-between mb-3">
          <span className="text-sm font-medium text-muted-foreground">{title}</span>
          <div className={`rounded-lg p-2 ${iconBg}`}>
            <Icon className={`h-4 w-4 ${iconColor}`} />
          </div>
        </div>
        <div className="space-y-1.5">
          {locations.map((location) => (
            <div key={location.label} className="flex items-baseline justify-between gap-2">
              <span className="text-xs text-muted-foreground truncate">{location.label}</span>
              <span className="text-xl font-bold tabular-nums leading-none">{location.value}</span>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}

function ProgressBar({ value }: { value: number }) {
  const color = value >= 100 ? "bg-green-500" : value >= 60 ? "bg-blue-500" : value >= 30 ? "bg-amber-500" : "bg-red-400";
  return (
    <div className="flex items-center gap-2">
      <div className="h-1.5 w-32 rounded-full bg-muted overflow-hidden">
        <div className={`h-full rounded-full transition-all ${color}`} style={{ width: `${Math.min(value, 100)}%` }} />
      </div>
      <span className="text-xs tabular-nums text-muted-foreground w-9 text-right">{value}%</span>
    </div>
  );
}

export default function DashboardPage() {
  const navigate = useNavigate();
  const { data: summary, isLoading: summaryLoading } = useDashboardSummary();
  const { data: tanks, isLoading: tanksLoading } = useTankProgress();
  const { data: findingsData, isLoading: findingsLoading } = useDashboardFindings();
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

  if (summaryLoading || tanksLoading || findingsLoading) return <LoadingState />;

  const processCompletionRate = summary ? Math.round((summary.processes.completed / Math.max(summary.processes.total, 1)) * 100) : 0;

  return (
    <div className="space-y-6">
      <PageHeader title="Dashboard" description="Tank overhaul progress overview — SSIE Internal Monitoring" />

      {/* Summary Cards */}
      {summary && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {/* Headline number is the tanks currently under overhaul — the fleet-wide total is not the metric being monitored. */}
          <SummaryCard title="Under Overhaul  " value={summary.tanks.underOverhaul} sub={`${summary.tanks.underOverhaul} in progress · ${summary.tanks.completed} completed`} icon={Container} iconBg="bg-blue-100" iconColor="text-blue-600" />
          <LocationCard
            title="Tanks by Location"
            locations={[
              { label: TANK_LOCATION_LABEL.SUNGAI_GERONG, value: summary.tanks.byLocation.sungaiGerong },
              { label: TANK_LOCATION_LABEL.PLADJU, value: summary.tanks.byLocation.pladju },
              // Only shown when a tank under overhaul has no location, so the rows still add up.
              ...(summary.tanks.byLocation.unassigned > 0 ? [{ label: "No location", value: summary.tanks.byLocation.unassigned }] : []),
            ]}
            icon={MapPin}
            iconBg="bg-amber-100"
            iconColor="text-amber-600"
          />
          <SummaryCard title="Process Completion" value={summary.processes.completed} sub={`${processCompletionRate}% of ${summary.processes.total} total processes`} icon={CheckCircle} iconBg="bg-green-100" iconColor="text-green-600" />
          <SummaryCard title="Open Findings" value={summary.findings.open} sub={`${summary.findings.critical} critical`} icon={AlertTriangle} iconBg="bg-red-100" iconColor="text-red-600" highlight={summary.findings.critical > 0} />
        </div>
      )}

      {/* Main Content Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Tank Progress Table — spans 2 cols */}
        {tanks && tanks.length > 0 && (
          <div className="lg:col-span-2">
            <Card>
              <CardHeader className="pb-3 space-y-3">
                <div className="flex items-center justify-between">
                  <CardTitle className="text-sm font-semibold flex items-center gap-2">
                    <TrendingUp className="h-4 w-4 text-muted-foreground" />
                    Tank Progress
                  </CardTitle>
                  <span className="text-xs text-muted-foreground">
                    {filteredTanks.length}
                    {statusFilter !== "ALL" && ` / ${tanks.length}`} tanks
                  </span>
                </div>
                {/* Status filter — narrows both the table and its count */}
                <div className="flex flex-wrap gap-1.5">
                  <button
                    onClick={() => setStatusFilter("ALL")}
                    className={`rounded-full px-2.5 py-1 text-xs font-medium transition-colors ${statusFilter === "ALL" ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground hover:bg-muted/70"}`}
                  >
                    All <span className="tabular-nums opacity-70">{tanks.length}</span>
                  </button>
                  {statusFilters.map(({ status, count }) => (
                    <button
                      key={status}
                      onClick={() => setStatusFilter(status)}
                      className={`rounded-full px-2.5 py-1 text-xs font-medium transition-colors ${statusFilter === status ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground hover:bg-muted/70"}`}
                    >
                      {PROCESS_STATUS_LABEL[status as ProcessStatus] ?? status.replace(/_/g, " ")} <span className="tabular-nums opacity-70">{count}</span>
                    </button>
                  ))}
                </div>
              </CardHeader>
              <CardContent className="p-0">
                <table className="w-full text-sm">
                  <thead className="border-y bg-muted/30">
                    <tr>
                      <th className="px-4 py-2.5 text-left text-xs font-medium text-muted-foreground">Tank</th>
                      <th className="px-4 py-2.5 text-left text-xs font-medium text-muted-foreground">Status</th>
                      {/* Holds the running process, or the final one once the workflow is done. */}
                      <th className="px-4 py-2.5 text-left text-xs font-medium text-muted-foreground hidden md:table-cell">Process</th>
                      <th className="px-4 py-2.5 text-left text-xs font-medium text-muted-foreground w-44">Progress</th>
                      <th className="px-4 py-2.5 text-right text-xs font-medium text-muted-foreground">Findings</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {filteredTanks.length === 0 && (
                      <tr>
                        <td colSpan={5} className="px-4 py-8 text-center text-xs text-muted-foreground">
                          No tanks match this status.
                        </td>
                      </tr>
                    )}
                    {filteredTanks.map((row) => {
                      // Resolved server-side: the running process, or the final one (highest
                      // sequenceOrder) once every process is completed.
                      const displayProcess = row.displayProcess;
                                      return (
                        <tr key={row.id} className="hover:bg-muted/20 transition-colors cursor-pointer" onClick={() => navigate(ROUTES.TANK_DETAIL.replace(":tankId", row.id))}>
                          <td className="px-4 py-3">
                            <div>
                              <span className="font-mono font-semibold text-xs">{row.tankNo}</span>
                              {row.contractorName && <p className="text-muted-foreground text-xs leading-none mt-0.5 hidden sm:block">{row.contractorName}</p>}
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <ProcessStatusBadge status={tankWorkflowStatus(row)} />
                          </td>
                          <td className="px-4 py-3 hidden md:table-cell">
                            {displayProcess ? (
                              <div className="flex items-center gap-1.5">
                                {row.allProcessesCompleted ? <CheckCircle className="h-3 w-3 text-green-500 shrink-0" /> : <Activity className="h-3 w-3 text-blue-500 shrink-0" />}
                                <span className="text-xs text-muted-foreground line-clamp-1">{displayProcess.name}</span>
                              </div>
                            ) : (
                              <span className="text-xs text-muted-foreground">—</span>
                            )}
                          </td>
                          <td className="px-4 py-3">
                            <ProgressBar value={row.progress} />
                          </td>
                          <td className="px-4 py-3 text-right">
                            {row._count.findings > 0 ? (
                              <span className="inline-flex items-center gap-1 text-xs font-medium text-red-600">
                                <AlertTriangle className="h-3 w-3" />
                                {row._count.findings}
                              </span>
                            ) : (
                              <span className="text-xs text-muted-foreground">—</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </CardContent>
            </Card>
          </div>
        )}

        {/* Right column — 1 col */}
        <div className="space-y-4">
          {/* Today's Daily Activity — top 3 */}
          <Card>
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between">
                <CardTitle className="text-sm font-semibold flex items-center gap-2">
                  <ClipboardList className="h-4 w-4 text-muted-foreground" />
                  Today's Activity
                </CardTitle>
                <button onClick={() => navigate(ROUTES.DAILY_REPORTS)} className="text-xs text-primary hover:underline flex items-center gap-0.5">
                  View all
                  <ChevronRight className="h-3 w-3" />
                </button>
              </div>
            </CardHeader>
            <CardContent className="p-0">
              {!dailyActivities || dailyActivities.items.length === 0 ? (
                <p className="px-4 pb-4 text-xs text-muted-foreground">No daily activity recorded today.</p>
              ) : (
                <div className="divide-y">
                  {dailyActivities.items.map((a) => {
                    const type = ACTIVITY_TYPE_CONFIG[a.activityType] ?? { label: a.activityType, color: "bg-muted text-muted-foreground" };
                    return (
                      <button key={a.id} onClick={() => navigate(ROUTES.DAILY_REPORT_DETAIL.replace(":id", a.id))} className="w-full text-left px-4 py-3 hover:bg-muted/20 transition-colors">
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-sm font-medium line-clamp-1 min-w-0">{a.title}</p>
                          <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium ${type.color}`}>{type.label}</span>
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
                          {a.tank && <span className="font-mono">{a.tank.tankNo}</span>}
                          {a.tankProcess && <span className="line-clamp-1">· {a.tankProcess.name}</span>}
                          {a.inspector && (
                            <span className="inline-flex items-center gap-0.5">
                              <User className="h-3 w-3" />
                              {a.inspector.name}
                            </span>
                          )}
                          {a.attachmentCount > 0 && (
                            <span className="inline-flex items-center gap-0.5">
                              <Paperclip className="h-3 w-3" />
                              {a.attachmentCount}
                            </span>
                          )}
                          <span className="ml-auto whitespace-nowrap">{formatDistanceToNow(new Date(a.createdAt), { addSuffix: true })}</span>
                        </div>
                      </button>
                    );
                  })}
                  {dailyActivities.total > dailyActivities.items.length && <p className="px-4 py-2 text-[11px] text-muted-foreground">+{dailyActivities.total - dailyActivities.items.length} more today</p>}
                </div>
              )}
            </CardContent>
          </Card>

          {findingsData && (
            <>
              {/* By Severity */}
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="text-sm font-semibold flex items-center gap-2">
                    <Flame className="h-4 w-4 text-muted-foreground" />
                    Findings by Severity
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  {findingsData.bySeverity.length === 0 ? (
                    <p className="text-xs text-muted-foreground">No findings recorded.</p>
                  ) : (
                    findingsData.bySeverity.map((item) => {
                      const cfg = SEVERITY_CONFIG[item.severity] ?? {
                        label: item.severity,
                        color: "text-muted-foreground",
                        dot: "bg-muted-foreground",
                      };
                      const total = findingsData.bySeverity.reduce((s, i) => s + i.count, 0);
                      const pct = Math.round((item.count / Math.max(total, 1)) * 100);
                      return (
                        <div key={item.severity} className="space-y-1">
                          <div className="flex items-center justify-between text-xs">
                            <div className="flex items-center gap-1.5">
                              <span className={`h-2 w-2 rounded-full ${cfg.dot}`} />
                              <span className={`font-medium ${cfg.color}`}>{cfg.label}</span>
                            </div>
                            <span className="tabular-nums text-muted-foreground">
                              {item.count}
                              <span className="ml-1 opacity-60">({pct}%)</span>
                            </span>
                          </div>
                          <div className="h-1.5 rounded-full bg-muted overflow-hidden">
                            <div className={`h-full rounded-full ${cfg.dot}`} style={{ width: `${pct}%` }} />
                          </div>
                        </div>
                      );
                    })
                  )}
                </CardContent>
              </Card>
            </>
          )}
        </div>
      </div>

      {/* In-Process Inspection Requests */}
      {inspectionRequests && inspectionRequests.items.length > 0 && (
        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <CardTitle className="text-sm font-semibold flex items-center gap-2">
                <ClipboardCheck className="h-4 w-4 text-muted-foreground" />
                Inspection Requests — In Process
                <span className="rounded-full bg-blue-100 px-2 py-0.5 text-xs font-medium text-blue-700">{inspectionRequests.total}</span>
              </CardTitle>
              <button onClick={() => navigate(ROUTES.INSPECTION_REQUESTS)} className="text-xs text-primary hover:underline flex items-center gap-0.5">
                View all
                <ChevronRight className="h-3 w-3" />
              </button>
            </div>
          </CardHeader>
          <CardContent className="p-0">
            <table className="w-full text-sm">
              <thead className="border-y bg-muted/30">
                <tr>
                  <th className="px-4 py-2.5 text-left text-xs font-medium text-muted-foreground">Request No</th>
                  <th className="px-4 py-2.5 text-left text-xs font-medium text-muted-foreground">Test Type</th>
                  <th className="px-4 py-2.5 text-left text-xs font-medium text-muted-foreground hidden md:table-cell">Tank</th>
                  <th className="px-4 py-2.5 text-left text-xs font-medium text-muted-foreground hidden md:table-cell">Object &amp; Location</th>
                  <th className="px-4 py-2.5 text-right text-xs font-medium text-muted-foreground">Requested</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {inspectionRequests.items.map((req) => (
                  <tr key={req.id} className="hover:bg-muted/20 transition-colors cursor-pointer" onClick={() => navigate(ROUTES.INSPECTION_REQUEST_DETAIL.replace(":id", req.id))}>
                    <td className="px-4 py-3">
                      <span className="font-mono font-semibold text-xs">{req.requestNo}</span>
                    </td>
                    <td className="px-4 py-3">
                      <span className="inline-flex items-center rounded-full bg-blue-100 px-2 py-0.5 text-xs font-medium text-blue-700">{req.testType.replace(/_/g, " ")}</span>
                    </td>
                    <td className="px-4 py-3 hidden md:table-cell">{req.tank ? <span className="font-mono text-xs">{req.tank.tankNo}</span> : <span className="text-xs text-muted-foreground">—</span>}</td>
                    <td className="px-4 py-3 hidden md:table-cell">
                      {req.items.length > 0 ? (
                        <div className="space-y-0.5">
                          {req.items.map((item) => (
                            <p key={item.id} className="text-xs text-muted-foreground line-clamp-1">
                              {formatRequestObject(item)}
                            </p>
                          ))}
                        </div>
                      ) : (
                        <span className="text-xs text-muted-foreground">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <span className="text-xs text-muted-foreground whitespace-nowrap">{formatDistanceToNow(new Date(req.createdAt), { addSuffix: true })}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardContent>
        </Card>
      )}

      {/* Recent Findings */}
      {findingsData && findingsData.recent.length > 0 && (
        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <CardTitle className="text-sm font-semibold flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 text-muted-foreground" />
                Recent Findings
              </CardTitle>
              <button onClick={() => navigate(ROUTES.FINDINGS)} className="text-xs text-primary hover:underline flex items-center gap-0.5">
                View all
                <ChevronRight className="h-3 w-3" />
              </button>
            </div>
          </CardHeader>
          <CardContent className="p-0">
            <div className="divide-y">
              {findingsData.recent.map((f, idx) => {
                const sev = SEVERITY_CONFIG[f.severity] ?? {
                  label: f.severity,
                  color: "text-muted-foreground",
                  dot: "bg-muted",
                };
                const fsc = FINDING_STATUS_CONFIG[f.status] ?? {
                  label: f.status.replace(/_/g, " "),
                  color: "bg-muted text-muted-foreground",
                };
                return (
                  <div key={f.id}>
                    <div className="flex items-start gap-3 px-4 py-3 hover:bg-muted/20 transition-colors">
                      <span className={`mt-1.5 h-2 w-2 rounded-full shrink-0 ${sev.dot}`} />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-sm font-medium line-clamp-1">{f.title}</p>
                            <p className="text-xs text-muted-foreground mt-0.5">
                              <span className="font-mono">{f.tank.tankNo}</span>
                              {" · "}
                              {f.tankProcess.name}
                              {" · "}
                              {f.findingNo}
                            </p>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${fsc.color}`}>{fsc.label}</span>
                            <span className={`text-xs font-medium ${sev.color}`}>{sev.label}</span>
                          </div>
                        </div>
                      </div>
                      <span className="text-xs text-muted-foreground whitespace-nowrap shrink-0 mt-0.5">{formatDistanceToNow(new Date(f.createdAt), { addSuffix: true })}</span>
                    </div>
                    {idx < findingsData.recent.length - 1 && null}
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
