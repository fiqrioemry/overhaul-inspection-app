// src/features/acceptance-criteria/components/AcceptanceReferenceCard.tsx
import { FileText, Pencil, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import PermissionGate from "@/components/common/PermissionGate";
import { PERMISSIONS } from "@/constants/permission.constant";
import ReferencePhotoGallery from "@/features/acceptance-criteria/components/ReferencePhotoGallery";
import type { AcceptanceReference } from "@/features/acceptance-criteria/acceptance-criteria.api";

interface AcceptanceReferenceCardProps {
  criteriaId: string;
  reference: AcceptanceReference;
  onEdit: (reference: AcceptanceReference) => void;
  onDelete: (reference: AcceptanceReference) => void;
}

export default function AcceptanceReferenceCard({ criteriaId, reference, onEdit, onDelete }: AcceptanceReferenceCardProps) {
  const doc = reference.referenceDocument;

  return (
    <div className="flex flex-col gap-3 rounded-lg border bg-background p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-medium">{reference.name}</p>
          <p className="text-muted-foreground text-xs">{reference.referenceNo}</p>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <PermissionGate permission={PERMISSIONS.ACCEPTANCE_CRITERIA_UPDATE}>
            <Button variant="ghost" size="icon-sm" aria-label="Edit reference" onClick={() => onEdit(reference)}>
              <Pencil />
            </Button>
            <Button variant="ghost" size="icon-sm" aria-label="Delete reference" onClick={() => onDelete(reference)}>
              <Trash2 className="text-destructive" />
            </Button>
          </PermissionGate>
        </div>
      </div>

      <div className="flex flex-col gap-1.5 text-sm">
        {reference.condition && (
          <div>
            <Badge variant="secondary" className="text-xs">
              {reference.condition}
            </Badge>
          </div>
        )}
        <p className="whitespace-pre-line">{reference.requirement}</p>
        {reference.remarks && <p className="text-muted-foreground whitespace-pre-line">{reference.remarks}</p>}
        {doc && (
          <a href={doc.url ?? undefined} target="_blank" rel="noreferrer" className="inline-flex w-fit items-center gap-1.5 text-primary hover:underline">
            <FileText className="size-4" />
            {doc.name}
          </a>
        )}
      </div>

      <ReferencePhotoGallery criteriaId={criteriaId} referenceId={reference.id} photos={reference.photos} />
    </div>
  );
}
