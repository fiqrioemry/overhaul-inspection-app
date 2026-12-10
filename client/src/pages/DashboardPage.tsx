// src/pages/DashboardPage.tsx
import PageHeader from "@/components/common/PageHeader";
import LoadingState from "@/components/common/LoadingState";
import ErrorState from "@/components/common/ErrorState";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useDashboardSummary, useTankProgress, useDashboardDailyActivities, useDashboardInspectionRequests } from "@/features/dashboard/dashboard.query";
import OverviewSection from "@/features/dashboard/components/OverviewSection";
import TankProgressSection from "@/features/dashboard/components/TankProgressSection";
import LocationProgressSection from "@/features/dashboard/components/LocationProgressSection";
import ActivityTimeline from "@/features/dashboard/components/ActivityTimeline";
import InProcessRequestsSection from "@/features/dashboard/components/InProcessRequestsSection";

// Reading order: how far the whole overhaul is (overview), which tanks are ahead or behind,
// how the sites compare, what happened today, and which inspections are running.
export default function DashboardPage() {
  const summaryQuery = useDashboardSummary();
  const tanksQuery = useTankProgress();
  const { data: dailyActivities } = useDashboardDailyActivities();
  const { data: inspectionRequests } = useDashboardInspectionRequests();

  const header = <PageHeader title="Dashboard" description="Tank overhaul progress overview — SSIE Internal Monitoring" />;

  if (summaryQuery.isLoading || tanksQuery.isLoading) return <LoadingState />;
  if (summaryQuery.isError || tanksQuery.isError || !summaryQuery.data) {
    return (
      <div className="mx-auto w-full max-w-7xl space-y-6">
        {header}
        <ErrorState
          message="Failed to load the dashboard."
          onRetry={() => {
            void summaryQuery.refetch();
            void tanksQuery.refetch();
          }}
        />
      </div>
    );
  }

  const summary = summaryQuery.data;

  return (
    <TooltipProvider delayDuration={150}>
      <div className="mx-auto w-full max-w-7xl space-y-10 font-ui">
        {header}

        <OverviewSection summary={summary} />

        <div className="grid grid-cols-1 gap-10 lg:grid-cols-3">
          <TankProgressSection className="lg:col-span-2" tanks={tanksQuery.data ?? []} totalUnderOverhaul={summary.tanks.underOverhaul} />
          {/* Below lg the column dissolves into the grid so today's activity can lead the tank list. */}
          <div className="contents lg:block lg:space-y-10">
            <LocationProgressSection locations={summary.locations} />
            <ActivityTimeline className="order-first lg:order-none" activities={dailyActivities} />
          </div>
        </div>

        <InProcessRequestsSection requests={inspectionRequests} />
      </div>
    </TooltipProvider>
  );
}
