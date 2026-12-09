// src/features/daily-reports/components/LastProgressSection.tsx
import { useRef, useState } from "react";
import { format } from "date-fns";
import { Eye, ImagePlus, Loader2, Plus, ClipboardList } from "lucide-react";
import { Button } from "@/components/ui/button";
import LoadingState from "@/components/common/LoadingState";
import ErrorState from "@/components/common/ErrorState";
import EmptyState from "@/components/common/EmptyState";
import PermissionGate from "@/components/common/PermissionGate";
import InlineAutoSaveField from "@/components/fields/InlineAutoSaveField";
import InlineRichTextField from "@/components/fields/InlineRichTextField";
import { PERMISSIONS } from "@/constants/permission.constant";
import { useAuthStore } from "@/stores/auth.store";
import { htmlToPlainText, plainTextToHtml } from "@/utils/richText";
import { toast } from "sonner";
import { useDailyReports, useInlineUpdateDailyReport, useAddDailyReportPhotos } from "../daily-reports.query";
import type { DailyReportSummary } from "../daily-reports.api";
import AddDailyReportDialog from "./AddDailyReportDialog";
import DailyReportPhotosDialog from "./DailyReportPhotosDialog";

const LATEST_COUNT = 3;
const SHOW_ALL_LIMIT = 100;
const MAX_ATTACHMENTS = 20;
const MAX_FILE_SIZE = 8 * 1024 * 1024;
const ALLOWED_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

// updatedAt is set when a report is created, so "edited" means it moved noticeably past createdAt.
function wasEdited(report: DailyReportSummary): boolean {
  return new Date(report.updatedAt).getTime() - new Date(report.createdAt).getTime() > 2000;
}

interface ProgressRowProps {
  report: DailyReportSummary;
  canEdit: boolean;
  onViewPhotos: (report: DailyReportSummary) => void;
}

function ProgressRow({ report, canEdit, onViewPhotos }: ProgressRowProps) {
  const inlineUpdate = useInlineUpdateDailyReport();
  const addPhotos = useAddDailyReportPhotos();
  const fileInputRef = useRef<HTMLInputElement>(null);

  function handleFilesPicked(e: React.ChangeEvent<HTMLInputElement>) {
    const picked = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (picked.length === 0) return;

    const valid = picked.filter((file) => {
      if (!ALLOWED_TYPES.has(file.type)) {
        toast.error(`${file.name}: unsupported format. Use JPEG, PNG, or WebP.`);
        return false;
      }
      if (file.size > MAX_FILE_SIZE) {
        toast.error(`${file.name}: exceeds the 8 MB limit.`);
        return false;
      }
      return true;
    });
    const room = MAX_ATTACHMENTS - report.attachmentCount;
    if (valid.length > room) toast.warning(`Only ${Math.max(room, 0)} more photo(s) fit in this report (max ${MAX_ATTACHMENTS}).`);
    const files = valid.slice(0, Math.max(room, 0));
    if (files.length > 0) addPhotos.mutate({ id: report.id, files });
  }

  return (
    <tr className="align-top hover:bg-muted/20">
      <td className="whitespace-nowrap px-4 py-2.5 text-xs">
        <div className="font-medium">{format(new Date(report.reportDate), "dd MMM yyyy")}</div>
        {wasEdited(report) && <div className="text-muted-foreground">Updated {format(new Date(report.updatedAt), "dd MMM yyyy, HH:mm")}</div>}
      </td>
      <td className="min-w-72 px-2 py-1.5">
        <InlineRichTextField
          ariaLabel="Description"
          value={report.description}
          required
          readOnly={!canEdit}
          onSave={(description) => inlineUpdate.mutateAsync({ id: report.id, data: { description } })}
        />
      </td>
      <td className="min-w-64 px-2 py-1.5">
        <InlineAutoSaveField
          ariaLabel="Remarks"
          multiline
          placeholder="Add remarks..."
          value={htmlToPlainText(report.remarks)}
          readOnly={!canEdit}
          onSave={(text) => inlineUpdate.mutateAsync({ id: report.id, data: { remarks: plainTextToHtml(text) } })}
        />
      </td>
      <td className="px-4 py-2">
        <div className="flex items-center justify-end gap-1">
          <Button variant="ghost" size="icon-sm" onClick={() => onViewPhotos(report)} title={`View photos (${report.attachmentCount})`} aria-label={`View ${report.attachmentCount} photo(s)`}>
            <Eye className="h-3.5 w-3.5 text-muted-foreground" />
            {report.attachmentCount > 0 && <span className="text-[10px] tabular-nums text-muted-foreground">{report.attachmentCount}</span>}
          </Button>
          <PermissionGate permission={PERMISSIONS.DAILY_REPORT_UPDATE}>
            <input ref={fileInputRef} type="file" accept="image/jpeg,image/png,image/webp" multiple className="hidden" onChange={handleFilesPicked} />
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={() => fileInputRef.current?.click()}
              disabled={addPhotos.isPending || report.attachmentCount >= MAX_ATTACHMENTS}
              title="Add photos"
              aria-label="Add photos"
            >
              {addPhotos.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ImagePlus className="h-3.5 w-3.5 text-muted-foreground" />}
            </Button>
          </PermissionGate>
        </div>
      </td>
    </tr>
  );
}

interface LastProgressSectionProps {
  tankId: string;
}

// "Last Progress" of one tank: its daily reports, newest first. Shows the latest three and can
// expand to the whole list. Description and remarks are edited in place and save by themselves.
export default function LastProgressSection({ tankId }: LastProgressSectionProps) {
  const [showAll, setShowAll] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [photosFor, setPhotosFor] = useState<DailyReportSummary | null>(null);
  const canEdit = useAuthStore((s) => s.can(PERMISSIONS.DAILY_REPORT_UPDATE));

  const { data, isLoading, isError, refetch } = useDailyReports({
    tankId,
    page: 1,
    limit: showAll ? SHOW_ALL_LIMIT : LATEST_COUNT,
    orderBy: "reportDate",
    sortBy: "desc",
  });

  const items = data?.items ?? [];
  const total = data?.meta.total ?? items.length;
  // The photos dialog reads the live row, so photos added while it is open appear without reopening.
  const photosReport = photosFor ? (items.find((r) => r.id === photosFor.id) ?? photosFor) : null;

  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold">Last Progress</h2>
          <p className="text-xs text-muted-foreground">{total > 0 ? `Showing ${items.length} of ${total} daily report${total === 1 ? "" : "s"}` : "Daily reports of this tank"}</p>
        </div>
        <PermissionGate permission={PERMISSIONS.DAILY_REPORT_CREATE}>
          <Button size="sm" onClick={() => setAddOpen(true)}>
            <Plus className="h-3.5 w-3.5" /> Add Progress
          </Button>
        </PermissionGate>
      </div>

      {isLoading ? (
        <LoadingState />
      ) : isError ? (
        <ErrorState message="Failed to load progress." onRetry={() => refetch()} />
      ) : items.length === 0 ? (
        <EmptyState title="No progress yet" description="Daily reports added for this tank will show up here." icon={ClipboardList} />
      ) : (
        <>
          <div className="overflow-x-auto rounded-lg border">
            <table className="w-full text-sm">
              <thead className="border-b bg-muted/40">
                <tr>
                  <th className="px-4 py-3 text-left font-medium">Date</th>
                  <th className="px-4 py-3 text-left font-medium">Description</th>
                  <th className="px-4 py-3 text-left font-medium">Remarks</th>
                  <th className="px-4 py-3" />
                </tr>
              </thead>
              <tbody className="divide-y">
                {items.map((report) => (
                  <ProgressRow key={report.id} report={report} canEdit={canEdit} onViewPhotos={setPhotosFor} />
                ))}
              </tbody>
            </table>
          </div>

          {(total > LATEST_COUNT || showAll) && (
            <div className="flex justify-center">
              <Button variant="ghost" size="sm" onClick={() => setShowAll((v) => !v)}>
                {showAll ? "Show latest 3" : `Show all (${total})`}
              </Button>
            </div>
          )}
          {showAll && total > SHOW_ALL_LIMIT && <p className="text-center text-xs text-muted-foreground">Showing the newest {SHOW_ALL_LIMIT}. Older reports are on the Daily Reports page.</p>}
        </>
      )}

      <AddDailyReportDialog open={addOpen} onOpenChange={setAddOpen} tankId={tankId} />
      <DailyReportPhotosDialog report={photosReport} onOpenChange={(open) => !open && setPhotosFor(null)} />
    </section>
  );
}
