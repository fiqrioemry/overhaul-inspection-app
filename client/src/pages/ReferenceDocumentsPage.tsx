// src/pages/ReferenceDocumentsPage.tsx
import { useState } from "react";
import { format } from "date-fns";
import { ExternalLink, FileText, Plus, Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import PageHeader from "@/components/common/PageHeader";
import LoadingState from "@/components/common/LoadingState";
import ErrorState from "@/components/common/ErrorState";
import EmptyState from "@/components/common/EmptyState";
import FileTypeIcon from "@/components/common/FileTypeIcon";
import ConfirmDialog from "@/components/common/ConfirmDialog";
import Pagination from "@/components/common/Pagination";
import PermissionGate from "@/components/common/PermissionGate";
import ReferenceDocumentFormDialog from "@/features/reference-documents/components/ReferenceDocumentFormDialog";
import { useReferenceDocuments, useDeleteReferenceDocument } from "@/features/reference-documents/reference-documents.query";
import type { ReferenceDocument } from "@/features/reference-documents/reference-documents.api";
import { PERMISSIONS } from "@/constants/permission.constant";
import { useDebounce } from "@/hooks/useDebounce";
import { formatFileSize } from "@/utils/formatChat";

export default function ReferenceDocumentsPage() {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const [selectedDoc, setSelectedDoc] = useState<ReferenceDocument | undefined>();
  const [deleteTarget, setDeleteTarget] = useState<ReferenceDocument | undefined>();

  const debouncedSearch = useDebounce(search, 400);
  const { data, isLoading, isError, refetch } = useReferenceDocuments({ page, limit: 10, search: debouncedSearch || undefined });
  const deleteMutation = useDeleteReferenceDocument();

  function openCreate() {
    setSelectedDoc(undefined);
    setFormOpen(true);
  }

  function openEdit(doc: ReferenceDocument) {
    setSelectedDoc(doc);
    setFormOpen(true);
  }

  function handleDelete() {
    if (!deleteTarget) return;
    deleteMutation.mutate(deleteTarget.id, { onSuccess: () => setDeleteTarget(undefined) });
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Reference Documents"
        description="Standards, procedures, drawings and other files kept for reference"
        action={
          <PermissionGate permission={PERMISSIONS.REFERENCE_DOCUMENT_CREATE}>
            <Button onClick={openCreate}>
              <Plus />
              Add Document
            </Button>
          </PermissionGate>
        }
      />

      <div className="flex items-center gap-3">
        <Input
          placeholder="Search documents..."
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
          className="max-w-xs"
        />
        {search && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setSearch("");
              setPage(1);
            }}
          >
            Reset
          </Button>
        )}
      </div>

      {isLoading && <LoadingState />}
      {isError && <ErrorState message="Failed to load reference documents." onRetry={() => refetch()} />}

      {!isLoading && !isError && (
        <>
          {data && data.items.length === 0 ? (
            <EmptyState
              title={debouncedSearch ? "No matching documents" : "No reference documents"}
              description={debouncedSearch ? "Try a different search." : "Add a document to get started."}
              icon={FileText}
            />
          ) : (
            <div className="overflow-x-auto rounded-lg border">
              <table className="w-full text-sm">
                <thead className="border-b bg-muted/40">
                  <tr>
                    <th className="px-4 py-3 text-left font-medium">Name</th>
                    <th className="hidden px-4 py-3 text-left font-medium sm:table-cell">File</th>
                    <th className="hidden px-4 py-3 text-left font-medium whitespace-nowrap sm:table-cell">Added</th>
                    <th className="px-4 py-3 text-right font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {data?.items.map((doc) => (
                    <tr key={doc.id} className="hover:bg-muted/20">
                      <td className="px-4 py-3">
                        <div className="flex items-start gap-2">
                          <span className="mt-0.5">
                            <FileTypeIcon mimeType={doc.file?.mimeType} />
                          </span>
                          <div className="min-w-0">
                            {doc.file ? (
                              <a href={doc.file.url} target="_blank" rel="noopener noreferrer" className="rounded font-medium hover:underline focus-visible:outline-2 focus-visible:outline-ring">
                                {doc.name}
                              </a>
                            ) : (
                              <span className="font-medium">{doc.name}</span>
                            )}
                            {/* The File and Added columns are hidden on a phone; their gist moves under the name. */}
                            <p className="mt-0.5 break-words text-xs text-muted-foreground sm:hidden">
                              {doc.file ? `${doc.file.originalName ?? "File"} · ${formatFileSize(doc.file.size)}` : "No file yet"} · {format(new Date(doc.createdAt), "dd MMM yyyy")}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="hidden px-4 py-3 text-muted-foreground sm:table-cell">
                        {doc.file ? (
                          <span className="block max-w-xs truncate" title={doc.file.originalName ?? undefined}>
                            {doc.file.originalName ?? "—"} <span className="tabular-nums">· {formatFileSize(doc.file.size)}</span>
                          </span>
                        ) : (
                          <span className="italic">No file yet</span>
                        )}
                      </td>
                      <td className="hidden px-4 py-3 whitespace-nowrap text-muted-foreground tabular-nums sm:table-cell">{format(new Date(doc.createdAt), "dd MMM yyyy")}</td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-1">
                          {doc.file && (
                            <Button variant="ghost" size="icon-sm" asChild>
                              <a href={doc.file.url} target="_blank" rel="noopener noreferrer" aria-label={`Open ${doc.name}`} title="Open file">
                                <ExternalLink />
                              </a>
                            </Button>
                          )}
                          <PermissionGate permission={PERMISSIONS.REFERENCE_DOCUMENT_UPDATE}>
                            <Button variant="ghost" size="icon-sm" onClick={() => openEdit(doc)} aria-label={`Edit ${doc.name}`} title="Edit">
                              <Pencil />
                            </Button>
                          </PermissionGate>
                          <PermissionGate permission={PERMISSIONS.REFERENCE_DOCUMENT_CREATE}>
                            <Button variant="ghost" size="icon-sm" onClick={() => setDeleteTarget(doc)} aria-label={`Delete ${doc.name}`} title="Delete">
                              <Trash2 className="text-destructive" />
                            </Button>
                          </PermissionGate>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {data?.meta && data.meta.totalPages > 1 && <Pagination meta={data.meta} onPageChange={setPage} />}
        </>
      )}

      <ReferenceDocumentFormDialog open={formOpen} onOpenChange={setFormOpen} document={selectedDoc} />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(undefined);
        }}
        title="Delete Reference Document"
        description={`Delete "${deleteTarget?.name}"? This cannot be undone.`}
        confirmLabel="Delete"
        variant="destructive"
        loading={deleteMutation.isPending}
        onConfirm={handleDelete}
      />
    </div>
  );
}
