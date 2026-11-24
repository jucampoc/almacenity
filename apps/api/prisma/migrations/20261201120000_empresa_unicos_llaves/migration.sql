-- DropForeignKey
ALTER TABLE "ubicaciones" DROP CONSTRAINT "ubicaciones_cuarto_fkey";

-- DropForeignKey
ALTER TABLE "productos" DROP CONSTRAINT "productos_categoria_id_fkey";

-- DropForeignKey
ALTER TABLE "productos" DROP CONSTRAINT "productos_ubicacion_id_fkey";

-- DropForeignKey
ALTER TABLE "variantes" DROP CONSTRAINT "variantes_producto_id_fkey";

-- DropForeignKey
ALTER TABLE "producto_fotos" DROP CONSTRAINT "producto_fotos_producto_id_fkey";

-- DropForeignKey
ALTER TABLE "producto_fotos" DROP CONSTRAINT "producto_fotos_variante_id_fkey";

-- DropForeignKey
ALTER TABLE "precios" DROP CONSTRAINT "precios_producto_id_fkey";

-- DropForeignKey
ALTER TABLE "movimientos_inventario" DROP CONSTRAINT "movimientos_inventario_variante_id_fkey";

-- DropForeignKey
ALTER TABLE "movimientos_inventario" DROP CONSTRAINT "movimientos_inventario_pedido_id_fkey";

-- DropForeignKey
ALTER TABLE "pedidos" DROP CONSTRAINT "pedidos_cliente_id_fkey";

-- DropForeignKey
ALTER TABLE "pedido_detalles" DROP CONSTRAINT "pedido_detalles_pedido_id_fkey";

-- DropForeignKey
ALTER TABLE "pedido_detalles" DROP CONSTRAINT "pedido_detalles_variante_id_fkey";

-- DropForeignKey
ALTER TABLE "facturas" DROP CONSTRAINT "facturas_pedido_id_fkey";

-- DropForeignKey
ALTER TABLE "factura_cuotas" DROP CONSTRAINT "factura_cuotas_factura_id_fkey";

-- DropForeignKey
ALTER TABLE "pagos" DROP CONSTRAINT "pagos_factura_id_fkey";

-- DropForeignKey
ALTER TABLE "pagos" DROP CONSTRAINT "pagos_cuadre_id_fkey";

-- DropForeignKey
ALTER TABLE "excepciones_pago" DROP CONSTRAINT "excepciones_pago_pago_id_factura_id_fkey";

-- DropForeignKey
ALTER TABLE "excepciones_pago" DROP CONSTRAINT "excepciones_pago_factura_id_fkey";

-- DropForeignKey
ALTER TABLE "excepciones_pago_eventos" DROP CONSTRAINT "excepciones_pago_eventos_excepcion_id_fkey";

-- DropForeignKey
ALTER TABLE "reembolsos_pago" DROP CONSTRAINT "reembolsos_pago_pago_id_fkey";

-- DropForeignKey
ALTER TABLE "reembolsos_pago" DROP CONSTRAINT "reembolsos_pago_excepcion_id_pago_id_fkey";

-- DropForeignKey
ALTER TABLE "reembolsos_pago" DROP CONSTRAINT "reembolsos_pago_evento_id_excepcion_id_fkey";

-- DropForeignKey
ALTER TABLE "devoluciones" DROP CONSTRAINT "devoluciones_pedido_detalle_id_fkey";

-- DropForeignKey
ALTER TABLE "devolucion_fotos" DROP CONSTRAINT "devolucion_fotos_devolucion_id_fkey";

-- DropIndex
DROP INDEX "categorias_nombre_key";

-- DropIndex
DROP INDEX "cuartos_nombre_key";

-- DropIndex
DROP INDEX "ubicaciones_cuarto_caja_key";

-- DropIndex
DROP INDEX "productos_codigo_key";

-- DropIndex
DROP INDEX "variantes_codigo_key";

-- DropIndex
DROP INDEX "pagos_id_factura_id_key";

-- DropIndex
DROP INDEX "excepciones_pago_pago_id_factura_id_key";

-- DropIndex
DROP INDEX "excepciones_pago_id_pago_id_key";

-- DropIndex
DROP INDEX "excepciones_pago_eventos_id_excepcion_id_key";

-- DropIndex
DROP INDEX "reembolsos_pago_excepcion_id_pago_id_key";

-- DropIndex
DROP INDEX "reembolsos_pago_evento_id_excepcion_id_key";

-- CreateIndex
CREATE UNIQUE INDEX "clientes_empresa_id_id_key" ON "clientes"("empresa_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "categorias_empresa_id_id_key" ON "categorias"("empresa_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "categorias_nombre_key" ON "categorias"("empresa_id", "nombre");

-- CreateIndex
CREATE UNIQUE INDEX "cuartos_nombre_key" ON "cuartos"("empresa_id", "nombre");

-- CreateIndex
CREATE UNIQUE INDEX "ubicaciones_empresa_id_id_key" ON "ubicaciones"("empresa_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "ubicaciones_cuarto_caja_key" ON "ubicaciones"("empresa_id", "cuarto", "caja");

-- CreateIndex
CREATE UNIQUE INDEX "productos_empresa_id_id_key" ON "productos"("empresa_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "productos_codigo_key" ON "productos"("empresa_id", "codigo");

-- CreateIndex
CREATE UNIQUE INDEX "variantes_empresa_id_id_key" ON "variantes"("empresa_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "variantes_codigo_key" ON "variantes"("empresa_id", "codigo");

-- CreateIndex
CREATE UNIQUE INDEX "pedidos_empresa_id_id_key" ON "pedidos"("empresa_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "pedido_detalles_empresa_id_id_key" ON "pedido_detalles"("empresa_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "facturas_empresa_id_id_key" ON "facturas"("empresa_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "facturas_empresa_id_pedido_id_key" ON "facturas"("empresa_id", "pedido_id");

-- CreateIndex
CREATE UNIQUE INDEX "pagos_empresa_id_id_key" ON "pagos"("empresa_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "pagos_empresa_id_id_factura_id_key" ON "pagos"("empresa_id", "id", "factura_id");

-- CreateIndex
CREATE UNIQUE INDEX "cuadres_efectivo_empresa_id_id_key" ON "cuadres_efectivo"("empresa_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "excepciones_pago_empresa_id_pago_id_factura_id_key" ON "excepciones_pago"("empresa_id", "pago_id", "factura_id");

-- CreateIndex
CREATE UNIQUE INDEX "excepciones_pago_empresa_id_id_key" ON "excepciones_pago"("empresa_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "excepciones_pago_empresa_id_id_pago_id_key" ON "excepciones_pago"("empresa_id", "id", "pago_id");

-- CreateIndex
CREATE UNIQUE INDEX "excepciones_pago_eventos_empresa_id_id_excepcion_id_key" ON "excepciones_pago_eventos"("empresa_id", "id", "excepcion_id");

-- CreateIndex
CREATE UNIQUE INDEX "reembolsos_pago_empresa_id_pago_id_key" ON "reembolsos_pago"("empresa_id", "pago_id");

-- CreateIndex
CREATE UNIQUE INDEX "reembolsos_pago_empresa_id_excepcion_id_pago_id_key" ON "reembolsos_pago"("empresa_id", "excepcion_id", "pago_id");

-- CreateIndex
CREATE UNIQUE INDEX "reembolsos_pago_empresa_id_evento_id_excepcion_id_key" ON "reembolsos_pago"("empresa_id", "evento_id", "excepcion_id");

-- CreateIndex
CREATE UNIQUE INDEX "devoluciones_empresa_id_id_key" ON "devoluciones"("empresa_id", "id");

-- DropIndex
DROP INDEX "categorias_nombre_minusculas_key";

-- CreateIndex
CREATE UNIQUE INDEX "categorias_nombre_minusculas_key" ON "categorias" ("empresa_id", lower("nombre"));

-- AddForeignKey
ALTER TABLE "ubicaciones" ADD CONSTRAINT "ubicaciones_cuarto_fkey" FOREIGN KEY ("empresa_id", "cuarto") REFERENCES "cuartos"("empresa_id", "nombre") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "productos" ADD CONSTRAINT "productos_categoria_id_fkey" FOREIGN KEY ("empresa_id", "categoria_id") REFERENCES "categorias"("empresa_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "productos" ADD CONSTRAINT "productos_ubicacion_id_fkey" FOREIGN KEY ("empresa_id", "ubicacion_id") REFERENCES "ubicaciones"("empresa_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "variantes" ADD CONSTRAINT "variantes_producto_id_fkey" FOREIGN KEY ("empresa_id", "producto_id") REFERENCES "productos"("empresa_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "producto_fotos" ADD CONSTRAINT "producto_fotos_producto_id_fkey" FOREIGN KEY ("empresa_id", "producto_id") REFERENCES "productos"("empresa_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "producto_fotos" ADD CONSTRAINT "producto_fotos_variante_id_fkey" FOREIGN KEY ("empresa_id", "variante_id") REFERENCES "variantes"("empresa_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "precios" ADD CONSTRAINT "precios_producto_id_fkey" FOREIGN KEY ("empresa_id", "producto_id") REFERENCES "productos"("empresa_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "movimientos_inventario" ADD CONSTRAINT "movimientos_inventario_variante_id_fkey" FOREIGN KEY ("empresa_id", "variante_id") REFERENCES "variantes"("empresa_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "movimientos_inventario" ADD CONSTRAINT "movimientos_inventario_pedido_id_fkey" FOREIGN KEY ("empresa_id", "pedido_id") REFERENCES "pedidos"("empresa_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "pedidos" ADD CONSTRAINT "pedidos_cliente_id_fkey" FOREIGN KEY ("empresa_id", "cliente_id") REFERENCES "clientes"("empresa_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "pedido_detalles" ADD CONSTRAINT "pedido_detalles_pedido_id_fkey" FOREIGN KEY ("empresa_id", "pedido_id") REFERENCES "pedidos"("empresa_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "pedido_detalles" ADD CONSTRAINT "pedido_detalles_variante_id_fkey" FOREIGN KEY ("empresa_id", "variante_id") REFERENCES "variantes"("empresa_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "facturas" ADD CONSTRAINT "facturas_pedido_id_fkey" FOREIGN KEY ("empresa_id", "pedido_id") REFERENCES "pedidos"("empresa_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "factura_cuotas" ADD CONSTRAINT "factura_cuotas_factura_id_fkey" FOREIGN KEY ("empresa_id", "factura_id") REFERENCES "facturas"("empresa_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "pagos" ADD CONSTRAINT "pagos_factura_id_fkey" FOREIGN KEY ("empresa_id", "factura_id") REFERENCES "facturas"("empresa_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "pagos" ADD CONSTRAINT "pagos_cuadre_id_fkey" FOREIGN KEY ("empresa_id", "cuadre_id") REFERENCES "cuadres_efectivo"("empresa_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "excepciones_pago" ADD CONSTRAINT "excepciones_pago_pago_id_factura_id_fkey" FOREIGN KEY ("empresa_id", "pago_id", "factura_id") REFERENCES "pagos"("empresa_id", "id", "factura_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "excepciones_pago" ADD CONSTRAINT "excepciones_pago_factura_id_fkey" FOREIGN KEY ("empresa_id", "factura_id") REFERENCES "facturas"("empresa_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "excepciones_pago_eventos" ADD CONSTRAINT "excepciones_pago_eventos_excepcion_id_fkey" FOREIGN KEY ("empresa_id", "excepcion_id") REFERENCES "excepciones_pago"("empresa_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "reembolsos_pago" ADD CONSTRAINT "reembolsos_pago_pago_id_fkey" FOREIGN KEY ("empresa_id", "pago_id") REFERENCES "pagos"("empresa_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "reembolsos_pago" ADD CONSTRAINT "reembolsos_pago_excepcion_id_pago_id_fkey" FOREIGN KEY ("empresa_id", "excepcion_id", "pago_id") REFERENCES "excepciones_pago"("empresa_id", "id", "pago_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "reembolsos_pago" ADD CONSTRAINT "reembolsos_pago_evento_id_excepcion_id_fkey" FOREIGN KEY ("empresa_id", "evento_id", "excepcion_id") REFERENCES "excepciones_pago_eventos"("empresa_id", "id", "excepcion_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "devoluciones" ADD CONSTRAINT "devoluciones_pedido_detalle_id_fkey" FOREIGN KEY ("empresa_id", "pedido_detalle_id") REFERENCES "pedido_detalles"("empresa_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "devolucion_fotos" ADD CONSTRAINT "devolucion_fotos_devolucion_id_fkey" FOREIGN KEY ("empresa_id", "devolucion_id") REFERENCES "devoluciones"("empresa_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;
