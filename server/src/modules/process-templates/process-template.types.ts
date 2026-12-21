export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPreviousPage: boolean;
}

export interface ProcessTemplateItem {
  id: string;
  name: string;
  type: string;
  sequenceOrder: number;
  isOptional: boolean;
  applicabilityRule: string | null;
  isActive: boolean;
  /** The acceptance criteria of this process (1:1), or null while it has none. */
  acceptanceCriteria: { id: string; code: string; name: string; scope: string } | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface ProcessDependencyItem {
  id: string;
  processTemplateId: string;
  requiredProcessTemplateId: string;
  requiredStatus: string;
  isRequired: boolean;
  applicabilityRule: string | null;
  createdAt: Date;
  updatedAt: Date;
  requiredProcessTemplate: { id: string; name: string; type: string; sequenceOrder: number };
}

export interface ProcessTemplateDetail extends ProcessTemplateItem {
  dependants: ProcessDependencyItem[];
}

export interface ProcessTemplateListResult {
  data: ProcessTemplateItem[];
  meta: PaginationMeta;
}
