-- Funciones de sesión de operadores (fase 15, tarea 15b-5b; D24, D33, D36, D37, D40 y D41).
-- SECURITY DEFINER con los controles de D30: dueño el rol de migraciones, search_path fijo con pg_temp al final,
-- referencias cualificadas y sin SQL dinámico. Reciben el hash del identificador, nunca el identificador.
-- Cualquier fallo devuelve un resultado vacío sin modificar filas. Orden de bloqueos: operador y después sesión;
-- validar y cerrar solo bloquean la sesión. EXECUTE solo para el rol de plataforma (npm run db:roles).

CREATE FUNCTION "crear_sesion_operador"("operador" integer, "hash_identificador" text) RETURNS integer
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  version integer;
  sesion integer;
BEGIN
  IF "operador" IS NULL OR "hash_identificador" IS NULL OR "hash_identificador" !~ '^[0-9a-f]{64}$' THEN
    RETURN NULL;
  END IF;

  SELECT o."version_credencial" INTO version
  FROM public."operadores_plataforma" o
  WHERE o."id" = "operador" AND o."activo" AND o."correo_verificado_en" IS NOT NULL
  FOR UPDATE;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  BEGIN
    INSERT INTO public."sesiones_operador" ("operador_id", "identificador_hash", "version_credencial", "vence_en")
    VALUES ("operador", "hash_identificador", version, pg_catalog.now() + interval '12 hours')
    RETURNING "id" INTO sesion;
  EXCEPTION WHEN unique_violation THEN
    RETURN NULL;
  END;

  RETURN sesion;
END;
$$;

CREATE FUNCTION "validar_sesion_operador"("hash_identificador" text)
RETURNS TABLE ("operador_id" integer, "version_credencial" integer, "mfa_completado" boolean, "vence_en" timestamptz)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  sesion record;
BEGIN
  IF "hash_identificador" IS NULL OR "hash_identificador" !~ '^[0-9a-f]{64}$' THEN
    RETURN;
  END IF;

  SELECT s."id", s."operador_id", s."version_credencial", s."mfa_completado_en", s."vence_en"
  INTO sesion
  FROM public."sesiones_operador" s
  JOIN public."operadores_plataforma" o ON o."id" = s."operador_id"
  WHERE s."identificador_hash" = "hash_identificador"
    AND s."cerrada_en" IS NULL
    AND pg_catalog.now() < s."vence_en"
    AND pg_catalog.now() < s."ultima_actividad_en" + interval '30 minutes'
    AND o."activo"
    AND o."version_credencial" = s."version_credencial"
  FOR UPDATE OF s;
  IF NOT FOUND THEN
    RETURN;
  END IF;

  UPDATE public."sesiones_operador"
  SET "ultima_actividad_en" = pg_catalog.now()
  WHERE "id" = sesion."id";

  "operador_id" := sesion."operador_id";
  "version_credencial" := sesion."version_credencial";
  "mfa_completado" := sesion."mfa_completado_en" IS NOT NULL;
  "vence_en" := sesion."vence_en";
  RETURN NEXT;
END;
$$;

CREATE FUNCTION "cerrar_sesion_operador"("hash_identificador" text) RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  sesion integer;
BEGIN
  IF "hash_identificador" IS NULL OR "hash_identificador" !~ '^[0-9a-f]{64}$' THEN
    RETURN false;
  END IF;

  SELECT s."id" INTO sesion
  FROM public."sesiones_operador" s
  WHERE s."identificador_hash" = "hash_identificador" AND s."cerrada_en" IS NULL
  FOR UPDATE;
  IF NOT FOUND THEN
    RETURN false;
  END IF;

  UPDATE public."sesiones_operador"
  SET "cerrada_en" = pg_catalog.now(), "motivo_cierre" = 'cierre'
  WHERE "id" = sesion;
  RETURN true;
END;
$$;

CREATE FUNCTION "revocar_sesiones_operador"("hash_identificador" text) RETURNS integer
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  operador integer;
  revocadas integer;
BEGIN
  IF "hash_identificador" IS NULL OR "hash_identificador" !~ '^[0-9a-f]{64}$' THEN
    RETURN 0;
  END IF;

  SELECT s."operador_id" INTO operador
  FROM public."sesiones_operador" s
  WHERE s."identificador_hash" = "hash_identificador";
  IF NOT FOUND THEN
    RETURN 0;
  END IF;

  PERFORM 1
  FROM public."operadores_plataforma" o
  WHERE o."id" = operador AND o."activo"
  FOR UPDATE;
  IF NOT FOUND THEN
    RETURN 0;
  END IF;

  PERFORM 1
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
    RETURN 0;
  END IF;

  UPDATE public."sesiones_operador"
  SET "cerrada_en" = pg_catalog.now(), "motivo_cierre" = 'revocacion'
  WHERE "operador_id" = operador AND "cerrada_en" IS NULL;
  GET DIAGNOSTICS revocadas = ROW_COUNT;
  RETURN revocadas;
END;
$$;

REVOKE ALL ON FUNCTION "crear_sesion_operador"(integer, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION "validar_sesion_operador"(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION "cerrar_sesion_operador"(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION "revocar_sesiones_operador"(text) FROM PUBLIC;
