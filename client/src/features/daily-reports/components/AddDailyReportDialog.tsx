// src/features/daily-reports/components/AddDailyReportDialog.tsx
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
import { htmlToPlainText } from "@/utils/richText";
import { useCreateDailyReport } from "../daily-reports.query";

const MAX_ATTACHMENTS = 20;

const schema = z.object({
  reportDate: z.string().min(1, "Report date is required"),
  // Rich text (HTML). An empty editor still yields "<p></p>", so check the text it contains.
  description: z
    .string()
    .max(20000, "Description is too long")
    .refine((html) => htmlToPlainText(html).length > 0, "Description is required"),
});

type FormValues = z.infer<typeof schema>;

interface LocalPhoto {
  file: File;
  previewUrl: string;
}

interface AddDailyReportDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tankId: string;
}

// A deliberately small form: a rich-text description and the report date. The date starts as today but
// can be changed (e.g. to log yesterday's work); the tank is the page's tank, so it is not asked.
// Photos are optional and only appear after "Add Photo".
const todayIso = () => format(new Date(), "yyyy-MM-dd");

export default function AddDailyReportDialog({ open, onOpenChange, tankId }: AddDailyReportDialogProps) {
  const createMutation = useCreateDailyReport();
  const [photos, setPhotos] = useState<LocalPhoto[]>([]);
  const [showPhotos, setShowPhotos] = useState(false);
  const photosRef = useRef<LocalPhoto[]>([]);

  const form = useForm<FormValues>({
    resolver: zodResolver(schema) as Resolver<FormValues>,
    defaultValues: { reportDate: todayIso(), description: "" },
  });

  // Opening starts from today again, even if the dialog was left open past midnight.
  useEffect(() => {
    if (open) form.setValue("reportDate", todayIso());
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
    setShowPhotos(false);
    form.reset({ reportDate: todayIso(), description: "" });
  }

  function handleOpenChange(next: boolean) {
    if (createMutation.isPending) return;
    if (!next) reset();
    onOpenChange(next);
  }

  function handleDrop(files: File[]) {
    const room = MAX_ATTACHMENTS - photos.length;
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
    createMutation.mutate(
      {
        tankId,
        reportDate: values.reportDate,
        description: values.description,
        files: photos.map((p) => p.file),
        newFileCaptions: photos.map(() => ""),
      },
      {
        onSuccess: () => {
          reset();
          onOpenChange(false);
        },
      },
    );
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent fit>
        <form onSubmit={form.handleSubmit(onSubmit)} className="flex max-h-[85vh] flex-col gap-4 overflow-y-auto p-4">
          <DialogHeader>
            <DialogTitle className="text-lg font-semibold">Add Daily Report</DialogTitle>
            <DialogDescription>Log what was done on this tank.</DialogDescription>
          </DialogHeader>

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
                  placeholder="What was done on this tank..."
                  onChange={field.onChange}
                  contentClassName="min-h-24 max-h-48 overflow-y-auto"
                />
              )}
            />
            {form.formState.errors.description && <p className="text-xs text-destructive">{form.formState.errors.description.message}</p>}
          </div>

          {!showPhotos ? (
            <Button type="button" variant="outline" size="sm" className="self-start" onClick={() => setShowPhotos(true)}>
              <ImagePlus className="h-3.5 w-3.5" /> Add Photo
            </Button>
          ) : (
            <div className="space-y-3">
              {photos.length < MAX_ATTACHMENTS && <ImageDropzone onDrop={handleDrop} maxFiles={MAX_ATTACHMENTS} currentCount={photos.length} />}
              {photos.length > 0 && (
                <div className="grid grid-cols-4 gap-2">
                  {photos.map((p, idx) => (
                    <div key={p.previewUrl} className="group relative aspect-square overflow-hidden rounded-md border bg-muted">
                      <img src={p.previewUrl} alt={p.file.name} className="h-full w-full object-cover" />
                      <button
                        type="button"
                        onClick={() => removePhoto(idx)}
                        aria-label={`Remove ${p.file.name}`}
                        className="absolute right-1 top-1 flex size-5 items-center justify-center rounded-full bg-black/70 text-white opacity-0 transition-opacity hover:bg-destructive group-hover:opacity-100 focus-visible:opacity-100"
                      >
                        <X className="size-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          <DialogFooter>
            <Button type="button" variant="outline" className="h-11 w-full text-base sm:flex-1" onClick={() => handleOpenChange(false)} disabled={createMutation.isPending}>
              Cancel
            </Button>
            <Button type="submit" className="h-11 w-full text-base sm:flex-1" disabled={createMutation.isPending}>
              {createMutation.isPending && <Loader2 className="h-4.5 w-4.5 animate-spin" />}
              Save
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
