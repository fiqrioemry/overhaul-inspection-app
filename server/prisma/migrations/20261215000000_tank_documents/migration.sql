-- Tank documents (Shop Drawing, Welding Map, RT Map): tank_attachments gains a category and an
-- editable display name. Every existing row was uploaded while creating a tank (source material
-- for the AI extraction), so it becomes OTHER, which the tank page does not list.
CREATE TYPE "TankDocumentCategory" AS ENUM ('SHOP_DRAWING', 'WELDING_MAP', 'RT_MAP', 'OTHER');

ALTER TABLE "tank_attachments" ADD COLUMN "category" "TankDocumentCategory" NOT NULL DEFAULT 'OTHER';
ALTER TABLE "tank_attachments" ADD COLUMN "name" TEXT;

CREATE INDEX "tank_attachments_tank_id_category_idx" ON "tank_attachments"("tank_id", "category");
