-- Fase 14, lote 5 (docs/arquitectura-multiempresa.md, sección 11): devoluciones y sus fotos dejan de asignar la
-- empresa 1 por omisión. Con este lote ninguna columna empresa_id conserva un valor por defecto. Solo cambia el
-- catálogo: las filas existentes no se tocan.
ALTER TABLE "devoluciones" ALTER COLUMN "empresa_id" DROP DEFAULT;
ALTER TABLE "devolucion_fotos" ALTER COLUMN "empresa_id" DROP DEFAULT;
