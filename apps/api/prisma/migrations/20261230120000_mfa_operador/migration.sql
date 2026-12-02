-- MFA de operadores con TOTP y códigos de recuperación (fase 15, tarea 15b-7; D23, D33 y D42).
-- Tablas globales, sin empresa_id ni RLS. El secreto TOTP se guarda cifrado por la API (formato v1.<iv>.<tag>.<cifrado>)
-- y los códigos de recuperación solo como hash SHA-256. Ningún rol recibe privilegios sobre las tablas: el rol de
-- plataforma solo ejecuta las funciones SECURITY DEFINER de esta migración (npm run db:roles).
CREATE TABLE "factores_totp_operador" (
    "id" SERIAL NOT NULL,
    "operador_id" INTEGER NOT NULL,
    "secreto_cifrado" TEXT NOT NULL,
    "confirmado_en" TIMESTAMPTZ(3),
    "ultimo_paso" BIGINT,
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "factores_totp_operador_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "factores_totp_operador_operador_id_key" ON "factores_totp_operador"("operador_id");

ALTER TABLE "factores_totp_operador" ADD CONSTRAINT "factores_totp_operador_operador_id_fkey"
  FOREIGN KEY ("operador_id") REFERENCES "operadores_plataforma"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "factores_totp_operador" ADD CONSTRAINT "factores_totp_operador_secreto_cifrado_check"
  CHECK ("secreto_cifrado" ~ '^v1\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]{22}\.[A-Za-z0-9_-]{16,200}$');
ALTER TABLE "factores_totp_operador" ADD CONSTRAINT "factores_totp_operador_ultimo_paso_check"
  CHECK ("ultimo_paso" IS NULL OR "ultimo_paso" >= 0);
ALTER TABLE "factores_totp_operador" ADD CONSTRAINT "factores_totp_operador_confirmacion_check"
  CHECK ("confirmado_en" IS NOT NULL OR "ultimo_paso" IS NULL);

CREATE TABLE "codigos_recuperacion_operador" (
    "id" SERIAL NOT NULL,
    "operador_id" INTEGER NOT NULL,
    "codigo_hash" TEXT NOT NULL,
    "usado_en" TIMESTAMPTZ(3),
    "revocado_en" TIMESTAMPTZ(3),
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "codigos_recuperacion_operador_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "codigos_recuperacion_operador_codigo_hash_key" ON "codigos_recuperacion_operador"("codigo_hash");

-- Códigos disponibles por operador. Prisma no representa índices parciales
CREATE INDEX "codigos_recuperacion_operador_disponibles_idx" ON "codigos_recuperacion_operador"("operador_id")
  WHERE "usado_en" IS NULL AND "revocado_en" IS NULL;

ALTER TABLE "codigos_recuperacion_operador" ADD CONSTRAINT "codigos_recuperacion_operador_operador_id_fkey"
  FOREIGN KEY ("operador_id") REFERENCES "operadores_plataforma"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "codigos_recuperacion_operador" ADD CONSTRAINT "codigos_recuperacion_operador_codigo_hash_check"
  CHECK ("codigo_hash" ~ '^[0-9a-f]{64}$');
ALTER TABLE "codigos_recuperacion_operador" ADD CONSTRAINT "codigos_recuperacion_operador_uso_check"
  CHECK ("usado_en" IS NULL OR "revocado_en" IS NULL);

-- Un factor confirmado no vuelve a pendiente ni cambia de secreto; un código usado o revocado no se reactiva
CREATE FUNCTION "factores_totp_operador_inmutables"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."id" IS DISTINCT FROM OLD."id" OR NEW."operador_id" IS DISTINCT FROM OLD."operador_id" THEN
    RAISE EXCEPTION 'El factor TOTP no puede cambiar de operador' USING ERRCODE = 'check_violation';
  END IF;
  IF OLD."confirmado_en" IS NOT NULL AND (
       NEW."confirmado_en" IS DISTINCT FROM OLD."confirmado_en"
       OR NEW."secreto_cifrado" IS DISTINCT FROM OLD."secreto_cifrado"
       OR NEW."ultimo_paso" < OLD."ultimo_paso") THEN
    RAISE EXCEPTION 'Un factor TOTP confirmado no cambia de secreto ni retrocede' USING ERRCODE = 'check_violation';
  END IF;
  NEW."actualizado_en" := CURRENT_TIMESTAMP;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "factores_totp_operador_inmutables"
BEFORE UPDATE ON "factores_totp_operador"
FOR EACH ROW EXECUTE FUNCTION "factores_totp_operador_inmutables"();

CREATE FUNCTION "codigos_recuperacion_operador_inmutables"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."id" IS DISTINCT FROM OLD."id"
     OR NEW."operador_id" IS DISTINCT FROM OLD."operador_id"
     OR NEW."codigo_hash" IS DISTINCT FROM OLD."codigo_hash"
     OR NEW."creado_en" IS DISTINCT FROM OLD."creado_en"
     OR (OLD."usado_en" IS NOT NULL AND NEW."usado_en" IS DISTINCT FROM OLD."usado_en")
     OR (OLD."revocado_en" IS NOT NULL AND NEW."revocado_en" IS DISTINCT FROM OLD."revocado_en") THEN
    RAISE EXCEPTION 'Un código de recuperación usado o revocado no cambia' USING ERRCODE = 'check_violation';
  END IF;
  NEW."actualizado_en" := CURRENT_TIMESTAMP;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "codigos_recuperacion_operador_inmutables"
BEFORE UPDATE ON "codigos_recuperacion_operador"
FOR EACH ROW EXECUTE FUNCTION "codigos_recuperacion_operador_inmutables"();

-- Los privilegios por omisión del rol de migraciones dan acceso a la api en cada tabla nueva:
-- se retiran aquí para que no exista ese acceso entre db:deploy y db:roles
DO $$
DECLARE
  concedido record;
BEGIN
  FOR concedido IN
    SELECT DISTINCT a.grantee::regrole::text AS rol
    FROM pg_class c
    CROSS JOIN LATERAL aclexplode(c.relacl) a
    WHERE c.oid IN (
        '"factores_totp_operador"'::regclass, '"factores_totp_operador_id_seq"'::regclass,
        '"codigos_recuperacion_operador"'::regclass, '"codigos_recuperacion_operador_id_seq"'::regclass)
      AND a.grantee <> 0
      AND a.grantee <> c.relowner
  LOOP
    EXECUTE format('REVOKE ALL ON TABLE "factores_totp_operador" FROM %s', concedido.rol);
    EXECUTE format('REVOKE ALL ON SEQUENCE "factores_totp_operador_id_seq" FROM %s', concedido.rol);
    EXECUTE format('REVOKE ALL ON TABLE "codigos_recuperacion_operador" FROM %s', concedido.rol);
    EXECUTE format('REVOKE ALL ON SEQUENCE "codigos_recuperacion_operador_id_seq" FROM %s', concedido.rol);
  END LOOP;
END
$$;

-- Funciones internas: sin EXECUTE para ningún rol distinto del dueño; las llaman las funciones SECURITY DEFINER.
-- Bloquean en el orden de 15b-5b: operador y después sesión. La sesión debe seguir valiendo (abierta, sin vencer,
-- activa en los últimos 30 minutos, operador activo y misma versión de credencial).
CREATE FUNCTION "sesion_operador_para_mfa"("hash_identificador" text)
RETURNS TABLE ("sesion_id" integer, "operador_id" integer, "mfa_completado" boolean)
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  operador integer;
  sesion record;
BEGIN
  IF "hash_identificador" IS NULL OR "hash_identificador" !~ '^[0-9a-f]{64}$' THEN
    RETURN;
  END IF;

  SELECT s."operador_id" INTO operador
  FROM public."sesiones_operador" s
  WHERE s."identificador_hash" = "hash_identificador";
  IF NOT FOUND THEN
    RETURN;
  END IF;

  PERFORM 1 FROM public."operadores_plataforma" o WHERE o."id" = operador AND o."activo" FOR UPDATE;
  IF NOT FOUND THEN
    RETURN;
  END IF;

  SELECT s."id", s."mfa_completado_en" INTO sesion
  FROM public."sesiones_operador" s
  JOIN public."operadores_plataforma" o ON o."id" = s."operador_id"
  WHERE s."identificador_hash" = "hash_identificador"
    AND s."operador_id" = operador
    AND s."cerrada_en" IS NULL
    AND pg_catalog.now() < s."vence_en"
    AND pg_catalog.now() < s."ultima_actividad_en" + interval '30 minutes'
    AND o."version_credencial" = s."version_credencial"
  FOR UPDATE OF s;
  IF NOT FOUND THEN
    RETURN;
  END IF;

  "sesion_id" := sesion."id";
  "operador_id" := operador;
  "mfa_completado" := sesion."mfa_completado_en" IS NOT NULL;
  RETURN NEXT;
END;
$$;

-- Rotación de D42: la sesión nueva conserva operador, versión de credencial y vencimiento absoluto, y nace con el
-- MFA completo; la anterior se cierra con motivo rotacion.
CREATE FUNCTION "rotar_sesion_operador_mfa"("sesion" integer, "hash_nuevo" text) RETURNS void
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  INSERT INTO public."sesiones_operador"
    ("operador_id", "identificador_hash", "version_credencial", "vence_en", "mfa_completado_en")
  SELECT s."operador_id", "hash_nuevo", s."version_credencial", s."vence_en", pg_catalog.now()
  FROM public."sesiones_operador" s
  WHERE s."id" = "sesion";

  UPDATE public."sesiones_operador"
  SET "cerrada_en" = pg_catalog.now(), "motivo_cierre" = 'rotacion'
  WHERE "id" = "sesion";
END;
$$;

CREATE FUNCTION "codigos_recuperacion_validos"("hashes" text[]) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT "hashes" IS NOT NULL
    AND pg_catalog.cardinality("hashes") = 10
    AND NOT EXISTS (SELECT 1 FROM pg_catalog.unnest("hashes") h WHERE h IS NULL OR h !~ '^[0-9a-f]{64}$')
    AND (SELECT pg_catalog.count(DISTINCT h) FROM pg_catalog.unnest("hashes") h) = 10;
$$;

REVOKE ALL ON FUNCTION "sesion_operador_para_mfa"(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION "rotar_sesion_operador_mfa"(integer, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION "codigos_recuperacion_validos"(text[]) FROM PUBLIC;

-- Estado del MFA de la sesión: nunca devuelve secretos ni hashes.
CREATE FUNCTION "estado_mfa_operador"("hash_identificador" text)
RETURNS TABLE ("mfa_completado" boolean, "totp_confirmado" boolean, "totp_pendiente" boolean, "codigos_disponibles" integer)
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
  RETURN NEXT;
END;
$$;

-- Registro de un TOTP pendiente. Antes de completar el MFA solo se permite si el operador no tiene ningún factor
-- confirmado, para que la contraseña sola no agregue factores. Un TOTP confirmado no se reemplaza.
CREATE FUNCTION "registrar_totp_operador"("hash_identificador" text, "secreto" text) RETURNS boolean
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

-- Secreto cifrado del TOTP del operador de la sesión, para que la API calcule los códigos.
CREATE FUNCTION "totp_operador"("hash_identificador" text)
RETURNS TABLE ("operador_id" integer, "secreto_cifrado" text, "confirmado" boolean, "ultimo_paso" bigint)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  actual record;
BEGIN
  SELECT * INTO actual FROM public."sesion_operador_para_mfa"("hash_identificador");
  IF actual."sesion_id" IS NULL THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT f."operador_id", f."secreto_cifrado", f."confirmado_en" IS NOT NULL, f."ultimo_paso"
  FROM public."factores_totp_operador" f
  WHERE f."operador_id" = actual."operador_id";
END;
$$;

-- Confirma el TOTP pendiente con el paso de tiempo que la API comprobó, reemplaza los códigos de recuperación y,
-- si la sesión aún no tenía el MFA completo, la rota (D42). Devuelve 'rotada', 'confirmada' o NULL.
CREATE FUNCTION "confirmar_totp_operador"(
  "hash_identificador" text, "hash_nuevo" text, "paso" bigint, "hashes_codigos" text[]
) RETURNS text
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  actual record;
  factor integer;
BEGIN
  IF "paso" IS NULL OR "paso" < 0 OR NOT public."codigos_recuperacion_validos"("hashes_codigos")
     OR "hash_nuevo" IS NULL OR "hash_nuevo" !~ '^[0-9a-f]{64}$' THEN
    RETURN NULL;
  END IF;
  SELECT * INTO actual FROM public."sesion_operador_para_mfa"("hash_identificador");
  IF actual."sesion_id" IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT f."id" INTO factor
  FROM public."factores_totp_operador" f
  WHERE f."operador_id" = actual."operador_id" AND f."confirmado_en" IS NULL
  FOR UPDATE;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  BEGIN
    UPDATE public."factores_totp_operador"
    SET "confirmado_en" = pg_catalog.now(), "ultimo_paso" = "paso"
    WHERE "id" = factor;
    UPDATE public."codigos_recuperacion_operador"
    SET "revocado_en" = pg_catalog.now()
    WHERE "operador_id" = actual."operador_id" AND "usado_en" IS NULL AND "revocado_en" IS NULL;
    INSERT INTO public."codigos_recuperacion_operador" ("operador_id", "codigo_hash")
    SELECT actual."operador_id", h FROM pg_catalog.unnest("hashes_codigos") h;
    IF actual."mfa_completado" THEN
      RETURN 'confirmada';
    END IF;
    PERFORM public."rotar_sesion_operador_mfa"(actual."sesion_id", "hash_nuevo");
  EXCEPTION WHEN unique_violation THEN
    RETURN NULL;
  END;
  RETURN 'rotada';
END;
$$;

-- Segundo factor con TOTP: exige un paso posterior al último aceptado (sin repeticiones) y rota la sesión.
CREATE FUNCTION "verificar_totp_operador"("hash_identificador" text, "hash_nuevo" text, "paso" bigint)
RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  actual record;
  factor record;
BEGIN
  IF "paso" IS NULL OR "paso" < 0 OR "hash_nuevo" IS NULL OR "hash_nuevo" !~ '^[0-9a-f]{64}$' THEN
    RETURN false;
  END IF;
  SELECT * INTO actual FROM public."sesion_operador_para_mfa"("hash_identificador");
  IF actual."sesion_id" IS NULL OR actual."mfa_completado" THEN
    RETURN false;
  END IF;

  SELECT f."id", f."ultimo_paso" INTO factor
  FROM public."factores_totp_operador" f
  WHERE f."operador_id" = actual."operador_id" AND f."confirmado_en" IS NOT NULL
  FOR UPDATE;
  IF NOT FOUND OR "paso" <= COALESCE(factor."ultimo_paso", -1) THEN
    RETURN false;
  END IF;

  BEGIN
    UPDATE public."factores_totp_operador" SET "ultimo_paso" = "paso" WHERE "id" = factor."id";
    PERFORM public."rotar_sesion_operador_mfa"(actual."sesion_id", "hash_nuevo");
  EXCEPTION WHEN unique_violation THEN
    RETURN false;
  END;
  RETURN true;
END;
$$;

-- Segundo factor con un código de recuperación: lo consume y rota la sesión.
CREATE FUNCTION "usar_codigo_recuperacion_operador"("hash_identificador" text, "hash_nuevo" text, "hash_codigo" text)
RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  actual record;
  codigo integer;
BEGIN
  IF "hash_codigo" IS NULL OR "hash_codigo" !~ '^[0-9a-f]{64}$'
     OR "hash_nuevo" IS NULL OR "hash_nuevo" !~ '^[0-9a-f]{64}$' THEN
    RETURN false;
  END IF;
  SELECT * INTO actual FROM public."sesion_operador_para_mfa"("hash_identificador");
  IF actual."sesion_id" IS NULL OR actual."mfa_completado" THEN
    RETURN false;
  END IF;

  SELECT c."id" INTO codigo
  FROM public."codigos_recuperacion_operador" c
  WHERE c."operador_id" = actual."operador_id" AND c."codigo_hash" = "hash_codigo"
    AND c."usado_en" IS NULL AND c."revocado_en" IS NULL
  FOR UPDATE;
  IF NOT FOUND THEN
    RETURN false;
  END IF;

  BEGIN
    UPDATE public."codigos_recuperacion_operador" SET "usado_en" = pg_catalog.now() WHERE "id" = codigo;
    PERFORM public."rotar_sesion_operador_mfa"(actual."sesion_id", "hash_nuevo");
  EXCEPTION WHEN unique_violation THEN
    RETURN false;
  END;
  RETURN true;
END;
$$;

-- Reemplaza los códigos de recuperación disponibles. Exige una sesión con el MFA completo y un factor confirmado.
CREATE FUNCTION "regenerar_codigos_recuperacion_operador"("hash_identificador" text, "hashes_codigos" text[])
RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  actual record;
BEGIN
  IF NOT public."codigos_recuperacion_validos"("hashes_codigos") THEN
    RETURN false;
  END IF;
  SELECT * INTO actual FROM public."sesion_operador_para_mfa"("hash_identificador");
  IF actual."sesion_id" IS NULL OR NOT actual."mfa_completado" THEN
    RETURN false;
  END IF;
  PERFORM 1 FROM public."factores_totp_operador" f
  WHERE f."operador_id" = actual."operador_id" AND f."confirmado_en" IS NOT NULL;
  IF NOT FOUND THEN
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

REVOKE ALL ON FUNCTION "estado_mfa_operador"(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION "registrar_totp_operador"(text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION "totp_operador"(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION "confirmar_totp_operador"(text, text, bigint, text[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION "verificar_totp_operador"(text, text, bigint) FROM PUBLIC;
REVOKE ALL ON FUNCTION "usar_codigo_recuperacion_operador"(text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION "regenerar_codigos_recuperacion_operador"(text, text[]) FROM PUBLIC;
