-- Separa el cierre de las terminaciones programadas de la suspensión por impago (D267, D276; docs/arquitectura-multiempresa.md,
-- sección 10.7). Solo cambia funciones: no toca datos, tablas ni permisos de operadores.

-- Cierra las suscripciones con una terminación vigente cuyo periodo pagado acabó, también de empresas suspendidas. No suspende ni
-- reactiva a nadie. Cada empresa se bloquea y se vuelve a comprobar, así que una anulación o un cobro simultáneos mandan si
-- llegaron antes. Devuelve cuántas cerró.
CREATE FUNCTION "cerrar_terminaciones_programadas"() RETURNS integer
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  candidata integer;
  total integer := 0;
BEGIN
  FOR candidata IN
    SELECT s."empresa_id" FROM public."suscripciones" s
    JOIN public."terminaciones_suscripcion" t ON t."suscripcion_id" = s."id" AND t."anulada_en" IS NULL
    WHERE s."cerrada_en" IS NULL
      AND public."fin_pagado_suscripcion"(s."id") <= (now() AT TIME ZONE 'America/Bogota')::date
    ORDER BY s."empresa_id"
  LOOP
    PERFORM 1 FROM public."empresas" e WHERE e."id" = candidata FOR UPDATE;
    IF public."cerrar_suscripcion_terminada"(candidata) THEN
      total := total + 1;
    END IF;
  END LOOP;
  RETURN total;
END;
$$;
REVOKE ALL ON FUNCTION "cerrar_terminaciones_programadas"() FROM PUBLIC;

-- Vuelve a revisar solo las suscripciones vencidas. Si una de ellas tiene una terminación que ya corresponde,
-- "suspender_si_vencida" la cierra en vez de suspender a la empresa, aunque la otra revisión no haya corrido.
CREATE OR REPLACE FUNCTION "suspender_empresas_por_impago"() RETURNS integer
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  candidata integer;
  total integer := 0;
BEGIN
  FOR candidata IN
    SELECT e."id" FROM public."empresas" e
    JOIN public."suscripciones" s ON s."empresa_id" = e."id" AND s."cerrada_en" IS NULL
    CROSS JOIN LATERAL public."situacion_suscripcion"(s."id") x
    WHERE e."estado_operativo" = 'activa' AND NOT e."interna" AND x."estado" = 'vencida'
    ORDER BY e."id"
  LOOP
    PERFORM 1 FROM public."empresas" e WHERE e."id" = candidata FOR UPDATE;
    IF public."suspender_si_vencida"(candidata) THEN
      total := total + 1;
    END IF;
  END LOOP;
  RETURN total;
END;
$$;
