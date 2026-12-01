-- Fase 14, lote 4b (docs/arquitectura-multiempresa.md, sección 11): excepciones de pagos, sus eventos y los
-- reembolsos dejan de asignar la empresa 1 por omisión. Solo cambia el catálogo: las filas existentes y los
-- triggers no se tocan.
ALTER TABLE "excepciones_pago" ALTER COLUMN "empresa_id" DROP DEFAULT;
ALTER TABLE "excepciones_pago_eventos" ALTER COLUMN "empresa_id" DROP DEFAULT;
ALTER TABLE "reembolsos_pago" ALTER COLUMN "empresa_id" DROP DEFAULT;
