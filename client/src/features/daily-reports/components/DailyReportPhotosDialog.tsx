// src/features/daily-reports/components/DailyReportPhotosDialog.tsx
import { format } from "date-fns";
import { ImageIcon } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { htmlToPlainText } from "@/utils/richText";
import type { DailyReportSummary } from "../daily-reports.api";

interface DailyReportPhotosDialogProps {
  report: DailyReportSummary | null;
  onOpenChange: (open: boolean) => void;
}

// Read-only view of a report's attachment photos. Clicking a photo opens it full size in a new tab.
export default function DailyReportPhotosDialog({ report, onOpenChange }: DailyReportPhotosDialogProps) {
  const attachments = report?.attachments ?? [];

  return (
    <Dialog open={Boolean(report)} onOpenChange={onOpenChange}>
      {/* fit: as tall as the photos need (capped at 90vh) instead of a viewport-high box with a blank band under the grid. */}
      <DialogContent fit className="sm:w-[min(95vw,44rem)] xl:w-[min(95vw,44rem)]">
        <div className="flex h-full max-h-dvh flex-col gap-4 p-4 sm:h-auto sm:max-h-[90vh]">
          <DialogHeader>
            <DialogTitle className="text-lg font-semibold">Report Photos</DialogTitle>
            <DialogDescription>
              {report ? `${format(new Date(report.reportDate), "dd MMM yyyy")} — ${htmlToPlainText(report.description)}` : ""}
            </DialogDescription>
          </DialogHeader>

          {attachments.length === 0 ? (
            <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed py-10 text-sm text-muted-foreground">
              <ImageIcon className="h-6 w-6" />
              No photos attached to this report.
            </div>
          ) : (
            <div className="grid min-h-0 grid-cols-2 gap-3 overflow-y-auto sm:grid-cols-3">
              {attachments.map((att, idx) => (
                <a key={att.id} href={att.attachmentUrl} target="_blank" rel="noreferrer" className="space-y-1">
                  <div className="aspect-square overflow-hidden rounded-md border bg-muted">
                    <img src={att.attachmentUrl} alt={att.caption ?? `Photo ${idx + 1}`} className="h-full w-full object-cover" loading="lazy" />
                  </div>
                  {att.caption && <p className="line-clamp-2 text-xs text-muted-foreground">{att.caption}</p>}
                </a>
              ))}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
