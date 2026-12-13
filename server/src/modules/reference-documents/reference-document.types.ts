export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPreviousPage: boolean;
}

export interface ReferenceDocumentFile {
  id: string;
  url: string;
  mimeType: string | null;
  size: number;
  /** The name the file had when it was uploaded. */
  originalName: string | null;
}

export interface ReferenceDocumentItem {
  id: string;
  name: string;
  /** Null only for documents that predate the upload flow. */
  file: ReferenceDocumentFile | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface ReferenceDocumentListResult {
  data: ReferenceDocumentItem[];
  meta: PaginationMeta;
}
