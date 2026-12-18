-- D250 y D251: solicitudes de invitación con identificador opaco. Cada solicitud válida del personal deja una fila,
-- se haya creado o no una invitación, para que quien invita pueda seguirla, reintentarla, anularla o corregirla sin
-- saber si el correo ya pertenece a una cuenta. Solo guarda el nombre escrito, el correo enmascarado, el rol pedido y
-- quién la pidió; nunca el correo completo, el teléfono ni el resultado. `usuario_id` enlaza la invitación que la
-- solicitud mantiene, solo para uso interno de la API, y una cuenta pendiente tiene a lo sumo una solicitud enlazada.
-- `rol_id` no tiene llave foránea, como `roles_historial`: eliminar un rol no se impide y la solicitud lo muestra
-- como eliminado. Las cuentas no se borran desde la API. La retención no está definida (D213).

-- CreateEnum
CREATE TYPE "alcance_solicitud_invitacion" AS ENUM ('empresa', 'tienda');

-- CreateTable
CREATE TABLE "solicitudes_invitacion" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "empresa_id" INTEGER NOT NULL,
    "alcance" "alcance_solicitud_invitacion" NOT NULL,
    "nombre" VARCHAR(100) NOT NULL,
    "correo_enmascarado" VARCHAR(160) NOT NULL,
    "rol_id" INTEGER,
    "usuario_id" INTEGER,
    "solicitada_por" INTEGER,
    "solicitada_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "vence_en" TIMESTAMPTZ(3) NOT NULL,
    "reintentos" INTEGER NOT NULL DEFAULT 0,
    "anulada_en" TIMESTAMPTZ(3),
    "anulada_por" INTEGER,
    "corregida" BOOLEAN NOT NULL DEFAULT false,
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "solicitudes_invitacion_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "solicitudes_invitacion_reintentos" CHECK ("reintentos" >= 0),
    CONSTRAINT "solicitudes_invitacion_vigencia" CHECK ("vence_en" > "solicitada_en"),
    CONSTRAINT "solicitudes_invitacion_anulacion" CHECK (
      ("anulada_por" IS NULL OR "anulada_en" IS NOT NULL)
      AND (NOT "corregida" OR "anulada_en" IS NOT NULL)
      AND ("anulada_en" IS NULL OR "usuario_id" IS NULL)
    ),
    CONSTRAINT "solicitudes_invitacion_correo_enmascarado" CHECK (
      "correo_enmascarado" LIKE '%***@%' AND length("correo_enmascarado") <= 160
    )
);

-- CreateIndex
CREATE INDEX "solicitudes_invitacion_empresa_id_alcance_solicitada_en_idx" ON "solicitudes_invitacion"("empresa_id", "alcance", "solicitada_en");
CREATE INDEX "solicitudes_invitacion_empresa_id_solicitada_por_idx" ON "solicitudes_invitacion"("empresa_id", "solicitada_por");
CREATE INDEX "solicitudes_invitacion_empresa_id_anulada_por_idx" ON "solicitudes_invitacion"("empresa_id", "anulada_por");

-- Una cuenta pendiente tiene a lo sumo una solicitud enlazada
CREATE UNIQUE INDEX "solicitudes_invitacion_empresa_id_usuario_id_key" ON "solicitudes_invitacion"("empresa_id", "usuario_id") WHERE "usuario_id" IS NOT NULL;

-- AddForeignKey
ALTER TABLE "solicitudes_invitacion" ADD CONSTRAINT "solicitudes_invitacion_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "solicitudes_invitacion" ADD CONSTRAINT "solicitudes_invitacion_usuario_id_fkey" FOREIGN KEY ("empresa_id", "usuario_id") REFERENCES "usuarios"("empresa_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "solicitudes_invitacion" ADD CONSTRAINT "solicitudes_invitacion_solicitada_por_fkey" FOREIGN KEY ("empresa_id", "solicitada_por") REFERENCES "usuarios"("empresa_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "solicitudes_invitacion" ADD CONSTRAINT "solicitudes_invitacion_anulada_por_fkey" FOREIGN KEY ("empresa_id", "anulada_por") REFERENCES "usuarios"("empresa_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- Una solicitud anulada no vuelve a quedar vigente ni cambia de alcance, nombre, correo o autor
CREATE FUNCTION "solicitudes_invitacion_reglas"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Las solicitudes de invitación no se borran' USING ERRCODE = '23514';
  END IF;
  IF NEW."empresa_id" <> OLD."empresa_id" OR NEW."alcance" <> OLD."alcance"
    OR NEW."nombre" <> OLD."nombre" OR NEW."correo_enmascarado" <> OLD."correo_enmascarado"
    OR NEW."solicitada_en" <> OLD."solicitada_en" THEN
    RAISE EXCEPTION 'Los datos de una solicitud de invitación no cambian' USING ERRCODE = '23514';
  END IF;
  IF OLD."anulada_en" IS NOT NULL AND (NEW."anulada_en" IS DISTINCT FROM OLD."anulada_en"
    OR NEW."vence_en" <> OLD."vence_en" OR NEW."reintentos" <> OLD."reintentos"
    OR NEW."corregida" <> OLD."corregida" OR NEW."usuario_id" IS NOT NULL) THEN
    RAISE EXCEPTION 'Una solicitud de invitación anulada no cambia' USING ERRCODE = '23514';
  END IF;
  NEW."actualizado_en" := now();
  RETURN NEW;
END;
$$;

CREATE TRIGGER "solicitudes_invitacion_reglas"
BEFORE UPDATE OR DELETE ON "solicitudes_invitacion"
FOR EACH ROW EXECUTE FUNCTION "solicitudes_invitacion_reglas"();

-- RLS de solicitudes_invitacion
ALTER TABLE "solicitudes_invitacion" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "solicitudes_invitacion" FORCE ROW LEVEL SECURITY;
CREATE POLICY "solicitudes_invitacion_empresa" ON "solicitudes_invitacion"
  USING ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int)
  WITH CHECK ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int);
