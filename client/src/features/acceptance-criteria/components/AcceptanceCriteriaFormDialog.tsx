// src/features/acceptance-criteria/components/AcceptanceCriteriaFormDialog.tsx
import { useEffect, useMemo } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Button } from "@/components/ui/button";
import ShortTextField from "@/components/fields/ShortTextField";
import SelectField from "@/components/fields/SelectField";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { acceptanceCriteriaSchema } from "@/schemas/acceptance-criteria.schema";
import type { AcceptanceCriteriaFormValues } from "@/schemas/acceptance-criteria.schema";
import { useProcessTemplates } from "@/features/process-templates/process-templates.query";
import { useCreateAcceptanceCriteria, useUpdateAcceptanceCriteria } from "@/features/acceptance-criteria/acceptance-criteria.query";
import type { AcceptanceCriteria } from "@/features/acceptance-criteria/acceptance-criteria.api";

interface AcceptanceCriteriaFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  criteria?: AcceptanceCriteria;
}

const EMPTY: AcceptanceCriteriaFormValues = { processTemplateId: "", code: "", name: "", scope: "" };

export default function AcceptanceCriteriaFormDialog({ open, onOpenChange, criteria }: AcceptanceCriteriaFormDialogProps) {
  const isEdit = Boolean(criteria);
  const createMutation = useCreateAcceptanceCriteria();
  const updateMutation = useUpdateAcceptanceCriteria();
  const { data: processes } = useProcessTemplates({ limit: 100 });

  const form = useForm<AcceptanceCriteriaFormValues>({
    resolver: zodResolver(acceptanceCriteriaSchema),
    defaultValues: EMPTY,
  });

  // One criteria per process (1:1): only processes without criteria can be picked, plus the one being edited.
  const processOptions = useMemo(
    () =>
      (processes?.items ?? [])
        .filter((p) => !p.acceptanceCriteria || p.acceptanceCriteria.id === criteria?.id)
        .map((p) => ({ label: `${p.sequenceOrder}. ${p.name}`, value: p.id })),
    [processes, criteria?.id],
  );

  useEffect(() => {
    if (!open) return;
    form.reset(criteria ? { processTemplateId: criteria.processTemplate.id, code: criteria.code, name: criteria.name, scope: criteria.scope } : EMPTY);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [criteria, open]);

  function onSubmit(values: AcceptanceCriteriaFormValues) {
    const done = { onSuccess: () => onOpenChange(false) };
    if (criteria) updateMutation.mutate({ id: criteria.id, data: values }, done);
    else createMutation.mutate(values, done);
  }

  const isPending = createMutation.isPending || updateMutation.isPending;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <form onSubmit={form.handleSubmit(onSubmit)} className="flex flex-col gap-4 p-6 overflow-y-auto max-h-[85vh]">
          <DialogHeader>
            <DialogTitle>{isEdit ? "Edit Acceptance Criteria" : "Add Acceptance Criteria"}</DialogTitle>
            <DialogDescription>Each process has one acceptance criteria. Add its requirements as references afterwards.</DialogDescription>
          </DialogHeader>

          <SelectField
            control={form.control}
            name="processTemplateId"
            label="Process"
            options={processOptions}
            placeholder="Select process"
            searchPlaceholder="Search process..."
            description={processOptions.length === 0 ? "Every process already has acceptance criteria." : undefined}
            searchable
          />
          <div className="grid grid-cols-2 gap-4">
            <ShortTextField control={form.control} name="code" label="Code" placeholder="e.g. AC-BTM-001" />
            <ShortTextField control={form.control} name="scope" label="Scope" placeholder="e.g. Bottom plate" />
          </div>
          <ShortTextField control={form.control} name="name" label="Name" placeholder="e.g. Overlap pelat bottom" />

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={isPending}>
              Cancel
            </Button>
            <Button type="submit" disabled={isPending}>
              {isPending ? "Saving..." : isEdit ? "Save Changes" : "Create Criteria"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
