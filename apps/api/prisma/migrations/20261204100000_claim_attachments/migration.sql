-- CreateTable
CREATE TABLE "adjuntos_reclamo" (
    "id" UUID NOT NULL,
    "claim_id" UUID NOT NULL,
    "storage_key" TEXT NOT NULL,
    "mime_type" VARCHAR(50) NOT NULL,
    "size_bytes" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "adjuntos_reclamo_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "adjuntos_reclamo_claim_id_idx" ON "adjuntos_reclamo"("claim_id");

-- AddForeignKey
ALTER TABLE "adjuntos_reclamo" ADD CONSTRAINT "adjuntos_reclamo_claim_id_fkey" FOREIGN KEY ("claim_id") REFERENCES "reclamos"("id") ON DELETE CASCADE ON UPDATE CASCADE;

