-- AlterTable
ALTER TABLE "clientes" ADD COLUMN     "empresa_id" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "categorias" ADD COLUMN     "empresa_id" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "cuartos" ADD COLUMN     "empresa_id" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "ubicaciones" ADD COLUMN     "empresa_id" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "productos" ADD COLUMN     "empresa_id" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "variantes" ADD COLUMN     "empresa_id" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "producto_fotos" ADD COLUMN     "empresa_id" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "precios" ADD COLUMN     "empresa_id" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "movimientos_inventario" ADD COLUMN     "empresa_id" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "pedidos" ADD COLUMN     "empresa_id" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "pedido_detalles" ADD COLUMN     "empresa_id" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "facturas" ADD COLUMN     "empresa_id" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "factura_cuotas" ADD COLUMN     "empresa_id" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "pagos" ADD COLUMN     "empresa_id" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "cuadres_efectivo" ADD COLUMN     "empresa_id" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "excepciones_pago" ADD COLUMN     "empresa_id" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "excepciones_pago_eventos" ADD COLUMN     "empresa_id" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "reembolsos_pago" ADD COLUMN     "empresa_id" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "devoluciones" ADD COLUMN     "empresa_id" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "devolucion_fotos" ADD COLUMN     "empresa_id" INTEGER NOT NULL DEFAULT 1;

-- CreateIndex
CREATE INDEX "clientes_empresa_id_idx" ON "clientes"("empresa_id");

-- CreateIndex
CREATE INDEX "categorias_empresa_id_idx" ON "categorias"("empresa_id");

-- CreateIndex
CREATE INDEX "cuartos_empresa_id_idx" ON "cuartos"("empresa_id");

-- CreateIndex
CREATE INDEX "ubicaciones_empresa_id_idx" ON "ubicaciones"("empresa_id");

-- CreateIndex
CREATE INDEX "productos_empresa_id_idx" ON "productos"("empresa_id");

-- CreateIndex
CREATE INDEX "variantes_empresa_id_idx" ON "variantes"("empresa_id");

-- CreateIndex
CREATE INDEX "producto_fotos_empresa_id_idx" ON "producto_fotos"("empresa_id");

-- CreateIndex
CREATE INDEX "precios_empresa_id_idx" ON "precios"("empresa_id");

-- CreateIndex
CREATE INDEX "movimientos_inventario_empresa_id_idx" ON "movimientos_inventario"("empresa_id");

-- CreateIndex
CREATE INDEX "pedidos_empresa_id_idx" ON "pedidos"("empresa_id");

-- CreateIndex
CREATE INDEX "pedido_detalles_empresa_id_idx" ON "pedido_detalles"("empresa_id");

-- CreateIndex
CREATE INDEX "facturas_empresa_id_idx" ON "facturas"("empresa_id");

-- CreateIndex
CREATE INDEX "factura_cuotas_empresa_id_idx" ON "factura_cuotas"("empresa_id");

-- CreateIndex
CREATE INDEX "pagos_empresa_id_idx" ON "pagos"("empresa_id");

-- CreateIndex
CREATE INDEX "cuadres_efectivo_empresa_id_idx" ON "cuadres_efectivo"("empresa_id");

-- CreateIndex
CREATE INDEX "excepciones_pago_empresa_id_idx" ON "excepciones_pago"("empresa_id");

-- CreateIndex
CREATE INDEX "excepciones_pago_eventos_empresa_id_idx" ON "excepciones_pago_eventos"("empresa_id");

-- CreateIndex
CREATE INDEX "reembolsos_pago_empresa_id_idx" ON "reembolsos_pago"("empresa_id");

-- CreateIndex
CREATE INDEX "devoluciones_empresa_id_idx" ON "devoluciones"("empresa_id");

-- CreateIndex
CREATE INDEX "devolucion_fotos_empresa_id_idx" ON "devolucion_fotos"("empresa_id");

-- AddForeignKey
ALTER TABLE "clientes" ADD CONSTRAINT "clientes_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "categorias" ADD CONSTRAINT "categorias_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "cuartos" ADD CONSTRAINT "cuartos_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ubicaciones" ADD CONSTRAINT "ubicaciones_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "productos" ADD CONSTRAINT "productos_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "variantes" ADD CONSTRAINT "variantes_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "producto_fotos" ADD CONSTRAINT "producto_fotos_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "precios" ADD CONSTRAINT "precios_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "movimientos_inventario" ADD CONSTRAINT "movimientos_inventario_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "pedidos" ADD CONSTRAINT "pedidos_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "pedido_detalles" ADD CONSTRAINT "pedido_detalles_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "facturas" ADD CONSTRAINT "facturas_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "factura_cuotas" ADD CONSTRAINT "factura_cuotas_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "pagos" ADD CONSTRAINT "pagos_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "cuadres_efectivo" ADD CONSTRAINT "cuadres_efectivo_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "excepciones_pago" ADD CONSTRAINT "excepciones_pago_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "excepciones_pago_eventos" ADD CONSTRAINT "excepciones_pago_eventos_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "reembolsos_pago" ADD CONSTRAINT "reembolsos_pago_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "devoluciones" ADD CONSTRAINT "devoluciones_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "devolucion_fotos" ADD CONSTRAINT "devolucion_fotos_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

