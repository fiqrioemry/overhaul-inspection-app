// src/features/tank-processes/components/ProcessStatusSelect.tsx
import { useEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import ProcessStatusBadge from "@/components/common/ProcessStatusBadge";
import PermissionGate from "@/components/common/PermissionGate";
import { PERMISSIONS } from "@/constants/permission.constant";
import { PROCESS_STATUS_ORDER } from "@/constants/process.constant";
import { cn } from "@/lib/utils";
import { useCorrectProcessStatus } from "../tank-processes.query";
import type { ProcessStatus } from "../tank-processes.api";

// How long the picked status waits before it is saved. Picking again inside this window restarts
// the timer, so the operator can change their mind without a confirmation step.
export const STATUS_AUTO_SAVE_DELAY_MS = 1500;

interface ProcessStatusSelectProps {
  tankId: string;
  processId: string;
  status: ProcessStatus;
}

// Spreadsheet-style status cell: pick a value from the dropdown and it is saved a moment later,
// with no confirm button. It uses the manual correction endpoint, which accepts any transition
// and carries the status shown here as expectedCurrentStatus, so a row another user already
// moved is rejected with 409 instead of overwritten.
function EditableStatus({ tankId, processId, status }: ProcessStatusSelectProps) {
  const correctStatus = useCorrectProcessStatus();
  const [pending, setPending] = useState<ProcessStatus | null>(null);
  // When the row's status changes (our save landed, or someone else changed it) the picked value
  // is obsolete. Adjusting state during render is React's pattern for resetting on a prop change.
  const [seenStatus, setSeenStatus] = useState(status);
  if (seenStatus !== status) {
    setSeenStatus(status);
    setPending(null);
  }
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // The timer fires later than the render that scheduled it; read the live status from a ref.
  const statusRef = useRef(status);

  useEffect(() => {
    statusRef.current = status;
    // A status change cancels a not-yet-saved pick: it was made against a value that is gone.
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = null;
  }, [status]);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  function clearTimer() {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = null;
  }

  function save(target: ProcessStatus) {
    timerRef.current = null;
    correctStatus.mutate(
      { tankId, processId, data: { targetStatus: target, expectedCurrentStatus: statusRef.current } },
      // On success the picked value stays shown until the refetched row carries it (no flicker
      // back to the old status); on failure the cell falls back to the status the server holds.
      { onError: () => setPending(null) },
    );
  }

  function handleChange(next: string) {
    const target = next as ProcessStatus;
    clearTimer();
    if (target === statusRef.current) {
      setPending(null); // picked the saved value again: nothing to save
      return;
    }
    setPending(target);
    timerRef.current = setTimeout(() => save(target), STATUS_AUTO_SAVE_DELAY_MS);
  }

  const isSaving = correctStatus.isPending;
  const shown = pending ?? status;

  return (
    <div className="flex items-center gap-1.5">
      <Select value={shown} onValueChange={handleChange} disabled={isSaving}>
        <SelectTrigger
          size="sm"
          aria-label="Process status"
          className={cn("w-40 border-transparent bg-transparent shadow-none hover:border-input", pending && !isSaving && "border-amber-300 bg-amber-50/60 dark:bg-amber-900/10")}
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {PROCESS_STATUS_ORDER.map((value) => (
            <SelectItem key={value} value={value}>
              <ProcessStatusBadge status={value} />
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {isSaving && <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" aria-label="Saving" />}
    </div>
  );
}

export default function ProcessStatusSelect(props: ProcessStatusSelectProps) {
  return (
    <PermissionGate permission={PERMISSIONS.PROCESS_UPDATE} fallback={<ProcessStatusBadge status={props.status} />}>
      <EditableStatus {...props} />
    </PermissionGate>
  );
}
