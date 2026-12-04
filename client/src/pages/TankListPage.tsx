// src/pages/TankListPage.tsx
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Container, Plus, Eye, Trash2 } from "lucide-react";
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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useTanks, useDeleteTank } from "@/features/tanks/tanks.query";
import type { TankCategory, TankSummary } from "@/features/tanks/tanks.api";
import { PERMISSIONS } from "@/constants/permission.constant";
import { ROUTES } from "@/constants/route.constant";
import { useDebounce } from "@/hooks/useDebounce";
import { TANK_LOCATION_LABEL, TANK_SERVICE_LABEL, TANK_CATEGORY_OPTIONS } from "@/schemas/tanks.schema";

const ALL_CATEGORY = "ALL";

export default function TankListPage() {
  const navigate = useNavigate();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState<TankCategory | typeof ALL_CATEGORY>(ALL_CATEGORY);
  const [deleteTarget, setDeleteTarget] = useState<TankSummary | undefined>();

  const debouncedSearch = useDebounce(search, 400);
  const { data, isLoading, isError, refetch } = useTanks({
    page,
    limit: 15,
    search: debouncedSearch,
    category: category === ALL_CATEGORY ? undefined : category,
  });
  const deleteMutation = useDeleteTank();

  function handleDelete() {
    if (!deleteTarget) return;
    deleteMutation.mutate(deleteTarget.id, { onSuccess: () => setDeleteTarget(undefined) });
  }

  return (
    <div className="space-y-6">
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

      <div className="flex items-center gap-3">
        <Input
          placeholder="Search tank no..."
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
          className="max-w-xs"
        />
        <Select
          value={category}
          onValueChange={(v) => {
            setCategory(v as TankCategory | typeof ALL_CATEGORY);
            setPage(1);
          }}
        >
          <SelectTrigger className="w-52">
            <SelectValue placeholder="All categories" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL_CATEGORY}>All categories</SelectItem>
            {TANK_CATEGORY_OPTIONS.map((opt) => (
              <SelectItem key={opt.value} value={opt.value}>
                {opt.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {isLoading && <LoadingState />}
      {isError && <ErrorState message="Failed to load tanks." onRetry={() => refetch()} />}

      {!isLoading && !isError && (
        <>
          {!data?.items?.length ? (
            <EmptyState title="No tanks found" description="Create a tank to start the inspection workflow." icon={Container} />
          ) : (
            <div className="rounded-lg border overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="border-b bg-muted/40">
                  <tr>
                    <th className="px-4 py-3 text-left font-medium">Tank No.</th>
                    <th className="px-4 py-3 text-left font-medium">Location</th>
                    <th className="px-4 py-3 text-left font-medium">Service</th>
                    <th className="px-4 py-3 text-left font-medium">Category</th>
                    <th className="px-4 py-3 text-right font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {data.items.map((tank) => {
                    const detailPath = ROUTES.TANK_DETAIL.replace(":tankId", tank.id);
                    return (
                      <tr key={tank.id} className="hover:bg-muted/20 cursor-pointer" onClick={() => navigate(detailPath)}>
                        <td className="px-4 py-3 font-mono font-medium">{tank.tankNo}</td>
                        <td className="px-4 py-3 text-muted-foreground">{tank.location ? TANK_LOCATION_LABEL[tank.location] : "—"}</td>
                        <td className="px-4 py-3 text-muted-foreground">{tank.service ? TANK_SERVICE_LABEL[tank.service] : "—"}</td>
                        <td className="px-4 py-3">
                          <StatusBadge status={tank.category} />
                        </td>
                        <td className="px-4 py-3 text-right" onClick={(e) => e.stopPropagation()}>
                          <div className="flex items-center justify-end gap-2">
                            <Button variant="ghost" size="icon-sm" title="Detail tank" onClick={() => navigate(detailPath)}>
                              <Eye />
                            </Button>
                            <PermissionGate permission={PERMISSIONS.TANK_UPDATE}>
                              <Button variant="ghost" size="icon-sm" title="Delete tank" onClick={() => setDeleteTarget(tank)}>
                                <Trash2 className="text-destructive" />
                              </Button>
                            </PermissionGate>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {data?.meta && data.meta.totalPages > 1 && <Pagination meta={data.meta} onPageChange={setPage} />}
        </>
      )}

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
