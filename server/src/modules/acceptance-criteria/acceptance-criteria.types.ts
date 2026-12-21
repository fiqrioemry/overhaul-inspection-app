export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPreviousPage: boolean;
}

export interface AcceptanceCriteriaProcess {
  id: string;
  name: string;
  sequenceOrder: number;
}

export interface AcceptanceCriteriaListItem {
  id: string;
  code: string;
  name: string;
  scope: string;
  processTemplate: AcceptanceCriteriaProcess;
  referenceCount: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface AcceptancePhotoItem {
  id: string;
  caption: string | null;
  sortOrder: number;
  url: string;
  mimeType: string | null;
  size: number;
  createdAt: Date;
}

export interface AcceptanceReferenceDocumentLink {
  id: string;
  name: string;
  url: string | null;
  mimeType: string | null;
  originalName: string | null;
}

export interface AcceptanceReferenceItem {
  id: string;
  name: string;
  referenceNo: string;
  condition: string | null;
  requirement: string;
  remarks: string | null;
  sortOrder: number;
  referenceDocument: AcceptanceReferenceDocumentLink | null;
  photos: AcceptancePhotoItem[];
  createdAt: Date;
  updatedAt: Date;
}

export interface AcceptanceCriteriaDetail {
  id: string;
  code: string;
  name: string;
  scope: string;
  processTemplate: AcceptanceCriteriaProcess;
  references: AcceptanceReferenceItem[];
  createdAt: Date;
  updatedAt: Date;
}

export interface AcceptanceCriteriaListResult {
  data: AcceptanceCriteriaListItem[];
  meta: PaginationMeta;
}
