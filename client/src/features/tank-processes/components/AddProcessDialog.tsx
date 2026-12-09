// src/features/tank-processes/components/AddProcessDialog.tsx
import { useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import LoadingState from "@/components/common/LoadingState";
import { useAvailableProcessTemplates, useGenerateTankProcesses } from "@/features/tanks/tanks.query";

interface AddProcessDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tankId: string;
}

export default function AddProcessDialog({ open, onOpenChange, tankId }: AddProcessDialogProps) {
  const { data, isLoading } = useAvailableProcessTemplates(open ? tankId : null);
  const generateMutation = useGenerateTankProcesses();
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(new Set());

  const available = [...(data ?? [])].sort((a, b) => a.sequenceOrder - b.sequenceOrder);
  // Only ids still on offer count, so a template that disappeared after a refetch is never submitted.
  const selected = available.filter((t) => selectedIds.has(t.id));
  const allSelected = available.length > 0 && selected.length === available.length;
  const noneAvailable = !isLoading && available.length === 0;
  const pending = generateMutation.isPending;

  function handleOpenChange(next: boolean) {
    if (!next) setSelectedIds(new Set());
    onOpenChange(next);
  }

  function toggle(id: string, checked: boolean) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (selected.length === 0) return;
    generateMutation.mutate({ id: tankId, processTemplateIds: selected.map((t) => t.id) }, { onSuccess: () => handleOpenChange(false) });
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent fit>
        <form onSubmit={handleSubmit} className="flex max-h-[85vh] flex-col gap-4 p-4">
          <DialogHeader>
            <DialogTitle className="text-lg font-semibold">Add Process</DialogTitle>
            <DialogDescription>Tick every process to add to this tank. Processes already on the tank are not listed.</DialogDescription>
          </DialogHeader>

          {isLoading && <LoadingState />}

          {noneAvailable && <p className="text-sm text-muted-foreground">All available process templates have already been added to this tank.</p>}

          {available.length > 0 && (
            <div className="min-h-0 flex-1 overflow-hidden rounded-lg border">
              <label className="flex cursor-pointer items-center gap-3 border-b bg-muted/40 px-3 py-2.5 text-sm font-medium">
                <Checkbox
                  checked={allSelected ? true : selected.length > 0 ? "indeterminate" : false}
                  onCheckedChange={(checked) => setSelectedIds(checked === true ? new Set(available.map((t) => t.id)) : new Set())}
                  disabled={pending}
                  aria-label="Select all processes"
                />
                <span className="flex-1">Select all</span>
                <span className="text-xs font-normal text-muted-foreground">
                  {selected.length} of {available.length} selected
                </span>
              </label>
              <ul className="max-h-[50vh] divide-y overflow-y-auto">
                {available.map((t) => (
                  <li key={t.id}>
                    <label className="flex cursor-pointer items-center gap-3 px-3 py-2.5 text-sm hover:bg-muted/40">
                      <Checkbox checked={selectedIds.has(t.id)} onCheckedChange={(checked) => toggle(t.id, checked === true)} disabled={pending} />
                      <span className="w-6 shrink-0 text-right font-mono text-xs text-muted-foreground">{t.sequenceOrder}</span>
                      <span className="flex-1">{t.name}</span>
                      {t.isOptional && <Badge variant="outline">Optional</Badge>}
                    </label>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <DialogFooter>
            <Button type="button" variant="outline" className="h-11 w-full text-base sm:flex-1" onClick={() => handleOpenChange(false)} disabled={pending}>
              Cancel
            </Button>
            <Button type="submit" className="h-11 w-full text-base sm:flex-1" disabled={pending || selected.length === 0}>
              {pending ? "Adding..." : selected.length > 1 ? `Add ${selected.length} Processes` : "Add Process"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
