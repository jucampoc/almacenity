-- Fase 14, lote 2c (docs/arquitectura-multiempresa.md, sección 11): precios y movimientos de inventario dejan de
-- asignar la empresa 1 por omisión. Solo cambia el catálogo: las filas existentes no se tocan.
ALTER TABLE "precios" ALTER COLUMN "empresa_id" DROP DEFAULT;
ALTER TABLE "movimientos_inventario" ALTER COLUMN "empresa_id" DROP DEFAULT;
