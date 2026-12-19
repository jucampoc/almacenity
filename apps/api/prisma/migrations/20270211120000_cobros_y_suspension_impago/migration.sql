-- Fases 18 y 20 (D4, D5, D8 y D254 a D262): precio pactado, reemplazo de suscripciones, cobros manuales, estado comercial
-- derivado, límites del plan y suspensión automática por impago.
--
-- No crea planes ni concede permisos: sin planes no puede haber suscripciones y, sin una suscripción abierta, ninguna empresa
-- tiene límites, vencimientos ni suspensión automática. No cambia el estado operativo de nadie. Solo completa las
-- suscripciones que ya existieran: fecha de contratación, el día de su registro en Bogotá; precio pactado, el del plan.

ALTER TABLE "suscripciones" ADD COLUMN "contratada_el" DATE;
ALTER TABLE "suscripciones" ADD COLUMN "precio_pactado_cop" DECIMAL(12,2);
ALTER TABLE "suscripciones" ADD COLUMN "cerrada_en" TIMESTAMPTZ(3);
ALTER TABLE "suscripciones" ADD COLUMN "cerrada_por" INTEGER;
ALTER TABLE "suscripciones" ADD COLUMN "motivo_cierre" TEXT;
ALTER TABLE "suscripciones" DISABLE TRIGGER "suscripciones_reglas";
UPDATE "suscripciones" s
SET "contratada_el" = (s."registrada_en" AT TIME ZONE 'America/Bogota')::date, "precio_pactado_cop" = p."precio_mensual_cop"
FROM "planes" p WHERE p."id" = s."plan_id";
ALTER TABLE "suscripciones" ENABLE TRIGGER "suscripciones_reglas";
ALTER TABLE "suscripciones" ALTER COLUMN "contratada_el" SET NOT NULL;
ALTER TABLE "suscripciones" ALTER COLUMN "precio_pactado_cop" SET NOT NULL;
ALTER TABLE "suscripciones" ADD CONSTRAINT "suscripciones_precio_pactado_check" CHECK ("precio_pactado_cop" > 0);
ALTER TABLE "suscripciones" ADD CONSTRAINT "suscripciones_cierre_check"
  CHECK (("cerrada_en" IS NULL AND "cerrada_por" IS NULL AND "motivo_cierre" IS NULL)
    OR ("cerrada_en" IS NOT NULL AND "cerrada_por" IS NOT NULL AND "motivo_cierre" IS NOT NULL
        AND "motivo_cierre" = btrim("motivo_cierre") AND char_length("motivo_cierre") BETWEEN 1 AND 500));
DROP INDEX "suscripciones_empresa_id_key";
CREATE INDEX "suscripciones_empresa_id_idx" ON "suscripciones"("empresa_id");
CREATE INDEX "suscripciones_cerrada_por_idx" ON "suscripciones"("cerrada_por");
CREATE UNIQUE INDEX "suscripciones_abierta_key" ON "suscripciones"("empresa_id") WHERE "cerrada_en" IS NULL;
ALTER TABLE "suscripciones" ADD CONSTRAINT "suscripciones_cerrada_por_fkey"
  FOREIGN KEY ("cerrada_por") REFERENCES "operadores_plataforma"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- Una suscripción nace abierta, solo se puede cerrar una vez y nunca se borra ni cambia sus demás datos (D254 y D255).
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

-- Periodos mensuales desde el aniversario de contratación, numerados desde 1. Cada inicio se calcula desde la fecha original:
-- una contratada el 31 empieza el último día de los meses más cortos y vuelve al 31 en los demás (D256).
CREATE FUNCTION "inicio_periodo_suscripcion"("contratada" date, "periodo" integer) RETURNS date
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT ("contratada" + make_interval(months => "periodo" - 1))::date;
$$;
REVOKE ALL ON FUNCTION "inicio_periodo_suscripcion"(date, integer) FROM PUBLIC;

-- Cobros manuales (D257): cada uno cubre un periodo completo por el precio pactado.
CREATE TABLE "cobros_suscripcion" (
    "id" SERIAL NOT NULL,
    "suscripcion_id" INTEGER NOT NULL,
    "periodo" INTEGER NOT NULL,
    "periodo_desde" DATE NOT NULL,
    "periodo_hasta" DATE NOT NULL,
    "monto_cop" DECIMAL(12,2) NOT NULL,
    "fecha_pago" DATE NOT NULL,
    "referencia" TEXT NOT NULL,
    "clave_idempotencia" TEXT NOT NULL,
    "registrado_por" INTEGER NOT NULL,
    "registrado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "anulado_en" TIMESTAMPTZ(3),
    "anulado_por" INTEGER,
    "motivo_anulacion" TEXT,

    CONSTRAINT "cobros_suscripcion_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "cobros_suscripcion_clave_idempotencia_key" ON "cobros_suscripcion"("clave_idempotencia");
CREATE INDEX "cobros_suscripcion_suscripcion_id_idx" ON "cobros_suscripcion"("suscripcion_id");
CREATE INDEX "cobros_suscripcion_registrado_por_idx" ON "cobros_suscripcion"("registrado_por");
CREATE INDEX "cobros_suscripcion_anulado_por_idx" ON "cobros_suscripcion"("anulado_por");
CREATE UNIQUE INDEX "cobros_suscripcion_periodo_vigente_key" ON "cobros_suscripcion"("suscripcion_id", "periodo")
  WHERE "anulado_en" IS NULL;
ALTER TABLE "cobros_suscripcion" ADD CONSTRAINT "cobros_suscripcion_suscripcion_id_fkey"
  FOREIGN KEY ("suscripcion_id") REFERENCES "suscripciones"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "cobros_suscripcion" ADD CONSTRAINT "cobros_suscripcion_registrado_por_fkey"
  FOREIGN KEY ("registrado_por") REFERENCES "operadores_plataforma"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "cobros_suscripcion" ADD CONSTRAINT "cobros_suscripcion_anulado_por_fkey"
  FOREIGN KEY ("anulado_por") REFERENCES "operadores_plataforma"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "cobros_suscripcion" ADD CONSTRAINT "cobros_suscripcion_periodo_check" CHECK ("periodo" > 0);
ALTER TABLE "cobros_suscripcion" ADD CONSTRAINT "cobros_suscripcion_referencia_check"
  CHECK ("referencia" = btrim("referencia") AND char_length("referencia") BETWEEN 1 AND 120);
ALTER TABLE "cobros_suscripcion" ADD CONSTRAINT "cobros_suscripcion_clave_check"
  CHECK ("clave_idempotencia" ~ '^[A-Za-z0-9_-]{16,100}$');
ALTER TABLE "cobros_suscripcion" ADD CONSTRAINT "cobros_suscripcion_anulacion_check"
  CHECK (("anulado_en" IS NULL AND "anulado_por" IS NULL AND "motivo_anulacion" IS NULL)
    OR ("anulado_en" IS NOT NULL AND "anulado_por" IS NOT NULL AND "motivo_anulacion" IS NOT NULL
        AND "motivo_anulacion" = btrim("motivo_anulacion") AND char_length("motivo_anulacion") BETWEEN 1 AND 500));

-- La base calcula las fechas del periodo y exige el precio pactado completo, una suscripción abierta y una fecha de pago que no
-- sea futura. Un cobro solo se puede anular una vez y nunca se borra.
CREATE FUNCTION "cobros_suscripcion_reglas"() RETURNS trigger LANGUAGE plpgsql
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
REVOKE ALL ON FUNCTION "cobros_suscripcion_reglas"() FROM PUBLIC;

CREATE TRIGGER "cobros_suscripcion_reglas"
BEFORE INSERT OR UPDATE OR DELETE ON "cobros_suscripcion"
FOR EACH ROW EXECUTE FUNCTION "cobros_suscripcion_reglas"();

CREATE TRIGGER "cobros_suscripcion_sin_vaciar"
BEFORE TRUNCATE ON "cobros_suscripcion"
FOR EACH STATEMENT EXECUTE FUNCTION "cobros_suscripcion_reglas"();

DO $$
DECLARE
  concedido record;
BEGIN
  FOR concedido IN
    SELECT DISTINCT a.grantee::regrole::text AS rol
    FROM pg_class c
    CROSS JOIN LATERAL aclexplode(c.relacl) a
    WHERE c.oid IN ('"cobros_suscripcion"'::regclass, '"cobros_suscripcion_id_seq"'::regclass)
      AND a.grantee <> 0
      AND a.grantee <> c.relowner
  LOOP
    EXECUTE format('REVOKE ALL ON TABLE "cobros_suscripcion" FROM %s', concedido.rol);
    EXECUTE format('REVOKE ALL ON SEQUENCE "cobros_suscripcion_id_seq" FROM %s', concedido.rol);
  END LOOP;
END
$$;
REVOKE ALL ON TABLE "cobros_suscripcion" FROM PUBLIC;
REVOKE ALL ON SEQUENCE "cobros_suscripcion_id_seq" FROM PUBLIC;

-- Estado comercial derivado (D258): el primer periodo sin un cobro vigente se debe pagar, por adelantado, a más tardar el día en
-- que empieza. Hasta ese día la suscripción está al día; los siete días siguientes son de gracia (D5) y después queda vencida.
-- No se guarda ni se puede escribir en ninguna parte.
CREATE FUNCTION "situacion_suscripcion"("suscripcion" integer)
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
REVOKE ALL ON FUNCTION "situacion_suscripcion"(integer) FROM PUBLIC;

-- Origen y causa de cada cambio de estado operativo (D261). Los eventos anteriores son todos de operadores.
ALTER TABLE "eventos_estado_empresa" ALTER COLUMN "operador_id" DROP NOT NULL;
ALTER TABLE "eventos_estado_empresa" ADD COLUMN "origen" TEXT NOT NULL DEFAULT 'operador';
ALTER TABLE "eventos_estado_empresa" ADD COLUMN "causa" TEXT;
ALTER TABLE "eventos_estado_empresa" ADD COLUMN "suscripcion_id" INTEGER;
ALTER TABLE "eventos_estado_empresa" ADD COLUMN "cobro_id" INTEGER;
CREATE INDEX "eventos_estado_empresa_suscripcion_id_idx" ON "eventos_estado_empresa"("suscripcion_id");
CREATE INDEX "eventos_estado_empresa_cobro_id_idx" ON "eventos_estado_empresa"("cobro_id");
ALTER TABLE "eventos_estado_empresa" ADD CONSTRAINT "eventos_estado_empresa_suscripcion_id_fkey"
  FOREIGN KEY ("suscripcion_id") REFERENCES "suscripciones"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "eventos_estado_empresa" ADD CONSTRAINT "eventos_estado_empresa_cobro_id_fkey"
  FOREIGN KEY ("cobro_id") REFERENCES "cobros_suscripcion"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "eventos_estado_empresa" ADD CONSTRAINT "eventos_estado_empresa_origen_check"
  CHECK (CASE "origen"
    WHEN 'operador' THEN "operador_id" IS NOT NULL AND "causa" IS NULL AND "suscripcion_id" IS NULL AND "cobro_id" IS NULL
    WHEN 'sistema' THEN "operador_id" IS NULL AND "suscripcion_id" IS NOT NULL AND CASE "causa"
      WHEN 'impago' THEN "accion" = 'suspendida' AND "cobro_id" IS NULL
      WHEN 'pago' THEN "accion" = 'reactivada' AND "cobro_id" IS NOT NULL
      ELSE false END
    ELSE false END);

-- Verdadero solo si el último cambio de estado fue una suspensión automática por impago.
CREATE FUNCTION "suspendida_por_impago"("empresa" integer) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT COALESCE((
    SELECT v."origen" = 'sistema' AND v."accion" = 'suspendida' FROM public."eventos_estado_empresa" v
    WHERE v."empresa_id" = suspendida_por_impago."empresa" ORDER BY v."version" DESC LIMIT 1), false);
$$;
REVOKE ALL ON FUNCTION "suspendida_por_impago"(integer) FROM PUBLIC;

-- Uso interno: cambia el estado de una empresa ya bloqueada y escribe su evento de origen 'sistema'.
CREATE FUNCTION "cambiar_estado_por_sistema"("empresa" integer, "nuevo" text, "causa" text, "suscripcion" integer,
  "cobro" integer) RETURNS void
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  nueva_version integer;
BEGIN
  UPDATE public."empresas" e SET "estado_operativo" = "nuevo", "version_estado" = e."version_estado" + 1,
    "actualizado_en" = now()
  WHERE e."id" = "empresa" RETURNING e."version_estado" INTO nueva_version;
  INSERT INTO public."eventos_estado_empresa"
    ("empresa_id", "origen", "causa", "suscripcion_id", "cobro_id", "accion", "motivo", "estado_anterior", "estado_nuevo",
     "version", "clave_idempotencia")
  VALUES ("empresa", 'sistema', cambiar_estado_por_sistema."causa", "suscripcion", "cobro",
    CASE WHEN "nuevo" = 'suspendida' THEN 'suspendida' ELSE 'reactivada' END,
    CASE WHEN "nuevo" = 'suspendida' THEN 'Suspensión automática por impago' ELSE 'Reactivación automática por pago' END,
    CASE WHEN "nuevo" = 'suspendida' THEN 'activa' ELSE 'suspendida' END, "nuevo", nueva_version, gen_random_uuid()::text);
END;
$$;
REVOKE ALL ON FUNCTION "cambiar_estado_por_sistema"(integer, text, text, integer, integer) FROM PUBLIC;

-- Suspende las empresas activas, nunca la interna, cuya suscripción abierta está vencida (D5 y D261). Una suscripción recién
-- registrada con una fecha de contratación anterior no suspende hasta siete días después de su registro, para que haya tiempo de
-- registrar los cobros que ya se hicieron. Devuelve cuántas suspendió.
CREATE FUNCTION "suspender_empresas_por_impago"() RETURNS integer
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
REVOKE ALL ON FUNCTION "suspender_empresas_por_impago"() FROM PUBLIC;

-- Uso interno: comprueba el plan, la fecha y el precio que vio el operador. NULL si se puede contratar.
CREATE FUNCTION "impedimento_contratacion"("plan" integer, "contratada" date, "precio_esperado" numeric) RETURNS text
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  precio numeric;
BEGIN
  SELECT p."precio_mensual_cop" INTO precio FROM public."planes" p WHERE p."id" = "plan" FOR SHARE;
  IF NOT FOUND THEN
    RETURN 'plan_inexistente';
  END IF;
  IF "contratada" IS NULL OR "contratada" > (now() AT TIME ZONE 'America/Bogota')::date THEN
    RETURN 'fecha_invalida';
  END IF;
  IF "precio_esperado" IS DISTINCT FROM precio THEN
    RETURN 'precio_cambiado';
  END IF;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION "impedimento_contratacion"(integer, date, numeric) FROM PUBLIC;

-- Registra qué plan contrató una empresa, desde cuándo y con qué precio pactado, con plataforma.empresas.suscripcion. No cambia
-- el estado operativo. Devuelve 'registrada', 'sin_cambios' (ya tenía ese plan desde esa fecha), 'con_suscripcion', 'interna',
-- 'plan_inexistente', 'fecha_invalida', 'precio_cambiado', 'inexistente' o NULL (sesión o permiso inválidos).
DROP FUNCTION "registrar_suscripcion_empresa"(text, integer, integer);
CREATE FUNCTION "registrar_suscripcion_empresa"("hash_identificador" text, "empresa" integer, "plan" integer, "contratada" date,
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
REVOKE ALL ON FUNCTION "registrar_suscripcion_empresa"(text, integer, integer, date, numeric) FROM PUBLIC;

-- Cierra la suscripción abierta con su motivo y registra otra, en la misma transacción (D255). Los cobros quedan en la suscripción
-- en la que se registraron. Devuelve 'reemplazada', 'sin_suscripcion', 'suscripcion_cambiada', 'invalido', 'plan_inexistente',
-- 'fecha_invalida', 'precio_cambiado', 'inexistente' o NULL.
CREATE FUNCTION "reemplazar_suscripcion_empresa"("hash_identificador" text, "empresa" integer, "suscripcion" integer,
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
REVOKE ALL ON FUNCTION "reemplazar_suscripcion_empresa"(text, integer, integer, integer, date, numeric, text) FROM PUBLIC;

-- Registra el cobro del primer periodo sin pagar de la suscripción abierta (D257) y, si la empresa está suspendida
-- automáticamente por impago y con él deja de estar vencida, la reactiva en la misma transacción (D262). Devuelve 'registrado',
-- 'repetido', 'clave_en_uso', 'sin_suscripcion', 'suscripcion_cambiada', 'periodo', 'monto', 'fecha_invalida', 'invalido',
-- 'inexistente' o ninguna fila (sesión o permiso inválidos).
CREATE FUNCTION "registrar_cobro_suscripcion"("hash_identificador" text, "empresa" integer, "suscripcion" integer,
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
REVOKE ALL ON FUNCTION "registrar_cobro_suscripcion"(text, integer, integer, date, numeric, date, text, text) FROM PUBLIC;

-- Anula un cobro con su motivo (D257), también el de una suscripción cerrada. No cambia el estado operativo: si la suscripción
-- queda vencida, la siguiente revisión la suspende. Devuelve 'anulado', 'ya_anulado', 'invalido', 'inexistente' o NULL.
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

-- Igual que antes, con un resultado más: 'impago', cuando se intenta reactivar a mano una empresa suspendida automáticamente que
-- sigue vencida. Sin este rechazo, la siguiente revisión la volvería a suspender.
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

-- Límites del plan (D259). Sin una suscripción abierta no hay límite.
ALTER TABLE "producto_fotos" ADD COLUMN "bytes" INTEGER;
ALTER TABLE "producto_fotos" ADD CONSTRAINT "producto_fotos_bytes_check" CHECK ("bytes" > 0);
ALTER TABLE "devolucion_fotos" ADD COLUMN "bytes" INTEGER;
ALTER TABLE "devolucion_fotos" ADD CONSTRAINT "devolucion_fotos_bytes_check" CHECK ("bytes" > 0);

-- Uso interno: límite vigente y uso de un recurso. Cuentan los usuarios activos del personal (clases dueno y empleado), los
-- productos activos y los bytes conocidos de las fotos. Una foto anterior a esta migración no tiene tamaño y cuenta como cero.
CREATE FUNCTION "limite_plan_empresa"("empresa" integer, "recurso" text) RETURNS bigint
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE "recurso" WHEN 'usuarios' THEN p."limite_usuarios" WHEN 'productos_activos' THEN p."limite_productos_activos"
    WHEN 'almacenamiento' THEN p."limite_almacenamiento_bytes" END
  FROM public."suscripciones" s JOIN public."planes" p ON p."id" = s."plan_id"
  WHERE s."empresa_id" = "empresa" AND s."cerrada_en" IS NULL;
$$;
REVOKE ALL ON FUNCTION "limite_plan_empresa"(integer, text) FROM PUBLIC;

CREATE FUNCTION "uso_plan_empresa"("empresa" integer, "recurso" text) RETURNS bigint
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE "recurso"
    WHEN 'usuarios' THEN (SELECT count(*) FROM public."usuarios" u
      WHERE u."empresa_id" = "empresa" AND u."activo" AND u."clase"::text IN ('dueno', 'empleado'))
    WHEN 'productos_activos' THEN (SELECT count(*) FROM public."productos" p
      WHERE p."empresa_id" = "empresa" AND p."activo")
    WHEN 'almacenamiento' THEN
      (SELECT COALESCE(sum(f."bytes"), 0) FROM public."producto_fotos" f WHERE f."empresa_id" = "empresa")
      + (SELECT COALESCE(sum(d."bytes"), 0) FROM public."devolucion_fotos" d WHERE d."empresa_id" = "empresa")
  END;
$$;
REVOKE ALL ON FUNCTION "uso_plan_empresa"(integer, text) FROM PUBLIC;

-- Rechaza lo nuevo que supere el límite; nunca toca lo existente. El bloqueo por empresa y recurso evita que dos altas simultáneas
-- lo superen. La API reconoce el nombre de la restricción y responde 409.
CREATE FUNCTION "exigir_limite_plan"() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  recurso text := TG_ARGV[0];
  limite bigint := public."limite_plan_empresa"(NEW."empresa_id", TG_ARGV[0]);
BEGIN
  IF limite IS NULL THEN
    RETURN NULL;
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('limite_plan_' || recurso, NEW."empresa_id"));
  IF public."uso_plan_empresa"(NEW."empresa_id", recurso) > limite THEN
    RAISE EXCEPTION 'limite_del_plan_%', recurso
      USING ERRCODE = 'check_violation', CONSTRAINT = 'limite_del_plan_' || recurso;
  END IF;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION "exigir_limite_plan"() FROM PUBLIC;

CREATE TRIGGER "usuarios_limite_plan_alta" AFTER INSERT ON "usuarios" FOR EACH ROW
WHEN (NEW."activo" AND NEW."clase" IN ('dueno', 'empleado')) EXECUTE FUNCTION "exigir_limite_plan"('usuarios');
CREATE TRIGGER "usuarios_limite_plan_cambio" AFTER UPDATE OF "activo", "clase" ON "usuarios" FOR EACH ROW
WHEN (NEW."activo" AND NEW."clase" IN ('dueno', 'empleado')
  AND NOT (OLD."activo" AND OLD."clase" IN ('dueno', 'empleado'))) EXECUTE FUNCTION "exigir_limite_plan"('usuarios');
CREATE TRIGGER "productos_limite_plan_alta" AFTER INSERT ON "productos" FOR EACH ROW
WHEN (NEW."activo") EXECUTE FUNCTION "exigir_limite_plan"('productos_activos');
CREATE TRIGGER "productos_limite_plan_cambio" AFTER UPDATE OF "activo" ON "productos" FOR EACH ROW
WHEN (NEW."activo" AND NOT OLD."activo") EXECUTE FUNCTION "exigir_limite_plan"('productos_activos');
CREATE TRIGGER "producto_fotos_limite_plan" AFTER INSERT ON "producto_fotos" FOR EACH ROW
EXECUTE FUNCTION "exigir_limite_plan"('almacenamiento');
CREATE TRIGGER "devolucion_fotos_limite_plan" AFTER INSERT ON "devolucion_fotos" FOR EACH ROW
EXECUTE FUNCTION "exigir_limite_plan"('almacenamiento');

-- Para rechazar una invitación antes de aceptarla: solo responde sobre la empresa de la sesión.
CREATE FUNCTION "limite_usuarios_alcanzado"() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT COALESCE(public."uso_plan_empresa"(e."id", 'usuarios') >= public."limite_plan_empresa"(e."id", 'usuarios'), false)
  FROM (SELECT NULLIF(current_setting('app.empresa_id', true), '')::int AS "id") e;
$$;
REVOKE ALL ON FUNCTION "limite_usuarios_alcanzado"() FROM PUBLIC;
