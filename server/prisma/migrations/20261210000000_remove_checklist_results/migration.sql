-- Remove the checklist result feature. Per-process checklist results (checklist_results) are no
-- longer used, so the table and its two enums are dropped.
--
-- DESTRUCTIVE. Back the database up before applying: every checklist result (template and
-- custom items, their PASSED / NOT_CHECKED status, remarks, who checked them and when) is
-- deleted and cannot be recovered. Nothing else references the table, so no other data changes.
-- The acceptance criteria and process criteria templates (master data) are left untouched.

DROP TABLE "checklist_results";

DROP TYPE "ChecklistStatusEnum";
DROP TYPE "ChecklistSourceEnum";
