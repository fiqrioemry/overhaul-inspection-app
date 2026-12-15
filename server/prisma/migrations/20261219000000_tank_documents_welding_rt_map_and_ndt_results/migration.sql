-- Tank documents: Welding Map and RT Map become one list, Welding And RT Map, and NDT Results is
-- added as a new list.
--
-- Rows already uploaded as WELDING_MAP or RT_MAP all become WELDING_RT_MAP and keep their files.
-- sort_order is per category, so the two old lists would collide; each tank's rows are renumbered
-- 0, 1, 2... with the former Welding Map files first, then the RT Map files, each in its old order.
UPDATE "tank_attachments" AS ta
SET "sort_order" = ranked.new_order
FROM (
  SELECT "id",
         ROW_NUMBER() OVER (PARTITION BY "tank_id" ORDER BY ("category" = 'RT_MAP'), "sort_order", "created_at", "id") - 1 AS new_order
  FROM "tank_attachments"
  WHERE "category" IN ('WELDING_MAP', 'RT_MAP')
) AS ranked
WHERE ta."id" = ranked."id";

-- Postgres cannot drop enum values, so the type is replaced.
CREATE TYPE "TankDocumentCategory_new" AS ENUM ('SHOP_DRAWING', 'WELDING_RT_MAP', 'NDT_RESULT', 'OTHER');

ALTER TABLE "tank_attachments" ALTER COLUMN "category" DROP DEFAULT;
ALTER TABLE "tank_attachments"
  ALTER COLUMN "category" TYPE "TankDocumentCategory_new"
  USING (
    CASE "category"::text
      WHEN 'WELDING_MAP' THEN 'WELDING_RT_MAP'
      WHEN 'RT_MAP' THEN 'WELDING_RT_MAP'
      ELSE "category"::text
    END
  )::"TankDocumentCategory_new";
ALTER TABLE "tank_attachments" ALTER COLUMN "category" SET DEFAULT 'OTHER';

DROP TYPE "TankDocumentCategory";
ALTER TYPE "TankDocumentCategory_new" RENAME TO "TankDocumentCategory";
