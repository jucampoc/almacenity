-- Corrige la carrera de registrar_fallos_limites_plataforma (migración 20270106120000_limites_plataforma, que no se
-- modifica). La versión anterior tomaba la hora al empezar la transacción (now()): una llamada que esperaba el
-- bloqueo de una fila creada o reiniciada por otra transacción, iniciada después, escribía un "ultimo" anterior a
-- "inicio" y violaba limites_plataforma_tiempos_check. Ahora cada clave se procesa en orden y la hora se toma después
-- de tener el bloqueo de su fila, sin retroceder respecto del "ultimo" guardado. Conserva la firma, el resultado, las
-- validaciones, SECURITY DEFINER, el search_path, el dueño y los permisos (CREATE OR REPLACE no cambia el dueño ni la
-- lista de privilegios).
CREATE OR REPLACE FUNCTION "registrar_fallos_limites_plataforma"("claves" text[], "ventana_ms" integer)
RETURNS integer
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  ventana interval;
  clave text;
  momento timestamptz;
  ultimo_guardado timestamptz;
  filas integer := 0;
BEGIN
  IF "claves" IS NULL OR pg_catalog.cardinality("claves") NOT BETWEEN 1 AND 8
     OR EXISTS (SELECT 1 FROM pg_catalog.unnest("claves") k WHERE k IS NULL OR k !~ '^[0-9a-f]{64}$')
     OR "ventana_ms" IS NULL OR "ventana_ms" NOT BETWEEN 1000 AND 86400000 THEN
    RAISE EXCEPTION 'registrar_fallos_limites_plataforma' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  ventana := pg_catalog.make_interval(secs => "ventana_ms" / 1000.0);
  FOR clave IN SELECT DISTINCT k FROM pg_catalog.unnest("claves") AS k ORDER BY k LOOP
    LOOP
      SELECT l."ultimo" INTO ultimo_guardado
      FROM public."limites_plataforma" l
      WHERE l."clave_hash" = clave
      FOR UPDATE;
      IF FOUND THEN
        momento := GREATEST(pg_catalog.clock_timestamp(), ultimo_guardado);
        UPDATE public."limites_plataforma" l SET
          "fallos" = CASE WHEN l."vence_en" <= momento THEN 1 ELSE l."fallos" + 1 END,
          "inicio" = CASE WHEN l."vence_en" <= momento THEN momento ELSE l."inicio" END,
          "vence_en" = CASE WHEN l."vence_en" <= momento THEN momento + ventana ELSE l."vence_en" END,
          "ultimo" = momento,
          "actualizado_en" = momento
        WHERE l."clave_hash" = clave;
        EXIT;
      END IF;
      momento := pg_catalog.clock_timestamp();
      INSERT INTO public."limites_plataforma"
        ("clave_hash", "fallos", "inicio", "ultimo", "vence_en", "creado_en", "actualizado_en")
      VALUES (clave, 1, momento, momento, momento + ventana, momento, momento)
      ON CONFLICT ("clave_hash") DO NOTHING;
      EXIT WHEN FOUND;
    END LOOP;
    filas := filas + 1;
  END LOOP;
  RETURN filas;
END;
$$;
