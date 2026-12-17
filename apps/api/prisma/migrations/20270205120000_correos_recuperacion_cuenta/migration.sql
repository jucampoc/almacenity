-- D245 (docs/autenticacion-centralizada.md, sección 8.27): correos de recuperación de las cuentas de empresa, distintos del
-- correo de acceso. Migración aditiva: no cambia filas. La base fija la espera de 24 horas al verificar una dirección y
-- calcula hasta cuándo sirve la que se reemplaza. No hay una regla de unicidad entre cuentas: está por decidir. La api nueva
-- no funciona sin estas tablas.

ALTER TYPE "proposito_codigo_cuenta" ADD VALUE IF NOT EXISTS 'correo_recuperacion';

CREATE TABLE "correos_recuperacion_cuenta" (
    "id" SERIAL NOT NULL,
    "empresa_id" INTEGER NOT NULL,
    "usuario_id" INTEGER NOT NULL,
    "correo" TEXT NOT NULL,
    "reemplaza_id" INTEGER,
    "factor_verificado" BOOLEAN NOT NULL DEFAULT false,
    "verificado_en" TIMESTAMPTZ(3),
    "disponible_desde" TIMESTAMPTZ(3),
    "reemplazado_por_id" INTEGER,
    "vigente_hasta" TIMESTAMPTZ(3),
    "anulado_en" TIMESTAMPTZ(3),
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "correos_recuperacion_cuenta_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "correos_recuperacion_cuenta_empresa_id_id_key" ON "correos_recuperacion_cuenta"("empresa_id", "id");
CREATE INDEX "correos_recuperacion_cuenta_empresa_id_usuario_id_idx" ON "correos_recuperacion_cuenta"("empresa_id", "usuario_id");
CREATE UNIQUE INDEX "correos_recuperacion_cuenta_pendiente_key" ON "correos_recuperacion_cuenta"("empresa_id", "usuario_id")
  WHERE "verificado_en" IS NULL AND "anulado_en" IS NULL;
CREATE UNIQUE INDEX "correos_recuperacion_cuenta_vigente_key" ON "correos_recuperacion_cuenta"("empresa_id", "usuario_id", "correo")
  WHERE "verificado_en" IS NOT NULL AND "reemplazado_por_id" IS NULL;
ALTER TABLE "correos_recuperacion_cuenta" ADD CONSTRAINT "correos_recuperacion_cuenta_empresa_id_fkey"
  FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "correos_recuperacion_cuenta" ADD CONSTRAINT "correos_recuperacion_cuenta_usuario_id_fkey"
  FOREIGN KEY ("empresa_id", "usuario_id") REFERENCES "usuarios"("empresa_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "correos_recuperacion_cuenta" ADD CONSTRAINT "correos_recuperacion_cuenta_reemplaza_id_fkey"
  FOREIGN KEY ("empresa_id", "reemplaza_id") REFERENCES "correos_recuperacion_cuenta"("empresa_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "correos_recuperacion_cuenta" ADD CONSTRAINT "correos_recuperacion_cuenta_reemplazado_por_id_fkey"
  FOREIGN KEY ("empresa_id", "reemplazado_por_id") REFERENCES "correos_recuperacion_cuenta"("empresa_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "correos_recuperacion_cuenta" ADD CONSTRAINT "correos_recuperacion_cuenta_correo_check"
  CHECK ("correo" = lower(btrim("correo")) AND length("correo") BETWEEN 3 AND 150);
ALTER TABLE "correos_recuperacion_cuenta" ADD CONSTRAINT "correos_recuperacion_cuenta_espera_check"
  CHECK (("verificado_en" IS NULL) = ("disponible_desde" IS NULL)
    AND ("verificado_en" IS NULL OR "disponible_desde" = "verificado_en" + interval '24 hours'));
ALTER TABLE "correos_recuperacion_cuenta" ADD CONSTRAINT "correos_recuperacion_cuenta_cierre_check"
  CHECK (("reemplazado_por_id" IS NULL) = ("vigente_hasta" IS NULL)
    AND ("reemplazado_por_id" IS NULL OR "verificado_en" IS NOT NULL)
    AND ("anulado_en" IS NULL OR "verificado_en" IS NULL));

-- Una dirección nace sin verificar y solo admite tres cambios: verificarla con el código enviado a ella, anularla sin
-- verificar o reemplazarla por otra de la misma cuenta que se verifica en esa transacción. La hora de disponibilidad y la de
-- cierre las calcula la base. Una dirección que todavía esperaba se retira de inmediato y nunca llega a servir.
CREATE FUNCTION "correos_recuperacion_cuenta_reglas"() RETURNS trigger LANGUAGE plpgsql
SET search_path = public, pg_temp AS $$
DECLARE
  ahora timestamptz(3) := now();
  disponible timestamptz(3);
  valido boolean := false;
BEGIN
  IF TG_OP <> 'DELETE' AND EXISTS (
    SELECT 1 FROM "usuarios" u
    WHERE u."empresa_id" = NEW."empresa_id" AND u."id" = NEW."usuario_id"
      AND (TG_OP = 'INSERT' OR OLD."verificado_en" IS NULL) AND NEW."anulado_en" IS NULL
      AND (u."clase"::text NOT IN ('dueno', 'empleado') OR lower(btrim(u."correo")) = NEW."correo")
  ) THEN
    RAISE EXCEPTION 'correos_recuperacion_cuenta_reglas' USING ERRCODE = 'check_violation';
  END IF;
  IF TG_OP = 'INSERT' THEN
    NEW."creado_en" := ahora;
    valido := NEW."verificado_en" IS NULL AND NEW."anulado_en" IS NULL AND NEW."reemplazado_por_id" IS NULL;
  ELSIF TG_OP = 'UPDATE' THEN
    IF (NEW."id", NEW."empresa_id", NEW."usuario_id", NEW."correo", NEW."reemplaza_id", NEW."factor_verificado", NEW."creado_en")
      IS NOT DISTINCT FROM
      (OLD."id", OLD."empresa_id", OLD."usuario_id", OLD."correo", OLD."reemplaza_id", OLD."factor_verificado", OLD."creado_en")
    THEN
      IF OLD."verificado_en" IS NULL AND OLD."anulado_en" IS NULL AND NEW."reemplazado_por_id" IS NULL THEN
        IF NEW."verificado_en" IS NOT NULL AND NEW."anulado_en" IS NULL THEN
          NEW."verificado_en" := ahora;
          NEW."disponible_desde" := ahora + interval '24 hours';
          valido := EXISTS (
            SELECT 1 FROM "codigos_verificacion_cuenta" v
            WHERE v."empresa_id" = NEW."empresa_id" AND v."usuario_id" = NEW."usuario_id"
              AND v."proposito"::text = 'correo_recuperacion' AND v."usado_en" = ahora
              AND v."creado_en" >= OLD."creado_en");
        ELSE
          valido := NEW."verificado_en" IS NULL AND NEW."anulado_en" IS NOT NULL;
          NEW."anulado_en" := ahora;
        END IF;
      ELSIF OLD."verificado_en" IS NOT NULL
        AND NEW."verificado_en" = OLD."verificado_en" AND NEW."disponible_desde" = OLD."disponible_desde"
        AND NEW."anulado_en" IS NULL AND NEW."reemplazado_por_id" IS DISTINCT FROM OLD."reemplazado_por_id"
        AND (OLD."vigente_hasta" IS NULL OR OLD."vigente_hasta" > now())
      THEN
        SELECT r."disponible_desde" INTO disponible FROM "correos_recuperacion_cuenta" r
        WHERE r."empresa_id" = NEW."empresa_id" AND r."usuario_id" = NEW."usuario_id"
          AND r."id" = NEW."reemplazado_por_id" AND r."id" <> NEW."id" AND r."verificado_en" = ahora;
        NEW."vigente_hasta" := CASE WHEN OLD."disponible_desde" <= now() THEN disponible ELSE ahora END;
        valido := disponible IS NOT NULL;
      END IF;
    END IF;
  END IF;
  IF NOT valido THEN
    RAISE EXCEPTION 'correos_recuperacion_cuenta_reglas' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER "correos_recuperacion_cuenta_reglas"
BEFORE INSERT OR UPDATE OR DELETE ON "correos_recuperacion_cuenta"
FOR EACH ROW EXECUTE FUNCTION "correos_recuperacion_cuenta_reglas"();

ALTER TABLE "correos_recuperacion_cuenta" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "correos_recuperacion_cuenta" FORCE ROW LEVEL SECURITY;
CREATE POLICY "correos_recuperacion_cuenta_empresa" ON "correos_recuperacion_cuenta"
  USING ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int)
  WITH CHECK ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int);

-- El correo de acceso tampoco puede pasar a ser uno de los de recuperación vigentes de la misma cuenta.
CREATE FUNCTION "usuarios_correo_distinto_recuperacion"() RETURNS trigger LANGUAGE plpgsql
SET search_path = public, pg_temp AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM "correos_recuperacion_cuenta" c
    WHERE c."empresa_id" = NEW."empresa_id" AND c."usuario_id" = NEW."id"
      AND c."correo" = lower(btrim(NEW."correo")) AND c."verificado_en" IS NOT NULL
      AND (c."vigente_hasta" IS NULL OR c."vigente_hasta" > now())
  ) THEN
    RAISE EXCEPTION 'usuarios_correo_distinto_recuperacion' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER "usuarios_correo_distinto_recuperacion"
BEFORE UPDATE OF "correo" ON "usuarios"
FOR EACH ROW WHEN (NEW."correo" IS DISTINCT FROM OLD."correo")
EXECUTE FUNCTION "usuarios_correo_distinto_recuperacion"();

-- Historial inmutable, escrito por un trigger: ninguna ruta puede cambiar una dirección sin dejar rastro. Solo la persona
-- titular las cambia, así que el autor es la propia cuenta. No guarda la dirección: la referencia por su identificador.
CREATE TYPE "accion_correo_recuperacion" AS ENUM ('solicitado', 'anulado', 'verificado', 'reemplazado');

CREATE TABLE "correos_recuperacion_historial" (
    "id" SERIAL NOT NULL,
    "empresa_id" INTEGER NOT NULL,
    "usuario_id" INTEGER NOT NULL,
    "correo_id" INTEGER NOT NULL,
    "accion" "accion_correo_recuperacion" NOT NULL,
    "reemplazado_por_id" INTEGER,
    "vigente_hasta" TIMESTAMPTZ(3),
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "correos_recuperacion_historial_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "correos_recuperacion_historial_empresa_id_usuario_id_idx" ON "correos_recuperacion_historial"("empresa_id", "usuario_id");
CREATE INDEX "correos_recuperacion_historial_empresa_id_correo_id_idx" ON "correos_recuperacion_historial"("empresa_id", "correo_id");
ALTER TABLE "correos_recuperacion_historial" ADD CONSTRAINT "correos_recuperacion_historial_empresa_id_fkey"
  FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "correos_recuperacion_historial" ADD CONSTRAINT "correos_recuperacion_historial_usuario_id_fkey"
  FOREIGN KEY ("empresa_id", "usuario_id") REFERENCES "usuarios"("empresa_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "correos_recuperacion_historial" ADD CONSTRAINT "correos_recuperacion_historial_correo_id_fkey"
  FOREIGN KEY ("empresa_id", "correo_id") REFERENCES "correos_recuperacion_cuenta"("empresa_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

CREATE FUNCTION "correos_recuperacion_historial_inmutable"() RETURNS trigger LANGUAGE plpgsql
SET search_path = public, pg_temp AS $$
BEGIN
  RAISE EXCEPTION 'correos_recuperacion_historial_inmutable' USING ERRCODE = 'check_violation';
END;
$$;
CREATE TRIGGER "correos_recuperacion_historial_inmutable"
BEFORE UPDATE OR DELETE ON "correos_recuperacion_historial"
FOR EACH ROW EXECUTE FUNCTION "correos_recuperacion_historial_inmutable"();

ALTER TABLE "correos_recuperacion_historial" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "correos_recuperacion_historial" FORCE ROW LEVEL SECURITY;
CREATE POLICY "correos_recuperacion_historial_empresa" ON "correos_recuperacion_historial"
  USING ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int)
  WITH CHECK ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int);

CREATE FUNCTION "correos_recuperacion_cuenta_registrar"() RETURNS trigger LANGUAGE plpgsql
SET search_path = public, pg_temp AS $$
BEGIN
  INSERT INTO "correos_recuperacion_historial"
    ("empresa_id", "usuario_id", "correo_id", "accion", "reemplazado_por_id", "vigente_hasta")
  VALUES (NEW."empresa_id", NEW."usuario_id", NEW."id",
    (CASE
      WHEN TG_OP = 'INSERT' THEN 'solicitado'
      WHEN NEW."anulado_en" IS NOT NULL THEN 'anulado'
      WHEN NEW."reemplazado_por_id" IS NOT NULL THEN 'reemplazado'
      ELSE 'verificado'
    END)::"accion_correo_recuperacion",
    NEW."reemplazado_por_id", NEW."vigente_hasta");
  RETURN NULL;
END;
$$;
CREATE TRIGGER "correos_recuperacion_cuenta_registrar"
AFTER INSERT OR UPDATE ON "correos_recuperacion_cuenta"
FOR EACH ROW EXECUTE FUNCTION "correos_recuperacion_cuenta_registrar"();
