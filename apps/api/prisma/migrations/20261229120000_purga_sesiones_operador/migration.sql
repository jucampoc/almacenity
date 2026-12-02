-- Purga de sesiones de operadores (fase 15, tarea 15b-5d; D33 y D39).
-- Borra las sesiones que dejaron de valer hace más de 30 días: las cerradas desde cerrada_en y las abiertas desde
-- el menor entre vence_en y ultima_actividad_en + 30 minutos. Una sesión rechazada por versión de credencial
-- distinta (D41) sigue abierta y se purga cuando además vence. Lotes de como máximo 10000 filas, sin esperar
-- filas bloqueadas. SECURITY DEFINER con los controles de D30; ningún rol recibe DELETE directo.
-- EXECUTE solo para el rol de plataforma (npm run db:roles).
CREATE FUNCTION "purgar_sesiones_operador"("limite" integer) RETURNS integer
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  borradas integer;
BEGIN
  IF "limite" IS NULL OR "limite" < 1 THEN
    RETURN 0;
  END IF;

  WITH candidatas AS (
    SELECT s."id"
    FROM public."sesiones_operador" s
    WHERE COALESCE(
            s."cerrada_en",
            LEAST(s."vence_en", s."ultima_actividad_en" + interval '30 minutes')
          ) <= pg_catalog.now() - interval '30 days'
    ORDER BY s."id"
    LIMIT LEAST("limite", 10000)
    FOR UPDATE SKIP LOCKED
  )
  DELETE FROM public."sesiones_operador" s
  USING candidatas c
  WHERE s."id" = c."id";
  GET DIAGNOSTICS borradas = ROW_COUNT;
  RETURN borradas;
END;
$$;

REVOKE ALL ON FUNCTION "purgar_sesiones_operador"(integer) FROM PUBLIC;
