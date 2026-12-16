-- D210 y D212: conteo de solicitudes por operación sensible, compartido entre procesos de la api, y métricas agregadas de la
-- auditoría del soporte.
--
-- Solo crea dos funciones: no agrega tablas, no cambia filas ni la firma de ninguna función. El conteo usa limites_plataforma,
-- con claves propias, y lo borra la purga que ya existe para los contadores vencidos.

-- Suma una solicitud a la ventana de la clave y devuelve el total y lo que falta para que termine, en la misma operación: dos
-- solicitudes simultáneas nunca reciben el mismo total. La hora se toma después de bloquear la fila.
CREATE FUNCTION "contar_limite_operacion"("clave" text, "ventana_ms" integer)
RETURNS TABLE ("total" integer, "restante_ms" double precision)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  ventana interval;
  momento timestamptz;
  fila record;
BEGIN
  IF "clave" IS NULL OR "clave" !~ '^[0-9a-f]{64}$' OR "ventana_ms" IS NULL
     OR "ventana_ms" NOT BETWEEN 1000 AND 86400000 THEN
    RAISE EXCEPTION 'contar_limite_operacion' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  ventana := pg_catalog.make_interval(secs => "ventana_ms" / 1000.0);
  LOOP
    SELECT l."fallos", l."ultimo", l."vence_en" INTO fila FROM public."limites_plataforma" l
    WHERE l."clave_hash" = "clave" FOR UPDATE;
    IF FOUND THEN
      momento := GREATEST(pg_catalog.clock_timestamp(), fila."ultimo");
      IF fila."vence_en" <= momento THEN
        "total" := 1;
        fila."vence_en" := momento + ventana;
      ELSE
        "total" := LEAST(fila."fallos", 2147483646) + 1;
      END IF;
      UPDATE public."limites_plataforma" l
      SET "fallos" = "total", "inicio" = CASE WHEN "total" = 1 THEN momento ELSE l."inicio" END, "ultimo" = momento,
        "vence_en" = fila."vence_en", "actualizado_en" = momento
      WHERE l."clave_hash" = "clave";
      "restante_ms" := extract(epoch FROM fila."vence_en" - momento) * 1000;
      RETURN NEXT;
      RETURN;
    END IF;
    momento := pg_catalog.clock_timestamp();
    INSERT INTO public."limites_plataforma"
      ("clave_hash", "fallos", "inicio", "ultimo", "vence_en", "creado_en", "actualizado_en")
    VALUES ("clave", 1, momento, momento, momento + ventana, momento, momento)
    ON CONFLICT ("clave_hash") DO NOTHING;
    IF FOUND THEN
      "total" := 1;
      "restante_ms" := "ventana_ms";
      RETURN NEXT;
      RETURN;
    END IF;
  END LOOP;
END;
$$;

-- Totales por día (UTC), acción, resultado y código. No devuelve operadores, avisos, colas, empresas ni motivos escritos. Los
-- rechazos que no se pudieron guardar no aparecen: no hay ningún registro de ellos en la base.
CREATE FUNCTION "metricas_auditoria_soporte"("hash_identificador" text, "dias" integer)
RETURNS TABLE ("dia" text, "accion" text, "resultado" text, "codigo" text, "tope" text, "total" integer)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  desde timestamptz;
BEGIN
  IF public."operador_con_permiso"("hash_identificador", 'plataforma.reclamos.ver') IS NULL THEN
    RAISE EXCEPTION 'operador_sin_permiso' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF ("dias" BETWEEN 1 AND 31) IS NOT TRUE THEN
    RAISE EXCEPTION 'metricas_auditoria_soporte' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  desde := (pg_catalog.date_trunc('day', pg_catalog.now() AT TIME ZONE 'UTC') - interval '1 day' * ("dias" - 1))
    AT TIME ZONE 'UTC';
  RETURN QUERY
  WITH eventos AS (
    SELECT r."solicitado_en" AS "fecha", 'reenvio_aviso' AS "accion", 'aceptado' AS "resultado", NULL::text AS "codigo",
      NULL::text AS "tope", 1::bigint AS "cantidad"
    FROM public."reenvios_aviso_vinculo" r WHERE r."solicitado_en" >= desde
    UNION ALL
    SELECT c."cerrado_en", 'cierre_aviso', 'aceptado', NULL, NULL, 1
    FROM public."cierres_aviso_vinculo" c WHERE c."cerrado_en" >= desde
    UNION ALL
    SELECT q."reanudada_en", 'reanudacion_cola', 'aceptado', NULL, NULL, 1
    FROM public."reanudaciones_cola_correo" q WHERE q."reanudada_en" >= desde
    UNION ALL
    SELECT r."rechazado_en", 'reenvio_aviso', 'rechazado', r."motivo"::text, NULL, 1
    FROM public."rechazos_reenvio_aviso" r WHERE r."rechazado_en" >= desde
    UNION ALL
    SELECT r."rechazado_en", r."accion"::text, 'rechazado', r."codigo"::text, NULL, 1
    FROM public."rechazos_accion_soporte" r WHERE r."rechazado_en" >= desde
    UNION ALL
    SELECT s."ventana_desde", 'reenvio_aviso', 'suprimido', s."motivo"::text, s."tope"::text, s."total"
    FROM public."rechazos_reenvio_suprimidos" s WHERE s."ventana_desde" >= desde
    UNION ALL
    SELECT s."ventana_desde", s."accion"::text, 'suprimido', s."codigo"::text, s."tope"::text, s."total"
    FROM public."rechazos_accion_suprimidos" s WHERE s."ventana_desde" >= desde
  )
  SELECT pg_catalog.to_char(e."fecha" AT TIME ZONE 'UTC', 'YYYY-MM-DD'), e."accion", e."resultado", e."codigo", e."tope",
    pg_catalog.sum(e."cantidad")::integer
  FROM eventos e GROUP BY 1, 2, 3, 4, 5 ORDER BY 1, 2, 3, 4, 5;
END;
$$;

REVOKE ALL ON FUNCTION "contar_limite_operacion"(text, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION "metricas_auditoria_soporte"(text, integer) FROM PUBLIC;
