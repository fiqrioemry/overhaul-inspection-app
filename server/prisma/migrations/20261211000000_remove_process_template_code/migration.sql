-- Remove process_templates.code. A process template is identified by its name; the code was only
-- a label and nothing else references it.
--
-- DESTRUCTIVE (small). Back the database up before applying: the template codes (e.g. PT-001)
-- and their unique index are dropped and cannot be recovered. No other data changes.

DROP INDEX IF EXISTS "process_templates_code_key";

ALTER TABLE "process_templates" DROP COLUMN "code";
