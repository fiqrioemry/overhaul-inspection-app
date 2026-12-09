-- TankProcess.name / type were copies of ProcessTemplate.name / type taken at creation time, so
-- renaming a template left every existing tank process showing the old name. They are now read
-- through the processTemplate relation only; status, dates and remarks stay per tank process.
ALTER TABLE "tank_processes" DROP COLUMN "name";
ALTER TABLE "tank_processes" DROP COLUMN "type";
