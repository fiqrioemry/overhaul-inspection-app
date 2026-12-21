-- Acceptance criteria are restructured:
--   * one criteria per process template (1:1) instead of a many-to-many mapping table;
--   * the requirement values move out of the criteria into its references (a standard or drawing, its full
--     reference number, the condition it applies to, the requirement text), each with optional field photos
--     and an optional reference document.
--
-- Existing data is converted, not dropped:
--   * every process template with live mapped criteria gets one criteria row (scope = the process name);
--     a process with a single criteria keeps that criteria's name and code, a process with several is merged
--     into "AC-P<sequence>" named after the process;
--   * a criteria shared by several processes is split per process (code gets a "-<sequence>" suffix);
--   * each old criteria becomes one reference of its new criteria: name = old name, reference no = old code,
--     requirement = description + the old limit (min / max / range / pass-fail) + acceptance text;
--   * criteria that were deleted or mapped to no process cannot exist under the 1:1 rule. The untouched old
--     rows are kept in "legacy_acceptance_criteria" / "legacy_process_criteria_templates" (enums as text) so
--     nothing is lost; drop both tables once the conversion has been checked.
-- Dropped: type, operator, min / max value, unit, acceptance text, method, tools, required, severity, status,
-- description and the soft-delete column.

-- 1. Keep the old rows
CREATE TABLE "legacy_acceptance_criteria" AS
SELECT "id", "code", "name", "description", "acceptance_type"::text AS "acceptance_type", "operator", "min_value", "max_value", "unit",
       "acceptance_text", "method", "tools", "is_required", "severity"::text AS "severity", "status"::text AS "status",
       "created_at", "updated_at", "deleted_at"
FROM "acceptance_criteria";
CREATE TABLE "legacy_process_criteria_templates" AS SELECT * FROM "process_criteria_templates";

-- 2. Stage the conversion (the old tables are dropped before the new ones are created)
CREATE TABLE "_conv_pairs" AS
SELECT m."process_template_id" AS "pt_id",
       pt."name" AS "pt_name",
       pt."sequence_order" AS "pt_seq",
       c."code",
       c."name",
       c."description",
       c."acceptance_type"::text AS "acceptance_type",
       c."min_value",
       c."max_value",
       c."unit",
       c."acceptance_text",
       row_number() OVER (PARTITION BY m."process_template_id" ORDER BY m."sequence_order", c."code") AS "pos",
       count(*) OVER (PARTITION BY m."process_template_id") AS "pt_count",
       count(*) OVER (PARTITION BY c."id") AS "criteria_uses"
FROM "process_criteria_templates" m
JOIN "acceptance_criteria" c ON c."id" = m."criteria_id" AND c."deleted_at" IS NULL
JOIN "process_templates" pt ON pt."id" = m."process_template_id" AND pt."deleted_at" IS NULL;

CREATE TABLE "_conv_criteria" AS
SELECT "pt_id",
       "pt_name",
       CASE WHEN "pt_count" = 1 THEN "name" ELSE "pt_name" END AS "name",
       CASE
         WHEN "pt_count" = 1 AND "criteria_uses" = 1 THEN "code"
         WHEN "pt_count" = 1 THEN "code" || '-' || lpad("pt_seq"::text, 2, '0')
         ELSE 'AC-P' || lpad("pt_seq"::text, 2, '0')
       END AS "base_code"
FROM "_conv_pairs"
WHERE "pos" = 1;

-- 3. Drop the old structure
DROP TABLE "process_criteria_templates";
DROP TABLE "acceptance_criteria";
DROP TYPE "AcceptanceType";
DROP TYPE "CriteriaSeverity";
DROP TYPE "MasterDataStatus";

-- 4. New structure
-- CreateTable
CREATE TABLE "acceptance_criteria" (
    "id" TEXT NOT NULL,
    "process_template_id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "scope" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "acceptance_criteria_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "acceptance_references" (
    "id" TEXT NOT NULL,
    "acceptance_criteria_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "reference_no" TEXT NOT NULL,
    "condition" TEXT,
    "requirement" TEXT NOT NULL,
    "remarks" TEXT,
    "reference_document_id" TEXT,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "acceptance_references_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "acceptance_reference_photos" (
    "id" TEXT NOT NULL,
    "acceptance_reference_id" TEXT NOT NULL,
    "file_storage_id" TEXT NOT NULL,
    "caption" TEXT,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "acceptance_reference_photos_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "acceptance_criteria_process_template_id_key" ON "acceptance_criteria"("process_template_id");
CREATE UNIQUE INDEX "acceptance_criteria_code_key" ON "acceptance_criteria"("code");
CREATE INDEX "acceptance_references_acceptance_criteria_id_idx" ON "acceptance_references"("acceptance_criteria_id");
CREATE INDEX "acceptance_references_reference_document_id_idx" ON "acceptance_references"("reference_document_id");
CREATE INDEX "acceptance_reference_photos_acceptance_reference_id_idx" ON "acceptance_reference_photos"("acceptance_reference_id");
CREATE INDEX "acceptance_reference_photos_file_storage_id_idx" ON "acceptance_reference_photos"("file_storage_id");

-- AddForeignKey
ALTER TABLE "acceptance_criteria" ADD CONSTRAINT "acceptance_criteria_process_template_id_fkey" FOREIGN KEY ("process_template_id") REFERENCES "process_templates"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "acceptance_references" ADD CONSTRAINT "acceptance_references_acceptance_criteria_id_fkey" FOREIGN KEY ("acceptance_criteria_id") REFERENCES "acceptance_criteria"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "acceptance_references" ADD CONSTRAINT "acceptance_references_reference_document_id_fkey" FOREIGN KEY ("reference_document_id") REFERENCES "reference_documents"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "acceptance_reference_photos" ADD CONSTRAINT "acceptance_reference_photos_acceptance_reference_id_fkey" FOREIGN KEY ("acceptance_reference_id") REFERENCES "acceptance_references"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "acceptance_reference_photos" ADD CONSTRAINT "acceptance_reference_photos_file_storage_id_fkey" FOREIGN KEY ("file_storage_id") REFERENCES "file_storages"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- 5. Load the converted data
INSERT INTO "acceptance_criteria" ("id", "process_template_id", "code", "name", "scope", "created_at", "updated_at")
SELECT replace(gen_random_uuid()::text, '-', ''),
       "pt_id",
       CASE WHEN "rn" > 1 THEN "base_code" || '-' || "rn" ELSE "base_code" END,
       "name",
       "pt_name",
       now(),
       now()
FROM (
  SELECT *, row_number() OVER (PARTITION BY "base_code" ORDER BY "pt_id") AS "rn" FROM "_conv_criteria"
) numbered;

INSERT INTO "acceptance_references" ("id", "acceptance_criteria_id", "name", "reference_no", "condition", "requirement", "remarks", "reference_document_id", "sort_order", "created_at", "updated_at")
SELECT replace(gen_random_uuid()::text, '-', ''),
       ac."id",
       p."name",
       p."code",
       NULL,
       COALESCE(
         NULLIF(
           concat_ws(
             ' — ',
             NULLIF(btrim(p."description"), ''),
             CASE p."acceptance_type"
               WHEN 'NUMERIC_MIN' THEN 'Minimum ' || p."min_value"::text || COALESCE(' ' || p."unit", '')
               WHEN 'NUMERIC_MAX' THEN 'Maximum ' || p."max_value"::text || COALESCE(' ' || p."unit", '')
               WHEN 'NUMERIC_RANGE' THEN p."min_value"::text || ' – ' || p."max_value"::text || COALESCE(' ' || p."unit", '')
               WHEN 'PASS_FAIL' THEN 'Pass / Fail'
               ELSE NULL
             END,
             NULLIF(btrim(p."acceptance_text"), '')
           ),
           ''
         ),
         p."name"
       ),
       'Converted from the previous acceptance criteria; set the actual standard and reference number.',
       NULL,
       (p."pos" - 1)::integer,
       now(),
       now()
FROM "_conv_pairs" p
JOIN "acceptance_criteria" ac ON ac."process_template_id" = p."pt_id";

-- 6. Clean up
DROP TABLE "_conv_criteria";
DROP TABLE "_conv_pairs";
