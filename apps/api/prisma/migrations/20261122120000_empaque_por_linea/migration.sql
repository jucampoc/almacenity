-- AlterTable
ALTER TABLE "pedido_detalles" ADD COLUMN     "empacada" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "empacada_por" INTEGER,
ADD COLUMN     "fecha_empacada" TIMESTAMPTZ(3);

-- CreateIndex
CREATE INDEX "pedido_detalles_empacada_por_idx" ON "pedido_detalles"("empacada_por");

-- AddForeignKey
ALTER TABLE "pedido_detalles" ADD CONSTRAINT "pedido_detalles_empacada_por_fkey" FOREIGN KEY ("empacada_por") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddCheckConstraint
ALTER TABLE "pedido_detalles" ADD CONSTRAINT "pedido_detalles_empacada_consistente_check" CHECK (
  ("empacada" AND "empacada_por" IS NOT NULL AND "fecha_empacada" IS NOT NULL)
  OR (NOT "empacada" AND "empacada_por" IS NULL AND "fecha_empacada" IS NULL)
);
