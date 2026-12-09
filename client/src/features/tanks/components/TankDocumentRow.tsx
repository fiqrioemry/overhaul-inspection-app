// src/features/tanks/components/TankDocumentRow.tsx
import { useState } from "react";
import { format } from "date-fns";
import { Check, FileSpreadsheet, FileText, ImageIcon, Loader2, Pencil, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import ConfirmDialog from "@/components/common/ConfirmDialog";
import { formatFileSize } from "@/utils/formatChat";
import { useRenameTankDocument, useDeleteTankDocument } from "../tanks.query";
import { splitFileName } from "../tank-documents.utils";
import type { TankAttachment } from "../tanks.api";

function TypeIcon({ mimeType }: { mimeType: string | null }) {
  const type = mimeType ?? "";
  if (type.startsWith("image/")) return <ImageIcon className="size-4 shrink-0 text-blue-500" aria-hidden />;
  if (type.includes("spreadsheet") || type.includes("excel")) return <FileSpreadsheet className="size-4 shrink-0 text-green-600" aria-hidden />;
  return <FileText className="size-4 shrink-0 text-red-500" aria-hidden />;
}

interface TankDocumentRowProps {
  tankId: string;
  document: TankAttachment;
  canEdit: boolean;
}

// One file: opens in a new tab, and (with tank.update) can be renamed or deleted. Renaming edits
// the name only — the file type stays, so "roof-plate" can never turn a PDF into something else.
export default function TankDocumentRow({ tankId, document, canEdit }: TankDocumentRowProps) {
  const rename = useRenameTankDocument(tankId);
  const remove = useDeleteTankDocument(tankId);
  const name = document.name ?? "Untitled";
  const { base, extension } = splitFileName(name);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(base);
  const [confirmDelete, setConfirmDelete] = useState(false);

  function startEditing() {
    setDraft(base);
    setEditing(true);
  }

  async function save() {
    const next = draft.trim();
    if (!next || next === base) {
      setEditing(false);
      return;
    }
    try {
      await rename.mutateAsync({ documentId: document.id, name: `${next}${extension}` });
      setEditing(false);
    } catch {
      // The toast already explains it; keep the field open so the edit is not lost.
    }
  }

  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
      <TypeIcon mimeType={document.mimeType} />

      {editing ? (
        <form
          className="flex min-w-0 flex-1 items-center gap-1"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <Input
            autoFocus
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => e.key === "Escape" && setEditing(false)}
            maxLength={150}
            aria-label={`New name for ${name}`}
            className="h-8 min-w-0 flex-1"
          />
          {extension && <span className="text-sm text-muted-foreground">{extension}</span>}
          <Button type="submit" size="icon-sm" variant="ghost" disabled={rename.isPending || !draft.trim()} aria-label="Save name">
            {rename.isPending ? <Loader2 className="animate-spin" /> : <Check />}
          </Button>
          <Button type="button" size="icon-sm" variant="ghost" onClick={() => setEditing(false)} disabled={rename.isPending} aria-label="Cancel rename">
            <X />
          </Button>
        </form>
      ) : (
        <>
          <a
            href={document.attachmentUrl}
            target="_blank"
            rel="noopener noreferrer"
            title={name}
            // On a narrow screen the name takes the whole line (next to the icon); size, date and actions wrap below it.
            className="min-w-0 basis-[calc(100%-2rem)] flex-1 truncate rounded text-sm font-medium hover:underline focus-visible:outline-2 focus-visible:outline-ring sm:basis-0"
          >
            {name}
          </a>
          <span className="text-xs tabular-nums text-muted-foreground">
            {formatFileSize(document.size)} · {format(new Date(document.createdAt), "dd MMM yyyy")}
          </span>
          {canEdit && (
            <span className="flex items-center">
              <Button type="button" size="icon-sm" variant="ghost" onClick={startEditing} aria-label={`Rename ${name}`}>
                <Pencil />
              </Button>
              <Button type="button" size="icon-sm" variant="ghost" onClick={() => setConfirmDelete(true)} aria-label={`Delete ${name}`} className="text-destructive hover:text-destructive">
                <Trash2 />
              </Button>
            </span>
          )}
        </>
      )}

      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title="Delete file"
        description={`Delete "${name}"? This cannot be undone.`}
        confirmLabel="Delete"
        variant="destructive"
        loading={remove.isPending}
        onConfirm={() => remove.mutate(document.id, { onSettled: () => setConfirmDelete(false) })}
      />
    </li>
  );
}
