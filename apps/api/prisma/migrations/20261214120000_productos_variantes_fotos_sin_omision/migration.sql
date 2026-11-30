-- Fase 14, lote 2b (docs/arquitectura-multiempresa.md, sección 11): productos, variantes y fotos de productos dejan de
-- asignar la empresa 1 por omisión. Solo cambia el catálogo: las filas existentes no se tocan.
ALTER TABLE "productos" ALTER COLUMN "empresa_id" DROP DEFAULT;
ALTER TABLE "variantes" ALTER COLUMN "empresa_id" DROP DEFAULT;
ALTER TABLE "producto_fotos" ALTER COLUMN "empresa_id" DROP DEFAULT;
