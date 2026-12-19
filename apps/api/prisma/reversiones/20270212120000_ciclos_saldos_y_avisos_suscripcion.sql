-- 20270212120000_ciclos_saldos_y_avisos_suscripcion (D263 a D273, docs/arquitectura-multiempresa.md, sección 10.5).
--
-- Se detiene sin cambiar nada si hay suscripciones: perderían sus límites contratados, su ciclo, sus saldos y sus avisos. Vuelve a
-- exigir el límite de almacenamiento. Se ejecuta en una sola transacción, con el rol de migraciones y después de volver a la versión
-- anterior de la api; después se borra la fila de la migración en "_prisma_migrations" y se ejecuta db:roles.

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "suscripciones") THEN
    RAISE EXCEPTION 'reversion_ciclos_saldos_y_avisos_suscripcion' USING ERRCODE = 'check_violation';
  END IF;
END
$$;

DROP FUNCTION "terminar_suscripcion_empresa"(text, integer, integer, date, text);
DROP FUNCTION "registrar_saldo_suscripcion"(text, integer, integer, text, numeric, text, text);
DROP FUNCTION "anular_saldo_suscripcion"(text, integer, integer, text);
DROP FUNCTION "tomar_aviso_suscripcion"(integer[]);
DROP FUNCTION "resolver_aviso_suscripcion"(integer, integer, text, integer);
DROP FUNCTION "programar_avisos_suscripcion"();
DROP FUNCTION "aviso_suscripcion_vigente"(integer);
DROP FUNCTION "suspender_si_vencida"(integer);
DROP FUNCTION "avisar_suscripcion"(integer, text, date, integer);
DROP FUNCTION "contratar_plan"(integer, integer, date, integer);
DROP FUNCTION "periodo_por_cobrar"(integer, date);
DROP FUNCTION "anular_cobro_suscripcion"(text, integer, integer, text);
CREATE FUNCTION "anular_cobro_suscripcion"("hash_identificador" text, "empresa" integer, "cobro" integer, "motivo" text)
RETURNS text
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  operador integer;
  anulado timestamptz;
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
  SELECT c."anulado_en" INTO anulado FROM public."cobros_suscripcion" c
  JOIN public."suscripciones" s ON s."id" = c."suscripcion_id"
  WHERE c."id" = "cobro" AND s."empresa_id" = "empresa";
  IF NOT FOUND THEN
    RETURN 'inexistente';
  END IF;
  IF anulado IS NOT NULL THEN
    RETURN 'ya_anulado';
  END IF;
  UPDATE public."cobros_suscripcion" c SET "anulado_en" = now(), "anulado_por" = operador, "motivo_anulacion" = motivo_limpio
  WHERE c."id" = "cobro";
  RETURN 'anulado';
END;
$$;
REVOKE ALL ON FUNCTION "anular_cobro_suscripcion"(text, integer, integer, text) FROM PUBLIC;
CREATE OR REPLACE FUNCTION "suscripciones_reglas"() RETURNS trigger LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  cierre CONSTANT text[] := ARRAY['cerrada_en', 'cerrada_por', 'motivo_cierre'];
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW."cerrada_en" IS NULL
       AND NOT EXISTS (SELECT 1 FROM public."empresas" e WHERE e."id" = NEW."empresa_id" AND e."interna") THEN
      RETURN NEW;
    END IF;
  ELSIF TG_OP = 'UPDATE' THEN
    IF OLD."cerrada_en" IS NULL AND NEW."cerrada_en" IS NOT NULL
       AND to_jsonb(NEW) - cierre = to_jsonb(OLD) - cierre THEN
      RETURN NEW;
    END IF;
  END IF;
  RAISE EXCEPTION 'suscripciones_reglas' USING ERRCODE = 'check_violation';
END;
$$;
CREATE OR REPLACE FUNCTION "cobros_suscripcion_reglas"() RETURNS trigger LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  anulacion CONSTANT text[] := ARRAY['anulado_en', 'anulado_por', 'motivo_anulacion'];
  suscrita record;
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT s."contratada_el", s."precio_pactado_cop", s."cerrada_en" INTO suscrita
    FROM public."suscripciones" s WHERE s."id" = NEW."suscripcion_id";
    IF FOUND AND suscrita."cerrada_en" IS NULL AND NEW."monto_cop" = suscrita."precio_pactado_cop"
       AND NEW."fecha_pago" <= (now() AT TIME ZONE 'America/Bogota')::date AND NEW."anulado_en" IS NULL THEN
      NEW."periodo_desde" := public."inicio_periodo_suscripcion"(suscrita."contratada_el", NEW."periodo");
      NEW."periodo_hasta" := public."inicio_periodo_suscripcion"(suscrita."contratada_el", NEW."periodo" + 1) - 1;
      RETURN NEW;
    END IF;
  ELSIF TG_OP = 'UPDATE' THEN
    IF OLD."anulado_en" IS NULL AND NEW."anulado_en" IS NOT NULL
       AND to_jsonb(NEW) - anulacion = to_jsonb(OLD) - anulacion THEN
      RETURN NEW;
    END IF;
  END IF;
  RAISE EXCEPTION 'cobros_suscripcion_reglas' USING ERRCODE = 'check_violation';
END;
$$;
CREATE OR REPLACE FUNCTION "situacion_suscripcion"("suscripcion" integer)
RETURNS TABLE ("periodo" integer, "desde" date, "hasta" date, "gracia_hasta" date, "estado" text)
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT p."periodo", f."desde", f."hasta", f."desde" + 7,
    CASE WHEN f."hoy" <= f."desde" THEN 'al_dia' WHEN f."hoy" <= f."desde" + 7 THEN 'en_gracia' ELSE 'vencida' END
  FROM public."suscripciones" s
  CROSS JOIN LATERAL (
    SELECT min(n."numero") AS "periodo"
    FROM (
      SELECT 1 AS "numero"
      UNION ALL
      SELECT c."periodo" + 1 FROM public."cobros_suscripcion" c
      WHERE c."suscripcion_id" = s."id" AND c."anulado_en" IS NULL
    ) n
    WHERE NOT EXISTS (
      SELECT 1 FROM public."cobros_suscripcion" v
      WHERE v."suscripcion_id" = s."id" AND v."periodo" = n."numero" AND v."anulado_en" IS NULL
    )
  ) p
  CROSS JOIN LATERAL (
    SELECT public."inicio_periodo_suscripcion"(s."contratada_el", p."periodo") AS "desde",
      public."inicio_periodo_suscripcion"(s."contratada_el", p."periodo" + 1) - 1 AS "hasta",
      (now() AT TIME ZONE 'America/Bogota')::date AS "hoy"
  ) f
  WHERE s."id" = situacion_suscripcion."suscripcion";
$$;
CREATE OR REPLACE FUNCTION "suspender_empresas_por_impago"() RETURNS integer
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  candidata record;
  vencida integer;
  total integer := 0;
BEGIN
  FOR candidata IN
    SELECT e."id" FROM public."empresas" e
    JOIN public."suscripciones" s ON s."empresa_id" = e."id" AND s."cerrada_en" IS NULL
    CROSS JOIN LATERAL public."situacion_suscripcion"(s."id") x
    WHERE e."estado_operativo" = 'activa' AND NOT e."interna" AND x."estado" = 'vencida'
      AND s."registrada_en" <= now() - interval '7 days'
    ORDER BY e."id"
  LOOP
    PERFORM 1 FROM public."empresas" e WHERE e."id" = candidata."id" AND e."estado_operativo" = 'activa' FOR UPDATE;
    CONTINUE WHEN NOT FOUND;
    SELECT s."id" INTO vencida FROM public."suscripciones" s
    CROSS JOIN LATERAL public."situacion_suscripcion"(s."id") x
    WHERE s."empresa_id" = candidata."id" AND s."cerrada_en" IS NULL AND x."estado" = 'vencida'
      AND s."registrada_en" <= now() - interval '7 days';
    CONTINUE WHEN NOT FOUND;
    PERFORM public."cambiar_estado_por_sistema"(candidata."id", 'suspendida', 'impago', vencida, NULL);
    total := total + 1;
  END LOOP;
  RETURN total;
END;
$$;
CREATE OR REPLACE FUNCTION "registrar_suscripcion_empresa"("hash_identificador" text, "empresa" integer, "plan" integer, "contratada" date,
  "precio_esperado" numeric)
RETURNS text
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  operador integer;
  es_interna boolean;
  abierta record;
  impedimento text;
BEGIN
  operador := public."operador_con_permiso"("hash_identificador", 'plataforma.empresas.suscripcion');
  IF operador IS NULL THEN
    RETURN NULL;
  END IF;
  SELECT e."interna" INTO es_interna FROM public."empresas" e WHERE e."id" = "empresa" FOR UPDATE;
  IF NOT FOUND THEN
    RETURN 'inexistente';
  END IF;
  IF es_interna THEN
    RETURN 'interna';
  END IF;
  SELECT s."plan_id", s."contratada_el" INTO abierta FROM public."suscripciones" s
  WHERE s."empresa_id" = "empresa" AND s."cerrada_en" IS NULL;
  IF FOUND THEN
    RETURN CASE WHEN abierta."plan_id" = "plan" AND abierta."contratada_el" = "contratada" THEN 'sin_cambios'
      ELSE 'con_suscripcion' END;
  END IF;
  impedimento := public."impedimento_contratacion"("plan", "contratada", "precio_esperado");
  IF impedimento IS NOT NULL THEN
    RETURN impedimento;
  END IF;
  INSERT INTO public."suscripciones" ("empresa_id", "plan_id", "contratada_el", "precio_pactado_cop", "registrada_por")
  VALUES ("empresa", "plan", "contratada", "precio_esperado", operador);
  RETURN 'registrada';
END;
$$;
CREATE OR REPLACE FUNCTION "reemplazar_suscripcion_empresa"("hash_identificador" text, "empresa" integer, "suscripcion" integer,
  "plan" integer, "contratada" date, "precio_esperado" numeric, "motivo" text)
RETURNS text
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  operador integer;
  abierta integer;
  impedimento text;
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
  SELECT s."id" INTO abierta FROM public."suscripciones" s WHERE s."empresa_id" = "empresa" AND s."cerrada_en" IS NULL;
  IF NOT FOUND THEN
    RETURN 'sin_suscripcion';
  END IF;
  IF abierta IS DISTINCT FROM "suscripcion" THEN
    RETURN 'suscripcion_cambiada';
  END IF;
  impedimento := public."impedimento_contratacion"("plan", "contratada", "precio_esperado");
  IF impedimento IS NOT NULL THEN
    RETURN impedimento;
  END IF;
  UPDATE public."suscripciones" s SET "cerrada_en" = now(), "cerrada_por" = operador, "motivo_cierre" = motivo_limpio
  WHERE s."id" = abierta;
  INSERT INTO public."suscripciones" ("empresa_id", "plan_id", "contratada_el", "precio_pactado_cop", "registrada_por")
  VALUES ("empresa", "plan", "contratada", "precio_esperado", operador);
  RETURN 'reemplazada';
END;
$$;
CREATE OR REPLACE FUNCTION "registrar_cobro_suscripcion"("hash_identificador" text, "empresa" integer, "suscripcion" integer,
  "desde" date, "monto" numeric, "pagado_el" date, "referencia" text, "clave" text)
RETURNS TABLE ("resultado" text, "cobro" integer, "reactivada" boolean)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  operador integer;
  estado_actual text;
  previo record;
  abierta record;
  pendiente record;
  referencia_limpia text := btrim(registrar_cobro_suscripcion."referencia");
BEGIN
  operador := public."operador_con_permiso"("hash_identificador", 'plataforma.empresas.suscripcion');
  IF operador IS NULL THEN
    RETURN;
  END IF;
  "reactivada" := false;
  SELECT e."estado_operativo" INTO estado_actual FROM public."empresas" e WHERE e."id" = "empresa" FOR UPDATE;
  IF NOT FOUND THEN
    "resultado" := 'inexistente';
    RETURN NEXT;
    RETURN;
  END IF;
  IF referencia_limpia IS NULL OR char_length(referencia_limpia) NOT BETWEEN 1 AND 120
     OR "clave" IS NULL OR "clave" !~ '^[A-Za-z0-9_-]{16,100}$' THEN
    "resultado" := 'invalido';
    RETURN NEXT;
    RETURN;
  END IF;
  SELECT c.* INTO previo FROM public."cobros_suscripcion" c WHERE c."clave_idempotencia" = "clave";
  IF FOUND THEN
    IF previo."suscripcion_id" = "suscripcion" AND previo."periodo_desde" = registrar_cobro_suscripcion."desde"
       AND previo."monto_cop" = "monto" AND previo."fecha_pago" = "pagado_el" AND previo."referencia" = referencia_limpia THEN
      "resultado" := 'repetido';
      "cobro" := previo."id";
    ELSE
      "resultado" := 'clave_en_uso';
    END IF;
    RETURN NEXT;
    RETURN;
  END IF;
  SELECT s."id", s."precio_pactado_cop" INTO abierta FROM public."suscripciones" s
  WHERE s."empresa_id" = "empresa" AND s."cerrada_en" IS NULL;
  IF NOT FOUND THEN
    "resultado" := 'sin_suscripcion';
  ELSIF abierta."id" IS DISTINCT FROM "suscripcion" THEN
    "resultado" := 'suscripcion_cambiada';
  ELSE
    SELECT x."periodo", x."desde" INTO pendiente FROM public."situacion_suscripcion"(abierta."id") x;
    IF pendiente."desde" IS DISTINCT FROM registrar_cobro_suscripcion."desde" THEN
      "resultado" := 'periodo';
    ELSIF "monto" IS DISTINCT FROM abierta."precio_pactado_cop" THEN
      "resultado" := 'monto';
    ELSIF "pagado_el" IS NULL OR "pagado_el" > (now() AT TIME ZONE 'America/Bogota')::date THEN
      "resultado" := 'fecha_invalida';
    END IF;
  END IF;
  IF "resultado" IS NOT NULL THEN
    RETURN NEXT;
    RETURN;
  END IF;
  INSERT INTO public."cobros_suscripcion" AS c
    ("suscripcion_id", "periodo", "monto_cop", "fecha_pago", "referencia", "clave_idempotencia", "registrado_por")
  VALUES (abierta."id", pendiente."periodo", "monto", "pagado_el", referencia_limpia, "clave", operador)
  RETURNING c."id" INTO "cobro";
  "resultado" := 'registrado';
  IF estado_actual = 'suspendida' AND public."suspendida_por_impago"("empresa")
     AND (SELECT x."estado" FROM public."situacion_suscripcion"(abierta."id") x) <> 'vencida' THEN
    PERFORM public."cambiar_estado_por_sistema"("empresa", 'activa', 'pago', abierta."id", "cobro");
    "reactivada" := true;
  END IF;
  RETURN NEXT;
END;
$$;
CREATE OR REPLACE FUNCTION "cambiar_estado_empresa"("hash_identificador" text, "empresa" integer, "nuevo" text,
  "motivo" text, "version_esperada" integer, "clave" text)
RETURNS TABLE ("resultado" text, "estado" text, "version" integer)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  operador integer;
  actual record;
  previo record;
  motivo_limpio text;
BEGIN
  operador := public."operador_con_permiso"("hash_identificador", 'plataforma.empresas.suspender');
  IF operador IS NULL THEN
    RETURN;
  END IF;
  motivo_limpio := pg_catalog.btrim(cambiar_estado_empresa."motivo");
  IF "nuevo" IS NULL OR "nuevo" NOT IN ('activa', 'suspendida')
     OR motivo_limpio IS NULL OR pg_catalog.char_length(motivo_limpio) NOT BETWEEN 1 AND 500
     OR "version_esperada" IS NULL OR "version_esperada" < 0
     OR "clave" IS NULL OR "clave" !~ '^[A-Za-z0-9_-]{16,100}$' THEN
    "resultado" := 'invalido';
    RETURN NEXT;
    RETURN;
  END IF;
  SELECT e."estado_operativo", e."version_estado", e."interna" INTO actual
  FROM public."empresas" e WHERE e."id" = "empresa" FOR UPDATE;
  IF NOT FOUND THEN
    "resultado" := 'inexistente';
    RETURN NEXT;
    RETURN;
  END IF;
  SELECT v."empresa_id", v."estado_nuevo", v."motivo", v."version" INTO previo
  FROM public."eventos_estado_empresa" v WHERE v."clave_idempotencia" = "clave";
  IF FOUND THEN
    IF previo."empresa_id" = "empresa" AND previo."estado_nuevo" = "nuevo" AND previo."motivo" = motivo_limpio THEN
      "resultado" := 'repetido';
      "estado" := previo."estado_nuevo";
      "version" := previo."version";
    ELSE
      "resultado" := 'clave_en_uso';
      "estado" := actual."estado_operativo";
      "version" := actual."version_estado";
    END IF;
    RETURN NEXT;
    RETURN;
  END IF;
  "estado" := actual."estado_operativo";
  "version" := actual."version_estado";
  IF actual."interna" AND "nuevo" = 'suspendida' THEN
    "resultado" := 'interna';
  ELSIF actual."version_estado" <> "version_esperada" THEN
    "resultado" := 'version';
  ELSIF actual."estado_operativo" = "nuevo" THEN
    "resultado" := 'transicion';
  ELSIF "nuevo" = 'activa' AND public."suspendida_por_impago"("empresa") AND EXISTS (
    SELECT 1 FROM public."suscripciones" s CROSS JOIN LATERAL public."situacion_suscripcion"(s."id") x
    WHERE s."empresa_id" = "empresa" AND s."cerrada_en" IS NULL AND x."estado" = 'vencida'
  ) THEN
    "resultado" := 'impago';
  END IF;
  IF "resultado" IS NOT NULL THEN
    RETURN NEXT;
    RETURN;
  END IF;
  UPDATE public."empresas" SET "estado_operativo" = "nuevo", "version_estado" = actual."version_estado" + 1,
    "actualizado_en" = pg_catalog.now()
  WHERE "id" = "empresa";
  INSERT INTO public."eventos_estado_empresa"
    ("empresa_id", "operador_id", "accion", "motivo", "estado_anterior", "estado_nuevo", "version", "clave_idempotencia")
  VALUES ("empresa", operador, CASE WHEN "nuevo" = 'suspendida' THEN 'suspendida' ELSE 'reactivada' END,
    motivo_limpio, actual."estado_operativo", "nuevo", actual."version_estado" + 1, "clave");
  "resultado" := 'cambiado';
  "estado" := "nuevo";
  "version" := actual."version_estado" + 1;
  RETURN NEXT;
END;
$$;
CREATE OR REPLACE FUNCTION "limite_plan_empresa"("empresa" integer, "recurso" text) RETURNS bigint
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE "recurso" WHEN 'usuarios' THEN p."limite_usuarios" WHEN 'productos_activos' THEN p."limite_productos_activos"
    WHEN 'almacenamiento' THEN p."limite_almacenamiento_bytes" END
  FROM public."suscripciones" s JOIN public."planes" p ON p."id" = s."plan_id"
  WHERE s."empresa_id" = "empresa" AND s."cerrada_en" IS NULL;
$$;
DROP FUNCTION "ancla_suscripcion"(integer);
DROP TABLE "avisos_suscripcion";
DROP FUNCTION "avisos_suscripcion_reglas"();
DROP TABLE "saldos_suscripcion";
DROP FUNCTION "saldos_suscripcion_reglas"();
DROP INDEX "cobros_suscripcion_periodo_vigente_key";
ALTER TABLE "cobros_suscripcion" DROP COLUMN "ancla";
CREATE UNIQUE INDEX "cobros_suscripcion_periodo_vigente_key" ON "cobros_suscripcion"("suscripcion_id", "periodo")
  WHERE "anulado_en" IS NULL;
ALTER TABLE "suscripciones" DROP CONSTRAINT "suscripciones_cierre_efectivo_check";
ALTER TABLE "suscripciones" DROP CONSTRAINT "suscripciones_limites_check";
ALTER TABLE "suscripciones" DROP COLUMN "tipo_cierre";
ALTER TABLE "suscripciones" DROP COLUMN "cerrada_el";
ALTER TABLE "suscripciones" DROP COLUMN "limite_almacenamiento_bytes";
ALTER TABLE "suscripciones" DROP COLUMN "limite_productos_activos";
ALTER TABLE "suscripciones" DROP COLUMN "limite_usuarios";
CREATE TRIGGER "producto_fotos_limite_plan" AFTER INSERT ON "producto_fotos" FOR EACH ROW
EXECUTE FUNCTION "exigir_limite_plan"('almacenamiento');
CREATE TRIGGER "devolucion_fotos_limite_plan" AFTER INSERT ON "devolucion_fotos" FOR EACH ROW
EXECUTE FUNCTION "exigir_limite_plan"('almacenamiento');
