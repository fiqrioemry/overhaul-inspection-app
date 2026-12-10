// src/pages/TankEditPage.tsx
import { Link, useNavigate, useParams } from "react-router-dom";
import { ChevronLeft } from "lucide-react";
import StatusBadge from "@/components/common/StatusBadge";
import LoadingState from "@/components/common/LoadingState";
import ErrorState from "@/components/common/ErrorState";
import TankForm from "@/features/tanks/components/TankForm";
import { useTank, useUpdateTank } from "@/features/tanks/tanks.query";
import { ROUTES } from "@/constants/route.constant";
import type { UpdateTankFormValues } from "@/schemas/tanks.schema";

export default function TankEditPage() {
  const { tankId } = useParams<{ tankId: string }>();
  const navigate = useNavigate();
  const { data: tank, isLoading, isError, refetch } = useTank(tankId!);
  const updateMutation = useUpdateTank();

  function handleSubmit(values: UpdateTankFormValues) {
    const payload = {
      ...values,
      diameterMm: values.diameterMm ? Number(values.diameterMm) : undefined,
      heightMm: values.heightMm ? Number(values.heightMm) : undefined,
      capacityM3: values.capacityM3 ? Number(values.capacityM3) : undefined,
      // null (not undefined) so that emptying the field clears the stored year.
      startYear: values.startYear ? Number(values.startYear) : null,
      endYear: values.endYear ? Number(values.endYear) : null,
      // Renumber courses to close gaps from removals; drop empty optional text fields.
      shellCourses: values.shellCourses?.map((sc, index) => ({
        courseNo: index + 1,
        thicknessMm: Number(sc.thicknessMm),
        plateDimension: sc.plateDimension?.trim() || undefined,
        remarks: sc.remarks?.trim() || undefined,
      })),
    };
    updateMutation.mutate({ id: tankId!, data: payload }, { onSuccess: () => navigate(ROUTES.TANK_DETAIL.replace(":tankId", tankId!)) });
  }

  if (isLoading) return <LoadingState />;
  if (isError || !tank) return <ErrorState message="Failed to load tank." onRetry={() => refetch()} />;

  const detailPath = ROUTES.TANK_DETAIL.replace(":tankId", tankId!);

  return (
    <div className="mx-auto w-full max-w-4xl space-y-2">
      <header className="space-y-3">
        <Link to={detailPath} className="inline-flex items-center gap-0.5 rounded text-sm text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring">
          <ChevronLeft className="h-4 w-4" /> {tank.tankNo}
        </Link>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <h1 className="text-2xl font-semibold tracking-tight">
            Edit <span className="font-mono">{tank.tankNo}</span>
          </h1>
          <StatusBadge status={tank.category} />
        </div>
        <p className="text-sm text-muted-foreground">Update tank asset information</p>
      </header>
      <TankForm mode="edit" tank={tank} onSubmit={handleSubmit} onCancel={() => navigate(detailPath)} isPending={updateMutation.isPending} />
    </div>
  );
}
