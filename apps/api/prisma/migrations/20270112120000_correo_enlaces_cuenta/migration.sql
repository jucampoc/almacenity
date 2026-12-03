-- Entrega 3 de la autenticación centralizada: correo de cuenta y enlaces de un solo uso (D60, D97, D100, D101, D122,
-- D124, D130, D131, D145). Solo infraestructura: no crea flujos de invitación, alta, restablecimiento ni cambio de
-- correo (entrega 7) y no cambia el inicio de sesión.

-- El correo es de la cuenta de cada empresa: único dentro de la empresa después de recortar espacios y pasar a
-- minúsculas, y repetible entre empresas. Si en alguna empresa dos cuentas ya chocan con esa normalización, la
-- migración se detiene sin cambiar nada: no se fusionan cuentas ni se corrigen correos automáticamente.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public."usuarios" u
    WHERE u."correo" IS NOT NULL
    GROUP BY u."empresa_id", lower(btrim(u."correo"))
    HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION 'usuarios_correo_normalizado_migracion: hay correos repetidos dentro de una empresa al normalizarlos'
      USING ERRCODE = 'unique_violation';
  END IF;
END;
$$;

CREATE UNIQUE INDEX "usuarios_correo_normalizado_key" ON "usuarios"("empresa_id", lower(btrim("correo")));

-- Un correo no está verificado hasta que se complete su verificación (D60). Los correos existentes quedan sin
-- verificar. Una cuenta nueva nace sin correo verificado, y cambiar el correo quita la verificación salvo que el
-- mismo cambio la registre (verificación de un cambio de correo, D117 y D130).
ALTER TABLE "usuarios" ADD COLUMN "correo_verificado_en" TIMESTAMPTZ(3);
ALTER TABLE "usuarios" ADD CONSTRAINT "usuarios_correo_verificado_check"
  CHECK ("correo_verificado_en" IS NULL OR "correo" IS NOT NULL);

CREATE FUNCTION "usuarios_correo_verificacion"() RETURNS trigger LANGUAGE plpgsql
SET search_path = public, pg_temp AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW."correo_verificado_en" IS NOT NULL THEN
      RAISE EXCEPTION 'usuarios_correo_sin_verificar' USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
  END IF;
  IF NEW."correo" IS DISTINCT FROM OLD."correo"
     AND NEW."correo_verificado_en" IS NOT DISTINCT FROM OLD."correo_verificado_en" THEN
    NEW."correo_verificado_en" := NULL;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "usuarios_correo_verificacion"
BEFORE INSERT OR UPDATE ON "usuarios"
FOR EACH ROW EXECUTE FUNCTION "usuarios_correo_verificacion"();

-- Enlaces de un solo uso de las cuentas de empresa. Se guarda solo el hash SHA-256 del token, ligado a la empresa,
-- la cuenta, el propósito y el correo al que se envió. La vigencia la fija el propósito (D124, D130, D131, D145):
-- invitación del primer Administrador, 24 horas; invitación de empleados, 72 horas; restablecimiento y cambio de
-- correo, una hora.
CREATE TYPE "proposito_enlace_cuenta" AS ENUM (
  'invitacion_primer_administrador',
  'invitacion_empleado',
  'restablecimiento_contrasena',
  'cambio_correo'
);

CREATE FUNCTION "vigencia_enlace_cuenta"("proposito" "proposito_enlace_cuenta") RETURNS interval
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE "proposito"
    WHEN 'invitacion_primer_administrador' THEN interval '24 hours'
    WHEN 'invitacion_empleado' THEN interval '72 hours'
    WHEN 'restablecimiento_contrasena' THEN interval '1 hour'
    WHEN 'cambio_correo' THEN interval '1 hour'
  END
$$;

CREATE TABLE "enlaces_cuenta" (
    "id" SERIAL NOT NULL,
    "empresa_id" INTEGER NOT NULL,
    "usuario_id" INTEGER NOT NULL,
    "proposito" "proposito_enlace_cuenta" NOT NULL,
    "correo" TEXT NOT NULL,
    "token_hash" TEXT NOT NULL,
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "vence_en" TIMESTAMPTZ(3) NOT NULL,
    "usado_en" TIMESTAMPTZ(3),
    "invalidado_en" TIMESTAMPTZ(3),
    "actualizado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "enlaces_cuenta_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "enlaces_cuenta_token_hash_key" ON "enlaces_cuenta"("token_hash");
CREATE INDEX "enlaces_cuenta_empresa_id_usuario_id_idx" ON "enlaces_cuenta"("empresa_id", "usuario_id");
CREATE UNIQUE INDEX "enlaces_cuenta_pendiente_key" ON "enlaces_cuenta"("empresa_id", "usuario_id", "proposito")
  WHERE "usado_en" IS NULL AND "invalidado_en" IS NULL;

ALTER TABLE "enlaces_cuenta" ADD CONSTRAINT "enlaces_cuenta_empresa_id_fkey"
  FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "enlaces_cuenta" ADD CONSTRAINT "enlaces_cuenta_usuario_id_fkey"
  FOREIGN KEY ("empresa_id", "usuario_id") REFERENCES "usuarios"("empresa_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "enlaces_cuenta" ADD CONSTRAINT "enlaces_cuenta_token_hash_check"
  CHECK ("token_hash" ~ '^[0-9a-f]{64}$');
ALTER TABLE "enlaces_cuenta" ADD CONSTRAINT "enlaces_cuenta_correo_check"
  CHECK ("correo" = lower(btrim("correo")) AND char_length("correo") BETWEEN 3 AND 254
    AND "correo" ~ '^[^@[:space:]]+@[^@[:space:]]+$');
ALTER TABLE "enlaces_cuenta" ADD CONSTRAINT "enlaces_cuenta_vigencia_check"
  CHECK ("vence_en" = "creado_en" + "vigencia_enlace_cuenta"("proposito"));
ALTER TABLE "enlaces_cuenta" ADD CONSTRAINT "enlaces_cuenta_estado_check"
  CHECK ("usado_en" IS NULL OR "invalidado_en" IS NULL);

-- Un enlace nace pendiente. Después solo puede marcarse una vez como usado o como invalidado (al reemplazarlo o al
-- vencer); nada más cambia.
CREATE FUNCTION "enlaces_cuenta_proteger"() RETURNS trigger LANGUAGE plpgsql
SET search_path = public, pg_temp AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW."usado_en" IS NOT NULL OR NEW."invalidado_en" IS NOT NULL THEN
      RAISE EXCEPTION 'enlaces_cuenta_proteger' USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
  END IF;
  IF NEW."id" IS DISTINCT FROM OLD."id"
     OR NEW."empresa_id" IS DISTINCT FROM OLD."empresa_id"
     OR NEW."usuario_id" IS DISTINCT FROM OLD."usuario_id"
     OR NEW."proposito" IS DISTINCT FROM OLD."proposito"
     OR NEW."correo" IS DISTINCT FROM OLD."correo"
     OR NEW."token_hash" IS DISTINCT FROM OLD."token_hash"
     OR NEW."creado_en" IS DISTINCT FROM OLD."creado_en"
     OR NEW."vence_en" IS DISTINCT FROM OLD."vence_en"
     OR OLD."usado_en" IS NOT NULL
     OR OLD."invalidado_en" IS NOT NULL THEN
    RAISE EXCEPTION 'enlaces_cuenta_proteger' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "enlaces_cuenta_proteger"
BEFORE INSERT OR UPDATE ON "enlaces_cuenta"
FOR EACH ROW EXECUTE FUNCTION "enlaces_cuenta_proteger"();

-- RLS de enlaces_cuenta
ALTER TABLE "enlaces_cuenta" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "enlaces_cuenta" FORCE ROW LEVEL SECURITY;
CREATE POLICY "enlaces_cuenta_empresa" ON "enlaces_cuenta"
  USING ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int)
  WITH CHECK ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int);
