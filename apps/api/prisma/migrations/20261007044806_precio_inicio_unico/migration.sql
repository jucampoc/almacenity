-- DropIndex
DROP INDEX "precios_producto_id_vigente_desde_idx";

-- CreateIndex
CREATE UNIQUE INDEX "precios_producto_id_vigente_desde_key" ON "precios"("producto_id", "vigente_desde");

