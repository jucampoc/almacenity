-- Fase 14, lote 1 (docs/arquitectura-multiempresa.md, sección 11): las tablas de relación con usuarios dejan de
-- asignar la empresa 1 por omisión. Solo cambia el catálogo: las filas existentes no se tocan.
ALTER TABLE "usuarios" ALTER COLUMN "empresa_id" DROP DEFAULT;
ALTER TABLE "suscripciones_push" ALTER COLUMN "empresa_id" DROP DEFAULT;
ALTER TABLE "usuario_permisos_historial" ALTER COLUMN "empresa_id" DROP DEFAULT;
