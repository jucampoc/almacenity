-- Fase 14, lote 3b (docs/arquitectura-multiempresa.md, sección 11): pedidos y sus detalles dejan de asignar la
-- empresa 1 por omisión. Solo cambia el catálogo: las filas existentes no se tocan.
ALTER TABLE "pedidos" ALTER COLUMN "empresa_id" DROP DEFAULT;
ALTER TABLE "pedido_detalles" ALTER COLUMN "empresa_id" DROP DEFAULT;
