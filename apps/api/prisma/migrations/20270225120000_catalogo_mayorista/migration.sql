-- Catálogo mayorista de cada empresa (D305): enlace secreto, descuento general, compra mínima y precio propio por producto.
CREATE TABLE "catalogos_mayoristas" (
    "empresa_id" INTEGER NOT NULL,
    "activo" BOOLEAN NOT NULL DEFAULT false,
    "codigo" TEXT NOT NULL,
    "descuento_porcentaje" DECIMAL(5,2),
    "compra_minima" DECIMAL(12,2),
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "catalogos_mayoristas_pkey" PRIMARY KEY ("empresa_id"),
    CONSTRAINT "catalogos_mayoristas_codigo_check" CHECK ("codigo" ~ '^[0-9a-f]{32}$'),
    CONSTRAINT "catalogos_mayoristas_descuento_check" CHECK ("descuento_porcentaje" BETWEEN 0 AND 100),
    CONSTRAINT "catalogos_mayoristas_compra_minima_check" CHECK ("compra_minima" > 0)
);

ALTER TABLE "catalogos_mayoristas" ADD CONSTRAINT "catalogos_mayoristas_empresa_id_fkey"
  FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE RESTRICT;

ALTER TABLE "catalogos_mayoristas" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "catalogos_mayoristas" FORCE ROW LEVEL SECURITY;
CREATE POLICY "catalogos_mayoristas_empresa" ON "catalogos_mayoristas"
  USING ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int)
  WITH CHECK ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int);

ALTER TABLE "productos" ADD COLUMN "precio_mayorista" DECIMAL(12,2);
ALTER TABLE "productos" ADD CONSTRAINT "productos_precio_mayorista_check" CHECK ("precio_mayorista" > 0);

ALTER TABLE "pedidos" ADD COLUMN "mayorista" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "traspasos_compra" ADD COLUMN "codigo_mayorista" TEXT;
ALTER TABLE "traspasos_compra" ADD CONSTRAINT "traspasos_compra_codigo_mayorista_check"
  CHECK ("codigo_mayorista" ~ '^[0-9a-f]{32}$');
