-- Fase 14, lote 2a (docs/arquitectura-multiempresa.md, sección 11): categorías, cuartos y ubicaciones dejan de
-- asignar la empresa 1 por omisión. Solo cambia el catálogo: las filas existentes no se tocan.
ALTER TABLE "categorias" ALTER COLUMN "empresa_id" DROP DEFAULT;
ALTER TABLE "cuartos" ALTER COLUMN "empresa_id" DROP DEFAULT;
ALTER TABLE "ubicaciones" ALTER COLUMN "empresa_id" DROP DEFAULT;
