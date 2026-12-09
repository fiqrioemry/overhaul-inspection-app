// src/features/tanks/components/TankProcessList.tsx
import { useState } from "react";
import { Plus, Trash2, Workflow } from "lucide-react";
import { Button } from "@/components/ui/button";
import LoadingState from "@/components/common/LoadingState";
import ErrorState from "@/components/common/ErrorState";
import EmptyState from "@/components/common/EmptyState";
import SectionHeader from "@/components/common/SectionHeader";
import PermissionGate from "@/components/common/PermissionGate";
import ConfirmDialog from "@/components/common/ConfirmDialog";
import AddProcessDialog from "@/features/tank-processes/components/AddProcessDialog";
import ProcessStatusSelect from "@/features/tank-processes/components/ProcessStatusSelect";
import { useTankProcesses, useDeleteTankProcess } from "@/features/tank-processes/tank-processes.query";
import { useGenerateTankProcesses } from "@/features/tanks/tanks.query";
import type { TankProcessSummary } from "@/features/tank-processes/tank-processes.api";
import { PERMISSIONS } from "@/constants/permission.constant";

interface TankProcessListProps {
  tankId: string;
}

export default function TankProcessList({ tankId }: TankProcessListProps) {
  const { data: processes, isLoading, isError, refetch } = useTankProcesses(tankId);
  const deleteMutation = useDeleteTankProcess();
  const generateMutation = useGenerateTankProcesses();
  const [addOpen, setAddOpen] = useState(false);
  const [removeTarget, setRemoveTarget] = useState<TankProcessSummary | null>(null);

  return (
    <section className="space-y-3 border-t pt-6">
      <SectionHeader
        title="Processes"
        action={
          <PermissionGate permission={PERMISSIONS.PROCESS_UPDATE}>
            <Button variant="outline" size="sm" onClick={() => setAddOpen(true)}>
              <Plus className="h-3.5 w-3.5" /> Add Process
            </Button>
          </PermissionGate>
        }
      />

      {isLoading ? (
        <LoadingState />
      ) : isError ? (
        <ErrorState message="Failed to load processes." onRetry={() => refetch()} />
      ) : !processes?.length ? (
        <EmptyState
          compact
          title="No processes yet"
          description="This tank has no workflow. Generate the default process list, or add processes one by one."
          icon={Workflow}
          action={
            <PermissionGate permission={PERMISSIONS.PROCESS_UPDATE}>
              <Button size="sm" onClick={() => generateMutation.mutate({ id: tankId })} disabled={generateMutation.isPending}>
                {generateMutation.isPending ? "Generating..." : "Generate Default Processes"}
              </Button>
            </PermissionGate>
          }
        />
      ) : (
        <div className="overflow-x-auto border-y">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs uppercase tracking-wide text-muted-foreground">
                <th className="w-14 px-2 py-2 font-medium">Seq</th>
                <th className="px-2 py-2 font-medium">Process</th>
                <th className="px-2 py-2 font-medium">Status</th>
                <th className="w-12 px-2 py-2" />
              </tr>
            </thead>
            <tbody className="divide-y">
              {processes.map((proc) => (
                  <tr key={proc.id} className="hover:bg-muted/30">
                    <td className="px-2 py-2 text-muted-foreground tabular-nums">{proc.sequenceOrder}</td>
                    <td className="px-2 py-2 font-medium">
                      {proc.name}
                      {proc.processTemplate.isOptional && <span className="ml-1 text-xs text-muted-foreground">(optional)</span>}
                    </td>
                    <td className="px-2 py-1.5">
                      {/* Spreadsheet-style cell: pick a status and it saves by itself shortly after. */}
                      <ProcessStatusSelect tankId={tankId} processId={proc.id} status={proc.status} />
                    </td>
                    <td className="px-2 py-2">
                      <div className="flex items-center justify-end gap-2">
                        {proc.status === "NOT_STARTED" && (
                          <PermissionGate permission={PERMISSIONS.PROCESS_DELETE}>
                            <Button variant="ghost" size="icon-sm" onClick={() => setRemoveTarget(proc)} title="Remove process">
                              <Trash2 className="h-3.5 w-3.5 text-destructive" />
                            </Button>
                          </PermissionGate>
                        )}
                      </div>
                    </td>
                  </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <AddProcessDialog open={addOpen} onOpenChange={setAddOpen} tankId={tankId} />

      <ConfirmDialog
        open={Boolean(removeTarget)}
        onOpenChange={(open) => !open && setRemoveTarget(null)}
        title="Remove Process"
        description={`Remove "${removeTarget?.name ?? ""}" from this tank's process list? This cannot be undone.`}
        confirmLabel="Remove"
        variant="destructive"
        loading={deleteMutation.isPending}
        onConfirm={() => {
          if (!removeTarget) return;
          deleteMutation.mutate(removeTarget.id, { onSuccess: () => setRemoveTarget(null) });
        }}
      />
    </section>
  );
}
