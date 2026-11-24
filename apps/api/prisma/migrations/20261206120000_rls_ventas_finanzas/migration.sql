-- RLS de clientes
ALTER TABLE "clientes" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "clientes" FORCE ROW LEVEL SECURITY;
CREATE POLICY "clientes_empresa" ON "clientes"
  USING ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int)
  WITH CHECK ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int);

-- RLS de pedidos
ALTER TABLE "pedidos" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "pedidos" FORCE ROW LEVEL SECURITY;
CREATE POLICY "pedidos_empresa" ON "pedidos"
  USING ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int)
  WITH CHECK ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int);

-- RLS de pedido_detalles
ALTER TABLE "pedido_detalles" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "pedido_detalles" FORCE ROW LEVEL SECURITY;
CREATE POLICY "pedido_detalles_empresa" ON "pedido_detalles"
  USING ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int)
  WITH CHECK ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int);

-- RLS de facturas
ALTER TABLE "facturas" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "facturas" FORCE ROW LEVEL SECURITY;
CREATE POLICY "facturas_empresa" ON "facturas"
  USING ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int)
  WITH CHECK ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int);

-- RLS de factura_cuotas
ALTER TABLE "factura_cuotas" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "factura_cuotas" FORCE ROW LEVEL SECURITY;
CREATE POLICY "factura_cuotas_empresa" ON "factura_cuotas"
  USING ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int)
  WITH CHECK ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int);

-- RLS de pagos
ALTER TABLE "pagos" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "pagos" FORCE ROW LEVEL SECURITY;
CREATE POLICY "pagos_empresa" ON "pagos"
  USING ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int)
  WITH CHECK ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int);

-- RLS de cuadres_efectivo
ALTER TABLE "cuadres_efectivo" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "cuadres_efectivo" FORCE ROW LEVEL SECURITY;
CREATE POLICY "cuadres_efectivo_empresa" ON "cuadres_efectivo"
  USING ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int)
  WITH CHECK ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int);

-- RLS de excepciones_pago
ALTER TABLE "excepciones_pago" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "excepciones_pago" FORCE ROW LEVEL SECURITY;
CREATE POLICY "excepciones_pago_empresa" ON "excepciones_pago"
  USING ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int)
  WITH CHECK ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int);

-- RLS de excepciones_pago_eventos
ALTER TABLE "excepciones_pago_eventos" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "excepciones_pago_eventos" FORCE ROW LEVEL SECURITY;
CREATE POLICY "excepciones_pago_eventos_empresa" ON "excepciones_pago_eventos"
  USING ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int)
  WITH CHECK ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int);

-- RLS de reembolsos_pago
ALTER TABLE "reembolsos_pago" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "reembolsos_pago" FORCE ROW LEVEL SECURITY;
CREATE POLICY "reembolsos_pago_empresa" ON "reembolsos_pago"
  USING ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int)
  WITH CHECK ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int);

-- RLS de devoluciones
ALTER TABLE "devoluciones" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "devoluciones" FORCE ROW LEVEL SECURITY;
CREATE POLICY "devoluciones_empresa" ON "devoluciones"
  USING ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int)
  WITH CHECK ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int);

-- RLS de devolucion_fotos
ALTER TABLE "devolucion_fotos" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "devolucion_fotos" FORCE ROW LEVEL SECURITY;
CREATE POLICY "devolucion_fotos_empresa" ON "devolucion_fotos"
  USING ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int)
  WITH CHECK ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int);
