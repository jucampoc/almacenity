-- AlterTable
ALTER TABLE "pedidos" ADD COLUMN     "clave_idempotencia" TEXT,
ADD COLUMN     "nota" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "pedidos_clave_idempotencia_key" ON "pedidos"("clave_idempotencia");

