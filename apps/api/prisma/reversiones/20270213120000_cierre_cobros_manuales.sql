-- 20270213120000_cierre_cobros_manuales (D274 a D283, docs/arquitectura-multiempresa.md, sección 10.6).
--
-- Se detiene sin cambiar nada si hay suscripciones: perderían sus terminaciones y liquidaciones. Borra las pruebas del correo, que
-- habría que repetir. Se ejecuta en una sola transacción, con el rol de migraciones y después de volver a la versión anterior de la
-- api; después se borra la fila de la migración en "_prisma_migrations" y se ejecuta db:roles.

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "suscripciones")
     OR EXISTS (SELECT 1 FROM "eventos_estado_empresa" WHERE "accion" = 'convertida_manual') THEN
    RAISE EXCEPTION 'reversion_cierre_cobros_manuales' USING ERRCODE = 'check_violation';
  END IF;
END
$$;

DROP FUNCTION "convertir_suspension_manual"(text, integer, text, integer, text);
DROP FUNCTION "anular_terminacion_suscripcion"(text, integer, integer, text);
DROP FUNCTION "aviso_suscripcion_panel"();
DROP FUNCTION "solicitar_prueba_correo"(text, text, text);
DROP FUNCTION "confirmar_prueba_correo"(text, text, text);
DROP FUNCTION "prueba_correo_confirmada"(text);
DROP FUNCTION "liquidar_saldo_suscripcion"(text, integer, integer, text);
DROP FUNCTION "terminar_suscripcion_empresa"(text, integer, integer, text);
CREATE OR REPLACE FUNCTION "terminar_suscripcion_empresa"("hash_identificador" text, "empresa" integer, "suscripcion" integer,
  "efectiva" date, "motivo" text)
RETURNS text
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  operador integer;
  abierta record;
  motivo_limpio text := btrim("motivo");
BEGIN
  operador := public."operador_con_permiso"("hash_identificador", 'plataforma.empresas.suscripcion');
  IF operador IS NULL THEN
    RETURN NULL;
  END IF;
  IF motivo_limpio IS NULL OR char_length(motivo_limpio) NOT BETWEEN 1 AND 500 THEN
    RETURN 'invalido';
  END IF;
  PERFORM 1 FROM public."empresas" e WHERE e."id" = "empresa" FOR UPDATE;
  IF NOT FOUND THEN
    RETURN 'inexistente';
  END IF;
  SELECT s."id", s."contratada_el" INTO abierta FROM public."suscripciones" s
  WHERE s."empresa_id" = "empresa" AND s."cerrada_en" IS NULL;
  IF NOT FOUND THEN
    RETURN 'sin_suscripcion';
  END IF;
  IF abierta."id" IS DISTINCT FROM "suscripcion" THEN
    RETURN 'suscripcion_cambiada';
  END IF;
  IF "efectiva" IS NULL OR "efectiva" < abierta."contratada_el" OR "efectiva" > (now() AT TIME ZONE 'America/Bogota')::date THEN
    RETURN 'fecha_invalida';
  END IF;
  UPDATE public."suscripciones" s SET "cerrada_en" = now(), "cerrada_por" = operador, "motivo_cierre" = motivo_limpio,
    "tipo_cierre" = 'terminacion', "cerrada_el" = "efectiva"
  WHERE s."id" = abierta."id";
  RETURN 'terminada';
END;
$$;
REVOKE ALL ON FUNCTION "terminar_suscripcion_empresa"(text, integer, integer, date, text) FROM PUBLIC;
CREATE OR REPLACE FUNCTION "programar_avisos_suscripcion"() RETURNS integer
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT COALESCE(sum(public."avisar_suscripcion"(s."id",
    CASE WHEN x."estado" = 'al_dia' THEN 'vencimiento' WHEN h."hoy" = x."gracia_hasta" THEN 'fin_gracia' ELSE 'inicio_gracia' END,
    x."desde", NULL)), 0)::integer
  FROM public."suscripciones" s
  JOIN public."empresas" e ON e."id" = s."empresa_id" AND e."estado_operativo" = 'activa' AND NOT e."interna"
  CROSS JOIN LATERAL public."situacion_suscripcion"(s."id") x
  CROSS JOIN (SELECT (now() AT TIME ZONE 'America/Bogota')::date AS "hoy") h
  WHERE s."cerrada_en" IS NULL AND (x."estado" = 'en_gracia' OR h."hoy" = x."desde");
$$;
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
CREATE OR REPLACE FUNCTION "suspender_si_vencida"("empresa" integer) RETURNS boolean
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  vencida record;
BEGIN
  SELECT s."id", x."desde" INTO vencida
  FROM public."empresas" e
  JOIN public."suscripciones" s ON s."empresa_id" = e."id" AND s."cerrada_en" IS NULL
  CROSS JOIN LATERAL public."situacion_suscripcion"(s."id") x
  WHERE e."id" = "empresa" AND e."estado_operativo" = 'activa' AND NOT e."interna" AND x."estado" = 'vencida';
  IF NOT FOUND THEN
    RETURN false;
  END IF;
  PERFORM public."cambiar_estado_por_sistema"("empresa", 'suspendida', 'impago', vencida."id", NULL);
  PERFORM public."avisar_suscripcion"(vencida."id", 'suspension', vencida."desde", NULL);
  RETURN true;
END;
$$;
CREATE OR REPLACE FUNCTION "saldos_suscripcion_reglas"() RETURNS trigger LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  anulacion CONSTANT text[] := ARRAY['anulado_en', 'anulado_por', 'motivo_anulacion'];
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW."anulado_en" IS NULL AND EXISTS (SELECT 1 FROM public."suscripciones" s
      WHERE s."id" = NEW."suscripcion_id" AND s."cerrada_en" IS NOT NULL) THEN
      RETURN NEW;
    END IF;
  ELSIF TG_OP = 'UPDATE' THEN
    IF OLD."anulado_en" IS NULL AND NEW."anulado_en" IS NOT NULL
       AND to_jsonb(NEW) - anulacion = to_jsonb(OLD) - anulacion THEN
      RETURN NEW;
    END IF;
  END IF;
  RAISE EXCEPTION 'saldos_suscripcion_reglas' USING ERRCODE = 'check_violation';
END;
$$;
CREATE OR REPLACE FUNCTION "empresas_proteger_estado"() RETURNS trigger LANGUAGE plpgsql
SET search_path = public, pg_temp AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW."estado_operativo" <> 'activa' OR NEW."version_estado" <> 0 THEN
      RAISE EXCEPTION 'empresas_proteger_estado' USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
  END IF;
  IF (NEW."estado_operativo" IS DISTINCT FROM OLD."estado_operativo")
     <> (NEW."version_estado" IS DISTINCT FROM OLD."version_estado")
     OR (NEW."version_estado" IS DISTINCT FROM OLD."version_estado"
         AND NEW."version_estado" <> OLD."version_estado" + 1) THEN
    RAISE EXCEPTION 'empresas_proteger_estado' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;
DROP FUNCTION "cerrar_suscripcion_terminada"(integer);
DROP FUNCTION "fin_pagado_suscripcion"(integer);
DROP TABLE "terminaciones_suscripcion";
DROP FUNCTION "terminaciones_suscripcion_reglas"();
DROP TABLE "pruebas_correo_cobros";
DROP FUNCTION "pruebas_correo_cobros_reglas"();
ALTER TABLE "saldos_suscripcion" DROP COLUMN "liquidado_en", DROP COLUMN "liquidado_por", DROP COLUMN "motivo_liquidacion";
ALTER TABLE "eventos_estado_empresa" DROP CONSTRAINT "eventos_estado_empresa_transicion_check";
ALTER TABLE "eventos_estado_empresa" ADD CONSTRAINT "eventos_estado_empresa_transicion_check"
  CHECK (("accion" = 'suspendida' AND "estado_anterior" = 'activa' AND "estado_nuevo" = 'suspendida')
    OR ("accion" = 'reactivada' AND "estado_anterior" = 'suspendida' AND "estado_nuevo" = 'activa'));
