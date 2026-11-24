-- DropIndex
DROP INDEX "pedidos_numero_key";

-- DropIndex
DROP INDEX "facturas_numero_key";

-- AlterTable
ALTER TABLE "pedidos" ALTER COLUMN "numero" DROP DEFAULT;

-- CreateIndex
CREATE UNIQUE INDEX "pedidos_empresa_id_numero_key" ON "pedidos"("empresa_id", "numero");

-- CreateIndex
CREATE UNIQUE INDEX "facturas_empresa_id_numero_key" ON "facturas"("empresa_id", "numero");


-- DropSequence
DROP SEQUENCE "pedidos_numero_seq";
