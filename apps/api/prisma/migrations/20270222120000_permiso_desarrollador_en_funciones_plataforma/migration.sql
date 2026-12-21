-- D302: el permiso de desarrollador también se reconoce en las funciones SQL
-- SECURITY DEFINER que aplican los permisos de plataforma dentro de la base.
CREATE OR REPLACE FUNCTION "operador_con_permiso"("hash_identificador" text, "permiso" text)
RETURNS integer
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  actual record;
BEGIN
  SELECT * INTO actual FROM public."sesion_operador_para_mfa"("hash_identificador");
  IF actual."sesion_id" IS NULL OR NOT actual."mfa_completado" THEN
    RETURN NULL;
  END IF;
  PERFORM 1 FROM public."operadores_plataforma" o
  WHERE o."id" = actual."operador_id"
    AND (
      "permiso" = ANY (o."permisos")
      OR 'plataforma.desarrollador' = ANY (o."permisos")
    );
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;
  RETURN actual."operador_id";
END;
$$;
