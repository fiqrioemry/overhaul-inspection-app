import type { TankDocumentCategory } from "generated/prisma";

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPreviousPage: boolean;
}

export interface TankListItem {
  id: string;
  tankNo: string;
  category: string;
  qcInspector: string | null;
  contractorName: string | null;
  startYear: number | null;
  endYear: number | null;
  location: string | null;
  capacityM3: number | null;
  service: string | null;
  diameterMm: number | null;
  heightMm: number | null;
  shellCourseCount: number | null;
  createdAt: Date;
  updatedAt: Date;
  _count: { processes: number };
}

export interface TankShellCourse {
  id: string;
  courseNo: number;
  thicknessMm: number | null;
  plateDimension: string | null;
  remarks: string | null;
}

export interface TankAttachment {
  id: string;
  fileStorageId: string;
  attachmentUrl: string;
  caption: string | null;
  // SHOP_DRAWING / WELDING_RT_MAP / NDT_RESULT are listed on the tank page; OTHER is the files uploaded
  // while creating the tank and stays hidden there.
  category: TankDocumentCategory;
  name: string | null;
  mimeType: string | null;
  size: number;
  sortOrder: number;
  createdAt: Date;
}

export interface TankDetail {
  id: string;
  tankNo: string;
  category: string;
  qcInspector: string | null;
  contractorName: string | null;
  startYear: number | null;
  endYear: number | null;
  location: string | null;
  capacityM3: number | null;
  service: string | null;
  diameterMm: number | null;
  heightMm: number | null;
  shellCourseCount: number | null;
  createdAt: Date;
  updatedAt: Date;
  createdByUser: { id: string; name: string } | null;
  shellCourses: TankShellCourse[];
  attachments: TankAttachment[];
  _count: { processes: number; dailyReports: number };
}

export interface TankProcessSummaryItem {
  id: string;
  name: string;
  type: string;
  sequenceOrder: number;
  status: string;
  processTemplate: { isOptional: boolean; applicabilityRule: string | null } | null;
}

export interface TankListResult {
  data: TankListItem[];
  meta: PaginationMeta;
}
