// src/constants/tank.constant.ts
import type { TankDocumentCategory } from "@/features/tanks/tanks.api";

// The document kinds listed on a tank's page, in display order. OTHER (the files uploaded while
// creating a tank) is intentionally absent: it is never shown there.
export const TANK_DOCUMENT_CATEGORIES: ReadonlyArray<{ category: Exclude<TankDocumentCategory, "OTHER">; label: string }> = [
  { category: "SHOP_DRAWING", label: "Shop Drawing" },
  { category: "WELDING_MAP", label: "Welding Map" },
  { category: "RT_MAP", label: "RT Map" },
];

// Mirrors the server's allowed types. Drawings are PDFs or scans, sometimes Word/Excel files.
export const TANK_DOCUMENT_ACCEPT = {
  "application/pdf": [".pdf"],
  "application/msword": [".doc"],
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": [".docx"],
  "application/vnd.ms-excel": [".xls"],
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": [".xlsx"],
  "image/jpeg": [".jpg", ".jpeg"],
  "image/png": [".png"],
  "image/webp": [".webp"],
};

export const TANK_DOCUMENT_MAX_SIZE = 50 * 1024 * 1024; // 50 MB per file
export const TANK_DOCUMENT_MAX_FILES_PER_UPLOAD = 20;
