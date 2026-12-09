-- DailyReport.description is rich text (HTML) from now on, edited with the same editor as remarks.
-- No column change: the column is already text. Existing values were plain text (the old
-- titles), so wrap them as one escaped paragraph; otherwise the client would render stray
-- characters such as "<" or "&" as markup. Rows that already hold HTML are left alone, which
-- keeps this safe to run twice.
UPDATE "daily_reports"
SET "description" = '<p>' || replace(replace(replace("description", '&', '&amp;'), '<', '&lt;'), '>', '&gt;') || '</p>'
WHERE "description" !~ '^\s*<(p|ul|ol)[ >]';
