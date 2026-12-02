-- Consumo del token de verificación del correo de operadores (fase 15, tarea 15b-4d, D30).
-- SECURITY DEFINER: se ejecuta como su dueño, el rol de migraciones, para que el rol de plataforma no tenga
-- escritura directa sobre operadores ni tokens. search_path fijo con pg_temp al final, referencias
-- cualificadas y sin SQL dinámico. Bloquea primero al operador y después el token, el mismo orden que el
-- reenvío del script de aprovisionamiento. Cualquier fallo devuelve false sin cambiar nada.
-- EXECUTE solo para el rol de plataforma (npm run db:roles).
CREATE FUNCTION "consumir_verificacion_correo_operador"("hash_token" text) RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  operador integer;
  token record;
BEGIN
  IF "hash_token" IS NULL OR "hash_token" !~ '^[0-9a-f]{64}$' THEN
    RETURN false;
  END IF;

  SELECT v."operador_id" INTO operador
  FROM public."verificaciones_correo_operador" v
  WHERE v."token_hash" = "hash_token";
  IF NOT FOUND THEN
    RETURN false;
  END IF;

  PERFORM 1
  FROM public."operadores_plataforma" o
  WHERE o."id" = operador AND o."activo"
  FOR UPDATE;
  IF NOT FOUND THEN
    RETURN false;
  END IF;

  SELECT v."id", v."operador_id", v."usado_en", v."revocado_en", v."vence_en" INTO token
  FROM public."verificaciones_correo_operador" v
  WHERE v."token_hash" = "hash_token"
  FOR UPDATE;
  IF NOT FOUND
    OR token."operador_id" <> operador
    OR token."usado_en" IS NOT NULL
    OR token."revocado_en" IS NOT NULL
    OR token."vence_en" <= pg_catalog.now() THEN
    RETURN false;
  END IF;

  UPDATE public."verificaciones_correo_operador"
  SET "usado_en" = pg_catalog.now()
  WHERE "id" = token."id";

  UPDATE public."operadores_plataforma"
  SET "correo_verificado_en" = COALESCE("correo_verificado_en", pg_catalog.now()),
      "actualizado_en" = pg_catalog.now()
  WHERE "id" = operador;

  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION "consumir_verificacion_correo_operador"(text) FROM PUBLIC;
