-- Fase 14, lote 3c (docs/arquitectura-multiempresa.md, sección 11): facturas y sus cuotas dejan de asignar la
-- empresa 1 por omisión. Solo cambia el catálogo: las filas existentes no se tocan.
ALTER TABLE "facturas" ALTER COLUMN "empresa_id" DROP DEFAULT;
ALTER TABLE "factura_cuotas" ALTER COLUMN "empresa_id" DROP DEFAULT;
