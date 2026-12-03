-- AlterTable
ALTER TABLE "incidencias" ADD COLUMN     "number" SERIAL NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX "incidencias_number_key" ON "incidencias"("number");

