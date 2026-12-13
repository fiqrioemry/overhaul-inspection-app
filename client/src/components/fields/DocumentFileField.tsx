// src/components/fields/DocumentFileField.tsx
import { useState } from "react";
import { useDropzone, type FileRejection } from "react-dropzone";
import { Controller } from "react-hook-form";
import type { Control, FieldValues, Path } from "react-hook-form";
import { UploadCloud, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel, FieldError, FieldDescription } from "@/components/ui/field";
import FileTypeIcon from "@/components/common/FileTypeIcon";
import { DOCUMENT_FILE_ACCEPT, DOCUMENT_FILE_MAX_SIZE, DOCUMENT_FILE_MAX_SIZE_LABEL } from "@/constants/document-file.constant";
import { cn } from "@/lib/utils";
import { formatFileSize } from "@/utils/formatChat";

type DocumentFileFieldProps<T extends FieldValues> = {
  control: Control<T>;
  name: Path<T>;
  label: string;
  description?: string;
  /** Called with the file just picked, e.g. to prefill a name from it. */
  onSelect?: (file: File) => void;
  /** Shown while no new file is picked, e.g. the file the document already has. */
  current?: { name: string; mimeType: string | null; size: number } | null;
};

function rejectionMessage(rejections: FileRejection[]): string {
  const code = rejections[0]?.errors[0]?.code;
  if (code === "file-too-large") return `File is larger than ${DOCUMENT_FILE_MAX_SIZE_LABEL}.`;
  if (code === "file-invalid-type") return "Unsupported format. Use PDF, Word, Excel or an image.";
  if (code === "too-many-files") return "Choose one file.";
  return rejections[0]?.errors[0]?.message ?? "This file cannot be used.";
}

// One document file (PDF, Word, Excel or image): a drop area that becomes the chosen file's card.
// The form value is the File itself.
export default function DocumentFileField<T extends FieldValues>({ control, name, label, description, onSelect, current }: DocumentFileFieldProps<T>) {
  return (
    <Controller
      control={control}
      name={name}
      render={({ field, fieldState }) => (
        <DocumentFileDropzone
          label={label}
          description={description}
          file={(field.value as File | undefined) ?? undefined}
          current={current}
          error={fieldState.error?.message}
          onChange={(file) => {
            field.onChange(file);
            if (file) onSelect?.(file);
          }}
        />
      )}
    />
  );
}

interface DropzoneProps {
  label: string;
  description?: string;
  file: File | undefined;
  current?: { name: string; mimeType: string | null; size: number } | null;
  error?: string;
  onChange: (file: File | undefined) => void;
}

function DocumentFileDropzone({ label, description, file, current, error, onChange }: DropzoneProps) {
  const [rejection, setRejection] = useState<string | null>(null);
  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    accept: DOCUMENT_FILE_ACCEPT,
    maxSize: DOCUMENT_FILE_MAX_SIZE,
    multiple: false,
    noClick: Boolean(file),
    noKeyboard: Boolean(file),
    onDropAccepted: (files) => {
      setRejection(null);
      onChange(files[0]);
    },
    onDropRejected: (rejections) => setRejection(rejectionMessage(rejections)),
  });
  const shown = file ? { name: file.name, mimeType: file.type, size: file.size } : null;

  return (
    <Field data-invalid={!!error || !!rejection}>
      <FieldLabel>{label}</FieldLabel>
      {description && <FieldDescription>{description}</FieldDescription>}

      {shown ? (
        <div className="flex items-center gap-3 rounded-md border px-3 py-2">
          <FileTypeIcon mimeType={shown.mimeType} />
          <span className="min-w-0 flex-1 truncate text-sm font-medium" title={shown.name}>
            {shown.name}
          </span>
          <span className="text-xs tabular-nums text-muted-foreground">{formatFileSize(shown.size)}</span>
          <Button type="button" size="icon-sm" variant="ghost" onClick={() => onChange(undefined)} aria-label="Remove chosen file">
            <X />
          </Button>
        </div>
      ) : (
        <div
          {...getRootProps()}
          className={cn(
            "flex cursor-pointer select-none flex-col items-center justify-center gap-1 rounded-md border-2 border-dashed px-4 py-5 text-center text-sm transition-colors focus-visible:outline-2 focus-visible:outline-ring",
            isDragActive ? "border-primary bg-primary/5" : "border-border hover:border-muted-foreground/50",
            (error || rejection) && "border-destructive/60",
          )}
        >
          <input {...getInputProps()} aria-label={label} />
          <UploadCloud className="size-5 text-muted-foreground" />
          <span className="font-medium">{isDragActive ? "Drop the file here" : "Drop a file here or click to browse"}</span>
          <span className="text-xs text-muted-foreground">PDF, Word, Excel or image · up to {DOCUMENT_FILE_MAX_SIZE_LABEL}</span>
        </div>
      )}

      {!shown && current && (
        <p className="flex items-center gap-2 text-xs text-muted-foreground">
          <FileTypeIcon mimeType={current.mimeType} />
          <span className="min-w-0 truncate">Current file: {current.name} — choose a new one to replace it</span>
          <span className="shrink-0 tabular-nums">· {formatFileSize(current.size)}</span>
        </p>
      )}

      {rejection && <p className="text-sm text-destructive">{rejection}</p>}
      <FieldError errors={[error ? { message: error } : undefined]} />
    </Field>
  );
}
