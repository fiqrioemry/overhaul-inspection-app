// src/pages/TankListPage.tsx
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Container, Plus, Search, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import PageHeader from "@/components/common/PageHeader";
import LoadingState from "@/components/common/LoadingState";
import ErrorState from "@/components/common/ErrorState";
import EmptyState from "@/components/common/EmptyState";
import StatusBadge from "@/components/common/StatusBadge";
import ConfirmDialog from "@/components/common/ConfirmDialog";
import Pagination from "@/components/common/Pagination";
import PermissionGate from "@/components/common/PermissionGate";
import FilterPills, { type FilterPill } from "@/components/common/FilterPills";
import { useTanks, useDeleteTank } from "@/features/tanks/tanks.query";
import type { TankCategory, TankSummary } from "@/features/tanks/tanks.api";
import { PERMISSIONS } from "@/constants/permission.constant";
import { ROUTES } from "@/constants/route.constant";
import { useDebounce } from "@/hooks/useDebounce";
import { TANK_LOCATION_LABEL, TANK_SERVICE_LABEL, TANK_CATEGORY_OPTIONS } from "@/schemas/tanks.schema";

const ALL_CATEGORY = "ALL";

type CategoryFilter = TankCategory | typeof ALL_CATEGORY;

export default function TankListPage() {
  const navigate = useNavigate();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState<CategoryFilter>(ALL_CATEGORY);
  const [deleteTarget, setDeleteTarget] = useState<TankSummary | undefined>();

  const debouncedSearch = useDebounce(search, 400);
  const { data, isLoading, isError, refetch } = useTanks({
    page,
    limit: 15,
    search: debouncedSearch,
    category: category === ALL_CATEGORY ? undefined : category,
  });
  // Per-category counts for the pills, for the current search (page size 1: only meta.total is used).
  const overhaulCount = useTanks({ page: 1, limit: 1, search: debouncedSearch, category: "OVERHAUL" }).data?.meta.total;
  const nonOverhaulCount = useTanks({ page: 1, limit: 1, search: debouncedSearch, category: "NON_OVERHAUL" }).data?.meta.total;
  const countByCategory: Record<TankCategory, number | undefined> = { OVERHAUL: overhaulCount, NON_OVERHAUL: nonOverhaulCount };
  const categoryPills: FilterPill<CategoryFilter>[] = [
    { value: ALL_CATEGORY, label: "All", count: overhaulCount !== undefined && nonOverhaulCount !== undefined ? overhaulCount + nonOverhaulCount : undefined },
    ...TANK_CATEGORY_OPTIONS.map((opt) => ({ value: opt.value as TankCategory, label: opt.label, count: countByCategory[opt.value] })),
  ];
  const deleteMutation = useDeleteTank();

  function handleDelete() {
    if (!deleteTarget) return;
    deleteMutation.mutate(deleteTarget.id, { onSuccess: () => setDeleteTarget(undefined) });
  }

  const showCategoryColumn = category === ALL_CATEGORY;
  const hasSearch = Boolean(debouncedSearch);

  return (
    <div className="mx-auto w-full max-w-6xl space-y-6">
      <PageHeader
        title="Tanks"
        description="Registered tank assets"
        action={
          <PermissionGate permission={PERMISSIONS.TANK_CREATE}>
            <Button onClick={() => navigate(ROUTES.TANK_CREATE)}>
              <Plus /> Create Tank
            </Button>
          </PermissionGate>
        }
      />

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative w-full max-w-xs">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input
            type="search"
            aria-label="Search tank number"
            placeholder="Search tank no..."
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            className="pl-8"
          />
        </div>
        <FilterPills
          pills={categoryPills}
          value={category}
          onChange={(v) => {
            setCategory(v);
            setPage(1);
          }}
          ariaLabel="Tank category"
        />
      </div>

      <div>
        <div className="min-h-48 overflow-hidden rounded-lg border">
          {isLoading && <LoadingState />}
          {isError && <ErrorState message="Failed to load tanks." onRetry={() => refetch()} />}

          {!isLoading && !isError && (
            <>
              {!data?.items?.length ? (
                <EmptyState
                  compact
                  icon={hasSearch ? Search : Container}
                  title={hasSearch ? "No tanks match your search" : "No tanks found"}
                  description={hasSearch ? "Check the tank number or clear the search." : "Create a tank to start the inspection workflow."}
                />
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="text-left text-xs uppercase tracking-wide text-muted-foreground">
                        <th className="px-4 py-3 font-medium">Tank No.</th>
                        <th className="hidden px-4 py-3 font-medium md:table-cell">Location</th>
                        <th className="hidden px-4 py-3 font-medium md:table-cell">Service</th>
                        {showCategoryColumn && <th className="px-4 py-3 font-medium">Category</th>}
                        <th className="w-14 px-4 py-3" />
                      </tr>
                    </thead>
                    <tbody className="divide-y border-t">
                      {data.items.map((tank) => {
                        const detailPath = ROUTES.TANK_DETAIL.replace(":tankId", tank.id);
                        const location = tank.location ? TANK_LOCATION_LABEL[tank.location] : null;
                        const service = tank.service ? TANK_SERVICE_LABEL[tank.service] : null;
                        return (
                          <tr key={tank.id} className="group cursor-pointer hover:bg-muted/40" onClick={() => navigate(detailPath)}>
                            <td className="px-4 py-3.5">
                              {/* A real link: keyboard, middle-click and screen readers all work; the row click is a shortcut. */}
                              <Link to={detailPath} onClick={(e) => e.stopPropagation()} className="rounded font-mono font-semibold hover:underline focus-visible:outline-2 focus-visible:outline-ring">
                                {tank.tankNo}
                              </Link>
                              {/* Narrow screens drop the Location / Service columns; keep them here. */}
                              {(location || service) && <p className="mt-0.5 text-xs text-muted-foreground md:hidden">{[location, service].filter(Boolean).join(" · ")}</p>}
                            </td>
                            <td className="hidden px-4 py-3.5 text-muted-foreground md:table-cell">{location ?? "—"}</td>
                            <td className="hidden px-4 py-3.5 text-muted-foreground md:table-cell">{service ?? "—"}</td>
                            {showCategoryColumn && (
                              <td className="px-4 py-3.5">
                                <StatusBadge status={tank.category} />
                              </td>
                            )}
                            <td className="px-4 py-2 text-right" onClick={(e) => e.stopPropagation()}>
                              {/* Revealed on row hover / keyboard focus on wide screens; always there on touch. */}
                              <PermissionGate permission={PERMISSIONS.TANK_UPDATE}>
                                <Button
                                  variant="ghost"
                                  size="icon-sm"
                                  title="Delete tank"
                                  aria-label={`Delete tank ${tank.tankNo}`}
                                  className="md:opacity-0 md:group-hover:opacity-100 focus-visible:opacity-100"
                                  onClick={() => setDeleteTarget(tank)}
                                >
                                  <Trash2 className="text-destructive" />
                                </Button>
                              </PermissionGate>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {!isLoading && !isError && data?.meta && data.meta.totalPages > 1 && <Pagination meta={data.meta} onPageChange={setPage} />}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(undefined);
        }}
        title="Delete Tank"
        description={`Delete tank "${deleteTarget?.tankNo}"? All associated processes and data will be removed. This action cannot be undone.`}
        confirmLabel="Delete"
        variant="destructive"
        loading={deleteMutation.isPending}
        onConfirm={handleDelete}
      />
    </div>
  );
}
