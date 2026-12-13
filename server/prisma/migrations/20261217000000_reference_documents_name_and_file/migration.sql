-- Reference documents become plain uploads: a name and one file.
-- Existing rows keep their title as the name (and have no file until one is attached);
-- code, type, revision, issuer, URL and status are dropped.

-- Acceptance criteria no longer link to reference documents.
DROP TABLE "criteria_references";

-- AlterTable
ALTER TABLE "reference_documents" RENAME COLUMN "title" TO "name";
ALTER TABLE "reference_documents"
  DROP COLUMN "code",
  DROP COLUMN "document_type",
  DROP COLUMN "revision",
  DROP COLUMN "issuer",
  DROP COLUMN "file_url",
  DROP COLUMN "status",
  ADD COLUMN "file_storage_id" TEXT;

-- DropEnum
DROP TYPE "DocumentType";

-- CreateIndex
CREATE INDEX "reference_documents_name_idx" ON "reference_documents"("name");
CREATE INDEX "reference_documents_file_storage_id_idx" ON "reference_documents"("file_storage_id");

-- AddForeignKey
ALTER TABLE "reference_documents" ADD CONSTRAINT "reference_documents_file_storage_id_fkey" FOREIGN KEY ("file_storage_id") REFERENCES "file_storages"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
