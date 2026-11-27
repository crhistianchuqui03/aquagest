-- DropIndex
DROP INDEX "notificaciones_user_id_created_at_idx";

-- DropIndex
DROP INDEX "notificaciones_outage_id_user_id_channel_key";

-- AlterTable
ALTER TABLE "cortes_programados" ADD COLUMN     "cancel_reason" TEXT,
ADD COLUMN     "is_emergency" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "notificaciones" ADD COLUMN     "dedupe_key" VARCHAR(120) NOT NULL;

-- CreateTable
CREATE TABLE "push_subscriptions" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "endpoint" TEXT NOT NULL,
    "p256dh" VARCHAR(200) NOT NULL,
    "auth" VARCHAR(100) NOT NULL,
    "user_agent" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_used_at" TIMESTAMP(3),

    CONSTRAINT "push_subscriptions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "system_settings" (
    "key" VARCHAR(100) NOT NULL,
    "value" JSONB NOT NULL,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "system_settings_pkey" PRIMARY KEY ("key")
);

-- CreateIndex
CREATE UNIQUE INDEX "push_subscriptions_endpoint_key" ON "push_subscriptions"("endpoint");

-- CreateIndex
CREATE INDEX "push_subscriptions_user_id_idx" ON "push_subscriptions"("user_id");

-- CreateIndex
CREATE INDEX "notificaciones_user_id_channel_created_at_idx" ON "notificaciones"("user_id", "channel", "created_at");

-- CreateIndex
CREATE INDEX "notificaciones_outage_id_idx" ON "notificaciones"("outage_id");

-- CreateIndex
CREATE UNIQUE INDEX "notificaciones_user_id_channel_dedupe_key_key" ON "notificaciones"("user_id", "channel", "dedupe_key");

-- AddForeignKey
ALTER TABLE "push_subscriptions" ADD CONSTRAINT "push_subscriptions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "usuarios"("id") ON DELETE CASCADE ON UPDATE CASCADE;

