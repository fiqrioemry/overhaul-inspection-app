// src/features/tanks/components/TankDocumentPanel.tsx
import { useCallback, useState } from "react";
import { useDropzone, type FileRejection } from "react-dropzone";
import { toast } from "sonner";
import { ChevronDown, Loader2, Upload, UploadCloud, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/stores/auth.store";
import { PERMISSIONS } from "@/constants/permission.constant";
import { TANK_DOCUMENT_ACCEPT, TANK_DOCUMENT_MAX_FILES_PER_UPLOAD, TANK_DOCUMENT_MAX_SIZE } from "@/constants/tank.constant";
import { useUploadTankDocuments } from "../tanks.query";
import TankDocumentRow from "./TankDocumentRow";
import type { TankAttachment, TankDocumentCategory } from "../tanks.api";

interface TankDocumentPanelProps {
  tankId: string;
  category: Exclude<TankDocumentCategory, "OTHER">;
  label: string;
  documents: TankAttachment[];
}

const MAX_SIZE_LABEL = `${TANK_DOCUMENT_MAX_SIZE / (1024 * 1024)} MB`;

// A collapsible list of one document kind (Shop Drawing, Welding And RT Map, NDT Results), shaped like the
// "Shell course details" toggle. The count stays visible while collapsed.
export default function TankDocumentPanel({ tankId, category, label, documents }: TankDocumentPanelProps) {
  const [open, setOpen] = useState(false);
  // The dropzone is hidden until the Upload button is pressed, so a long file list is not
  // pushed down by an empty drop area on every panel.
  const [uploading, setUploading] = useState(false);
  const canEdit = useAuthStore((s) => s.can(PERMISSIONS.TANK_UPDATE));
  const upload = useUploadTankDocuments(tankId);

  const handleDrop = useCallback((files: File[]) => upload.mutate({ category, files }, { onSuccess: () => setUploading(false) }), [upload, category]);
  const handleRejected = useCallback((rejections: FileRejection[]) => {
    for (const { file, errors } of rejections) {
      for (const err of errors) {
        if (err.code === "file-too-large") toast.error(`${file.name}: larger than ${MAX_SIZE_LABEL}.`);
        else if (err.code === "file-invalid-type") toast.error(`${file.name}: unsupported format (PDF, Word, Excel or image).`);
        else if (err.code === "too-many-files") toast.warning(`Upload at most ${TANK_DOCUMENT_MAX_FILES_PER_UPLOAD} files at a time.`);
        else toast.error(`${file.name}: ${err.message}`);
      }
    }
  }, []);

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop: handleDrop,
    onDropRejected: handleRejected,
    accept: TANK_DOCUMENT_ACCEPT,
    maxSize: TANK_DOCUMENT_MAX_SIZE,
    maxFiles: TANK_DOCUMENT_MAX_FILES_PER_UPLOAD,
    disabled: upload.isPending,
  });

  const panelId = `tank-documents-${category}`;

  return (
    <div className="space-y-2">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls={panelId}
        className="inline-flex items-center gap-1 rounded text-sm font-medium text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
      >
        <ChevronDown className={cn("h-4 w-4 transition-transform", !open && "-rotate-90")} />
        {label} ({documents.length})
      </button>

      {open && (
        <div id={panelId} className="space-y-3 rounded-md border p-3">
          {canEdit && (
            <div className="space-y-2">
              {uploading ? (
                <>
                  <div
                    {...getRootProps()}
                    className={cn(
                      "flex cursor-pointer select-none flex-col items-center justify-center gap-1 rounded-md border-2 border-dashed px-4 py-4 text-center text-sm transition-colors",
                      isDragActive ? "border-primary bg-primary/5" : "border-border hover:border-muted-foreground/50",
                      upload.isPending && "cursor-wait opacity-60",
                    )}
                  >
                    <input {...getInputProps()} aria-label={`Upload ${label} files`} />
                    {upload.isPending ? <Loader2 className="size-5 animate-spin text-muted-foreground" /> : <UploadCloud className="size-5 text-muted-foreground" />}
                    <span className="font-medium">{upload.isPending ? "Uploading..." : isDragActive ? "Drop the files here" : "Drop files here or click to browse"}</span>
                    <span className="text-xs text-muted-foreground">PDF, Word, Excel or image · up to {MAX_SIZE_LABEL} each</span>
                  </div>
                  <Button type="button" variant="ghost" size="sm" onClick={() => setUploading(false)} disabled={upload.isPending}>
                    <X /> Cancel
                  </Button>
                </>
              ) : (
                <Button type="button" variant="outline" size="sm" onClick={() => setUploading(true)}>
                  <Upload /> Upload files
                </Button>
              )}
            </div>
          )}

          {documents.length === 0 ? (
            <p className="text-sm text-muted-foreground">No files in {label} yet.</p>
          ) : (
            <ul className="divide-y">
              {documents.map((doc) => (
                <TankDocumentRow key={doc.id} tankId={tankId} document={doc} canEdit={canEdit} />
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
