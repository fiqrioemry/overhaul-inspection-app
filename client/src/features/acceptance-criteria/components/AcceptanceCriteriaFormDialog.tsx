// src/features/acceptance-criteria/components/AcceptanceCriteriaFormDialog.tsx
import { useEffect } from "react";
import { useForm, useWatch } from "react-hook-form";
import type { Control } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import ShortTextField from "@/components/fields/ShortTextField";
import LongTextField from "@/components/fields/LongTextField";
import SelectField from "@/components/fields/SelectField";
import SwitchField from "@/components/fields/SwitchField";
import {
  createAcceptanceCriteriaSchema,
  updateAcceptanceCriteriaSchema,
  ACCEPTANCE_TYPE_OPTIONS,
  SEVERITY_OPTIONS,
  ACCEPTANCE_CRITERIA_STATUS_OPTIONS,
} from "@/schemas/acceptance-criteria.schema";
import type { CreateAcceptanceCriteriaFormValues, UpdateAcceptanceCriteriaFormValues } from "@/schemas/acceptance-criteria.schema";
import { useCreateAcceptanceCriteria, useUpdateAcceptanceCriteria } from "@/features/acceptance-criteria/acceptance-criteria.query";
import type { AcceptanceCriteria } from "@/features/acceptance-criteria/acceptance-criteria.api";

interface AcceptanceCriteriaFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  criteria?: AcceptanceCriteria;
}

const CREATE_DEFAULT: CreateAcceptanceCriteriaFormValues = {
  code: "",
  name: "",
  description: "",
  acceptanceType: "PASS_FAIL",
  isCountable: false,
  isRequired: true,
  status: "ACTIVE",
};

const EDIT_DEFAULT: UpdateAcceptanceCriteriaFormValues = {
  code: "",
  name: "",
  description: "",
  acceptanceType: "PASS_FAIL",
  isCountable: false,
  isRequired: true,
  status: "ACTIVE",
};

export default function AcceptanceCriteriaFormDialog({ open, onOpenChange, criteria }: AcceptanceCriteriaFormDialogProps) {
  const isEdit = Boolean(criteria);
  const createMutation = useCreateAcceptanceCriteria();
  const updateMutation = useUpdateAcceptanceCriteria();

  const createForm = useForm<CreateAcceptanceCriteriaFormValues>({
    resolver: zodResolver(createAcceptanceCriteriaSchema),
    defaultValues: CREATE_DEFAULT,
  });

  const editForm = useForm<UpdateAcceptanceCriteriaFormValues>({
    resolver: zodResolver(updateAcceptanceCriteriaSchema),
    defaultValues: EDIT_DEFAULT,
  });

  const form = isEdit ? editForm : createForm;
  // Cast to the looser partial type so all shared field components type-check cleanly.
  const control = form.control as Control<UpdateAcceptanceCriteriaFormValues>;
  const acceptanceType = useWatch({ control, name: "acceptanceType" });

  useEffect(() => {
    if (criteria && isEdit) {
      editForm.reset({
        code: criteria.code,
        name: criteria.name,
        description: criteria.description ?? "",
        acceptanceType: criteria.acceptanceType as UpdateAcceptanceCriteriaFormValues["acceptanceType"],
        minValue: criteria.minValue ?? undefined,
        maxValue: criteria.maxValue ?? undefined,
        unit: criteria.unit ?? "",
        acceptanceText: criteria.acceptanceText ?? "",
        method: criteria.method ?? "",
        tools: criteria.tools ?? "",
        isCountable: criteria.isCountable,
        isRequired: criteria.isRequired,
        severity: criteria.severity ?? "",
        status: criteria.status as UpdateAcceptanceCriteriaFormValues["status"],
      });
    } else {
      createForm.reset(CREATE_DEFAULT);
    }
  }, [criteria, open]);

  function onSubmit(values: CreateAcceptanceCriteriaFormValues | UpdateAcceptanceCriteriaFormValues) {
    if (isEdit && criteria) {
      updateMutation.mutate({ id: criteria.id, data: values as UpdateAcceptanceCriteriaFormValues }, { onSuccess: () => onOpenChange(false) });
    } else {
      createMutation.mutate(values as CreateAcceptanceCriteriaFormValues, { onSuccess: () => onOpenChange(false) });
    }
  }

  const isPending = createMutation.isPending || updateMutation.isPending;
  const showNumericMin = acceptanceType === "NUMERIC_MIN" || acceptanceType === "NUMERIC_RANGE";
  const showNumericMax = acceptanceType === "NUMERIC_MAX" || acceptanceType === "NUMERIC_RANGE";
  const showUnit = showNumericMin || showNumericMax;
  const showText = acceptanceType === "TEXT" || acceptanceType === "DEPENDENCY";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <form onSubmit={form.handleSubmit(onSubmit as (data: UpdateAcceptanceCriteriaFormValues) => void)} className="flex flex-col gap-4 p-6 overflow-y-auto max-h-[85vh]">
          <DialogHeader>
            <DialogTitle>{isEdit ? "Edit Acceptance Criteria" : "Add Acceptance Criteria"}</DialogTitle>
          </DialogHeader>

          <div className="grid grid-cols-2 gap-4">
            <ShortTextField control={control} name="code" label="Code" placeholder="e.g. AC-001" />
            <SelectField control={control} name="status" label="Status" options={ACCEPTANCE_CRITERIA_STATUS_OPTIONS} />
          </div>

          <ShortTextField control={control} name="name" label="Name" placeholder="Criteria name" />
          <LongTextField control={control} name="description" label="Description" placeholder="Optional description" rows={2} />

          <SelectField control={control} name="acceptanceType" label="Acceptance Type" options={ACCEPTANCE_TYPE_OPTIONS} />

          {showNumericMin && (
            <ShortTextField control={control} name="minValue" label="Minimum Value" placeholder="Min" type="text" />
          )}
          {showNumericMax && (
            <ShortTextField control={control} name="maxValue" label="Maximum Value" placeholder="Max" type="text" />
          )}
          {showUnit && (
            <ShortTextField control={control} name="unit" label="Unit" placeholder="e.g. mm, °C" />
          )}
          {showText && (
            <LongTextField control={control} name="acceptanceText" label="Acceptance Text" placeholder="Define acceptance text" rows={2} />
          )}

          <ShortTextField control={control} name="method" label="Method" placeholder="Inspection method" />
          <ShortTextField control={control} name="tools" label="Tools" placeholder="Required tools/equipment" />
          <SelectField control={control} name="severity" label="Severity" options={SEVERITY_OPTIONS} placeholder="Select severity (optional)" />

          <div className="grid grid-cols-2 gap-4">
            <SwitchField control={control} name="isRequired" label="Required" description="Must be checked on every inspection" />
            <SwitchField control={control} name="isCountable" label="Countable" description="Count instances found" />
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={isPending}>Cancel</Button>
            <Button type="submit" disabled={isPending}>{isPending ? "Saving..." : isEdit ? "Save Changes" : "Create Criteria"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
