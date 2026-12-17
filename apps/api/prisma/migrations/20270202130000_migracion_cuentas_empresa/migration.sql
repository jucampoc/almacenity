-- Entrega 9 (D134, D147, D214): registro de la migración de las cuentas actuales, empresa por empresa.
--
-- No cambia filas existentes. No crea identidades globales, no fusiona cuentas, no asigna ni verifica correos y no usa el
-- teléfono. La reversión está en prisma/reversiones/20270202130000_migracion_cuentas_empresa.sql.

-- La invitación dura 72 horas (D131, D147). Las demás vigencias no cambian.
CREATE OR REPLACE FUNCTION "vigencia_enlace_cuenta"("proposito" "proposito_enlace_cuenta") RETURNS interval
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE "proposito"
    WHEN 'invitacion_primer_administrador' THEN interval '24 hours'
    WHEN 'invitacion_empleado' THEN interval '72 hours'
    WHEN 'restablecimiento_contrasena' THEN interval '1 hour'
    WHEN 'cambio_correo' THEN interval '1 hour'
    WHEN 'registro_cliente' THEN interval '30 minutes'
    WHEN 'migracion_cuenta' THEN interval '72 hours'
  END
$$;

CREATE TYPE "estado_migracion_cuentas" AS ENUM ('en_curso', 'revertida');
CREATE TYPE "situacion_cuenta_migracion" AS ENUM (
  'invitable',
  'sin_correo',
  'correo_no_valido',
  'verificada',
  'inactiva',
  'pendiente_activacion'
);
CREATE TYPE "momento_comprobacion_migracion" AS ENUM ('inicial', 'posterior', 'reversion');

CREATE TABLE "migraciones_cuentas" (
    "id" SERIAL NOT NULL,
    "empresa_id" INTEGER NOT NULL,
    "estado" "estado_migracion_cuentas" NOT NULL DEFAULT 'en_curso',
    "datos_ficticios" BOOLEAN NOT NULL,
    "copia_referencia" TEXT,
    "iniciada_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revertida_en" TIMESTAMPTZ(3),
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "migraciones_cuentas_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "migraciones_cuentas_empresa_id_id_key" ON "migraciones_cuentas"("empresa_id", "id");
CREATE UNIQUE INDEX "migraciones_cuentas_en_curso_key" ON "migraciones_cuentas"("empresa_id") WHERE "estado" = 'en_curso';
ALTER TABLE "migraciones_cuentas" ADD CONSTRAINT "migraciones_cuentas_empresa_id_fkey"
  FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "migraciones_cuentas" ADD CONSTRAINT "migraciones_cuentas_copia_check" CHECK (
  "datos_ficticios" = ("copia_referencia" IS NULL)
  AND ("copia_referencia" IS NULL OR char_length(btrim("copia_referencia")) BETWEEN 1 AND 200));
ALTER TABLE "migraciones_cuentas" ADD CONSTRAINT "migraciones_cuentas_estado_check"
  CHECK (("estado" = 'revertida') = ("revertida_en" IS NOT NULL));

CREATE TABLE "migraciones_cuentas_detalle" (
    "id" SERIAL NOT NULL,
    "empresa_id" INTEGER NOT NULL,
    "migracion_id" INTEGER NOT NULL,
    "usuario_id" INTEGER NOT NULL,
    "cliente_id" INTEGER,
    "situacion" "situacion_cuenta_migracion" NOT NULL,
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "migraciones_cuentas_detalle_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "migraciones_cuentas_detalle_empresa_id_migracion_id_idx"
  ON "migraciones_cuentas_detalle"("empresa_id", "migracion_id");
CREATE INDEX "migraciones_cuentas_detalle_empresa_id_usuario_id_idx"
  ON "migraciones_cuentas_detalle"("empresa_id", "usuario_id");
ALTER TABLE "migraciones_cuentas_detalle" ADD CONSTRAINT "migraciones_cuentas_detalle_empresa_id_fkey"
  FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "migraciones_cuentas_detalle" ADD CONSTRAINT "migraciones_cuentas_detalle_migracion_id_fkey"
  FOREIGN KEY ("empresa_id", "migracion_id") REFERENCES "migraciones_cuentas"("empresa_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "migraciones_cuentas_detalle" ADD CONSTRAINT "migraciones_cuentas_detalle_usuario_id_fkey"
  FOREIGN KEY ("empresa_id", "usuario_id") REFERENCES "usuarios"("empresa_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "migraciones_cuentas_detalle" ADD CONSTRAINT "migraciones_cuentas_detalle_cliente_id_fkey"
  FOREIGN KEY ("empresa_id", "cliente_id") REFERENCES "clientes"("empresa_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

CREATE TABLE "comprobaciones_migracion_cuentas" (
    "id" SERIAL NOT NULL,
    "empresa_id" INTEGER NOT NULL,
    "migracion_id" INTEGER NOT NULL,
    "momento" "momento_comprobacion_migracion" NOT NULL,
    "correcta" BOOLEAN NOT NULL,
    "resultados" JSONB NOT NULL,
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "comprobaciones_migracion_cuentas_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "comprobaciones_migracion_cuentas_empresa_id_migracion_id_idx"
  ON "comprobaciones_migracion_cuentas"("empresa_id", "migracion_id");
CREATE UNIQUE INDEX "comprobaciones_migracion_cuentas_inicial_key"
  ON "comprobaciones_migracion_cuentas"("migracion_id") WHERE "momento" = 'inicial';
ALTER TABLE "comprobaciones_migracion_cuentas" ADD CONSTRAINT "comprobaciones_migracion_cuentas_empresa_id_fkey"
  FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "comprobaciones_migracion_cuentas" ADD CONSTRAINT "comprobaciones_migracion_cuentas_migracion_id_fkey"
  FOREIGN KEY ("empresa_id", "migracion_id") REFERENCES "migraciones_cuentas"("empresa_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- El registro es evidencia: una migración solo pasa una vez de en_curso a revertida, y lo demás no cambia ni se borra.
CREATE FUNCTION "migraciones_cuentas_proteger"() RETURNS trigger LANGUAGE plpgsql
SET search_path = public, pg_temp AS $$
BEGIN
  IF TG_OP = 'INSERT' AND NEW."estado" = 'en_curso' THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'UPDATE' AND OLD."estado" = 'en_curso' AND NEW."estado" = 'revertida'
     AND (NEW."id", NEW."empresa_id", NEW."datos_ficticios", NEW."iniciada_en", NEW."creado_en")
       = (OLD."id", OLD."empresa_id", OLD."datos_ficticios", OLD."iniciada_en", OLD."creado_en")
     AND NEW."copia_referencia" IS NOT DISTINCT FROM OLD."copia_referencia" THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'migraciones_cuentas_proteger' USING ERRCODE = 'check_violation';
END;
$$;
CREATE TRIGGER "migraciones_cuentas_proteger" BEFORE INSERT OR UPDATE OR DELETE ON "migraciones_cuentas"
FOR EACH ROW EXECUTE FUNCTION "migraciones_cuentas_proteger"();

CREATE FUNCTION "registro_migracion_cuentas_inmutable"() RETURNS trigger LANGUAGE plpgsql
SET search_path = public, pg_temp AS $$
BEGIN
  RAISE EXCEPTION 'registro_migracion_cuentas_inmutable' USING ERRCODE = 'check_violation';
END;
$$;
CREATE TRIGGER "migraciones_cuentas_detalle_inmutable" BEFORE UPDATE OR DELETE ON "migraciones_cuentas_detalle"
FOR EACH ROW EXECUTE FUNCTION "registro_migracion_cuentas_inmutable"();
CREATE TRIGGER "comprobaciones_migracion_cuentas_inmutable" BEFORE UPDATE OR DELETE ON "comprobaciones_migracion_cuentas"
FOR EACH ROW EXECUTE FUNCTION "registro_migracion_cuentas_inmutable"();

-- RLS de migraciones_cuentas
ALTER TABLE "migraciones_cuentas" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "migraciones_cuentas" FORCE ROW LEVEL SECURITY;
CREATE POLICY "migraciones_cuentas_empresa" ON "migraciones_cuentas"
  USING ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int)
  WITH CHECK ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int);

-- RLS de migraciones_cuentas_detalle
ALTER TABLE "migraciones_cuentas_detalle" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "migraciones_cuentas_detalle" FORCE ROW LEVEL SECURITY;
CREATE POLICY "migraciones_cuentas_detalle_empresa" ON "migraciones_cuentas_detalle"
  USING ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int)
  WITH CHECK ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int);

-- RLS de comprobaciones_migracion_cuentas
ALTER TABLE "comprobaciones_migracion_cuentas" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "comprobaciones_migracion_cuentas" FORCE ROW LEVEL SECURITY;
CREATE POLICY "comprobaciones_migracion_cuentas_empresa" ON "comprobaciones_migracion_cuentas"
  USING ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int)
  WITH CHECK ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int);
