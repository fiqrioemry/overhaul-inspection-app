// src/features/acceptance-criteria/components/CriteriaDetailPanel.tsx
import { useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import ErrorState from "@/components/common/ErrorState";
import LoadingState from "@/components/common/LoadingState";
import ConfirmDialog from "@/components/common/ConfirmDialog";
import PermissionGate from "@/components/common/PermissionGate";
import { PERMISSIONS } from "@/constants/permission.constant";
import AcceptanceReferenceCard from "@/features/acceptance-criteria/components/AcceptanceReferenceCard";
import AcceptanceReferenceFormDialog from "@/features/acceptance-criteria/components/AcceptanceReferenceFormDialog";
import { useAcceptanceCriteriaById, useDeleteAcceptanceReference } from "@/features/acceptance-criteria/acceptance-criteria.query";
import type { AcceptanceReference } from "@/features/acceptance-criteria/acceptance-criteria.api";

interface CriteriaDetailPanelProps {
  criteriaId: string;
}

// The references (standards / drawings) of one criteria, each with its requirement and field photos.
export default function CriteriaDetailPanel({ criteriaId }: CriteriaDetailPanelProps) {
  const { data, isLoading, isError, refetch } = useAcceptanceCriteriaById(criteriaId);
  const deleteMutation = useDeleteAcceptanceReference(criteriaId);
  const [formOpen, setFormOpen] = useState(false);
  const [selected, setSelected] = useState<AcceptanceReference | undefined>();
  const [deleteTarget, setDeleteTarget] = useState<AcceptanceReference | undefined>();

  function openCreate() {
    setSelected(undefined);
    setFormOpen(true);
  }

  function openEdit(reference: AcceptanceReference) {
    setSelected(reference);
    setFormOpen(true);
  }

  if (isLoading) return <LoadingState />;
  if (isError || !data) return <ErrorState message="Failed to load references." onRetry={() => refetch()} />;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          References ({data.references.length}) — the standards or drawings that state this requirement.
        </p>
        <PermissionGate permission={PERMISSIONS.ACCEPTANCE_CRITERIA_UPDATE}>
          <Button size="sm" onClick={openCreate}>
            <Plus /> Add Reference
          </Button>
        </PermissionGate>
      </div>

      {data.references.length === 0 ? (
        <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">No references yet.</p>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {data.references.map((reference) => (
            <AcceptanceReferenceCard key={reference.id} criteriaId={criteriaId} reference={reference} onEdit={openEdit} onDelete={setDeleteTarget} />
          ))}
        </div>
      )}

      <AcceptanceReferenceFormDialog open={formOpen} onOpenChange={setFormOpen} criteriaId={criteriaId} reference={selected} />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(undefined);
        }}
        title="Delete Reference"
        description={`Delete "${deleteTarget?.name}" and its photos? This cannot be undone.`}
        confirmLabel="Delete"
        variant="destructive"
        loading={deleteMutation.isPending}
        onConfirm={() => deleteTarget && deleteMutation.mutate(deleteTarget.id, { onSuccess: () => setDeleteTarget(undefined) })}
      />
    </div>
  );
}
