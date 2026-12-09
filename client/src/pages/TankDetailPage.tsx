// src/pages/TankDetailPage.tsx
import { useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { ArrowLeft, Pencil, ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import PageHeader from "@/components/common/PageHeader";
import LoadingState from "@/components/common/LoadingState";
import ErrorState from "@/components/common/ErrorState";
import StatusBadge from "@/components/common/StatusBadge";
import PermissionGate from "@/components/common/PermissionGate";
import TankProcessList from "@/features/tanks/components/TankProcessList";
import LastProgressSection from "@/features/daily-reports/components/LastProgressSection";
import { useTank } from "@/features/tanks/tanks.query";
import type { ShellCourse } from "@/features/tanks/tanks.api";
import { PERMISSIONS } from "@/constants/permission.constant";
import { ROUTES } from "@/constants/route.constant";
import { TANK_LOCATION_LABEL, TANK_SERVICE_LABEL } from "@/schemas/tanks.schema";

function InfoRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex gap-2 text-sm">
      <span className="text-muted-foreground w-40 shrink-0">{label}</span>
      <span>{value ?? "—"}</span>
    </div>
  );
}

function ShellCoursesTable({ shellCourses }: { shellCourses: ShellCourse[] }) {
  if (shellCourses.length === 0) {
    return <p className="text-sm text-muted-foreground">No shell course data recorded.</p>;
  }
  return (
    <div className="rounded-lg border overflow-hidden">
      <table className="w-full text-sm">
        <thead className="border-b bg-muted/40">
          <tr>
            <th className="px-4 py-3 text-left font-medium">Course No.</th>
            <th className="px-4 py-3 text-left font-medium">Thickness (mm)</th>
            <th className="px-4 py-3 text-left font-medium">Plate Dimension</th>
            <th className="px-4 py-3 text-left font-medium">Remarks</th>
          </tr>
        </thead>
        <tbody className="divide-y">
          {shellCourses.map((sc) => (
            <tr key={sc.id} className="hover:bg-muted/20">
              <td className="px-4 py-3">{sc.courseNo}</td>
              <td className="px-4 py-3">{sc.thicknessMm}</td>
              <td className="px-4 py-3 text-muted-foreground">{sc.plateDimension ?? "—"}</td>
              <td className="px-4 py-3 text-muted-foreground">{sc.remarks ?? "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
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
    <div className="space-y-6">
      <PageHeader
        title={tank.tankNo}
        description="Tank overview and process workflow"
        action={
          <div className="flex items-center gap-2">
            <Button variant="outline" onClick={() => navigate(ROUTES.TANKS)}>
              <ArrowLeft /> Back
            </Button>
            <PermissionGate permission={PERMISSIONS.TANK_UPDATE}>
              <Button variant="outline" onClick={() => navigate(editPath)}>
                <Pencil /> Edit Tank
              </Button>
            </PermissionGate>
          </div>
        }
      />

      {/* Overview */}
      <section className="rounded-lg border p-4 space-y-3">
        <div className="flex items-center gap-2 mb-2">
          <StatusBadge status={tank.category} />
        </div>
        <div className="grid gap-x-8 gap-y-3 md:grid-cols-2">
          <InfoRow label="Tank No." value={tank.tankNo} />
          <InfoRow label="Location" value={tank.location ? TANK_LOCATION_LABEL[tank.location] : null} />
          <InfoRow label="Capacity (m³)" value={tank.capacityM3?.toLocaleString()} />
          <InfoRow label="Service / Product" value={tank.service ? TANK_SERVICE_LABEL[tank.service] : null} />
          <InfoRow label="QC Inspector" value={tank.qcInspector} />
          <InfoRow label="Contractor Name" value={tank.contractorName} />
          <InfoRow label="Diameter (mm)" value={tank.diameterMm?.toLocaleString()} />
          <InfoRow label="Height (mm)" value={tank.heightMm?.toLocaleString()} />
          <InfoRow label="Shell Courses" value={tank.shellCourseCount} />
        </div>

        {tank.shellCourses.length > 0 && (
          <div className="mt-2 rounded-lg border">
            <button
              type="button"
              onClick={() => setShellCoursesOpen((v) => !v)}
              aria-expanded={shellCoursesOpen}
              className="flex w-full items-center justify-between px-4 py-3 text-sm font-medium hover:bg-muted/20"
            >
              <span>Shell Courses ({tank.shellCourses.length})</span>
              <ChevronDown className={`h-4 w-4 transition-transform ${shellCoursesOpen ? "rotate-180" : ""}`} />
            </button>
            {shellCoursesOpen && (
              <div className="border-t p-4">
                <ShellCoursesTable shellCourses={tank.shellCourses} />
              </div>
            )}
          </div>
        )}
      </section>

      {/* Last Progress — the tank's latest daily reports, editable in place */}
      <PermissionGate permission={PERMISSIONS.DAILY_REPORT_READ}>
        <LastProgressSection tankId={tankId!} />
      </PermissionGate>

      {/* Process workflow */}
      <section>
        <TankProcessList tankId={tankId!} />
      </section>
    </div>
  );
}
