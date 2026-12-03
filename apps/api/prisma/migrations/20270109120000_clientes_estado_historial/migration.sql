-- D159: historial inmutable de los cambios de estado de los perfiles de clientes (quién desactivó o reactivó cada
-- perfil y cuándo). Solo guarda el perfil, la acción, quién la realizó, el origen y la fecha: sin credenciales ni
-- datos de contacto. Las llaves son compuestas por empresa, como las demás tablas de negocio, y la tabla tiene RLS.

-- CreateEnum
CREATE TYPE "accion_estado_cliente" AS ENUM ('desactivado', 'reactivado');

-- CreateTable
CREATE TABLE "clientes_estado_historial" (
    "id" SERIAL NOT NULL,
    "empresa_id" INTEGER NOT NULL,
    "cliente_id" INTEGER NOT NULL,
    "accion" "accion_estado_cliente" NOT NULL,
    "realizado_por" INTEGER NOT NULL,
    "origen" "origen" NOT NULL DEFAULT 'persona',
    "fecha" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "clientes_estado_historial_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "clientes_estado_historial_empresa_id_cliente_id_fecha_idx" ON "clientes_estado_historial"("empresa_id", "cliente_id", "fecha");

-- CreateIndex
CREATE INDEX "clientes_estado_historial_empresa_id_realizado_por_idx" ON "clientes_estado_historial"("empresa_id", "realizado_por");

-- AddForeignKey
ALTER TABLE "clientes_estado_historial" ADD CONSTRAINT "clientes_estado_historial_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "clientes_estado_historial" ADD CONSTRAINT "clientes_estado_historial_cliente_id_fkey" FOREIGN KEY ("empresa_id", "cliente_id") REFERENCES "clientes"("empresa_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "clientes_estado_historial" ADD CONSTRAINT "clientes_estado_historial_realizado_por_fkey" FOREIGN KEY ("empresa_id", "realizado_por") REFERENCES "usuarios"("empresa_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- El historial de estado de los perfiles no se modifica ni se borra
CREATE TRIGGER "clientes_estado_historial_inmutable"
BEFORE UPDATE OR DELETE ON "clientes_estado_historial"
FOR EACH ROW EXECUTE FUNCTION "historial_pagos_inmutable"();

-- RLS de clientes_estado_historial
ALTER TABLE "clientes_estado_historial" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "clientes_estado_historial" FORCE ROW LEVEL SECURITY;
CREATE POLICY "clientes_estado_historial_empresa" ON "clientes_estado_historial"
  USING ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int)
  WITH CHECK ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int);
