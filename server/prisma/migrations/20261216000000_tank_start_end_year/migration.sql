-- Optional start and finish year of the work on a tank. Existing tanks keep NULL (unknown).
ALTER TABLE "tanks" ADD COLUMN "start_year" INTEGER;
ALTER TABLE "tanks" ADD COLUMN "end_year" INTEGER;
