// src/features/daily-reports/components/DailyReportFormDialog.tsx
import { useEffect, useRef, useState } from "react";
import { useForm, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import type { Resolver } from "react-hook-form";
import { format } from "date-fns";
import { ImagePlus, Loader2, X } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import DateField from "@/components/fields/DateField";
import { ImageDropzone } from "@/components/fields/ImageDropzone";
import RichTextEditor from "@/components/fields/RichTextEditor";
import { DAILY_REPORT_MAX_PHOTOS } from "@/constants/daily-report.constant";
import { htmlToPlainText } from "@/utils/richText";
import { useCreateDailyReport, useUpdateDailyReport } from "../daily-reports.query";
import type { DailyReportSummary } from "../daily-reports.api";

const schema = z.object({
  reportDate: z.string().min(1, "Report date is required"),
  // Rich text (HTML). An empty editor still yields "<p></p>", so check the text it contains.
  description: z
    .string()
    .max(20000, "Description is too long")
    .refine((html) => htmlToPlainText(html).length > 0, "Description is required"),
  remarks: z.string().max(20000, "Remarks are too long"),
});

type FormValues = z.infer<typeof schema>;

interface LocalPhoto {
  file: File;
  previewUrl: string;
}

interface DailyReportFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tankId: string;
  /** Given: edit this report. Omitted: add a new one. Mount a fresh instance per report (key it). */
  report?: DailyReportSummary;
}

const todayIso = () => format(new Date(), "yyyy-MM-dd");

function initialValues(report?: DailyReportSummary): FormValues {
  if (!report) return { reportDate: todayIso(), description: "", remarks: "" };
  return { reportDate: format(new Date(report.reportDate), "yyyy-MM-dd"), description: report.description, remarks: report.remarks ?? "" };
}

function PhotoTile({ src, alt, onRemove }: { src: string; alt: string; onRemove: () => void }) {
  return (
    <div className="group relative aspect-square overflow-hidden rounded-md border bg-muted">
      <img src={src} alt={alt} className="h-full w-full object-cover" loading="lazy" />
      {/* Always visible on touch screens, where there is no hover. */}
      <button
        type="button"
        onClick={onRemove}
        aria-label={`Remove ${alt}`}
        className="absolute right-1 top-1 flex size-5 items-center justify-center rounded-full bg-black/70 text-white transition-opacity hover:bg-destructive focus-visible:opacity-100 sm:opacity-0 sm:group-hover:opacity-100"
      >
        <X className="size-3" />
      </button>
    </div>
  );
}

// The small progress form, used to add a report and to edit one: date, description and photos, plus
// remarks when editing. A new report's date starts as today but can be changed (e.g. to log
// yesterday's work); the tank is the page's tank, so it is not asked.
export default function DailyReportFormDialog({ open, onOpenChange, tankId, report }: DailyReportFormDialogProps) {
  const isEdit = Boolean(report);
  const createMutation = useCreateDailyReport();
  const updateMutation = useUpdateDailyReport();
  const isPending = createMutation.isPending || updateMutation.isPending;

  // What the form opened with: an edit sends only what the user actually changed, so it never writes
  // back an older value over one saved elsewhere (e.g. an inline cell) while the dialog was open.
  const [initial] = useState(() => initialValues(report));
  const [photos, setPhotos] = useState<LocalPhoto[]>([]);
  const [removedIds, setRemovedIds] = useState<string[]>([]);
  const [showPhotos, setShowPhotos] = useState((report?.attachments.length ?? 0) > 0);
  const photosRef = useRef<LocalPhoto[]>([]);

  const existing = (report?.attachments ?? []).filter((a) => !removedIds.includes(a.id));
  const photoCount = existing.length + photos.length;

  const form = useForm<FormValues>({
    resolver: zodResolver(schema) as Resolver<FormValues>,
    defaultValues: initial,
  });

  // Opening the add form starts from today again, even if it was left open past midnight.
  useEffect(() => {
    if (open && !isEdit) form.setValue("reportDate", todayIso());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    photosRef.current = photos;
  }, [photos]);

  // Object URLs outlive the component unless released.
  useEffect(() => {
    return () => photosRef.current.forEach((p) => URL.revokeObjectURL(p.previewUrl));
  }, []);

  function reset() {
    photos.forEach((p) => URL.revokeObjectURL(p.previewUrl));
    setPhotos([]);
    setRemovedIds([]);
    setShowPhotos(false);
    form.reset({ reportDate: todayIso(), description: "", remarks: "" });
  }

  function close() {
    if (!isEdit) reset();
    onOpenChange(false);
  }

  function handleOpenChange(next: boolean) {
    if (isPending) return;
    if (!next) close();
    else onOpenChange(true);
  }

  function handleDrop(files: File[]) {
    const room = DAILY_REPORT_MAX_PHOTOS - photoCount;
    const added = files.slice(0, room).map((file) => ({ file, previewUrl: URL.createObjectURL(file) }));
    if (added.length) setPhotos((prev) => [...prev, ...added]);
  }

  function removePhoto(index: number) {
    setPhotos((prev) => {
      const removed = prev[index];
      if (removed) URL.revokeObjectURL(removed.previewUrl);
      return prev.filter((_, i) => i !== index);
    });
  }

  function onSubmit(values: FormValues) {
    const files = photos.map((p) => p.file);
    const remarks = htmlToPlainText(values.remarks).length > 0 ? values.remarks : null;

    if (report) {
      updateMutation.mutate(
        {
          id: report.id,
          data: {
            ...(values.reportDate !== initial.reportDate && { reportDate: values.reportDate }),
            ...(values.description !== initial.description && { description: values.description }),
            ...(values.remarks !== initial.remarks && { remarks }),
            newFiles: files,
            removedAttachmentIds: removedIds,
          },
        },
        { onSuccess: close },
      );
      return;
    }

    createMutation.mutate({ tankId, reportDate: values.reportDate, description: values.description, files, newFileCaptions: photos.map(() => "") }, { onSuccess: close });
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent fit>
        {/* Header and buttons stay put; only the fields scroll, so Save is always in reach. */}
        <form onSubmit={form.handleSubmit(onSubmit)} className="flex h-full max-h-dvh flex-col gap-4 p-4 sm:h-auto sm:max-h-[85vh]">
          <DialogHeader>
            <DialogTitle className="text-lg font-semibold">{isEdit ? "Edit Daily Report" : "Add Daily Report"}</DialogTitle>
            <DialogDescription>{isEdit ? "Update this progress entry." : "Log what was done on this tank."}</DialogDescription>
          </DialogHeader>

          <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto">
            <DateField control={form.control} name="reportDate" label="Report Date" />

            <div className="space-y-1.5">
              <Label className="text-sm font-medium">
                Description <span className="text-destructive">*</span>
              </Label>
              <Controller
                control={form.control}
                name="description"
                render={({ field }) => (
                  <RichTextEditor
                    autoFocus
                    initialContent={initial.description}
                    placeholder="What was done on this tank..."
                    onChange={field.onChange}
                    contentClassName="min-h-24 max-h-48 overflow-y-auto"
                  />
                )}
              />
              {form.formState.errors.description && <p className="text-xs text-destructive">{form.formState.errors.description.message}</p>}
            </div>

            {isEdit && (
              <div className="space-y-1.5">
                <Label className="text-sm font-medium">Remarks</Label>
                <Controller
                  control={form.control}
                  name="remarks"
                  render={({ field }) => (
                    <RichTextEditor initialContent={initial.remarks} placeholder="Add remarks..." onChange={field.onChange} contentClassName="min-h-20 max-h-40 overflow-y-auto" />
                  )}
                />
                {form.formState.errors.remarks && <p className="text-xs text-destructive">{form.formState.errors.remarks.message}</p>}
              </div>
            )}

            {!showPhotos ? (
              <Button type="button" variant="outline" size="sm" className="self-start" onClick={() => setShowPhotos(true)}>
                <ImagePlus className="h-3.5 w-3.5" /> Add Photo
              </Button>
            ) : (
              <div className="space-y-3">
                <p className="text-xs text-muted-foreground">
                  {photoCount} of {DAILY_REPORT_MAX_PHOTOS} photos
                </p>
                {photoCount > 0 && (
                  // Scrolls on its own so a long set of photos does not push the dropzone far away.
                  <div className="grid max-h-64 grid-cols-4 gap-2 overflow-y-auto">
                    {existing.map((a, idx) => (
                      <PhotoTile key={a.id} src={a.attachmentUrl} alt={a.caption || `Photo ${idx + 1}`} onRemove={() => setRemovedIds((prev) => [...prev, a.id])} />
                    ))}
                    {photos.map((p, idx) => (
                      <PhotoTile key={p.previewUrl} src={p.previewUrl} alt={p.file.name} onRemove={() => removePhoto(idx)} />
                    ))}
                  </div>
                )}
                {photoCount < DAILY_REPORT_MAX_PHOTOS && <ImageDropzone compact onDrop={handleDrop} maxFiles={DAILY_REPORT_MAX_PHOTOS} currentCount={photoCount} />}
                {removedIds.length > 0 && <p className="text-xs text-muted-foreground">{removedIds.length} photo(s) will be removed when you save.</p>}
              </div>
            )}
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" className="h-11 w-full text-base sm:flex-1" onClick={() => handleOpenChange(false)} disabled={isPending}>
              Cancel
            </Button>
            <Button type="submit" className="h-11 w-full text-base sm:flex-1" disabled={isPending}>
              {isPending && <Loader2 className="h-4.5 w-4.5 animate-spin" />}
              Save
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
