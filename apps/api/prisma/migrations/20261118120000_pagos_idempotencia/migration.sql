-- AlterTable
ALTER TABLE "pagos" ADD COLUMN     "clave_idempotencia" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "pagos_clave_idempotencia_key" ON "pagos"("clave_idempotencia");
