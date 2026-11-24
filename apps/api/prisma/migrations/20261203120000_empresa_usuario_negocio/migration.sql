-- DropForeignKey
ALTER TABLE "clientes" DROP CONSTRAINT "clientes_usuario_id_fkey";

-- DropForeignKey
ALTER TABLE "precios" DROP CONSTRAINT "precios_usuario_id_fkey";

-- DropForeignKey
ALTER TABLE "movimientos_inventario" DROP CONSTRAINT "movimientos_inventario_usuario_id_fkey";

-- DropForeignKey
ALTER TABLE "pedidos" DROP CONSTRAINT "pedidos_distribuidor_id_fkey";

-- DropForeignKey
ALTER TABLE "pedidos" DROP CONSTRAINT "pedidos_empacador_id_fkey";

-- DropForeignKey
ALTER TABLE "pedidos" DROP CONSTRAINT "pedidos_creado_por_fkey";

-- DropForeignKey
ALTER TABLE "pedidos" DROP CONSTRAINT "pedidos_cancelado_por_fkey";

-- DropForeignKey
ALTER TABLE "pedido_detalles" DROP CONSTRAINT "pedido_detalles_empacada_por_fkey";

-- DropForeignKey
ALTER TABLE "pagos" DROP CONSTRAINT "pagos_recibido_por_fkey";

-- DropForeignKey
ALTER TABLE "pagos" DROP CONSTRAINT "pagos_confirmado_por_fkey";

-- DropForeignKey
ALTER TABLE "cuadres_efectivo" DROP CONSTRAINT "cuadres_efectivo_distribuidor_id_fkey";

-- DropForeignKey
ALTER TABLE "cuadres_efectivo" DROP CONSTRAINT "cuadres_efectivo_recibido_por_fkey";

-- DropForeignKey
ALTER TABLE "excepciones_pago" DROP CONSTRAINT "excepciones_pago_custodio_id_fkey";

-- DropForeignKey
ALTER TABLE "excepciones_pago" DROP CONSTRAINT "excepciones_pago_abierta_por_fkey";

-- DropForeignKey
ALTER TABLE "excepciones_pago" DROP CONSTRAINT "excepciones_pago_cerrada_por_fkey";

-- DropForeignKey
ALTER TABLE "excepciones_pago_eventos" DROP CONSTRAINT "excepciones_pago_eventos_registrado_por_fkey";

-- DropForeignKey
ALTER TABLE "excepciones_pago_eventos" DROP CONSTRAINT "excepciones_pago_eventos_entregado_por_fkey";

-- DropForeignKey
ALTER TABLE "excepciones_pago_eventos" DROP CONSTRAINT "excepciones_pago_eventos_recibido_por_fkey";

-- DropForeignKey
ALTER TABLE "excepciones_pago_eventos" DROP CONSTRAINT "excepciones_pago_eventos_custodio_resultante_id_fkey";

-- DropForeignKey
ALTER TABLE "reembolsos_pago" DROP CONSTRAINT "reembolsos_pago_entregado_por_fkey";

-- DropForeignKey
ALTER TABLE "reembolsos_pago" DROP CONSTRAINT "reembolsos_pago_registrado_por_fkey";

-- DropForeignKey
ALTER TABLE "devoluciones" DROP CONSTRAINT "devoluciones_resuelto_por_fkey";

-- CreateIndex
CREATE UNIQUE INDEX "clientes_empresa_id_usuario_id_key" ON "clientes"("empresa_id", "usuario_id");

-- CreateIndex
CREATE INDEX "precios_empresa_id_usuario_id_idx" ON "precios"("empresa_id", "usuario_id");

-- CreateIndex
CREATE INDEX "movimientos_inventario_empresa_id_usuario_id_idx" ON "movimientos_inventario"("empresa_id", "usuario_id");

-- CreateIndex
CREATE INDEX "pedidos_empresa_id_distribuidor_id_idx" ON "pedidos"("empresa_id", "distribuidor_id");

-- CreateIndex
CREATE INDEX "pedidos_empresa_id_empacador_id_idx" ON "pedidos"("empresa_id", "empacador_id");

-- CreateIndex
CREATE INDEX "pedidos_empresa_id_creado_por_idx" ON "pedidos"("empresa_id", "creado_por");

-- CreateIndex
CREATE INDEX "pedidos_empresa_id_cancelado_por_idx" ON "pedidos"("empresa_id", "cancelado_por");

-- CreateIndex
CREATE INDEX "pedido_detalles_empresa_id_empacada_por_idx" ON "pedido_detalles"("empresa_id", "empacada_por");

-- CreateIndex
CREATE INDEX "pagos_empresa_id_recibido_por_idx" ON "pagos"("empresa_id", "recibido_por");

-- CreateIndex
CREATE INDEX "pagos_empresa_id_confirmado_por_idx" ON "pagos"("empresa_id", "confirmado_por");

-- CreateIndex
CREATE INDEX "cuadres_efectivo_empresa_id_distribuidor_id_idx" ON "cuadres_efectivo"("empresa_id", "distribuidor_id");

-- CreateIndex
CREATE INDEX "cuadres_efectivo_empresa_id_recibido_por_idx" ON "cuadres_efectivo"("empresa_id", "recibido_por");

-- CreateIndex
CREATE INDEX "excepciones_pago_empresa_id_custodio_id_idx" ON "excepciones_pago"("empresa_id", "custodio_id");

-- CreateIndex
CREATE INDEX "excepciones_pago_empresa_id_abierta_por_idx" ON "excepciones_pago"("empresa_id", "abierta_por");

-- CreateIndex
CREATE INDEX "excepciones_pago_empresa_id_cerrada_por_idx" ON "excepciones_pago"("empresa_id", "cerrada_por");

-- CreateIndex
CREATE INDEX "excepciones_pago_eventos_empresa_id_registrado_por_idx" ON "excepciones_pago_eventos"("empresa_id", "registrado_por");

-- CreateIndex
CREATE INDEX "excepciones_pago_eventos_empresa_id_entregado_por_idx" ON "excepciones_pago_eventos"("empresa_id", "entregado_por");

-- CreateIndex
CREATE INDEX "excepciones_pago_eventos_empresa_id_recibido_por_idx" ON "excepciones_pago_eventos"("empresa_id", "recibido_por");

-- CreateIndex
CREATE INDEX "excepciones_pago_eventos_empresa_id_custodio_resultante_id_idx" ON "excepciones_pago_eventos"("empresa_id", "custodio_resultante_id");

-- CreateIndex
CREATE INDEX "reembolsos_pago_empresa_id_entregado_por_idx" ON "reembolsos_pago"("empresa_id", "entregado_por");

-- CreateIndex
CREATE INDEX "reembolsos_pago_empresa_id_registrado_por_idx" ON "reembolsos_pago"("empresa_id", "registrado_por");

-- CreateIndex
CREATE INDEX "devoluciones_empresa_id_resuelto_por_idx" ON "devoluciones"("empresa_id", "resuelto_por");

-- AddForeignKey
ALTER TABLE "clientes" ADD CONSTRAINT "clientes_usuario_id_fkey" FOREIGN KEY ("empresa_id", "usuario_id") REFERENCES "usuarios"("empresa_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "precios" ADD CONSTRAINT "precios_usuario_id_fkey" FOREIGN KEY ("empresa_id", "usuario_id") REFERENCES "usuarios"("empresa_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "movimientos_inventario" ADD CONSTRAINT "movimientos_inventario_usuario_id_fkey" FOREIGN KEY ("empresa_id", "usuario_id") REFERENCES "usuarios"("empresa_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "pedidos" ADD CONSTRAINT "pedidos_distribuidor_id_fkey" FOREIGN KEY ("empresa_id", "distribuidor_id") REFERENCES "usuarios"("empresa_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "pedidos" ADD CONSTRAINT "pedidos_empacador_id_fkey" FOREIGN KEY ("empresa_id", "empacador_id") REFERENCES "usuarios"("empresa_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "pedidos" ADD CONSTRAINT "pedidos_creado_por_fkey" FOREIGN KEY ("empresa_id", "creado_por") REFERENCES "usuarios"("empresa_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "pedidos" ADD CONSTRAINT "pedidos_cancelado_por_fkey" FOREIGN KEY ("empresa_id", "cancelado_por") REFERENCES "usuarios"("empresa_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "pedido_detalles" ADD CONSTRAINT "pedido_detalles_empacada_por_fkey" FOREIGN KEY ("empresa_id", "empacada_por") REFERENCES "usuarios"("empresa_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "pagos" ADD CONSTRAINT "pagos_recibido_por_fkey" FOREIGN KEY ("empresa_id", "recibido_por") REFERENCES "usuarios"("empresa_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "pagos" ADD CONSTRAINT "pagos_confirmado_por_fkey" FOREIGN KEY ("empresa_id", "confirmado_por") REFERENCES "usuarios"("empresa_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "cuadres_efectivo" ADD CONSTRAINT "cuadres_efectivo_distribuidor_id_fkey" FOREIGN KEY ("empresa_id", "distribuidor_id") REFERENCES "usuarios"("empresa_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "cuadres_efectivo" ADD CONSTRAINT "cuadres_efectivo_recibido_por_fkey" FOREIGN KEY ("empresa_id", "recibido_por") REFERENCES "usuarios"("empresa_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "excepciones_pago" ADD CONSTRAINT "excepciones_pago_custodio_id_fkey" FOREIGN KEY ("empresa_id", "custodio_id") REFERENCES "usuarios"("empresa_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "excepciones_pago" ADD CONSTRAINT "excepciones_pago_abierta_por_fkey" FOREIGN KEY ("empresa_id", "abierta_por") REFERENCES "usuarios"("empresa_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "excepciones_pago" ADD CONSTRAINT "excepciones_pago_cerrada_por_fkey" FOREIGN KEY ("empresa_id", "cerrada_por") REFERENCES "usuarios"("empresa_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "excepciones_pago_eventos" ADD CONSTRAINT "excepciones_pago_eventos_registrado_por_fkey" FOREIGN KEY ("empresa_id", "registrado_por") REFERENCES "usuarios"("empresa_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "excepciones_pago_eventos" ADD CONSTRAINT "excepciones_pago_eventos_entregado_por_fkey" FOREIGN KEY ("empresa_id", "entregado_por") REFERENCES "usuarios"("empresa_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "excepciones_pago_eventos" ADD CONSTRAINT "excepciones_pago_eventos_recibido_por_fkey" FOREIGN KEY ("empresa_id", "recibido_por") REFERENCES "usuarios"("empresa_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "excepciones_pago_eventos" ADD CONSTRAINT "excepciones_pago_eventos_custodio_resultante_id_fkey" FOREIGN KEY ("empresa_id", "custodio_resultante_id") REFERENCES "usuarios"("empresa_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "reembolsos_pago" ADD CONSTRAINT "reembolsos_pago_entregado_por_fkey" FOREIGN KEY ("empresa_id", "entregado_por") REFERENCES "usuarios"("empresa_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "reembolsos_pago" ADD CONSTRAINT "reembolsos_pago_registrado_por_fkey" FOREIGN KEY ("empresa_id", "registrado_por") REFERENCES "usuarios"("empresa_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "devoluciones" ADD CONSTRAINT "devoluciones_resuelto_por_fkey" FOREIGN KEY ("empresa_id", "resuelto_por") REFERENCES "usuarios"("empresa_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

