// src/features/daily-reports/components/LastProgressSection.tsx
import { useRef, useState } from "react";
import { format } from "date-fns";
import { Eye, ImagePlus, Loader2, Pencil, Plus, ClipboardList, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import LoadingState from "@/components/common/LoadingState";
import ErrorState from "@/components/common/ErrorState";
import EmptyState from "@/components/common/EmptyState";
import SectionHeader from "@/components/common/SectionHeader";
import PermissionGate from "@/components/common/PermissionGate";
import ConfirmDialog from "@/components/common/ConfirmDialog";
import InlineRichTextField from "@/components/fields/InlineRichTextField";
import { PERMISSIONS } from "@/constants/permission.constant";
import { DAILY_REPORT_MAX_PHOTOS } from "@/constants/daily-report.constant";
import { useAuthStore } from "@/stores/auth.store";
import { toast } from "sonner";
import { useDailyReports, useInlineUpdateDailyReport, useAddDailyReportPhotos, useDeleteDailyReport } from "../daily-reports.query";
import type { DailyReportSummary } from "../daily-reports.api";
import DailyReportFormDialog from "./DailyReportFormDialog";
import DailyReportPhotosDialog from "./DailyReportPhotosDialog";

const LATEST_COUNT = 3;
const SHOW_ALL_LIMIT = 100;
const MAX_FILE_SIZE = 8 * 1024 * 1024;
const ALLOWED_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

// Column layout shared by the header and every row (see ProgressRow).
const ROW_COLS = "grid-cols-[1fr_auto] gap-x-4 gap-y-1 md:grid-cols-[8.5rem_minmax(0,1fr)_minmax(0,1fr)_10rem]";

// updatedAt is set when a report is created, so "edited" means it moved noticeably past createdAt.
function wasEdited(report: DailyReportSummary): boolean {
  return new Date(report.updatedAt).getTime() - new Date(report.createdAt).getTime() > 2000;
}

interface ProgressRowProps {
  report: DailyReportSummary;
  canEdit: boolean;
  onViewPhotos: (report: DailyReportSummary) => void;
  onEdit: (report: DailyReportSummary) => void;
  onDelete: (report: DailyReportSummary) => void;
}

function ProgressRow({ report, canEdit, onViewPhotos, onEdit, onDelete }: ProgressRowProps) {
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
    const room = DAILY_REPORT_MAX_PHOTOS - report.attachmentCount;
    if (valid.length > room) toast.warning(`Only ${Math.max(room, 0)} more photo(s) fit in this report (max ${DAILY_REPORT_MAX_PHOTOS}).`);
    const files = valid.slice(0, Math.max(room, 0));
    if (files.length > 0) addPhotos.mutate({ id: report.id, files });
  }

  // One grid for both sizes. Narrow screens: date + actions on the first line, then the two
  // text fields full width (order-* moves the actions up); from md: date | description | remarks | actions.
  return (
    <div className={`grid ${ROW_COLS} items-start py-3 hover:bg-muted/30`}>
      <div className="order-1 text-xs md:order-1">
        <div className="font-medium">{format(new Date(report.reportDate), "dd MMM yyyy")}</div>
        {wasEdited(report) && <div className="text-muted-foreground">Updated {format(new Date(report.updatedAt), "dd MMM yyyy, HH:mm")}</div>}
      </div>
      <div className="order-3 col-span-2 min-w-0 md:order-2 md:col-span-1">
        <span className="mb-0.5 block px-2.5 text-[11px] uppercase tracking-wide text-muted-foreground md:hidden">Description</span>
        <InlineRichTextField
          ariaLabel="Description"
          value={report.description}
          required
          readOnly={!canEdit}
          onSave={(description) => inlineUpdate.mutateAsync({ id: report.id, data: { description } })}
        />
      </div>
      <div className="order-4 col-span-2 min-w-0 md:order-3 md:col-span-1">
        <span className="mb-0.5 block px-2.5 text-[11px] uppercase tracking-wide text-muted-foreground md:hidden">Remarks</span>
        <InlineRichTextField
          ariaLabel="Remarks"
          placeholder="Add remarks..."
          value={report.remarks ?? ""}
          readOnly={!canEdit}
          onSave={(remarks) => inlineUpdate.mutateAsync({ id: report.id, data: { remarks: remarks || null } })}
        />
      </div>
      <div className="order-2 flex items-center justify-end gap-1 md:order-4">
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
            disabled={addPhotos.isPending || report.attachmentCount >= DAILY_REPORT_MAX_PHOTOS}
            title="Add photos"
            aria-label="Add photos"
          >
            {addPhotos.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ImagePlus className="h-3.5 w-3.5 text-muted-foreground" />}
          </Button>
        </PermissionGate>
        {canEdit && (
          <Button variant="ghost" size="icon-sm" onClick={() => onEdit(report)} title="Edit progress" aria-label={`Edit progress dated ${format(new Date(report.reportDate), "dd MMM yyyy")}`}>
            <Pencil className="h-3.5 w-3.5 text-muted-foreground" />
          </Button>
        )}
        <PermissionGate permission={PERMISSIONS.DAILY_REPORT_DELETE}>
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={() => onDelete(report)}
            title="Delete progress"
            aria-label={`Delete progress dated ${format(new Date(report.reportDate), "dd MMM yyyy")}`}
          >
            <Trash2 className="h-3.5 w-3.5 text-destructive" />
          </Button>
        </PermissionGate>
      </div>
    </div>
  );
}

interface LastProgressSectionProps {
  tankId: string;
}

// "Last Progress" of one tank: its daily reports, newest first. Shows the latest three and can
// expand to the whole list. Description and remarks are edited in place and save by themselves;
// the pencil opens the full form (date, description, remarks, photos).
export default function LastProgressSection({ tankId }: LastProgressSectionProps) {
  const [showAll, setShowAll] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<DailyReportSummary | null>(null);
  const [photosFor, setPhotosFor] = useState<DailyReportSummary | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DailyReportSummary | null>(null);
  const deleteMutation = useDeleteDailyReport();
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
    <section className="space-y-3 border-t pt-6">
      <SectionHeader
        title="Last Progress"
        description={total > 0 ? `Showing ${items.length} of ${total} daily report${total === 1 ? "" : "s"}` : undefined}
        action={
          <PermissionGate permission={PERMISSIONS.DAILY_REPORT_CREATE}>
            <Button size="sm" onClick={() => setAddOpen(true)}>
              <Plus className="h-3.5 w-3.5" /> Add Progress
            </Button>
          </PermissionGate>
        }
      />

      {isLoading ? (
        <LoadingState />
      ) : isError ? (
        <ErrorState message="Failed to load progress." onRetry={() => refetch()} />
      ) : items.length === 0 ? (
        <EmptyState compact title="No progress yet" description="Daily reports added for this tank will show up here." icon={ClipboardList} />
      ) : (
        <>
          <div className="border-y">
            <div className={`hidden ${ROW_COLS} gap-x-4 py-2 text-xs uppercase tracking-wide text-muted-foreground md:grid`}>
              <span>Date</span>
              <span className="px-2.5">Description</span>
              <span className="px-2.5">Remarks</span>
              <span />
            </div>
            <div className="divide-y border-t">
              {items.map((report) => (
                <ProgressRow key={report.id} report={report} canEdit={canEdit} onViewPhotos={setPhotosFor} onEdit={setEditTarget} onDelete={setDeleteTarget} />
              ))}
            </div>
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

      <DailyReportFormDialog open={addOpen} onOpenChange={setAddOpen} tankId={tankId} />
      {editTarget && <DailyReportFormDialog key={editTarget.id} report={editTarget} open onOpenChange={(open) => !open && setEditTarget(null)} tankId={tankId} />}
      <DailyReportPhotosDialog report={photosReport} onOpenChange={(open) => !open && setPhotosFor(null)} />
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title="Delete Progress"
        description={`Delete the progress dated ${deleteTarget ? format(new Date(deleteTarget.reportDate), "dd MMM yyyy") : ""}? Its remarks and photos are removed too. This cannot be undone.`}
        confirmLabel="Delete"
        variant="destructive"
        loading={deleteMutation.isPending}
        onConfirm={() => {
          if (!deleteTarget) return;
          deleteMutation.mutate(deleteTarget.id, { onSuccess: () => setDeleteTarget(null) });
        }}
      />
    </section>
  );
}
