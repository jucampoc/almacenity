-- Fase 14, lote 4a (docs/arquitectura-multiempresa.md, sección 11): pagos y cuadres de efectivo dejan de asignar
-- la empresa 1 por omisión. Solo cambia el catálogo: las filas existentes no se tocan.
ALTER TABLE "pagos" ALTER COLUMN "empresa_id" DROP DEFAULT;
ALTER TABLE "cuadres_efectivo" ALTER COLUMN "empresa_id" DROP DEFAULT;
