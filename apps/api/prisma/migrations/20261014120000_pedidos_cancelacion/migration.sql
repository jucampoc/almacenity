-- AlterTable
ALTER TABLE "pedidos" ADD COLUMN     "cancelado_por" INTEGER,
ADD COLUMN     "fecha_cancelacion" TIMESTAMPTZ(3),
ADD COLUMN     "motivo_cancelacion" TEXT;

-- CreateIndex
CREATE INDEX "pedidos_cancelado_por_idx" ON "pedidos"("cancelado_por");

-- AddForeignKey
ALTER TABLE "pedidos" ADD CONSTRAINT "pedidos_cancelado_por_fkey" FOREIGN KEY ("cancelado_por") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

