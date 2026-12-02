-- Passkeys (WebAuthn) de operadores como factor preferido (fase 15, tarea 15b-8; D23, D26, D33 y D42).
-- Tablas globales, sin empresa_id ni RLS y sin privilegios para ningún rol: el rol de plataforma solo ejecuta las
-- funciones SECURITY DEFINER de esta migración (npm run db:roles). Los desafíos se guardan solo como hash SHA-256,
-- ligados a una sesión y a un tipo, vencen a los 5 minutos y son de un solo uso.
CREATE TYPE "tipo_desafio_webauthn" AS ENUM ('registro', 'autenticacion');

CREATE TABLE "passkeys_operador" (
    "id" SERIAL NOT NULL,
    "operador_id" INTEGER NOT NULL,
    "credencial_id" TEXT NOT NULL,
    "clave_publica" BYTEA NOT NULL,
    "contador" BIGINT NOT NULL DEFAULT 0,
    "transportes" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "ultimo_uso_en" TIMESTAMPTZ(3),
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "passkeys_operador_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "passkeys_operador_credencial_id_key" ON "passkeys_operador"("credencial_id");
CREATE INDEX "passkeys_operador_operador_id_idx" ON "passkeys_operador"("operador_id");

ALTER TABLE "passkeys_operador" ADD CONSTRAINT "passkeys_operador_operador_id_fkey"
  FOREIGN KEY ("operador_id") REFERENCES "operadores_plataforma"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "passkeys_operador" ADD CONSTRAINT "passkeys_operador_credencial_id_check"
  CHECK ("credencial_id" ~ '^[A-Za-z0-9_-]+$' AND pg_catalog.length("credencial_id") BETWEEN 16 AND 1366);
ALTER TABLE "passkeys_operador" ADD CONSTRAINT "passkeys_operador_clave_publica_check"
  CHECK (pg_catalog.octet_length("clave_publica") BETWEEN 16 AND 2048);
ALTER TABLE "passkeys_operador" ADD CONSTRAINT "passkeys_operador_contador_check"
  CHECK ("contador" >= 0);

CREATE TABLE "desafios_webauthn_operador" (
    "id" SERIAL NOT NULL,
    "sesion_id" INTEGER NOT NULL,
    "tipo" "tipo_desafio_webauthn" NOT NULL,
    "desafio_hash" TEXT NOT NULL,
    "vence_en" TIMESTAMPTZ(3) NOT NULL,
    "usado_en" TIMESTAMPTZ(3),
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "desafios_webauthn_operador_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "desafios_webauthn_operador_sesion_id_tipo_key" ON "desafios_webauthn_operador"("sesion_id", "tipo");

-- La purga de sesiones (15b-5d) borra sus desafíos en cascada
ALTER TABLE "desafios_webauthn_operador" ADD CONSTRAINT "desafios_webauthn_operador_sesion_id_fkey"
  FOREIGN KEY ("sesion_id") REFERENCES "sesiones_operador"("id") ON DELETE CASCADE ON UPDATE RESTRICT;
ALTER TABLE "desafios_webauthn_operador" ADD CONSTRAINT "desafios_webauthn_operador_desafio_hash_check"
  CHECK ("desafio_hash" ~ '^[0-9a-f]{64}$');

-- Una passkey no cambia de operador, credencial ni clave, y su contador no retrocede
CREATE FUNCTION "passkeys_operador_inmutables"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."id" IS DISTINCT FROM OLD."id"
     OR NEW."operador_id" IS DISTINCT FROM OLD."operador_id"
     OR NEW."credencial_id" IS DISTINCT FROM OLD."credencial_id"
     OR NEW."clave_publica" IS DISTINCT FROM OLD."clave_publica"
     OR NEW."creado_en" IS DISTINCT FROM OLD."creado_en"
     OR NEW."contador" < OLD."contador" THEN
    RAISE EXCEPTION 'Una passkey no cambia de credencial ni retrocede su contador' USING ERRCODE = 'check_violation';
  END IF;
  NEW."actualizado_en" := CURRENT_TIMESTAMP;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "passkeys_operador_inmutables"
BEFORE UPDATE ON "passkeys_operador"
FOR EACH ROW EXECUTE FUNCTION "passkeys_operador_inmutables"();

CREATE FUNCTION "desafios_webauthn_operador_actualizado_en"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."sesion_id" IS DISTINCT FROM OLD."sesion_id" OR NEW."tipo" IS DISTINCT FROM OLD."tipo" THEN
    RAISE EXCEPTION 'Un desafío no cambia de sesión ni de tipo' USING ERRCODE = 'check_violation';
  END IF;
  NEW."actualizado_en" := CURRENT_TIMESTAMP;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "desafios_webauthn_operador_actualizado_en"
BEFORE UPDATE ON "desafios_webauthn_operador"
FOR EACH ROW EXECUTE FUNCTION "desafios_webauthn_operador_actualizado_en"();

DO $$
DECLARE
  concedido record;
BEGIN
  FOR concedido IN
    SELECT DISTINCT a.grantee::regrole::text AS rol
    FROM pg_class c
    CROSS JOIN LATERAL aclexplode(c.relacl) a
    WHERE c.oid IN (
        '"passkeys_operador"'::regclass, '"passkeys_operador_id_seq"'::regclass,
        '"desafios_webauthn_operador"'::regclass, '"desafios_webauthn_operador_id_seq"'::regclass)
      AND a.grantee <> 0
      AND a.grantee <> c.relowner
  LOOP
    EXECUTE format('REVOKE ALL ON TABLE "passkeys_operador" FROM %s', concedido.rol);
    EXECUTE format('REVOKE ALL ON SEQUENCE "passkeys_operador_id_seq" FROM %s', concedido.rol);
    EXECUTE format('REVOKE ALL ON TABLE "desafios_webauthn_operador" FROM %s', concedido.rol);
    EXECUTE format('REVOKE ALL ON SEQUENCE "desafios_webauthn_operador_id_seq" FROM %s', concedido.rol);
  END LOOP;
END
$$;

-- Función interna: el operador tiene algún factor confirmado (TOTP confirmado o al menos una passkey).
CREATE FUNCTION "operador_tiene_factor"("operador" integer) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (
           SELECT 1 FROM public."factores_totp_operador" f
           WHERE f."operador_id" = "operador" AND f."confirmado_en" IS NOT NULL)
      OR EXISTS (SELECT 1 FROM public."passkeys_operador" p WHERE p."operador_id" = "operador");
$$;

REVOKE ALL ON FUNCTION "operador_tiene_factor"(integer) FROM PUBLIC;

-- Función interna: consume el desafío vigente de la sesión y el tipo si su hash coincide.
CREATE FUNCTION "consumir_desafio_webauthn_operador"("sesion" integer, "tipo_desafio" text, "hash_desafio" text)
RETURNS boolean
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  desafio integer;
BEGIN
  SELECT d."id" INTO desafio
  FROM public."desafios_webauthn_operador" d
  WHERE d."sesion_id" = "sesion"
    AND d."tipo"::text = "tipo_desafio"
    AND d."desafio_hash" = "hash_desafio"
    AND d."usado_en" IS NULL
    AND pg_catalog.now() < d."vence_en"
  FOR UPDATE;
  IF NOT FOUND THEN
    RETURN false;
  END IF;
  UPDATE public."desafios_webauthn_operador" SET "usado_en" = pg_catalog.now() WHERE "id" = desafio;
  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION "consumir_desafio_webauthn_operador"(integer, text, text) FROM PUBLIC;

-- Desde 15b-8 los factores de 15b-7 cuentan también las passkeys.
CREATE OR REPLACE FUNCTION "registrar_totp_operador"("hash_identificador" text, "secreto" text) RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  actual record;
  factor record;
BEGIN
  IF "secreto" IS NULL OR "secreto" !~ '^v1\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]{22}\.[A-Za-z0-9_-]{16,200}$' THEN
    RETURN false;
  END IF;
  SELECT * INTO actual FROM public."sesion_operador_para_mfa"("hash_identificador");
  IF actual."sesion_id" IS NULL THEN
    RETURN false;
  END IF;
  IF NOT actual."mfa_completado" AND public."operador_tiene_factor"(actual."operador_id") THEN
    RETURN false;
  END IF;

  SELECT f."id", f."confirmado_en" INTO factor
  FROM public."factores_totp_operador" f
  WHERE f."operador_id" = actual."operador_id"
  FOR UPDATE;
  IF FOUND AND factor."confirmado_en" IS NOT NULL THEN
    RETURN false;
  END IF;

  IF FOUND THEN
    UPDATE public."factores_totp_operador" SET "secreto_cifrado" = "secreto" WHERE "id" = factor."id";
  ELSE
    INSERT INTO public."factores_totp_operador" ("operador_id", "secreto_cifrado")
    VALUES (actual."operador_id", "secreto");
  END IF;
  RETURN true;
END;
$$;

CREATE OR REPLACE FUNCTION "regenerar_codigos_recuperacion_operador"("hash_identificador" text, "hashes_codigos" text[])
RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  actual record;
BEGIN
  IF NOT public."codigos_recuperacion_validos"("hashes_codigos") THEN
    RETURN false;
  END IF;
  SELECT * INTO actual FROM public."sesion_operador_para_mfa"("hash_identificador");
  IF actual."sesion_id" IS NULL OR NOT actual."mfa_completado"
     OR NOT public."operador_tiene_factor"(actual."operador_id") THEN
    RETURN false;
  END IF;

  BEGIN
    UPDATE public."codigos_recuperacion_operador"
    SET "revocado_en" = pg_catalog.now()
    WHERE "operador_id" = actual."operador_id" AND "usado_en" IS NULL AND "revocado_en" IS NULL;
    INSERT INTO public."codigos_recuperacion_operador" ("operador_id", "codigo_hash")
    SELECT actual."operador_id", h FROM pg_catalog.unnest("hashes_codigos") h;
  EXCEPTION WHEN unique_violation THEN
    RETURN false;
  END;
  RETURN true;
END;
$$;

DROP FUNCTION "estado_mfa_operador"(text);

CREATE FUNCTION "estado_mfa_operador"("hash_identificador" text)
RETURNS TABLE (
  "mfa_completado" boolean, "totp_confirmado" boolean, "totp_pendiente" boolean,
  "codigos_disponibles" integer, "passkeys" integer
)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  actual record;
BEGIN
  SELECT * INTO actual FROM public."sesion_operador_para_mfa"("hash_identificador");
  IF actual."sesion_id" IS NULL THEN
    RETURN;
  END IF;

  "mfa_completado" := actual."mfa_completado";
  SELECT f."confirmado_en" IS NOT NULL, f."confirmado_en" IS NULL
  INTO "totp_confirmado", "totp_pendiente"
  FROM public."factores_totp_operador" f
  WHERE f."operador_id" = actual."operador_id";
  "totp_confirmado" := COALESCE("totp_confirmado", false);
  "totp_pendiente" := COALESCE("totp_pendiente", false);
  SELECT pg_catalog.count(*)::integer INTO "codigos_disponibles"
  FROM public."codigos_recuperacion_operador" c
  WHERE c."operador_id" = actual."operador_id" AND c."usado_en" IS NULL AND c."revocado_en" IS NULL;
  SELECT pg_catalog.count(*)::integer INTO "passkeys"
  FROM public."passkeys_operador" p
  WHERE p."operador_id" = actual."operador_id";
  RETURN NEXT;
END;
$$;

-- Crea o reemplaza el desafío de la sesión. Registro: antes de completar el MFA solo sin factores confirmados.
-- Autenticación: solo antes de completar el MFA y con al menos una passkey.
CREATE FUNCTION "crear_desafio_webauthn_operador"("hash_identificador" text, "tipo_desafio" text, "hash_desafio" text)
RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  actual record;
BEGIN
  IF "tipo_desafio" IS NULL OR "tipo_desafio" NOT IN ('registro', 'autenticacion')
     OR "hash_desafio" IS NULL OR "hash_desafio" !~ '^[0-9a-f]{64}$' THEN
    RETURN false;
  END IF;
  SELECT * INTO actual FROM public."sesion_operador_para_mfa"("hash_identificador");
  IF actual."sesion_id" IS NULL THEN
    RETURN false;
  END IF;
  IF "tipo_desafio" = 'registro' AND NOT actual."mfa_completado"
     AND public."operador_tiene_factor"(actual."operador_id") THEN
    RETURN false;
  END IF;
  IF "tipo_desafio" = 'autenticacion' AND (actual."mfa_completado" OR NOT EXISTS (
       SELECT 1 FROM public."passkeys_operador" p WHERE p."operador_id" = actual."operador_id")) THEN
    RETURN false;
  END IF;

  INSERT INTO public."desafios_webauthn_operador" ("sesion_id", "tipo", "desafio_hash", "vence_en")
  VALUES (actual."sesion_id", "tipo_desafio"::public."tipo_desafio_webauthn", "hash_desafio",
          pg_catalog.now() + interval '5 minutes')
  ON CONFLICT ("sesion_id", "tipo") DO UPDATE
  SET "desafio_hash" = EXCLUDED."desafio_hash", "vence_en" = EXCLUDED."vence_en", "usado_en" = NULL;
  RETURN true;
END;
$$;

-- Passkeys del operador de la sesión: identificador, clave pública, contador y transportes.
CREATE FUNCTION "passkeys_operador_sesion"("hash_identificador" text)
RETURNS TABLE ("credencial_id" text, "clave_publica" bytea, "contador" bigint, "transportes" text[])
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  actual record;
BEGIN
  SELECT * INTO actual FROM public."sesion_operador_para_mfa"("hash_identificador");
  IF actual."sesion_id" IS NULL THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT p."credencial_id", p."clave_publica", p."contador", p."transportes"
  FROM public."passkeys_operador" p
  WHERE p."operador_id" = actual."operador_id"
  ORDER BY p."id";
END;
$$;

-- Registra una passkey ya verificada por la API consumiendo el desafío de registro. Si la sesión no tenía el MFA
-- completo (primer factor), reemplaza los códigos de recuperación y rota la sesión (D42): devuelve 'rotada'.
-- Con el MFA completo la agrega sin rotar: 'agregada'. Cualquier fallo devuelve NULL sin cambios.
CREATE FUNCTION "registrar_passkey_operador"(
  "hash_identificador" text, "hash_nuevo" text, "hash_desafio" text, "credencial" text, "clave" bytea,
  "contador_inicial" bigint, "transportes_credencial" text[], "hashes_codigos" text[]
) RETURNS text
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  actual record;
BEGIN
  IF "hash_nuevo" IS NULL OR "hash_nuevo" !~ '^[0-9a-f]{64}$'
     OR "hash_desafio" IS NULL OR "hash_desafio" !~ '^[0-9a-f]{64}$'
     OR "credencial" IS NULL OR "clave" IS NULL OR "contador_inicial" IS NULL OR "contador_inicial" < 0
     OR NOT public."codigos_recuperacion_validos"("hashes_codigos") THEN
    RETURN NULL;
  END IF;
  SELECT * INTO actual FROM public."sesion_operador_para_mfa"("hash_identificador");
  IF actual."sesion_id" IS NULL THEN
    RETURN NULL;
  END IF;
  IF NOT actual."mfa_completado" AND public."operador_tiene_factor"(actual."operador_id") THEN
    RETURN NULL;
  END IF;

  BEGIN
    IF NOT public."consumir_desafio_webauthn_operador"(actual."sesion_id", 'registro', "hash_desafio") THEN
      RETURN NULL;
    END IF;
    INSERT INTO public."passkeys_operador" ("operador_id", "credencial_id", "clave_publica", "contador", "transportes")
    VALUES (actual."operador_id", "credencial", "clave", "contador_inicial",
            COALESCE("transportes_credencial", ARRAY[]::text[]));
    IF actual."mfa_completado" THEN
      RETURN 'agregada';
    END IF;
    UPDATE public."codigos_recuperacion_operador"
    SET "revocado_en" = pg_catalog.now()
    WHERE "operador_id" = actual."operador_id" AND "usado_en" IS NULL AND "revocado_en" IS NULL;
    INSERT INTO public."codigos_recuperacion_operador" ("operador_id", "codigo_hash")
    SELECT actual."operador_id", h FROM pg_catalog.unnest("hashes_codigos") h;
    PERFORM public."rotar_sesion_operador_mfa"(actual."sesion_id", "hash_nuevo");
  EXCEPTION WHEN unique_violation OR check_violation THEN
    RETURN NULL;
  END;
  RETURN 'rotada';
END;
$$;

-- Segundo factor con una passkey ya verificada por la API: consume el desafío de autenticación, exige que el
-- contador avance cuando el autenticador lo usa y rota la sesión (D42).
CREATE FUNCTION "verificar_passkey_operador"(
  "hash_identificador" text, "hash_nuevo" text, "hash_desafio" text, "credencial" text, "contador_nuevo" bigint
) RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  actual record;
  passkey record;
BEGIN
  IF "hash_nuevo" IS NULL OR "hash_nuevo" !~ '^[0-9a-f]{64}$'
     OR "hash_desafio" IS NULL OR "hash_desafio" !~ '^[0-9a-f]{64}$'
     OR "credencial" IS NULL OR "contador_nuevo" IS NULL OR "contador_nuevo" < 0 THEN
    RETURN false;
  END IF;
  SELECT * INTO actual FROM public."sesion_operador_para_mfa"("hash_identificador");
  IF actual."sesion_id" IS NULL OR actual."mfa_completado" THEN
    RETURN false;
  END IF;

  SELECT p."id", p."contador" INTO passkey
  FROM public."passkeys_operador" p
  WHERE p."operador_id" = actual."operador_id" AND p."credencial_id" = "credencial"
  FOR UPDATE;
  IF NOT FOUND OR (("contador_nuevo" > 0 OR passkey."contador" > 0) AND "contador_nuevo" <= passkey."contador") THEN
    RETURN false;
  END IF;

  BEGIN
    IF NOT public."consumir_desafio_webauthn_operador"(actual."sesion_id", 'autenticacion', "hash_desafio") THEN
      RETURN false;
    END IF;
    UPDATE public."passkeys_operador"
    SET "contador" = "contador_nuevo", "ultimo_uso_en" = pg_catalog.now()
    WHERE "id" = passkey."id";
    PERFORM public."rotar_sesion_operador_mfa"(actual."sesion_id", "hash_nuevo");
  EXCEPTION WHEN unique_violation THEN
    RETURN false;
  END;
  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION "estado_mfa_operador"(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION "crear_desafio_webauthn_operador"(text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION "passkeys_operador_sesion"(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION "registrar_passkey_operador"(text, text, text, text, bytea, bigint, text[], text[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION "verificar_passkey_operador"(text, text, text, text, bigint) FROM PUBLIC;
