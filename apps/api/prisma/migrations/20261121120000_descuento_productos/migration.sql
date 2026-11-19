-- AlterTable
ALTER TABLE "productos" ADD COLUMN     "descuento_porcentaje" DECIMAL(5,2);

-- AddCheckConstraint
ALTER TABLE "productos" ADD CONSTRAINT "productos_descuento_porcentaje_check" CHECK ("descuento_porcentaje" IS NULL OR ("descuento_porcentaje" >= 0 AND "descuento_porcentaje" <= 100));
