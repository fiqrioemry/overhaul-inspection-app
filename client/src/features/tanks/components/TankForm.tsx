// src/features/tanks/components/TankForm.tsx
import { useEffect, useState } from "react";
import { useForm, useFieldArray } from "react-hook-form";
import type { Resolver, Path } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import ShortTextField from "@/components/fields/ShortTextField";
import SelectField from "@/components/fields/SelectField";
import { Field, FieldLabel } from "@/components/ui/field";
import { createTankSchema, updateTankSchema, TANK_LOCATION_OPTIONS, TANK_SERVICE_OPTIONS, TANK_CATEGORY_OPTIONS } from "@/schemas/tanks.schema";
import type { CreateTankFormValues, UpdateTankFormValues } from "@/schemas/tanks.schema";
import FormSection from "@/components/common/FormSection";
import TankDocumentSection from "./TankDocumentSection";
import type { TankDetail, TankExtractResult } from "../tanks.api";

interface TankFormCreateProps {
  mode: "create";
  onSubmit: (values: CreateTankFormValues, files: File[]) => void;
  isPending: boolean;
}

interface TankFormEditProps {
  mode: "edit";
  tank: TankDetail;
  onSubmit: (values: UpdateTankFormValues) => void;
  /** Leave the form without saving (back to the tank). */
  onCancel: () => void;
  isPending: boolean;
}

type TankFormProps = TankFormCreateProps | TankFormEditProps;

export default function TankForm(props: TankFormProps) {
  const isEdit = props.mode === "edit";

  const createForm = useForm<CreateTankFormValues>({
    resolver: zodResolver(createTankSchema) as Resolver<CreateTankFormValues>,
    defaultValues: {
      tankNo: "",
      shellCourseCount: 1,
      category: "NON_OVERHAUL",
      qcInspector: "",
      contractorName: "",
      startYear: "",
      endYear: "",
      shellCourses: [{ courseNo: 1, thicknessMm: 0 }],
    },
  });

  const editForm = useForm<UpdateTankFormValues>({
    resolver: zodResolver(updateTankSchema) as Resolver<UpdateTankFormValues>,
    defaultValues: isEdit
      ? {
          tankNo: props.tank.tankNo,
          location: (props.tank.location ?? undefined) as UpdateTankFormValues["location"],
          capacityM3: props.tank.capacityM3 ?? undefined,
          service: (props.tank.service ?? undefined) as UpdateTankFormValues["service"],
          diameterMm: props.tank.diameterMm ?? undefined,
          heightMm: props.tank.heightMm ?? undefined,
          category: props.tank.category,
          qcInspector: props.tank.qcInspector ?? "",
          contractorName: props.tank.contractorName ?? "",
          startYear: String(props.tank.startYear ?? ""),
          endYear: String(props.tank.endYear ?? ""),
          shellCourses: props.tank.shellCourses.map((sc) => ({
            courseNo: sc.courseNo,
            thicknessMm: sc.thicknessMm,
            plateDimension: sc.plateDimension ?? "",
            remarks: sc.remarks ?? "",
          })),
        }
      : {},
  });

  const { fields, append, replace } = useFieldArray({
    control: createForm.control,
    name: "shellCourses",
  });

  const editCourses = useFieldArray({
    control: editForm.control,
    name: "shellCourses",
  });

  const [documents, setDocuments] = useState<File[]>([]);

  function applyExtraction(result: TankExtractResult) {
    const setIf = (key: Path<CreateTankFormValues>, value: unknown) => {
      if (value === null || value === undefined) return;
      createForm.setValue(key, value as never, { shouldDirty: true, shouldValidate: true });
    };

    setIf("tankNo", result.tankNo);
    setIf("location", result.location);
    setIf("service", result.service);
    setIf("capacityM3", result.capacityM3);
    setIf("diameterMm", result.diameterMm);
    setIf("heightMm", result.heightMm);
    setIf("qcInspector", result.qcInspector);
    setIf("contractorName", result.contractorName);

    // Shell courses: prefer explicit rows; otherwise fall back to count.
    if (result.shellCourses && result.shellCourses.length > 0) {
      const courses = result.shellCourses.map((sc, i) => ({
        courseNo: sc.courseNo ?? i + 1,
        thicknessMm: sc.thicknessMm ?? 0,
        plateDimension: sc.plateDimension ?? "",
        remarks: sc.remarks ?? "",
      }));
      createForm.setValue("shellCourseCount", courses.length, { shouldDirty: true, shouldValidate: true });
      replace(courses);
    } else if (result.shellCourseCount && result.shellCourseCount > 0) {
      setIf("shellCourseCount", result.shellCourseCount);
    }
  }

  const shellCourseCount = createForm.watch("shellCourseCount");

  useEffect(() => {
    if (isEdit) return;
    const count = Number(shellCourseCount) || 1;
    const newCourses = Array.from({ length: count }, (_, i) => ({
      courseNo: i + 1,
      thicknessMm: fields[i]?.thicknessMm ?? 0,
      plateDimension: fields[i]?.plateDimension ?? "",
      remarks: fields[i]?.remarks ?? "",
    }));
    replace(newCourses);
  }, [shellCourseCount]);

  if (isEdit) {
    const form = editForm;
    return (
      <form onSubmit={form.handleSubmit(props.onSubmit as (v: UpdateTankFormValues) => void)} className="divide-y border-t">
        <FormSection title="Identification" description="How this tank is named and classified.">
          <div className="grid gap-4 sm:grid-cols-2">
            <ShortTextField control={form.control} name="tankNo" label="Tank No." placeholder="e.g. T-01" />
            <SelectField control={form.control} name="category" label="Category" options={[...TANK_CATEGORY_OPTIONS]} placeholder="Select category" />
          </div>
        </FormSection>

        <FormSection title="Location & service" description="Where the tank is and what it stores.">
          <div className="grid gap-4 sm:grid-cols-2">
            <SelectField control={form.control} name="location" label="Location" options={[...TANK_LOCATION_OPTIONS]} placeholder="Select location" />
            <SelectField control={form.control} name="service" label="Service / Product" options={[...TANK_SERVICE_OPTIONS]} placeholder="Select service" />
          </div>
        </FormSection>

        <FormSection title="Dimensions" description="Physical size of the tank.">
          <div className="grid gap-4 sm:grid-cols-3">
            <ShortTextField control={form.control} name="capacityM3" label="Capacity (m³)" type="text" inputMode="decimal" placeholder="e.g. 5000" />
            <ShortTextField control={form.control} name="diameterMm" label="Diameter (mm)" type="text" inputMode="decimal" placeholder="e.g. 18000" />
            <ShortTextField control={form.control} name="heightMm" label="Height (mm)" type="text" inputMode="decimal" placeholder="e.g. 12000" />
          </div>
        </FormSection>

        <FormSection title="Responsible parties" description="Who inspects and who does the work.">
          <div className="grid gap-4 sm:grid-cols-2">
            <ShortTextField control={form.control} name="qcInspector" label="QC Inspector" placeholder="QC inspector name" />
            <ShortTextField control={form.control} name="contractorName" label="Contractor Name" placeholder="Contractor name" />
          </div>
        </FormSection>

        <FormSection title="Schedule" description="Year the work starts and finishes. Both are optional.">
          <div className="grid gap-4 sm:grid-cols-2">
            <ShortTextField control={form.control} name="startYear" label="Start Year" inputMode="numeric" maxLength={4} placeholder="e.g. 2025" />
            <ShortTextField control={form.control} name="endYear" label="End Year" inputMode="numeric" maxLength={4} placeholder="e.g. 2026" />
          </div>
        </FormSection>

        <FormSection title="Shell courses" description="One row per course. Numbers are renumbered on save.">
          {editCourses.fields.length === 0 ? (
            <p className="text-sm text-muted-foreground">No shell courses. Add one below.</p>
          ) : (
            <div className="space-y-2">
              {/* One header for the whole list; narrow screens label each input instead. */}
              <div className="hidden grid-cols-[3rem_1fr_1fr_1fr_2.5rem] gap-2 px-px text-xs text-muted-foreground md:grid">
                <span>No.</span>
                <span>Thickness (mm)</span>
                <span>Plate Dimension</span>
                <span>Remarks</span>
                <span />
              </div>
              {editCourses.fields.map((field, index) => (
                <div key={field.id} className="grid grid-cols-2 items-end gap-2 border-t pt-2 first:border-t-0 first:pt-0 md:grid-cols-[3rem_1fr_1fr_1fr_2.5rem] md:border-t-0 md:pt-0">
                  <Field>
                    <FieldLabel className="text-xs md:sr-only">No.</FieldLabel>
                    <Input type="number" readOnly value={index + 1} className="bg-muted" {...form.register(`shellCourses.${index}.courseNo`, { valueAsNumber: true })} />
                  </Field>
                  <Field>
                    <FieldLabel className="text-xs md:sr-only">Thickness (mm)</FieldLabel>
                    <Input type="number" step="0.1" inputMode="decimal" placeholder="0.0" {...form.register(`shellCourses.${index}.thicknessMm`, { valueAsNumber: true })} />
                  </Field>
                  <Field>
                    <FieldLabel className="text-xs md:sr-only">Plate Dimension</FieldLabel>
                    <Input placeholder="e.g. 2000×6000" {...form.register(`shellCourses.${index}.plateDimension`)} />
                  </Field>
                  <Field>
                    <FieldLabel className="text-xs md:sr-only">Remarks</FieldLabel>
                    <Input placeholder="Optional" {...form.register(`shellCourses.${index}.remarks`)} />
                  </Field>
                  <Button type="button" variant="ghost" size="icon" aria-label={`Remove course ${index + 1}`} className="justify-self-end text-muted-foreground hover:text-destructive" onClick={() => editCourses.remove(index)}>
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              ))}
            </div>
          )}
          <Button type="button" variant="outline" size="sm" onClick={() => editCourses.append({ courseNo: editCourses.fields.length + 1, thicknessMm: 0 })}>
            <Plus className="h-3 w-3" /> Add Course
          </Button>
        </FormSection>

        {/* Stays at the bottom of the viewport so Save is always in reach on a long form. */}
        <div className="sticky bottom-0 flex items-center justify-end gap-2 bg-background/95 py-3 backdrop-blur">
          <Button type="button" variant="outline" onClick={props.onCancel} disabled={props.isPending}>
            Cancel
          </Button>
          <Button type="submit" disabled={props.isPending}>
            {props.isPending ? "Saving..." : "Save Changes"}
          </Button>
        </div>
      </form>
    );
  }

  return (
    <form onSubmit={createForm.handleSubmit((values) => (props.onSubmit as (v: CreateTankFormValues, f: File[]) => void)(values, documents))} className="space-y-4">
      <TankDocumentSection files={documents} onFilesChange={setDocuments} onApplyExtraction={applyExtraction} />

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <ShortTextField control={createForm.control} name="tankNo" label="Tank No." placeholder="e.g. T-01" />
        <SelectField control={createForm.control} name="location" label="Location" options={[...TANK_LOCATION_OPTIONS]} placeholder="Select location" />
        <SelectField control={createForm.control} name="service" label="Service / Product" options={[...TANK_SERVICE_OPTIONS]} placeholder="Select service" />
        <SelectField control={createForm.control} name="category" label="Category" options={[...TANK_CATEGORY_OPTIONS]} placeholder="Select category" />
        <ShortTextField control={createForm.control} name="qcInspector" label="QC Inspector" placeholder="QC inspector name" />
        <ShortTextField control={createForm.control} name="contractorName" label="Contractor Name" placeholder="Contractor name" />
        <ShortTextField control={createForm.control} name="startYear" label="Start Year (optional)" inputMode="numeric" maxLength={4} placeholder="e.g. 2025" />
        <ShortTextField control={createForm.control} name="endYear" label="End Year (optional)" inputMode="numeric" maxLength={4} placeholder="e.g. 2026" />
      </div>
      <ShortTextField control={createForm.control} name="capacityM3" label="Capacity (m³)" type="text" placeholder="e.g. 5000" />
      <div className="grid grid-cols-2 gap-4">
        <ShortTextField control={createForm.control} name="diameterMm" label="Diameter (mm)" type="text" placeholder="e.g. 18000" />
        <ShortTextField control={createForm.control} name="heightMm" label="Height (mm)" type="text" placeholder="e.g. 12000" />
      </div>
      <ShortTextField control={createForm.control} name="shellCourseCount" label="Shell Course Count" type="text" placeholder="e.g. 6" />

      {fields.length > 0 && (
        <div className="space-y-2">
          <FieldLabel>Shell Courses</FieldLabel>
          <div className="rounded-lg border divide-y">
            {fields.map((field, index) => (
              <div key={field.id} className="grid grid-cols-4 gap-2 p-3 items-end">
                <Field>
                  <FieldLabel className="text-xs">Course No.</FieldLabel>
                  <Input type="number" readOnly value={index + 1} className="bg-muted" {...createForm.register(`shellCourses.${index}.courseNo`, { valueAsNumber: true })} />
                </Field>
                <Field>
                  <FieldLabel className="text-xs">Thickness (mm)</FieldLabel>
                  <Input type="number" step="0.1" placeholder="0.0" {...createForm.register(`shellCourses.${index}.thicknessMm`, { valueAsNumber: true })} />
                </Field>
                <Field>
                  <FieldLabel className="text-xs">Plate Dimension</FieldLabel>
                  <Input placeholder="e.g. 2000×6000" {...createForm.register(`shellCourses.${index}.plateDimension`)} />
                </Field>
                <Field>
                  <FieldLabel className="text-xs">Remarks</FieldLabel>
                  <Input placeholder="Optional" {...createForm.register(`shellCourses.${index}.remarks`)} />
                </Field>
              </div>
            ))}
          </div>
          <Button type="button" variant="outline" size="sm" onClick={() => append({ courseNo: fields.length + 1, thicknessMm: 0 })}>
            <Plus className="h-3 w-3" /> Add Course
          </Button>
        </div>
      )}

      <Button type="submit" disabled={props.isPending} className="w-full">
        {props.isPending ? "Creating..." : "Create Tank"}
      </Button>
    </form>
  );
}
