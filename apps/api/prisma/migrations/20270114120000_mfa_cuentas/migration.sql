-- Entrega 6 de la autenticación centralizada: MFA de las cuentas de empresa que lo requieren (D108, D114, D121, D129,
-- D148 y D152). Tablas propias de las cuentas de empresa, separadas de las de los operadores de plataforma, con RLS por
-- empresa. Los secretos TOTP se guardan cifrados por la aplicación; los códigos de recuperación, los desafíos WebAuthn y
-- los identificadores de los ingresos pendientes, solo como hash SHA-256. Son material de credencial de la cuenta, no
-- historial de negocio: si se borra la cuenta, se borran con ella (ON DELETE CASCADE).

CREATE TYPE "tipo_desafio_mfa_cuenta" AS ENUM ('registro', 'autenticacion');
CREATE TYPE "metodo_ingreso_mfa_cuenta" AS ENUM ('central', 'heredado');

-- Factor TOTP. Una cuenta tiene a lo sumo un TOTP confirmado y uno pendiente de confirmar; confirmar el pendiente
-- reemplaza al anterior. El último paso usado impide repetir un código.
CREATE TABLE "mfa_totp_cuenta" (
    "id" SERIAL NOT NULL,
    "empresa_id" INTEGER NOT NULL,
    "usuario_id" INTEGER NOT NULL,
    "secreto_cifrado" TEXT NOT NULL,
    "confirmado_en" TIMESTAMPTZ(3),
    "ultimo_paso" BIGINT,
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "mfa_totp_cuenta_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "mfa_totp_cuenta_empresa_id_usuario_id_idx" ON "mfa_totp_cuenta"("empresa_id", "usuario_id");
-- Un TOTP confirmado y uno pendiente por cuenta. Prisma no representa índices parciales
CREATE UNIQUE INDEX "mfa_totp_cuenta_confirmado_key" ON "mfa_totp_cuenta"("empresa_id", "usuario_id")
  WHERE "confirmado_en" IS NOT NULL;
CREATE UNIQUE INDEX "mfa_totp_cuenta_pendiente_key" ON "mfa_totp_cuenta"("empresa_id", "usuario_id")
  WHERE "confirmado_en" IS NULL;
ALTER TABLE "mfa_totp_cuenta" ADD CONSTRAINT "mfa_totp_cuenta_empresa_id_fkey"
  FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "mfa_totp_cuenta" ADD CONSTRAINT "mfa_totp_cuenta_usuario_id_fkey"
  FOREIGN KEY ("empresa_id", "usuario_id") REFERENCES "usuarios"("empresa_id", "id") ON DELETE CASCADE ON UPDATE RESTRICT;
ALTER TABLE "mfa_totp_cuenta" ADD CONSTRAINT "mfa_totp_cuenta_ultimo_paso_check"
  CHECK ("ultimo_paso" IS NULL OR "ultimo_paso" >= 0);
ALTER TABLE "mfa_totp_cuenta" ADD CONSTRAINT "mfa_totp_cuenta_confirmado_check"
  CHECK ("confirmado_en" IS NOT NULL OR "ultimo_paso" IS NULL);

-- Passkeys (credenciales WebAuthn): identificador de la credencial, clave pública COSE y contador de firmas.
CREATE TABLE "mfa_passkeys_cuenta" (
    "id" SERIAL NOT NULL,
    "empresa_id" INTEGER NOT NULL,
    "usuario_id" INTEGER NOT NULL,
    "credencial_id" TEXT NOT NULL,
    "clave_publica" BYTEA NOT NULL,
    "contador" BIGINT NOT NULL DEFAULT 0,
    "transportes" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ultimo_uso_en" TIMESTAMPTZ(3),
    "actualizado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "mfa_passkeys_cuenta_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "mfa_passkeys_cuenta_empresa_id_credencial_id_key"
  ON "mfa_passkeys_cuenta"("empresa_id", "credencial_id");
CREATE INDEX "mfa_passkeys_cuenta_empresa_id_usuario_id_idx" ON "mfa_passkeys_cuenta"("empresa_id", "usuario_id");
ALTER TABLE "mfa_passkeys_cuenta" ADD CONSTRAINT "mfa_passkeys_cuenta_empresa_id_fkey"
  FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "mfa_passkeys_cuenta" ADD CONSTRAINT "mfa_passkeys_cuenta_usuario_id_fkey"
  FOREIGN KEY ("empresa_id", "usuario_id") REFERENCES "usuarios"("empresa_id", "id") ON DELETE CASCADE ON UPDATE RESTRICT;
ALTER TABLE "mfa_passkeys_cuenta" ADD CONSTRAINT "mfa_passkeys_cuenta_credencial_id_check"
  CHECK (char_length("credencial_id") BETWEEN 1 AND 1024);
ALTER TABLE "mfa_passkeys_cuenta" ADD CONSTRAINT "mfa_passkeys_cuenta_contador_check" CHECK ("contador" >= 0);

-- Códigos de recuperación de un solo uso, solo como hash.
CREATE TABLE "mfa_codigos_recuperacion_cuenta" (
    "id" SERIAL NOT NULL,
    "empresa_id" INTEGER NOT NULL,
    "usuario_id" INTEGER NOT NULL,
    "codigo_hash" TEXT NOT NULL,
    "usado_en" TIMESTAMPTZ(3),
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "mfa_codigos_recuperacion_cuenta_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "mfa_codigos_recuperacion_cuenta_codigo_key"
  ON "mfa_codigos_recuperacion_cuenta"("empresa_id", "usuario_id", "codigo_hash");
CREATE INDEX "mfa_codigos_recuperacion_cuenta_empresa_id_usuario_id_idx"
  ON "mfa_codigos_recuperacion_cuenta"("empresa_id", "usuario_id");
ALTER TABLE "mfa_codigos_recuperacion_cuenta" ADD CONSTRAINT "mfa_codigos_recuperacion_cuenta_empresa_id_fkey"
  FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "mfa_codigos_recuperacion_cuenta" ADD CONSTRAINT "mfa_codigos_recuperacion_cuenta_usuario_id_fkey"
  FOREIGN KEY ("empresa_id", "usuario_id") REFERENCES "usuarios"("empresa_id", "id") ON DELETE CASCADE ON UPDATE RESTRICT;
ALTER TABLE "mfa_codigos_recuperacion_cuenta" ADD CONSTRAINT "mfa_codigos_recuperacion_cuenta_codigo_hash_check"
  CHECK ("codigo_hash" ~ '^[0-9a-f]{64}$');

-- Desafíos WebAuthn: solo el hash, de un solo uso, de cinco minutos y ligados a la cuenta y a su versión de credencial.
CREATE TABLE "mfa_desafios_cuenta" (
    "id" SERIAL NOT NULL,
    "empresa_id" INTEGER NOT NULL,
    "usuario_id" INTEGER NOT NULL,
    "tipo" "tipo_desafio_mfa_cuenta" NOT NULL,
    "desafio_hash" TEXT NOT NULL,
    "version_credencial" INTEGER NOT NULL,
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "vence_en" TIMESTAMPTZ(3) NOT NULL,
    "usado_en" TIMESTAMPTZ(3),
    "actualizado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "mfa_desafios_cuenta_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "mfa_desafios_cuenta_desafio_hash_key" ON "mfa_desafios_cuenta"("desafio_hash");
CREATE INDEX "mfa_desafios_cuenta_empresa_id_usuario_id_idx" ON "mfa_desafios_cuenta"("empresa_id", "usuario_id");
ALTER TABLE "mfa_desafios_cuenta" ADD CONSTRAINT "mfa_desafios_cuenta_empresa_id_fkey"
  FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "mfa_desafios_cuenta" ADD CONSTRAINT "mfa_desafios_cuenta_usuario_id_fkey"
  FOREIGN KEY ("empresa_id", "usuario_id") REFERENCES "usuarios"("empresa_id", "id") ON DELETE CASCADE ON UPDATE RESTRICT;
ALTER TABLE "mfa_desafios_cuenta" ADD CONSTRAINT "mfa_desafios_cuenta_desafio_hash_check"
  CHECK ("desafio_hash" ~ '^[0-9a-f]{64}$');
ALTER TABLE "mfa_desafios_cuenta" ADD CONSTRAINT "mfa_desafios_cuenta_vigencia_check"
  CHECK ("vence_en" = "creado_en" + interval '5 minutes');

-- Ingresos pendientes de MFA: después de comprobar la contraseña de una cuenta que requiere MFA, solo se emite este
-- identificador limitado a las rutas de enrolamiento y verificación. No es una sesión: no autoriza ninguna otra ruta.
-- Vale diez minutos, una sola vez y solo con la versión de credencial con la que nació.
CREATE TABLE "mfa_ingresos_cuenta" (
    "id" SERIAL NOT NULL,
    "empresa_id" INTEGER NOT NULL,
    "usuario_id" INTEGER NOT NULL,
    "identificador_hash" TEXT NOT NULL,
    "metodo" "metodo_ingreso_mfa_cuenta" NOT NULL,
    "version_credencial" INTEGER NOT NULL,
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "vence_en" TIMESTAMPTZ(3) NOT NULL,
    "completado_en" TIMESTAMPTZ(3),
    "actualizado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "mfa_ingresos_cuenta_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "mfa_ingresos_cuenta_identificador_hash_key" ON "mfa_ingresos_cuenta"("identificador_hash");
CREATE INDEX "mfa_ingresos_cuenta_empresa_id_usuario_id_idx" ON "mfa_ingresos_cuenta"("empresa_id", "usuario_id");
ALTER TABLE "mfa_ingresos_cuenta" ADD CONSTRAINT "mfa_ingresos_cuenta_empresa_id_fkey"
  FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "mfa_ingresos_cuenta" ADD CONSTRAINT "mfa_ingresos_cuenta_usuario_id_fkey"
  FOREIGN KEY ("empresa_id", "usuario_id") REFERENCES "usuarios"("empresa_id", "id") ON DELETE CASCADE ON UPDATE RESTRICT;
ALTER TABLE "mfa_ingresos_cuenta" ADD CONSTRAINT "mfa_ingresos_cuenta_identificador_hash_check"
  CHECK ("identificador_hash" ~ '^[0-9a-f]{64}$');
ALTER TABLE "mfa_ingresos_cuenta" ADD CONSTRAINT "mfa_ingresos_cuenta_vigencia_check"
  CHECK ("vence_en" = "creado_en" + interval '10 minutes');
ALTER TABLE "mfa_ingresos_cuenta" ADD CONSTRAINT "mfa_ingresos_cuenta_version_credencial_check"
  CHECK ("version_credencial" >= 1);

-- Protecciones: los factores, códigos, desafíos e ingresos no cambian de cuenta ni de contenido. Solo avanzan el uso
-- (una vez), la confirmación del TOTP (una vez), el último paso del TOTP y el contador de la passkey (sin retroceder).
CREATE FUNCTION "mfa_cuenta_proteger"() RETURNS trigger LANGUAGE plpgsql
SET search_path = public, pg_temp AS $$
BEGIN
  IF NEW."id" IS DISTINCT FROM OLD."id"
     OR NEW."empresa_id" IS DISTINCT FROM OLD."empresa_id"
     OR NEW."usuario_id" IS DISTINCT FROM OLD."usuario_id" THEN
    RAISE EXCEPTION 'mfa_cuenta_proteger' USING ERRCODE = 'check_violation';
  END IF;
  IF TG_TABLE_NAME = 'mfa_totp_cuenta' THEN
    IF NEW."secreto_cifrado" IS DISTINCT FROM OLD."secreto_cifrado"
       OR (OLD."confirmado_en" IS NOT NULL AND NEW."confirmado_en" IS DISTINCT FROM OLD."confirmado_en")
       OR NEW."ultimo_paso" < OLD."ultimo_paso"
       OR (OLD."ultimo_paso" IS NOT NULL AND NEW."ultimo_paso" IS NULL) THEN
      RAISE EXCEPTION 'mfa_cuenta_proteger' USING ERRCODE = 'check_violation';
    END IF;
  ELSIF TG_TABLE_NAME = 'mfa_passkeys_cuenta' THEN
    IF NEW."credencial_id" IS DISTINCT FROM OLD."credencial_id"
       OR NEW."clave_publica" IS DISTINCT FROM OLD."clave_publica"
       OR NEW."transportes" IS DISTINCT FROM OLD."transportes"
       OR NEW."creado_en" IS DISTINCT FROM OLD."creado_en"
       OR NEW."contador" < OLD."contador" THEN
      RAISE EXCEPTION 'mfa_cuenta_proteger' USING ERRCODE = 'check_violation';
    END IF;
  ELSIF TG_TABLE_NAME = 'mfa_codigos_recuperacion_cuenta' THEN
    IF NEW."codigo_hash" IS DISTINCT FROM OLD."codigo_hash"
       OR (OLD."usado_en" IS NOT NULL AND NEW."usado_en" IS DISTINCT FROM OLD."usado_en") THEN
      RAISE EXCEPTION 'mfa_cuenta_proteger' USING ERRCODE = 'check_violation';
    END IF;
  ELSIF TG_TABLE_NAME = 'mfa_desafios_cuenta' THEN
    IF NEW."tipo" IS DISTINCT FROM OLD."tipo"
       OR NEW."desafio_hash" IS DISTINCT FROM OLD."desafio_hash"
       OR NEW."version_credencial" IS DISTINCT FROM OLD."version_credencial"
       OR NEW."creado_en" IS DISTINCT FROM OLD."creado_en"
       OR NEW."vence_en" IS DISTINCT FROM OLD."vence_en"
       OR (OLD."usado_en" IS NOT NULL AND NEW."usado_en" IS DISTINCT FROM OLD."usado_en") THEN
      RAISE EXCEPTION 'mfa_cuenta_proteger' USING ERRCODE = 'check_violation';
    END IF;
  ELSIF TG_TABLE_NAME = 'mfa_ingresos_cuenta' THEN
    IF NEW."identificador_hash" IS DISTINCT FROM OLD."identificador_hash"
       OR NEW."metodo" IS DISTINCT FROM OLD."metodo"
       OR NEW."version_credencial" IS DISTINCT FROM OLD."version_credencial"
       OR NEW."creado_en" IS DISTINCT FROM OLD."creado_en"
       OR NEW."vence_en" IS DISTINCT FROM OLD."vence_en"
       OR (OLD."completado_en" IS NOT NULL AND NEW."completado_en" IS DISTINCT FROM OLD."completado_en") THEN
      RAISE EXCEPTION 'mfa_cuenta_proteger' USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  NEW."actualizado_en" := CURRENT_TIMESTAMP;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "mfa_totp_cuenta_proteger" BEFORE UPDATE ON "mfa_totp_cuenta"
FOR EACH ROW EXECUTE FUNCTION "mfa_cuenta_proteger"();
CREATE TRIGGER "mfa_passkeys_cuenta_proteger" BEFORE UPDATE ON "mfa_passkeys_cuenta"
FOR EACH ROW EXECUTE FUNCTION "mfa_cuenta_proteger"();
CREATE TRIGGER "mfa_codigos_recuperacion_cuenta_proteger" BEFORE UPDATE ON "mfa_codigos_recuperacion_cuenta"
FOR EACH ROW EXECUTE FUNCTION "mfa_cuenta_proteger"();
CREATE TRIGGER "mfa_desafios_cuenta_proteger" BEFORE UPDATE ON "mfa_desafios_cuenta"
FOR EACH ROW EXECUTE FUNCTION "mfa_cuenta_proteger"();
CREATE TRIGGER "mfa_ingresos_cuenta_proteger" BEFORE UPDATE ON "mfa_ingresos_cuenta"
FOR EACH ROW EXECUTE FUNCTION "mfa_cuenta_proteger"();

-- Una sesión de cuenta registra si nació después de completar el MFA. El valor se fija al crearla y no cambia: una
-- sesión sin MFA no se convierte en una con MFA (hay que volver a ingresar).
ALTER TABLE "sesiones_cuenta" ADD COLUMN "mfa_verificado_en" TIMESTAMPTZ(3);
ALTER TABLE "sesiones_cuenta" ADD CONSTRAINT "sesiones_cuenta_mfa_verificado_en_check"
  CHECK ("mfa_verificado_en" IS NULL OR "mfa_verificado_en" = "creada_en");

CREATE OR REPLACE FUNCTION "sesiones_cuenta_proteger"() RETURNS trigger LANGUAGE plpgsql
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
     OR NEW."mfa_verificado_en" IS DISTINCT FROM OLD."mfa_verificado_en"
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

-- RLS por empresa, como las demás tablas de negocio
ALTER TABLE "mfa_totp_cuenta" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "mfa_totp_cuenta" FORCE ROW LEVEL SECURITY;
CREATE POLICY "mfa_totp_cuenta_empresa" ON "mfa_totp_cuenta"
  USING ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int)
  WITH CHECK ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int);

ALTER TABLE "mfa_passkeys_cuenta" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "mfa_passkeys_cuenta" FORCE ROW LEVEL SECURITY;
CREATE POLICY "mfa_passkeys_cuenta_empresa" ON "mfa_passkeys_cuenta"
  USING ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int)
  WITH CHECK ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int);

ALTER TABLE "mfa_codigos_recuperacion_cuenta" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "mfa_codigos_recuperacion_cuenta" FORCE ROW LEVEL SECURITY;
CREATE POLICY "mfa_codigos_recuperacion_cuenta_empresa" ON "mfa_codigos_recuperacion_cuenta"
  USING ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int)
  WITH CHECK ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int);

ALTER TABLE "mfa_desafios_cuenta" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "mfa_desafios_cuenta" FORCE ROW LEVEL SECURITY;
CREATE POLICY "mfa_desafios_cuenta_empresa" ON "mfa_desafios_cuenta"
  USING ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int)
  WITH CHECK ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int);

ALTER TABLE "mfa_ingresos_cuenta" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "mfa_ingresos_cuenta" FORCE ROW LEVEL SECURITY;
CREATE POLICY "mfa_ingresos_cuenta_empresa" ON "mfa_ingresos_cuenta"
  USING ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int)
  WITH CHECK ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int);
