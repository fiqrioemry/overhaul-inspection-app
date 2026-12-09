-- Remove the TankProject layer. A tank now owns its processes directly (Tank 1 -> N TankProcess)
-- and has a single workflow, and ProcessStatusEnum shrinks to NOT_STARTED, IN_PROGRESS, COMPLETED.
--
-- DESTRUCTIVE. Back the database up before applying. Specifically:
--   * A tank could have several projects, each with its own processes, but a tank can only keep
--     one set now (unique tank_id + process_template_id). Per tank the processes of ONE project
--     are kept: the newest active (PLANNED/IN_PROGRESS/ON_HOLD) project that has processes,
--     otherwise the newest non-cancelled one, otherwise the newest. The processes of every other
--     project are DELETED, with their checklist results. Findings, inspection requests, test
--     records and daily reports that pointed at a deleted process stay but lose that process link
--     (tank_process_id becomes NULL); they keep their tank link.
--   * Processes of soft-deleted projects are deleted the same way.
--   * The tank_projects table is dropped: project no., type, status, schedule dates, description,
--     remarks, contractor / inspection company and the AI extraction metadata are lost. The
--     contractor company name of the kept project is copied to tanks.contractor_name when that
--     is empty.
--   * findings / inspection_requests / daily_reports lose their project_id column.
--   * Process statuses WAITING_REVIEW and REVIEWED become IN_PROGRESS. A dependency that required
--     one of them or IN_PROGRESS now requires COMPLETED (the only meaningful requirement left).

-- ─── 1. Pick the project whose processes each tank keeps ──────────────────────
CREATE TEMP TABLE "_kept_project" AS
SELECT DISTINCT ON (pr."tank_id")
    pr."tank_id",
    pr."id" AS "project_id",
    pr."contractor_company_id"
FROM "tank_projects" pr
WHERE pr."deleted_at" IS NULL
  AND EXISTS (SELECT 1 FROM "tank_processes" tp WHERE tp."project_id" = pr."id")
ORDER BY
    pr."tank_id",
    (pr."status" IN ('PLANNED', 'IN_PROGRESS', 'ON_HOLD')) DESC,
    (pr."status" <> 'CANCELLED') DESC,
    pr."created_at" DESC;

-- ─── 2. Point processes at their tank; drop the ones that cannot be kept ───────
ALTER TABLE "tank_processes" ADD COLUMN "tank_id" TEXT;

UPDATE "tank_processes" tp
SET "tank_id" = k."tank_id"
FROM "_kept_project" k
WHERE tp."project_id" = k."project_id";

DELETE FROM "tank_processes" WHERE "tank_id" IS NULL;

-- Keep the contractor the project recorded, as free text on the tank.
UPDATE "tanks" t
SET "contractor_name" = c."name"
FROM "_kept_project" k
JOIN "companies" c ON c."id" = k."contractor_company_id"
WHERE t."id" = k."tank_id" AND t."contractor_name" IS NULL;

DROP TABLE "_kept_project";

-- ─── 3. Swap the ownership column and its constraints ──────────────────────────
ALTER TABLE "tank_processes" ALTER COLUMN "tank_id" SET NOT NULL;

ALTER TABLE "tank_processes" DROP CONSTRAINT "tank_processes_project_id_fkey";
DROP INDEX "tank_processes_project_id_process_template_id_key";
DROP INDEX "tank_processes_project_id_idx";
ALTER TABLE "tank_processes" DROP COLUMN "project_id";

CREATE UNIQUE INDEX "tank_processes_tank_id_process_template_id_key" ON "tank_processes"("tank_id", "process_template_id");
CREATE INDEX "tank_processes_tank_id_idx" ON "tank_processes"("tank_id");
ALTER TABLE "tank_processes" ADD CONSTRAINT "tank_processes_tank_id_fkey" FOREIGN KEY ("tank_id") REFERENCES "tanks"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ─── 4. Remove the project link from the other tables ──────────────────────────
ALTER TABLE "findings" DROP CONSTRAINT "findings_project_id_fkey";
DROP INDEX "findings_project_id_idx";
ALTER TABLE "findings" DROP COLUMN "project_id";

ALTER TABLE "inspection_requests" DROP CONSTRAINT "inspection_requests_project_id_fkey";
DROP INDEX "inspection_requests_project_id_idx";
ALTER TABLE "inspection_requests" DROP COLUMN "project_id";

ALTER TABLE "daily_reports" DROP CONSTRAINT "daily_reports_project_id_fkey";
DROP INDEX "daily_reports_project_id_idx";
ALTER TABLE "daily_reports" DROP COLUMN "project_id";

-- ─── 5. Drop the project table and its enums ───────────────────────────────────
DROP TABLE "tank_projects";
DROP TYPE "TankProjectTypeEnum";
DROP TYPE "TankProjectStatusEnum";

-- ─── 6. ProcessStatusEnum: NOT_STARTED, IN_PROGRESS, COMPLETED ─────────────────
ALTER TABLE "tank_processes" ALTER COLUMN "status" DROP DEFAULT;
ALTER TABLE "process_dependencies" ALTER COLUMN "required_status" DROP DEFAULT;

ALTER TYPE "ProcessStatusEnum" RENAME TO "ProcessStatusEnum_old";
CREATE TYPE "ProcessStatusEnum" AS ENUM ('NOT_STARTED', 'IN_PROGRESS', 'COMPLETED');

ALTER TABLE "tank_processes"
  ALTER COLUMN "status" TYPE "ProcessStatusEnum" USING (
    CASE "status"::text
      WHEN 'WAITING_REVIEW' THEN 'IN_PROGRESS'
      WHEN 'REVIEWED' THEN 'IN_PROGRESS'
      ELSE "status"::text
    END::"ProcessStatusEnum"
  );
ALTER TABLE "process_dependencies"
  ALTER COLUMN "required_status" TYPE "ProcessStatusEnum" USING ('COMPLETED'::"ProcessStatusEnum");

DROP TYPE "ProcessStatusEnum_old";

ALTER TABLE "tank_processes" ALTER COLUMN "status" SET DEFAULT 'NOT_STARTED';
ALTER TABLE "process_dependencies" ALTER COLUMN "required_status" SET DEFAULT 'COMPLETED';
