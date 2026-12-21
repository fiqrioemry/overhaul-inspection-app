// src/features/acceptance-criteria/components/AcceptanceReferenceFormDialog.tsx
import { useEffect, useMemo } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Button } from "@/components/ui/button";
import ShortTextField from "@/components/fields/ShortTextField";
import LongTextField from "@/components/fields/LongTextField";
import SelectField from "@/components/fields/SelectField";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { acceptanceReferenceSchema, NO_REFERENCE_DOCUMENT } from "@/schemas/acceptance-criteria.schema";
import type { AcceptanceReferenceFormValues } from "@/schemas/acceptance-criteria.schema";
import { useReferenceDocuments } from "@/features/reference-documents/reference-documents.query";
import { useCreateAcceptanceReference, useUpdateAcceptanceReference } from "@/features/acceptance-criteria/acceptance-criteria.query";
import type { AcceptanceReference, AcceptanceReferencePayload } from "@/features/acceptance-criteria/acceptance-criteria.api";

interface AcceptanceReferenceFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  criteriaId: string;
  reference?: AcceptanceReference;
}

const EMPTY: AcceptanceReferenceFormValues = { name: "", referenceNo: "", condition: "", requirement: "", remarks: "", referenceDocumentId: NO_REFERENCE_DOCUMENT };

function toPayload(values: AcceptanceReferenceFormValues): AcceptanceReferencePayload {
  return {
    name: values.name,
    referenceNo: values.referenceNo,
    condition: values.condition || null,
    requirement: values.requirement,
    remarks: values.remarks || null,
    referenceDocumentId: values.referenceDocumentId === NO_REFERENCE_DOCUMENT ? null : values.referenceDocumentId,
  };
}

export default function AcceptanceReferenceFormDialog({ open, onOpenChange, criteriaId, reference }: AcceptanceReferenceFormDialogProps) {
  const isEdit = Boolean(reference);
  const createMutation = useCreateAcceptanceReference(criteriaId);
  const updateMutation = useUpdateAcceptanceReference(criteriaId);
  const { data: documents } = useReferenceDocuments({ limit: 500 });

  const form = useForm<AcceptanceReferenceFormValues>({
    resolver: zodResolver(acceptanceReferenceSchema),
    defaultValues: EMPTY,
  });

  const documentOptions = useMemo(
    () => [{ label: "No reference document", value: NO_REFERENCE_DOCUMENT }, ...(documents?.items ?? []).map((d) => ({ label: d.name, value: d.id }))],
    [documents],
  );

  useEffect(() => {
    if (!open) return;
    form.reset(
      reference
        ? {
            name: reference.name,
            referenceNo: reference.referenceNo,
            condition: reference.condition ?? "",
            requirement: reference.requirement,
            remarks: reference.remarks ?? "",
            referenceDocumentId: reference.referenceDocument?.id ?? NO_REFERENCE_DOCUMENT,
          }
        : EMPTY,
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reference, open]);

  function onSubmit(values: AcceptanceReferenceFormValues) {
    const data = toPayload(values);
    const done = { onSuccess: () => onOpenChange(false) };
    if (reference) updateMutation.mutate({ referenceId: reference.id, data }, done);
    else createMutation.mutate(data, done);
  }

  const isPending = createMutation.isPending || updateMutation.isPending;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <form onSubmit={form.handleSubmit(onSubmit)} className="flex flex-col gap-4 p-6 overflow-y-auto max-h-[85vh]">
          <DialogHeader>
            <DialogTitle>{isEdit ? "Edit Reference" : "Add Reference"}</DialogTitle>
            <DialogDescription>A standard or drawing that states the requirement, with its full reference number.</DialogDescription>
          </DialogHeader>

          <ShortTextField control={form.control} name="name" label="Reference" placeholder="e.g. API 650 or Shop Drawing Pertamina" />
          <ShortTextField control={form.control} name="referenceNo" label="Reference number" placeholder="e.g. API 650, 14th Edition (2025), clause" />
          <ShortTextField control={form.control} name="condition" label="Condition (optional)" placeholder="e.g. Single-welded lap joint" description="Leave empty when the requirement always applies." />
          <LongTextField control={form.control} name="requirement" label="Requirement" placeholder="e.g. Minimum 5 x thinner plate thickness, maximum 25 mm" rows={3} />
          <LongTextField control={form.control} name="remarks" label="Remarks (optional)" placeholder="Notes, example calculation, ..." rows={2} />
          <SelectField control={form.control} name="referenceDocumentId" label="Reference document" options={documentOptions} placeholder="Select document" searchPlaceholder="Search document..." searchable />

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={isPending}>
              Cancel
            </Button>
            <Button type="submit" disabled={isPending}>
              {isPending ? "Saving..." : isEdit ? "Save Changes" : "Add Reference"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
