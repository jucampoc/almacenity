-- RLS de categorias
ALTER TABLE "categorias" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "categorias" FORCE ROW LEVEL SECURITY;
CREATE POLICY "categorias_empresa" ON "categorias"
  USING ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int)
  WITH CHECK ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int);

-- RLS de cuartos
ALTER TABLE "cuartos" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "cuartos" FORCE ROW LEVEL SECURITY;
CREATE POLICY "cuartos_empresa" ON "cuartos"
  USING ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int)
  WITH CHECK ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int);

-- RLS de ubicaciones
ALTER TABLE "ubicaciones" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ubicaciones" FORCE ROW LEVEL SECURITY;
CREATE POLICY "ubicaciones_empresa" ON "ubicaciones"
  USING ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int)
  WITH CHECK ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int);

-- RLS de productos
ALTER TABLE "productos" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "productos" FORCE ROW LEVEL SECURITY;
CREATE POLICY "productos_empresa" ON "productos"
  USING ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int)
  WITH CHECK ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int);

-- RLS de variantes
ALTER TABLE "variantes" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "variantes" FORCE ROW LEVEL SECURITY;
CREATE POLICY "variantes_empresa" ON "variantes"
  USING ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int)
  WITH CHECK ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int);

-- RLS de producto_fotos
ALTER TABLE "producto_fotos" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "producto_fotos" FORCE ROW LEVEL SECURITY;
CREATE POLICY "producto_fotos_empresa" ON "producto_fotos"
  USING ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int)
  WITH CHECK ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int);

-- RLS de precios
ALTER TABLE "precios" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "precios" FORCE ROW LEVEL SECURITY;
CREATE POLICY "precios_empresa" ON "precios"
  USING ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int)
  WITH CHECK ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int);

-- RLS de movimientos_inventario
ALTER TABLE "movimientos_inventario" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "movimientos_inventario" FORCE ROW LEVEL SECURITY;
CREATE POLICY "movimientos_inventario_empresa" ON "movimientos_inventario"
  USING ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int)
  WITH CHECK ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int);
