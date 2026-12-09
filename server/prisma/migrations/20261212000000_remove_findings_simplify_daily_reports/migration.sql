-- Remove the Finding feature and simplify daily_reports.
--
-- DESTRUCTIVE. Back the database up before applying. Specifically:
--   * The findings table is dropped together with enums FindingStatusEnum and SeverityEnum:
--     every finding (number, title, description, location, severity, status, blocking flag,
--     who created / closed it and when) is deleted and cannot be recovered.
--   * Notifications and notification settings of the removed types FINDING_CREATED and
--     FINDING_STATUS_UPDATED are deleted, then NotificationType is recreated without them.
--   * daily_reports: activity_type (and enum DailyActivityTypeEnum) and recommendation are
--     dropped; their values are lost. The old description (long text) becomes remarks, and the
--     old title becomes description, so no report text is lost other than the recommendation.

-- ── Findings ────────────────────────────────────────────────────────────────────────────────
DROP TABLE "findings";
DROP TYPE "FindingStatusEnum";
DROP TYPE "SeverityEnum";

-- ── Notification types ──────────────────────────────────────────────────────────────────────
DELETE FROM "notifications" WHERE "type"::text IN ('FINDING_CREATED', 'FINDING_STATUS_UPDATED');
DELETE FROM "notification_settings" WHERE "type"::text IN ('FINDING_CREATED', 'FINDING_STATUS_UPDATED');

CREATE TYPE "NotificationType_new" AS ENUM ('INSPECTION_ASSIGNED', 'INSPECTION_REMINDER', 'INSPECTION_REVIEW_REQUESTED', 'INSPECTION_REVIEWED', 'TANK_CREATED', 'PROCESS_STATUS_UPDATED', 'DAILY_REPORT_CREATED', 'TEST_RESULT_UPDATED', 'RADIOGRAPHY_RESULT_UPDATED', 'FILE_UPLOADED', 'USER_CREATED', 'EMAIL_VERIFICATION', 'PASSWORD_RESET');
ALTER TABLE "notification_settings" ALTER COLUMN "type" TYPE "NotificationType_new" USING ("type"::text::"NotificationType_new");
ALTER TABLE "notifications" ALTER COLUMN "type" TYPE "NotificationType_new" USING ("type"::text::"NotificationType_new");
ALTER TYPE "NotificationType" RENAME TO "NotificationType_old";
ALTER TYPE "NotificationType_new" RENAME TO "NotificationType";
DROP TYPE "NotificationType_old";

-- ── Daily reports ───────────────────────────────────────────────────────────────────────────
-- Order matters: free the name "description" (old long text -> remarks) before the old title
-- takes it.
ALTER TABLE "daily_reports" RENAME COLUMN "description" TO "remarks";
ALTER TABLE "daily_reports" ALTER COLUMN "remarks" DROP NOT NULL;
ALTER TABLE "daily_reports" RENAME COLUMN "title" TO "description";
ALTER TABLE "daily_reports" DROP COLUMN "activity_type";
ALTER TABLE "daily_reports" DROP COLUMN "recommendation";
DROP TYPE "DailyActivityTypeEnum";
