// src/features/reference-documents/components/ReferenceDocumentFormDialog.tsx
import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import ShortTextField from "@/components/fields/ShortTextField";
import DocumentFileField from "@/components/fields/DocumentFileField";
import { referenceDocumentFormSchema } from "@/schemas/reference-documents.schema";
import type { ReferenceDocumentFormValues } from "@/schemas/reference-documents.schema";
import { useCreateReferenceDocument, useUpdateReferenceDocument } from "@/features/reference-documents/reference-documents.query";
import type { ReferenceDocument } from "@/features/reference-documents/reference-documents.api";
import { splitFileName } from "@/utils/fileName";

interface ReferenceDocumentFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  document?: ReferenceDocument;
}

const DEFAULT_VALUES: ReferenceDocumentFormValues = { name: "", file: undefined };

// Add or edit a reference document: just a name and a file. Editing can rename it, replace the
// file, or both.
export default function ReferenceDocumentFormDialog({ open, onOpenChange, document }: ReferenceDocumentFormDialogProps) {
  const isEdit = Boolean(document);
  const createMutation = useCreateReferenceDocument();
  const updateMutation = useUpdateReferenceDocument();

  const form = useForm<ReferenceDocumentFormValues>({
    resolver: zodResolver(referenceDocumentFormSchema),
    defaultValues: DEFAULT_VALUES,
  });

  useEffect(() => {
    if (open) form.reset(document ? { name: document.name, file: undefined } : DEFAULT_VALUES);
  }, [document, open, form]);

  // Adding needs a file; report it together with any other invalid field.
  function onInvalid(errors: object) {
    if (!isEdit && !("file" in errors) && !form.getValues("file")) form.setError("file", { message: "File is required" });
  }

  function onSubmit(values: ReferenceDocumentFormValues) {
    if (document) {
      updateMutation.mutate(
        { id: document.id, data: { name: values.name !== document.name ? values.name : undefined, file: values.file } },
        { onSuccess: () => onOpenChange(false) },
      );
      return;
    }
    if (!values.file) {
      form.setError("file", { message: "File is required" });
      return;
    }
    createMutation.mutate({ name: values.name, file: values.file }, { onSuccess: () => onOpenChange(false) });
  }

  // Picking a file with the name still empty names the document after it ("api-650.pdf" -> "api-650").
  function prefillName(file: File) {
    if (!form.getValues("name").trim()) form.setValue("name", splitFileName(file.name).base, { shouldValidate: true });
  }

  const isPending = createMutation.isPending || updateMutation.isPending;
  const current = document?.file ? { name: document.file.originalName ?? document.name, mimeType: document.file.mimeType, size: document.file.size } : null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent fit className="sm:w-[min(95vw,32rem)] xl:w-[min(95vw,32rem)]">
        <form onSubmit={form.handleSubmit(onSubmit, onInvalid)} className="flex flex-col gap-4 p-6 overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{isEdit ? "Edit Reference Document" : "Add Reference Document"}</DialogTitle>
          </DialogHeader>
          <ShortTextField control={form.control} name="name" label="Name" placeholder="e.g. API 650 — Welded Tanks for Oil Storage" maxLength={200} />
          <DocumentFileField control={form.control} name="file" label="File" onSelect={prefillName} current={current} />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={isPending}>
              Cancel
            </Button>
            <Button type="submit" disabled={isPending}>
              {isPending ? "Saving..." : isEdit ? "Save Changes" : "Add Document"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
