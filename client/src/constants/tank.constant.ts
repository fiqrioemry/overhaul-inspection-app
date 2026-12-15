// src/constants/tank.constant.ts
import type { TankDocumentCategory } from "@/features/tanks/tanks.api";
import { DOCUMENT_FILE_ACCEPT, DOCUMENT_FILE_MAX_SIZE } from "./document-file.constant";

// The document kinds listed on a tank's page, in display order. OTHER (the files uploaded while
// creating a tank) is intentionally absent: it is never shown there.
export const TANK_DOCUMENT_CATEGORIES: ReadonlyArray<{ category: Exclude<TankDocumentCategory, "OTHER">; label: string }> = [
  { category: "SHOP_DRAWING", label: "Shop Drawing" },
  { category: "WELDING_RT_MAP", label: "Welding And RT Map" },
  { category: "NDT_RESULT", label: "NDT Results" },
];

export const TANK_DOCUMENT_ACCEPT = DOCUMENT_FILE_ACCEPT;
export const TANK_DOCUMENT_MAX_SIZE = DOCUMENT_FILE_MAX_SIZE;
export const TANK_DOCUMENT_MAX_FILES_PER_UPLOAD = 20;
