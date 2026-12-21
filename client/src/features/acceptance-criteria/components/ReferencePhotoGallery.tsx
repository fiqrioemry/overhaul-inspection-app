// src/features/acceptance-criteria/components/ReferencePhotoGallery.tsx
import { useState } from "react";
import { Trash2 } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { ImageDropzone } from "@/components/fields/ImageDropzone";
import PermissionGate from "@/components/common/PermissionGate";
import ConfirmDialog from "@/components/common/ConfirmDialog";
import { PERMISSIONS } from "@/constants/permission.constant";
import { useDeleteAcceptancePhoto, useUpdateAcceptancePhoto, useUploadAcceptancePhotos } from "@/features/acceptance-criteria/acceptance-criteria.query";
import type { AcceptancePhoto } from "@/features/acceptance-criteria/acceptance-criteria.api";

const MAX_PHOTOS = 10;
const MAX_PHOTO_SIZE = 10 * 1024 * 1024;

interface ReferencePhotoGalleryProps {
  criteriaId: string;
  referenceId: string;
  photos: AcceptancePhoto[];
}

function PhotoCaption({ photo, onSave }: { photo: AcceptancePhoto; onSave: (caption: string | null) => void }) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(photo.caption ?? "");

  function commit() {
    setEditing(false);
    const next = value.trim();
    if (next !== (photo.caption ?? "")) onSave(next || null);
  }

  return (
    <>
      <PermissionGate permission={PERMISSIONS.ACCEPTANCE_CRITERIA_UPDATE} fallback={<p className="text-xs text-muted-foreground truncate">{photo.caption}</p>}>
        {editing ? (
          <Input
            autoFocus
            value={value}
            maxLength={300}
            className="h-7 text-xs"
            onChange={(e) => setValue(e.target.value)}
            onBlur={commit}
            onKeyDown={(e) => {
              if (e.key === "Enter") commit();
              if (e.key === "Escape") {
                setValue(photo.caption ?? "");
                setEditing(false);
              }
            }}
          />
        ) : (
          <button type="button" className="w-full truncate text-left text-xs text-muted-foreground hover:text-foreground" onClick={() => setEditing(true)}>
            {photo.caption || "Add caption"}
          </button>
        )}
      </PermissionGate>
    </>
  );
}

export default function ReferencePhotoGallery({ criteriaId, referenceId, photos }: ReferencePhotoGalleryProps) {
  const [deleteTarget, setDeleteTarget] = useState<AcceptancePhoto | undefined>();
  const uploadMutation = useUploadAcceptancePhotos(criteriaId, referenceId);
  const updateMutation = useUpdateAcceptancePhoto(criteriaId, referenceId);
  const deleteMutation = useDeleteAcceptancePhoto(criteriaId, referenceId);

  return (
    <div className="flex flex-col gap-2">
      <p className="text-muted-foreground text-xs uppercase tracking-wide">Field photos ({photos.length})</p>

      {photos.length === 0 && <p className="text-sm text-muted-foreground">No photos yet.</p>}

      {photos.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
          {photos.map((photo) => (
            <div key={photo.id} className="flex flex-col gap-1">
              <div className="group relative aspect-square overflow-hidden rounded-lg ring-1 ring-border">
                <a href={photo.url} target="_blank" rel="noreferrer">
                  <img src={photo.url} alt={photo.caption ?? "Field photo"} loading="lazy" className="size-full object-cover" />
                </a>
                <PermissionGate permission={PERMISSIONS.ACCEPTANCE_CRITERIA_UPDATE}>
                  <Button
                    type="button"
                    variant="destructive"
                    size="icon-sm"
                    className="absolute top-1.5 right-1.5 opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
                    aria-label="Delete photo"
                    onClick={() => setDeleteTarget(photo)}
                  >
                    <Trash2 />
                  </Button>
                </PermissionGate>
              </div>
              <PhotoCaption photo={photo} onSave={(caption) => updateMutation.mutate({ photoId: photo.id, caption })} />
            </div>
          ))}
        </div>
      )}

      <PermissionGate permission={PERMISSIONS.ACCEPTANCE_CRITERIA_UPDATE}>
        <ImageDropzone compact maxFiles={MAX_PHOTOS} maxSize={MAX_PHOTO_SIZE} currentCount={photos.length} disabled={uploadMutation.isPending} onDrop={(files) => uploadMutation.mutate(files)} />
      </PermissionGate>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(undefined);
        }}
        title="Delete Photo"
        description="Delete this photo? This cannot be undone."
        confirmLabel="Delete"
        variant="destructive"
        loading={deleteMutation.isPending}
        onConfirm={() => deleteTarget && deleteMutation.mutate(deleteTarget.id, { onSuccess: () => setDeleteTarget(undefined) })}
      />
    </div>
  );
}
