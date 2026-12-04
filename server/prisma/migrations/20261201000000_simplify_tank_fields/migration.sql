-- CreateEnum
CREATE TYPE "TankCategoryEnum" AS ENUM ('OVERHAUL', 'NON_OVERHAUL');

-- AlterTable: add the new columns
ALTER TABLE "tanks"
  ADD COLUMN "category" "TankCategoryEnum" NOT NULL DEFAULT 'NON_OVERHAUL',
  ADD COLUMN "qc_inspector" TEXT,
  ADD COLUMN "contractor_name" TEXT;

-- Backfill category from asset_status before it is dropped. UNDER_OVERHAUL maps to OVERHAUL;
-- OPERATIONAL, OUT_OF_SERVICE and DECOMMISSIONED keep the NON_OVERHAUL default.
UPDATE "tanks" SET "category" = 'OVERHAUL' WHERE "asset_status" = 'UNDER_OVERHAUL';

-- DropIndex
DROP INDEX "tanks_asset_status_idx";

-- AlterTable: drop the removed columns (destructive: their data is discarded)
ALTER TABLE "tanks"
  DROP COLUMN "asset_status",
  DROP COLUMN "tank_name",
  DROP COLUMN "bottom_plate_dimension",
  DROP COLUMN "has_steam_coil";

-- DropEnum
DROP TYPE "TankAssetStatusEnum";

-- CreateIndex
CREATE INDEX "tanks_category_idx" ON "tanks"("category");
