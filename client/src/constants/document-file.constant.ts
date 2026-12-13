// src/constants/document-file.constant.ts

// File kinds accepted as documents (tank drawings and maps, reference documents). Mirrors the
// server's allowed types: PDFs or scans, sometimes Word/Excel files.
export const DOCUMENT_FILE_ACCEPT = {
  "application/pdf": [".pdf"],
  "application/msword": [".doc"],
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": [".docx"],
  "application/vnd.ms-excel": [".xls"],
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": [".xlsx"],
  "image/jpeg": [".jpg", ".jpeg"],
  "image/png": [".png"],
  "image/webp": [".webp"],
};

export const DOCUMENT_FILE_MAX_SIZE = 50 * 1024 * 1024; // 50 MB per file
export const DOCUMENT_FILE_MAX_SIZE_LABEL = `${DOCUMENT_FILE_MAX_SIZE / (1024 * 1024)} MB`;
