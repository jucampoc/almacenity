-- Fase 14, lote 3a (docs/arquitectura-multiempresa.md, sección 11): los clientes dejan de asignar la empresa 1
-- por omisión. Solo cambia el catálogo: las filas existentes no se tocan.
ALTER TABLE "clientes" ALTER COLUMN "empresa_id" DROP DEFAULT;
