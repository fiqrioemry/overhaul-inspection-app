// src/pages/TankDetailPage.tsx
import { useState } from "react";
import { Link, useParams, useNavigate } from "react-router-dom";
import { ChevronLeft, ChevronDown, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import LoadingState from "@/components/common/LoadingState";
import ErrorState from "@/components/common/ErrorState";
import StatusBadge from "@/components/common/StatusBadge";
import PermissionGate from "@/components/common/PermissionGate";
import TankProcessList from "@/features/tanks/components/TankProcessList";
import TankDocumentPanel from "@/features/tanks/components/TankDocumentPanel";
import LastProgressSection from "@/features/daily-reports/components/LastProgressSection";
import { useTank } from "@/features/tanks/tanks.query";
import { useTankProcesses } from "@/features/tank-processes/tank-processes.query";
import type { ShellCourse } from "@/features/tanks/tanks.api";
import { PERMISSIONS } from "@/constants/permission.constant";
import { ROUTES } from "@/constants/route.constant";
import { TANK_DOCUMENT_CATEGORIES } from "@/constants/tank.constant";
import { TANK_LOCATION_LABEL, TANK_SERVICE_LABEL } from "@/schemas/tanks.schema";

// Label above value, so a long value never fights a fixed-width label column.
function Fact({ label, value }: { label: string; value: React.ReactNode }) {
  const empty = value === null || value === undefined || value === "";
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className={empty ? "mt-0.5 text-sm text-muted-foreground" : "mt-0.5 truncate text-sm font-medium"}>{empty ? "—" : value}</dd>
    </div>
  );
}

function ShellCoursesTable({ shellCourses }: { shellCourses: ShellCourse[] }) {
  return (
    <div className="overflow-x-auto border-y">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-xs uppercase tracking-wide text-muted-foreground">
            <th className="px-2 py-2 font-medium">Course No.</th>
            <th className="px-2 py-2 font-medium">Thickness (mm)</th>
            <th className="px-2 py-2 font-medium">Plate Dimension</th>
            <th className="px-2 py-2 font-medium">Remarks</th>
          </tr>
        </thead>
        <tbody className="divide-y">
          {shellCourses.map((sc) => (
            <tr key={sc.id} className="hover:bg-muted/30">
              <td className="px-2 py-2">{sc.courseNo}</td>
              <td className="px-2 py-2">{sc.thicknessMm}</td>
              <td className="px-2 py-2 text-muted-foreground">{sc.plateDimension ?? "—"}</td>
              <td className="px-2 py-2 text-muted-foreground">{sc.remarks ?? "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// How far the workflow has come, read from the same (cached) query the process list uses.
function WorkflowProgress({ tankId }: { tankId: string }) {
  const { data: processes } = useTankProcesses(tankId);
  if (!processes?.length) return null;
  const completed = processes.filter((p) => p.status === "COMPLETED").length;
  const percent = Math.round((completed / processes.length) * 100);
  return (
    <div className="mt-2 flex items-center gap-3 text-sm text-muted-foreground">
      <div className="h-1.5 w-40 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100} aria-label="Completed processes">
        <div className="h-full rounded-full bg-primary" style={{ width: `${percent}%` }} />
      </div>
      <span className="tabular-nums">
        {completed} of {processes.length} processes completed
      </span>
    </div>
  );
}

export default function TankDetailPage() {
  const { tankId } = useParams<{ tankId: string }>();
  const navigate = useNavigate();
  const { data: tank, isLoading, isError, refetch } = useTank(tankId!);
  const [shellCoursesOpen, setShellCoursesOpen] = useState(false);

  if (isLoading) return <LoadingState />;
  if (isError || !tank) return <ErrorState message="Failed to load tank." onRetry={() => refetch()} />;

  const editPath = ROUTES.TANK_EDIT.replace(":tankId", tankId!);

  return (
    <div className="mx-auto w-full max-w-6xl space-y-8">
      {/* Identity: the tank first, its category and workflow progress right under it */}
      <header className="space-y-3">
        <Link to={ROUTES.TANKS} className="inline-flex items-center gap-0.5 rounded text-sm text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring">
          <ChevronLeft className="h-4 w-4" /> Tanks
        </Link>
        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <h1 className="font-mono text-2xl font-semibold tracking-tight">{tank.tankNo}</h1>
              <StatusBadge status={tank.category} />
            </div>
            <WorkflowProgress tankId={tankId!} />
          </div>
          <PermissionGate permission={PERMISSIONS.TANK_UPDATE}>
            <Button variant="outline" size="sm" onClick={() => navigate(editPath)}>
              <Pencil /> Edit Tank
            </Button>
          </PermissionGate>
        </div>
      </header>

      {/* Overview: who and where first, then the physical dimensions on a quiet surface */}
      <section aria-label="Overview" className="space-y-4">
        <dl className="grid grid-cols-2 gap-x-8 gap-y-4 md:grid-cols-4">
          <Fact label="Location" value={tank.location ? TANK_LOCATION_LABEL[tank.location] : null} />
          <Fact label="Service / Product" value={tank.service ? TANK_SERVICE_LABEL[tank.service] : null} />
          <Fact label="QC Inspector" value={tank.qcInspector} />
          <Fact label="Contractor" value={tank.contractorName} />
          <Fact label="Start Year" value={tank.startYear} />
          <Fact label="End Year" value={tank.endYear} />
        </dl>

        <dl className="grid grid-cols-2 gap-x-8 gap-y-4 rounded-md bg-muted/60 px-4 py-3 md:grid-cols-4">
          <Fact label="Capacity (m³)" value={tank.capacityM3?.toLocaleString()} />
          <Fact label="Diameter (mm)" value={tank.diameterMm?.toLocaleString()} />
          <Fact label="Height (mm)" value={tank.heightMm?.toLocaleString()} />
          <Fact label="Shell Courses" value={tank.shellCourseCount} />
        </dl>

        {tank.shellCourses.length > 0 && (
          <div className="space-y-2">
            <button
              type="button"
              onClick={() => setShellCoursesOpen((v) => !v)}
              aria-expanded={shellCoursesOpen}
              className="inline-flex items-center gap-1 rounded text-sm font-medium text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
            >
              <ChevronDown className={`h-4 w-4 transition-transform ${shellCoursesOpen ? "" : "-rotate-90"}`} />
              Shell course details ({tank.shellCourses.length})
            </button>
            {shellCoursesOpen && <ShellCoursesTable shellCourses={tank.shellCourses} />}
          </div>
        )}

        {/* Shop Drawing / Welding And RT Map / NDT Results, overhaul tanks only. Files uploaded while creating the tank (OTHER) are not listed. */}
        {tank.category === "OVERHAUL" &&
          TANK_DOCUMENT_CATEGORIES.map(({ category, label }) => (
            <TankDocumentPanel key={category} tankId={tankId!} category={category} label={label} documents={tank.attachments.filter((a) => a.category === category)} />
          ))}
      </section>

      {/* Last Progress — the tank's latest daily reports, editable in place */}
      <PermissionGate permission={PERMISSIONS.DAILY_REPORT_READ}>
        <LastProgressSection tankId={tankId!} />
      </PermissionGate>

      {/* Process workflow */}
      <TankProcessList tankId={tankId!} />
    </div>
  );
}
