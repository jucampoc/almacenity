-- Entrega 4 de la autenticación centralizada: sesiones de las cuentas de empresa en el servidor (D55, D69, D81, D82,
-- D136, D139 y D163). Solo infraestructura: no cambia el inicio de sesión heredado por teléfono ni su JWT; la entrada
-- central de la entrega 5 emitirá estas sesiones.

-- Versión de credencial de cada cuenta. Sube sola al cambiar la contraseña o el correo, al desactivar la cuenta y al
-- cambiar su rol o su clase (condiciones de la membresía), y también cuando quien actualiza la sube en uno para
-- revocar todas las sesiones. Una sesión solo vale con la misma versión con la que se creó.
ALTER TABLE "usuarios" ADD COLUMN "version_credencial" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "usuarios" ADD CONSTRAINT "usuarios_version_credencial_check" CHECK ("version_credencial" >= 1);

CREATE FUNCTION "usuarios_version_credencial"() RETURNS trigger LANGUAGE plpgsql
SET search_path = public, pg_temp AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW."version_credencial" := 1;
    RETURN NEW;
  END IF;
  IF NEW."contrasena_hash" IS DISTINCT FROM OLD."contrasena_hash"
     OR NEW."correo" IS DISTINCT FROM OLD."correo"
     OR (OLD."activo" AND NOT NEW."activo")
     OR NEW."rol_id" IS DISTINCT FROM OLD."rol_id"
     OR NEW."clase" IS DISTINCT FROM OLD."clase"
     OR NEW."empresa_id" IS DISTINCT FROM OLD."empresa_id"
     OR NEW."version_credencial" > OLD."version_credencial" THEN
    NEW."version_credencial" := OLD."version_credencial" + 1;
  ELSE
    NEW."version_credencial" := OLD."version_credencial";
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "usuarios_version_credencial"
BEFORE INSERT OR UPDATE ON "usuarios"
FOR EACH ROW EXECUTE FUNCTION "usuarios_version_credencial"();

CREATE TYPE "motivo_cierre_sesion_cuenta" AS ENUM ('cierre', 'revocacion');

-- Se guarda solo el hash SHA-256 del identificador opaco de la cookie, la cuenta, la versión de credencial y
-- metadatos mínimos para reconocer la sesión (una descripción genérica del navegador y del sistema, y sus fechas).
-- No se guardan la IP, el agente completo ni huellas persistentes del dispositivo (D139).
CREATE TABLE "sesiones_cuenta" (
    "id" SERIAL NOT NULL,
    "empresa_id" INTEGER NOT NULL,
    "usuario_id" INTEGER NOT NULL,
    "identificador_hash" TEXT NOT NULL,
    "version_credencial" INTEGER NOT NULL,
    "descripcion" TEXT,
    "creada_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ultima_actividad_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "vence_en" TIMESTAMPTZ(3) NOT NULL,
    "cerrada_en" TIMESTAMPTZ(3),
    "motivo_cierre" "motivo_cierre_sesion_cuenta",
    "actualizado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sesiones_cuenta_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "sesiones_cuenta_identificador_hash_key" ON "sesiones_cuenta"("identificador_hash");
CREATE INDEX "sesiones_cuenta_empresa_id_usuario_id_idx" ON "sesiones_cuenta"("empresa_id", "usuario_id");
-- Sesiones abiertas por cuenta, para contarlas y revocarlas. Prisma no representa índices parciales
CREATE INDEX "sesiones_cuenta_abiertas_idx" ON "sesiones_cuenta"("empresa_id", "usuario_id")
  WHERE "cerrada_en" IS NULL;

ALTER TABLE "sesiones_cuenta" ADD CONSTRAINT "sesiones_cuenta_empresa_id_fkey"
  FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "sesiones_cuenta" ADD CONSTRAINT "sesiones_cuenta_usuario_id_fkey"
  FOREIGN KEY ("empresa_id", "usuario_id") REFERENCES "usuarios"("empresa_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "sesiones_cuenta" ADD CONSTRAINT "sesiones_cuenta_identificador_hash_check"
  CHECK ("identificador_hash" ~ '^[0-9a-f]{64}$');
ALTER TABLE "sesiones_cuenta" ADD CONSTRAINT "sesiones_cuenta_version_credencial_check"
  CHECK ("version_credencial" >= 1);
ALTER TABLE "sesiones_cuenta" ADD CONSTRAINT "sesiones_cuenta_descripcion_check"
  CHECK ("descripcion" IS NULL OR char_length("descripcion") BETWEEN 1 AND 80);
-- Duración máxima de 12 horas desde la creación (D81)
ALTER TABLE "sesiones_cuenta" ADD CONSTRAINT "sesiones_cuenta_vigencia_check"
  CHECK ("vence_en" = "creada_en" + interval '12 hours');
ALTER TABLE "sesiones_cuenta" ADD CONSTRAINT "sesiones_cuenta_ultima_actividad_en_check"
  CHECK ("ultima_actividad_en" >= "creada_en" AND "ultima_actividad_en" <= "vence_en");
ALTER TABLE "sesiones_cuenta" ADD CONSTRAINT "sesiones_cuenta_cierre_check"
  CHECK (("cerrada_en" IS NULL) = ("motivo_cierre" IS NULL));

-- Una sesión nace abierta, con la versión de credencial vigente de una cuenta activa (la toma de la cuenta), y una
-- cuenta no tiene más de cinco sesiones abiertas: la sexta se rechaza y ninguna anterior se cierra (D82, D139). Una sesión abierta es la que
-- no se cerró, no venció, no lleva 60 minutos sin actividad (D81) y conserva la versión de credencial de la cuenta.
-- El bloqueo de la fila de la cuenta serializa las altas concurrentes de la misma cuenta. Si la cuenta no existe en
-- esa empresa, la llave foránea compuesta rechaza la fila. Después solo cambian la
-- última actividad y, una sola vez, el cierre con su motivo.
CREATE FUNCTION "sesiones_cuenta_proteger"() RETURNS trigger LANGUAGE plpgsql
SET search_path = public, pg_temp AS $$
DECLARE
  version integer;
  activa boolean;
  abiertas integer;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW."cerrada_en" IS NOT NULL OR NEW."motivo_cierre" IS NOT NULL
       OR NEW."ultima_actividad_en" <> NEW."creada_en" THEN
      RAISE EXCEPTION 'sesiones_cuenta_proteger' USING ERRCODE = 'check_violation';
    END IF;
    SELECT u."version_credencial", u."activo" INTO version, activa
    FROM "usuarios" u
    WHERE u."empresa_id" = NEW."empresa_id" AND u."id" = NEW."usuario_id"
    FOR UPDATE;
    IF NOT FOUND THEN
      RETURN NEW;
    END IF;
    IF NOT activa THEN
      RAISE EXCEPTION 'sesiones_cuenta_cuenta_inactiva' USING ERRCODE = 'check_violation';
    END IF;
    NEW."version_credencial" := version;
    SELECT count(*) INTO abiertas
    FROM "sesiones_cuenta" s
    WHERE s."empresa_id" = NEW."empresa_id"
      AND s."usuario_id" = NEW."usuario_id"
      AND s."cerrada_en" IS NULL
      AND s."version_credencial" = version
      AND s."vence_en" > NEW."creada_en"
      AND s."ultima_actividad_en" + interval '60 minutes' > NEW."creada_en";
    IF abiertas >= 5 THEN
      RAISE EXCEPTION 'sesiones_cuenta_maximo' USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
  END IF;
  IF NEW."id" IS DISTINCT FROM OLD."id"
     OR NEW."empresa_id" IS DISTINCT FROM OLD."empresa_id"
     OR NEW."usuario_id" IS DISTINCT FROM OLD."usuario_id"
     OR NEW."identificador_hash" IS DISTINCT FROM OLD."identificador_hash"
     OR NEW."version_credencial" IS DISTINCT FROM OLD."version_credencial"
     OR NEW."descripcion" IS DISTINCT FROM OLD."descripcion"
     OR NEW."creada_en" IS DISTINCT FROM OLD."creada_en"
     OR NEW."vence_en" IS DISTINCT FROM OLD."vence_en"
     OR NEW."ultima_actividad_en" < OLD."ultima_actividad_en"
     OR (OLD."cerrada_en" IS NOT NULL
         AND (NEW."cerrada_en" IS DISTINCT FROM OLD."cerrada_en"
              OR NEW."motivo_cierre" IS DISTINCT FROM OLD."motivo_cierre"
              OR NEW."ultima_actividad_en" IS DISTINCT FROM OLD."ultima_actividad_en")) THEN
    RAISE EXCEPTION 'sesiones_cuenta_proteger' USING ERRCODE = 'check_violation';
  END IF;
  NEW."actualizado_en" := CURRENT_TIMESTAMP;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "sesiones_cuenta_proteger"
BEFORE INSERT OR UPDATE ON "sesiones_cuenta"
FOR EACH ROW EXECUTE FUNCTION "sesiones_cuenta_proteger"();

-- Al subir la versión de credencial se revocan en el acto todas las sesiones abiertas de la cuenta (D69, D81). La
-- validación de cada solicitud ya las rechaza por la versión; el cierre deja constancia del motivo.
CREATE FUNCTION "usuarios_revocar_sesiones"() RETURNS trigger LANGUAGE plpgsql
SET search_path = public, pg_temp AS $$
BEGIN
  IF NEW."version_credencial" <> OLD."version_credencial" THEN
    UPDATE "sesiones_cuenta" s
    SET "cerrada_en" = CURRENT_TIMESTAMP, "motivo_cierre" = 'revocacion'
    WHERE s."empresa_id" = OLD."empresa_id" AND s."usuario_id" = OLD."id" AND s."cerrada_en" IS NULL;
  END IF;
  RETURN NULL;
END;
$$;

CREATE TRIGGER "usuarios_revocar_sesiones"
AFTER UPDATE ON "usuarios"
FOR EACH ROW EXECUTE FUNCTION "usuarios_revocar_sesiones"();

-- RLS de sesiones_cuenta
ALTER TABLE "sesiones_cuenta" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "sesiones_cuenta" FORCE ROW LEVEL SECURITY;
CREATE POLICY "sesiones_cuenta_empresa" ON "sesiones_cuenta"
  USING ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int)
  WITH CHECK ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int);
