-- 20270214120000_cierre_terminaciones_programadas (docs/arquitectura-multiempresa.md, sección 10.7).
--
-- Devuelve el cierre de las terminaciones a la revisión de impago. No borra datos. Se ejecuta en una sola transacción, con el rol de
-- migraciones y después de volver a la versión anterior de la api; después se borra la fila de la migración en "_prisma_migrations"
-- y se ejecuta db:roles con la versión anterior.

DROP FUNCTION "cerrar_terminaciones_programadas"();
-- La revisión periódica cierra primero las terminaciones cuyo periodo pagado acabó, también de empresas suspendidas. Devuelve solo
-- cuántas empresas suspendió.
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
    WHERE (e."estado_operativo" = 'activa' AND NOT e."interna" AND x."estado" = 'vencida')
      OR (public."fin_pagado_suscripcion"(s."id") <= (now() AT TIME ZONE 'America/Bogota')::date
        AND EXISTS (SELECT 1 FROM public."terminaciones_suscripcion" t
          WHERE t."suscripcion_id" = s."id" AND t."anulada_en" IS NULL))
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
