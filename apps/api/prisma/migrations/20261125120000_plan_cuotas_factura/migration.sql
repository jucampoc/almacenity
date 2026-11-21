-- CreateEnum
CREATE TYPE "periodicidad_cuotas" AS ENUM ('quincenal', 'mensual');

-- AlterTable
ALTER TABLE "facturas" ADD COLUMN     "fecha_inicio_cuotas" TIMESTAMPTZ(3),
ADD COLUMN     "numero_cuotas" INTEGER,
ADD COLUMN     "periodicidad_cuotas" "periodicidad_cuotas";

-- AddCheckConstraint
ALTER TABLE "facturas" ADD CONSTRAINT "facturas_plan_cuotas_completo_check" CHECK (
  ("periodicidad_cuotas" IS NULL AND "numero_cuotas" IS NULL AND "fecha_inicio_cuotas" IS NULL)
  OR ("periodicidad_cuotas" IS NOT NULL AND "numero_cuotas" IS NOT NULL AND "fecha_inicio_cuotas" IS NOT NULL)
);
ALTER TABLE "facturas" ADD CONSTRAINT "facturas_plan_cuotas_financiado_check" CHECK ("periodicidad_cuotas" IS NULL OR "forma_pago" = 'financiado');
ALTER TABLE "facturas" ADD CONSTRAINT "facturas_numero_cuotas_positivo_check" CHECK ("numero_cuotas" IS NULL OR "numero_cuotas" >= 1);
