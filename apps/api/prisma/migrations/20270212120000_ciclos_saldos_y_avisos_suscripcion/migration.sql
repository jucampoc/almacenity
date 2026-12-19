-- Fases 18 y 20, ajustes aprobados (D263 a D273, docs/arquitectura-multiempresa.md, sección 10.5): límites contratados por
-- suscripción, fecha efectiva de cierre, terminación, saldos explícitos, ciclo nuevo al reactivar, suspensión inmediata al anular
-- un cobro y avisos al Administrador de la empresa.
--
-- No crea planes ni concede permisos. Deja de exigir el límite de almacenamiento hasta medir las fotos reales. Solo completa las
-- filas que ya existieran: límites contratados, los del plan; ciclo de los cobros, el de la contratación; cierre, un reemplazo
-- con la fecha de su registro en Bogotá.

-- Límites contratados y cierre con fecha efectiva.
ALTER TABLE "suscripciones" ADD COLUMN "limite_usuarios" INTEGER;
ALTER TABLE "suscripciones" ADD COLUMN "limite_productos_activos" INTEGER;
ALTER TABLE "suscripciones" ADD COLUMN "limite_almacenamiento_bytes" BIGINT;
ALTER TABLE "suscripciones" ADD COLUMN "cerrada_el" DATE;
ALTER TABLE "suscripciones" ADD COLUMN "tipo_cierre" TEXT;
ALTER TABLE "suscripciones" DISABLE TRIGGER "suscripciones_reglas";
UPDATE "suscripciones" s
SET "limite_usuarios" = p."limite_usuarios", "limite_productos_activos" = p."limite_productos_activos",
  "limite_almacenamiento_bytes" = p."limite_almacenamiento_bytes",
  "cerrada_el" = GREATEST(s."contratada_el", (s."cerrada_en" AT TIME ZONE 'America/Bogota')::date),
  "tipo_cierre" = 'reemplazo'
FROM "planes" p WHERE p."id" = s."plan_id";
UPDATE "suscripciones" SET "cerrada_el" = NULL, "tipo_cierre" = NULL WHERE "cerrada_en" IS NULL;
ALTER TABLE "suscripciones" ENABLE TRIGGER "suscripciones_reglas";
ALTER TABLE "suscripciones" ALTER COLUMN "limite_usuarios" SET NOT NULL;
ALTER TABLE "suscripciones" ALTER COLUMN "limite_productos_activos" SET NOT NULL;
ALTER TABLE "suscripciones" ALTER COLUMN "limite_almacenamiento_bytes" SET NOT NULL;
ALTER TABLE "suscripciones" ADD CONSTRAINT "suscripciones_limites_check"
  CHECK ("limite_usuarios" > 0 AND "limite_productos_activos" > 0 AND "limite_almacenamiento_bytes" > 0);
ALTER TABLE "suscripciones" ADD CONSTRAINT "suscripciones_cierre_efectivo_check"
  CHECK (CASE WHEN "cerrada_en" IS NULL THEN "cerrada_el" IS NULL AND "tipo_cierre" IS NULL
    ELSE "cerrada_el" IS NOT NULL AND "cerrada_el" >= "contratada_el" AND "tipo_cierre" IS NOT NULL
      AND "tipo_cierre" IN ('reemplazo', 'terminacion') END);

CREATE OR REPLACE FUNCTION "suscripciones_reglas"() RETURNS trigger LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  cierre CONSTANT text[] := ARRAY['cerrada_en', 'cerrada_por', 'motivo_cierre', 'cerrada_el', 'tipo_cierre'];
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

-- Ciclo de cada cobro: el día desde el que se cuentan sus periodos. Es la contratación o, si el pago terminó una suspensión, el
-- día de la reactivación. Los periodos se numeran desde 1 en cada ciclo.
ALTER TABLE "cobros_suscripcion" ADD COLUMN "ancla" DATE;
ALTER TABLE "cobros_suscripcion" DISABLE TRIGGER "cobros_suscripcion_reglas";
UPDATE "cobros_suscripcion" c SET "ancla" = s."contratada_el" FROM "suscripciones" s WHERE s."id" = c."suscripcion_id";
ALTER TABLE "cobros_suscripcion" ENABLE TRIGGER "cobros_suscripcion_reglas";
ALTER TABLE "cobros_suscripcion" ALTER COLUMN "ancla" SET NOT NULL;
DROP INDEX "cobros_suscripcion_periodo_vigente_key";
CREATE UNIQUE INDEX "cobros_suscripcion_periodo_vigente_key" ON "cobros_suscripcion"("suscripcion_id", "ancla", "periodo")
  WHERE "anulado_en" IS NULL;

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
       AND NEW."fecha_pago" <= (now() AT TIME ZONE 'America/Bogota')::date AND NEW."anulado_en" IS NULL
       AND NEW."ancla" >= suscrita."contratada_el" THEN
      NEW."periodo_desde" := public."inicio_periodo_suscripcion"(NEW."ancla", NEW."periodo");
      NEW."periodo_hasta" := public."inicio_periodo_suscripcion"(NEW."ancla", NEW."periodo" + 1) - 1;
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

-- Uso interno: ciclo vigente. Si se anula el pago que inició un ciclo y no tiene otros, vuelve el anterior.
CREATE FUNCTION "ancla_suscripcion"("suscripcion" integer) RETURNS date
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT COALESCE((SELECT max(c."ancla") FROM public."cobros_suscripcion" c
    WHERE c."suscripcion_id" = s."id" AND c."anulado_en" IS NULL), s."contratada_el")
  FROM public."suscripciones" s WHERE s."id" = ancla_suscripcion."suscripcion";
$$;
REVOKE ALL ON FUNCTION "ancla_suscripcion"(integer) FROM PUBLIC;

-- Estado comercial derivado: igual que antes, dentro del ciclo vigente. La gracia se cuenta siempre desde el vencimiento real.
CREATE OR REPLACE FUNCTION "situacion_suscripcion"("suscripcion" integer)
RETURNS TABLE ("periodo" integer, "desde" date, "hasta" date, "gracia_hasta" date, "estado" text)
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT p."periodo", f."desde", f."hasta", f."desde" + 7,
    CASE WHEN f."hoy" <= f."desde" THEN 'al_dia' WHEN f."hoy" <= f."desde" + 7 THEN 'en_gracia' ELSE 'vencida' END
  FROM public."suscripciones" s
  CROSS JOIN LATERAL public."ancla_suscripcion"(s."id") AS k("ancla")
  CROSS JOIN LATERAL (
    SELECT min(n."numero") AS "periodo"
    FROM (
      SELECT 1 AS "numero"
      UNION ALL
      SELECT c."periodo" + 1 FROM public."cobros_suscripcion" c
      WHERE c."suscripcion_id" = s."id" AND c."ancla" = k."ancla" AND c."anulado_en" IS NULL
    ) n
    WHERE NOT EXISTS (
      SELECT 1 FROM public."cobros_suscripcion" v
      WHERE v."suscripcion_id" = s."id" AND v."ancla" = k."ancla" AND v."periodo" = n."numero" AND v."anulado_en" IS NULL
    )
  ) p
  CROSS JOIN LATERAL (
    SELECT public."inicio_periodo_suscripcion"(k."ancla", p."periodo") AS "desde",
      public."inicio_periodo_suscripcion"(k."ancla", p."periodo" + 1) - 1 AS "hasta",
      (now() AT TIME ZONE 'America/Bogota')::date AS "hoy"
  ) f
  WHERE s."id" = situacion_suscripcion."suscripcion";
$$;

-- Periodo que cubre un pago según su fecha. Es el primero sin pagar, salvo que la suscripción esté vencida y el pago se haya hecho
-- con el servicio suspendido o después de una suspensión que terminó pasada la gracia: entonces empieza un ciclo nuevo el día de
-- la reactivación (hoy, si sigue suspendida) y no se cobra lo anterior. Un pago anterior a la suspensión cubre el periodo que se
-- debía. Si ya hay pagado un periodo posterior, siempre cubre el que falta, para no perderlo.
CREATE FUNCTION "periodo_por_cobrar"("suscripcion" integer, "pagado_el" date)
RETURNS TABLE ("ancla" date, "periodo" integer, "desde" date, "hasta" date, "ciclo_nuevo" boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT COALESCE(n."inicio", public."ancla_suscripcion"(s."id")), CASE WHEN n."inicio" IS NULL THEN x."periodo" ELSE 1 END,
    COALESCE(n."inicio", x."desde"),
    CASE WHEN n."inicio" IS NULL THEN x."hasta" ELSE public."inicio_periodo_suscripcion"(n."inicio", 2) - 1 END,
    n."inicio" IS NOT NULL
  FROM public."suscripciones" s
  CROSS JOIN LATERAL public."situacion_suscripcion"(s."id") x
  LEFT JOIN LATERAL (
    SELECT COALESCE(i."fin", (now() AT TIME ZONE 'America/Bogota')::date) AS "inicio"
    FROM (
      SELECT (SELECT (min(r."creado_en") AT TIME ZONE 'America/Bogota')::date FROM public."eventos_estado_empresa" r
        WHERE r."empresa_id" = v."empresa_id" AND r."version" > v."version" AND r."accion" = 'reactivada') AS "fin"
      FROM public."eventos_estado_empresa" v
      WHERE v."empresa_id" = s."empresa_id" AND v."accion" = 'suspendida'
        AND (v."creado_en" AT TIME ZONE 'America/Bogota')::date <= periodo_por_cobrar."pagado_el"
      ORDER BY v."version" DESC LIMIT 1
    ) i
    WHERE x."estado" = 'vencida' AND COALESCE(i."fin" > x."gracia_hasta", true)
      AND NOT EXISTS (SELECT 1 FROM public."cobros_suscripcion" c
        WHERE c."suscripcion_id" = s."id" AND c."anulado_en" IS NULL AND c."periodo_desde" > x."desde")
  ) n ON true
  WHERE s."id" = periodo_por_cobrar."suscripcion";
$$;
REVOKE ALL ON FUNCTION "periodo_por_cobrar"(integer, date) FROM PUBLIC;

-- Avisos de la suscripción a los Administradores de la empresa. Guarda a qué cuenta va, nunca su correo ni el texto.
CREATE TABLE "avisos_suscripcion" (
    "id" SERIAL NOT NULL,
    "identificador" UUID NOT NULL DEFAULT gen_random_uuid(),
    "empresa_id" INTEGER NOT NULL,
    "usuario_id" INTEGER NOT NULL,
    "suscripcion_id" INTEGER NOT NULL,
    "cobro_id" INTEGER,
    "tipo" TEXT NOT NULL,
    "periodo_desde" DATE NOT NULL,
    "estado" TEXT NOT NULL DEFAULT 'pendiente',
    "intentos" INTEGER NOT NULL DEFAULT 0,
    "proximo_intento_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resuelto_en" TIMESTAMPTZ(3),
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "avisos_suscripcion_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "avisos_suscripcion_identificador_key" ON "avisos_suscripcion"("identificador");
CREATE INDEX "avisos_suscripcion_empresa_id_usuario_id_idx" ON "avisos_suscripcion"("empresa_id", "usuario_id");
CREATE INDEX "avisos_suscripcion_suscripcion_id_idx" ON "avisos_suscripcion"("suscripcion_id");
CREATE INDEX "avisos_suscripcion_cobro_id_idx" ON "avisos_suscripcion"("cobro_id");
CREATE INDEX "avisos_suscripcion_estado_proximo_intento_en_idx" ON "avisos_suscripcion"("estado", "proximo_intento_en");
CREATE UNIQUE INDEX "avisos_suscripcion_periodo_key" ON "avisos_suscripcion"("suscripcion_id", "usuario_id", "tipo", "periodo_desde")
  WHERE "tipo" IN ('vencimiento', 'inicio_gracia', 'fin_gracia');
ALTER TABLE "avisos_suscripcion" ADD CONSTRAINT "avisos_suscripcion_empresa_id_fkey"
  FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "avisos_suscripcion" ADD CONSTRAINT "avisos_suscripcion_empresa_id_usuario_id_fkey"
  FOREIGN KEY ("empresa_id", "usuario_id") REFERENCES "usuarios"("empresa_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "avisos_suscripcion" ADD CONSTRAINT "avisos_suscripcion_suscripcion_id_fkey"
  FOREIGN KEY ("suscripcion_id") REFERENCES "suscripciones"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "avisos_suscripcion" ADD CONSTRAINT "avisos_suscripcion_cobro_id_fkey"
  FOREIGN KEY ("cobro_id") REFERENCES "cobros_suscripcion"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "avisos_suscripcion" ADD CONSTRAINT "avisos_suscripcion_tipo_check"
  CHECK ("tipo" IN ('vencimiento', 'inicio_gracia', 'fin_gracia', 'suspension', 'pago_confirmado')
    AND ("tipo" = 'pago_confirmado') = ("cobro_id" IS NOT NULL));
ALTER TABLE "avisos_suscripcion" ADD CONSTRAINT "avisos_suscripcion_estado_check"
  CHECK ("estado" IN ('pendiente', 'en_curso', 'enviado', 'no_entregado', 'incierto', 'descartado')
    AND ("estado" IN ('pendiente', 'en_curso')) = ("resuelto_en" IS NULL) AND "intentos" >= 0);

-- Un aviso resuelto no cambia, y ninguno se borra.
CREATE FUNCTION "avisos_suscripcion_reglas"() RETURNS trigger LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  envio CONSTANT text[] := ARRAY['estado', 'intentos', 'proximo_intento_en', 'resuelto_en'];
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW."estado" = 'pendiente' THEN
      RETURN NEW;
    END IF;
  ELSIF TG_OP = 'UPDATE' THEN
    IF OLD."resuelto_en" IS NULL AND to_jsonb(NEW) - envio = to_jsonb(OLD) - envio THEN
      RETURN NEW;
    END IF;
  END IF;
  RAISE EXCEPTION 'avisos_suscripcion_reglas' USING ERRCODE = 'check_violation';
END;
$$;
REVOKE ALL ON FUNCTION "avisos_suscripcion_reglas"() FROM PUBLIC;

CREATE TRIGGER "avisos_suscripcion_reglas"
BEFORE INSERT OR UPDATE OR DELETE ON "avisos_suscripcion"
FOR EACH ROW EXECUTE FUNCTION "avisos_suscripcion_reglas"();

CREATE TRIGGER "avisos_suscripcion_sin_vaciar"
BEFORE TRUNCATE ON "avisos_suscripcion"
FOR EACH STATEMENT EXECUTE FUNCTION "avisos_suscripcion_reglas"();

-- Saldos de una suscripción cerrada: un registro explícito, que no se aplica solo a ninguna parte.
CREATE TABLE "saldos_suscripcion" (
    "id" SERIAL NOT NULL,
    "suscripcion_id" INTEGER NOT NULL,
    "sentido" TEXT NOT NULL,
    "monto_cop" DECIMAL(12,2) NOT NULL,
    "motivo" TEXT NOT NULL,
    "clave_idempotencia" TEXT NOT NULL,
    "registrado_por" INTEGER NOT NULL,
    "registrado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "anulado_en" TIMESTAMPTZ(3),
    "anulado_por" INTEGER,
    "motivo_anulacion" TEXT,

    CONSTRAINT "saldos_suscripcion_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "saldos_suscripcion_clave_idempotencia_key" ON "saldos_suscripcion"("clave_idempotencia");
CREATE INDEX "saldos_suscripcion_suscripcion_id_idx" ON "saldos_suscripcion"("suscripcion_id");
CREATE INDEX "saldos_suscripcion_registrado_por_idx" ON "saldos_suscripcion"("registrado_por");
CREATE INDEX "saldos_suscripcion_anulado_por_idx" ON "saldos_suscripcion"("anulado_por");
ALTER TABLE "saldos_suscripcion" ADD CONSTRAINT "saldos_suscripcion_suscripcion_id_fkey"
  FOREIGN KEY ("suscripcion_id") REFERENCES "suscripciones"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "saldos_suscripcion" ADD CONSTRAINT "saldos_suscripcion_registrado_por_fkey"
  FOREIGN KEY ("registrado_por") REFERENCES "operadores_plataforma"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "saldos_suscripcion" ADD CONSTRAINT "saldos_suscripcion_anulado_por_fkey"
  FOREIGN KEY ("anulado_por") REFERENCES "operadores_plataforma"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "saldos_suscripcion" ADD CONSTRAINT "saldos_suscripcion_datos_check"
  CHECK ("sentido" IN ('a_favor', 'a_cargo') AND "monto_cop" > 0 AND "clave_idempotencia" ~ '^[A-Za-z0-9_-]{16,100}$'
    AND "motivo" = btrim("motivo") AND char_length("motivo") BETWEEN 1 AND 500);
ALTER TABLE "saldos_suscripcion" ADD CONSTRAINT "saldos_suscripcion_anulacion_check"
  CHECK (("anulado_en" IS NULL AND "anulado_por" IS NULL AND "motivo_anulacion" IS NULL)
    OR ("anulado_en" IS NOT NULL AND "anulado_por" IS NOT NULL AND "motivo_anulacion" IS NOT NULL
        AND "motivo_anulacion" = btrim("motivo_anulacion") AND char_length("motivo_anulacion") BETWEEN 1 AND 500));

CREATE FUNCTION "saldos_suscripcion_reglas"() RETURNS trigger LANGUAGE plpgsql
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
REVOKE ALL ON FUNCTION "saldos_suscripcion_reglas"() FROM PUBLIC;

CREATE TRIGGER "saldos_suscripcion_reglas"
BEFORE INSERT OR UPDATE OR DELETE ON "saldos_suscripcion"
FOR EACH ROW EXECUTE FUNCTION "saldos_suscripcion_reglas"();

CREATE TRIGGER "saldos_suscripcion_sin_vaciar"
BEFORE TRUNCATE ON "saldos_suscripcion"
FOR EACH STATEMENT EXECUTE FUNCTION "saldos_suscripcion_reglas"();

DO $$
DECLARE
  concedido record;
BEGIN
  FOR concedido IN
    SELECT DISTINCT c.oid::regclass::text AS objeto, c.relkind AS tipo, a.grantee::regrole::text AS rol
    FROM pg_class c
    CROSS JOIN LATERAL aclexplode(c.relacl) a
    WHERE c.oid IN ('"avisos_suscripcion"'::regclass, '"avisos_suscripcion_id_seq"'::regclass,
                    '"saldos_suscripcion"'::regclass, '"saldos_suscripcion_id_seq"'::regclass)
      AND a.grantee <> 0
      AND a.grantee <> c.relowner
  LOOP
    EXECUTE format('REVOKE ALL ON %s %s FROM %s',
      CASE WHEN concedido.tipo = 'S' THEN 'SEQUENCE' ELSE 'TABLE' END, concedido.objeto, concedido.rol);
  END LOOP;
END
$$;
REVOKE ALL ON TABLE "avisos_suscripcion", "saldos_suscripcion" FROM PUBLIC;
REVOKE ALL ON SEQUENCE "avisos_suscripcion_id_seq", "saldos_suscripcion_id_seq" FROM PUBLIC;

-- Uso interno: un aviso por cada Administrador activo de la empresa. Los de un periodo no se repiten. Devuelve cuántos creó.
CREATE FUNCTION "avisar_suscripcion"("suscripcion" integer, "tipo" text, "periodo_desde" date, "cobro" integer) RETURNS integer
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  creados integer;
BEGIN
  INSERT INTO public."avisos_suscripcion" ("empresa_id", "usuario_id", "suscripcion_id", "cobro_id", "tipo", "periodo_desde")
  SELECT s."empresa_id", u."id", s."id", avisar_suscripcion."cobro", avisar_suscripcion."tipo", avisar_suscripcion."periodo_desde"
  FROM public."suscripciones" s
  JOIN public."usuarios" u ON u."empresa_id" = s."empresa_id" AND u."activo" AND u."clase"::text = 'dueno'
  WHERE s."id" = avisar_suscripcion."suscripcion"
  ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS creados = ROW_COUNT;
  RETURN creados;
END;
$$;
REVOKE ALL ON FUNCTION "avisar_suscripcion"(integer, text, date, integer) FROM PUBLIC;

-- Deja los avisos del día: vencimiento, el día en que se debe pagar; inicio de gracia, desde el siguiente; fin de gracia, el
-- último día. No avisa a empresas suspendidas ni a la interna. Devuelve cuántos creó.
CREATE FUNCTION "programar_avisos_suscripcion"() RETURNS integer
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
REVOKE ALL ON FUNCTION "programar_avisos_suscripcion"() FROM PUBLIC;

-- Uso interno: si lo que dice un aviso sigue siendo cierto y su destinatario sigue siendo Administrador activo.
CREATE FUNCTION "aviso_suscripcion_vigente"("aviso" integer) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT u."activo" AND u."clase"::text = 'dueno' AND CASE a."tipo"
    WHEN 'pago_confirmado' THEN c."anulado_en" IS NULL
    WHEN 'suspension' THEN s."cerrada_en" IS NULL AND public."suspendida_por_impago"(a."empresa_id")
    ELSE s."cerrada_en" IS NULL AND e."estado_operativo" = 'activa' AND x."desde" = a."periodo_desde" AND CASE a."tipo"
      WHEN 'vencimiento' THEN h."hoy" = x."desde"
      WHEN 'inicio_gracia' THEN x."estado" = 'en_gracia'
      ELSE h."hoy" = x."gracia_hasta" END
    END
  FROM public."avisos_suscripcion" a
  JOIN public."usuarios" u ON u."empresa_id" = a."empresa_id" AND u."id" = a."usuario_id"
  JOIN public."empresas" e ON e."id" = a."empresa_id"
  JOIN public."suscripciones" s ON s."id" = a."suscripcion_id"
  LEFT JOIN public."cobros_suscripcion" c ON c."id" = a."cobro_id"
  CROSS JOIN LATERAL public."situacion_suscripcion"(s."id") x
  CROSS JOIN (SELECT (now() AT TIME ZONE 'America/Bogota')::date AS "hoy") h
  WHERE a."id" = aviso_suscripcion_vigente."aviso";
$$;
REVOKE ALL ON FUNCTION "aviso_suscripcion_vigente"(integer) FROM PUBLIC;

-- Toma el siguiente aviso y deja registrado el intento antes de llamar al proveedor. Un intento sin respuesta queda incierto y no
-- se repite solo; un aviso que ya no es cierto se descarta; sin correo de acceso verificado, espera.
CREATE FUNCTION "tomar_aviso_suscripcion"("esperas_segundos" integer[])
RETURNS TABLE ("id" integer, "identificador" uuid, "intento" integer, "tipo" text, "correo" text, "empresa" text,
  "periodo_desde" date, "periodo_hasta" date, "gracia_hasta" date, "monto_cop" numeric)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  UPDATE public."avisos_suscripcion" a SET "estado" = 'incierto', "resuelto_en" = now()
  WHERE a."estado" = 'en_curso' AND a."proximo_intento_en" <= now();
  UPDATE public."avisos_suscripcion" a SET "estado" = 'descartado', "resuelto_en" = now()
  WHERE a."estado" = 'pendiente' AND NOT public."aviso_suscripcion_vigente"(a."id");
  RETURN QUERY
  WITH elegido AS (
    SELECT p."id" FROM public."avisos_suscripcion" p
    JOIN public."usuarios" d ON d."empresa_id" = p."empresa_id" AND d."id" = p."usuario_id"
    WHERE p."estado" = 'pendiente' AND p."proximo_intento_en" <= now()
      AND d."correo" IS NOT NULL AND d."correo_verificado_en" IS NOT NULL
    ORDER BY p."proximo_intento_en", p."id"
    LIMIT 1
    FOR UPDATE OF p SKIP LOCKED
  ), tomado AS (
    UPDATE public."avisos_suscripcion" a SET "estado" = 'en_curso', "intentos" = a."intentos" + 1,
      "proximo_intento_en" = now() + make_interval(
        secs => "esperas_segundos"[LEAST(a."intentos" + 1, cardinality("esperas_segundos"))])
    FROM elegido g WHERE a."id" = g."id"
    RETURNING a.*
  )
  SELECT t."id", t."identificador", t."intentos", t."tipo", u."correo"::text, e."nombre"::text, t."periodo_desde",
    c."periodo_hasta", t."periodo_desde" + 7, c."monto_cop"
  FROM tomado t
  JOIN public."usuarios" u ON u."empresa_id" = t."empresa_id" AND u."id" = t."usuario_id"
  JOIN public."empresas" e ON e."id" = t."empresa_id"
  LEFT JOIN public."cobros_suscripcion" c ON c."id" = t."cobro_id";
END;
$$;
REVOKE ALL ON FUNCTION "tomar_aviso_suscripcion"(integer[]) FROM PUBLIC;

-- Guarda el resultado de un intento: 'enviado', 'incierto' o 'rechazado', que vuelve a la cola después de la espera o, sin ella,
-- queda sin entregar. Devuelve si el intento seguía en curso.
CREATE FUNCTION "resolver_aviso_suscripcion"("aviso" integer, "intento" integer, "resultado" text, "espera_segundos" integer)
RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  vuelve boolean := "resultado" = 'rechazado' AND "espera_segundos" IS NOT NULL;
BEGIN
  UPDATE public."avisos_suscripcion" a
  SET "estado" = CASE WHEN vuelve THEN 'pendiente' WHEN "resultado" = 'rechazado' THEN 'no_entregado' ELSE "resultado" END,
    "resuelto_en" = CASE WHEN NOT vuelve THEN now() END,
    "proximo_intento_en" = CASE WHEN vuelve THEN now() + make_interval(secs => "espera_segundos") ELSE a."proximo_intento_en" END
  WHERE a."id" = "aviso" AND a."estado" = 'en_curso' AND a."intentos" = "intento"
    AND "resultado" IN ('enviado', 'incierto', 'rechazado');
  RETURN FOUND;
END;
$$;
REVOKE ALL ON FUNCTION "resolver_aviso_suscripcion"(integer, integer, text, integer) FROM PUBLIC;

-- Uso interno: suspende por impago una empresa ya bloqueada, si está activa, no es la interna y su suscripción abierta está
-- vencida, y deja el aviso en la misma transacción. Devuelve si la suspendió.
CREATE FUNCTION "suspender_si_vencida"("empresa" integer) RETURNS boolean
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
REVOKE ALL ON FUNCTION "suspender_si_vencida"(integer) FROM PUBLIC;

-- Suspende todas las empresas vencidas. La fecha en que se registró la suscripción no cambia nada: cuenta el vencimiento real.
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

-- Uso interno: abre una suscripción con el precio y los límites que tiene el plan en ese momento.
CREATE FUNCTION "contratar_plan"("empresa" integer, "plan" integer, "contratada" date, "operador" integer) RETURNS void
LANGUAGE sql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
  INSERT INTO public."suscripciones" ("empresa_id", "plan_id", "contratada_el", "precio_pactado_cop", "limite_usuarios",
    "limite_productos_activos", "limite_almacenamiento_bytes", "registrada_por")
  SELECT "empresa", p."id", "contratada", p."precio_mensual_cop", p."limite_usuarios", p."limite_productos_activos",
    p."limite_almacenamiento_bytes", "operador"
  FROM public."planes" p WHERE p."id" = "plan";
$$;
REVOKE ALL ON FUNCTION "contratar_plan"(integer, integer, date, integer) FROM PUBLIC;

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
  PERFORM public."contratar_plan"("empresa", "plan", "contratada", operador);
  RETURN 'registrada';
END;
$$;

-- Cierra el ciclo anterior en la fecha efectiva del nuevo. Si el nuevo empieza antes que el anterior, que solo pasa al corregir
-- una fecha, el anterior queda cerrado el mismo día en que empezó.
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
  UPDATE public."suscripciones" s SET "cerrada_en" = now(), "cerrada_por" = operador, "motivo_cierre" = motivo_limpio,
    "tipo_cierre" = 'reemplazo', "cerrada_el" = GREATEST(s."contratada_el", "contratada")
  WHERE s."id" = abierta;
  PERFORM public."contratar_plan"("empresa", "plan", "contratada", operador);
  RETURN 'reemplazada';
END;
$$;

-- Termina la suscripción abierta sin abrir otra. La fecha efectiva no puede ser futura ni anterior a la contratación. No cambia el
-- estado operativo, los cobros ni los datos. Devuelve 'terminada', 'sin_suscripcion', 'suscripcion_cambiada', 'fecha_invalida',
-- 'invalido', 'inexistente' o NULL (sesión o permiso inválidos).
CREATE FUNCTION "terminar_suscripcion_empresa"("hash_identificador" text, "empresa" integer, "suscripcion" integer,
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

-- El periodo que cubre depende de la fecha del pago, y cada cobro deja su aviso de confirmación.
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
    SELECT x."ancla", x."periodo", x."desde" INTO pendiente FROM public."periodo_por_cobrar"(abierta."id", "pagado_el") x;
    IF "pagado_el" IS NULL OR "pagado_el" > (now() AT TIME ZONE 'America/Bogota')::date THEN
      "resultado" := 'fecha_invalida';
    ELSIF pendiente."desde" IS DISTINCT FROM registrar_cobro_suscripcion."desde" THEN
      "resultado" := 'periodo';
    ELSIF "monto" IS DISTINCT FROM abierta."precio_pactado_cop" THEN
      "resultado" := 'monto';
    END IF;
  END IF;
  IF "resultado" IS NOT NULL THEN
    RETURN NEXT;
    RETURN;
  END IF;
  INSERT INTO public."cobros_suscripcion" AS c
    ("suscripcion_id", "ancla", "periodo", "monto_cop", "fecha_pago", "referencia", "clave_idempotencia", "registrado_por")
  VALUES (abierta."id", pendiente."ancla", pendiente."periodo", "monto", "pagado_el", referencia_limpia, "clave", operador)
  RETURNING c."id" INTO "cobro";
  "resultado" := 'registrado';
  PERFORM public."avisar_suscripcion"(abierta."id", 'pago_confirmado', pendiente."desde", "cobro");
  IF estado_actual = 'suspendida' AND public."suspendida_por_impago"("empresa")
     AND (SELECT x."estado" FROM public."situacion_suscripcion"(abierta."id") x) <> 'vencida' THEN
    PERFORM public."cambiar_estado_por_sistema"("empresa", 'activa', 'pago', abierta."id", "cobro");
    "reactivada" := true;
  END IF;
  RETURN NEXT;
END;
$$;

-- Anula un cobro con su motivo, también el de una suscripción cerrada, y en la misma transacción recalcula el estado comercial: si
-- la suscripción abierta queda vencida, suspende la empresa sin esperar a la revisión. Devuelve 'anulado', 'ya_anulado',
-- 'invalido', 'inexistente' o ninguna fila (sesión o permiso inválidos).
DROP FUNCTION "anular_cobro_suscripcion"(text, integer, integer, text);
CREATE FUNCTION "anular_cobro_suscripcion"("hash_identificador" text, "empresa" integer, "cobro" integer, "motivo" text)
RETURNS TABLE ("resultado" text, "suspendida" boolean)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  operador integer;
  anulado timestamptz;
  motivo_limpio text := btrim("motivo");
BEGIN
  operador := public."operador_con_permiso"("hash_identificador", 'plataforma.empresas.suscripcion');
  IF operador IS NULL THEN
    RETURN;
  END IF;
  "suspendida" := false;
  PERFORM 1 FROM public."empresas" e WHERE e."id" = "empresa" FOR UPDATE;
  SELECT c."anulado_en" INTO anulado FROM public."cobros_suscripcion" c
  JOIN public."suscripciones" s ON s."id" = c."suscripcion_id"
  WHERE c."id" = "cobro" AND s."empresa_id" = "empresa";
  IF NOT FOUND THEN
    "resultado" := 'inexistente';
  ELSIF motivo_limpio IS NULL OR char_length(motivo_limpio) NOT BETWEEN 1 AND 500 THEN
    "resultado" := 'invalido';
  ELSIF anulado IS NOT NULL THEN
    "resultado" := 'ya_anulado';
  ELSE
    UPDATE public."cobros_suscripcion" c
    SET "anulado_en" = now(), "anulado_por" = operador, "motivo_anulacion" = motivo_limpio
    WHERE c."id" = "cobro";
    "resultado" := 'anulado';
    "suspendida" := public."suspender_si_vencida"("empresa");
  END IF;
  RETURN NEXT;
END;
$$;
REVOKE ALL ON FUNCTION "anular_cobro_suscripcion"(text, integer, integer, text) FROM PUBLIC;

-- Registra un saldo a favor o a cargo de la empresa sobre una suscripción cerrada. Devuelve 'registrado', 'repetido',
-- 'clave_en_uso', 'abierta', 'invalido', 'inexistente' o ninguna fila (sesión o permiso inválidos).
CREATE FUNCTION "registrar_saldo_suscripcion"("hash_identificador" text, "empresa" integer, "suscripcion" integer,
  "sentido" text, "monto" numeric, "motivo" text, "clave" text)
RETURNS TABLE ("resultado" text, "saldo" integer)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  operador integer;
  cierre timestamptz;
  previo record;
  motivo_limpio text := btrim(registrar_saldo_suscripcion."motivo");
BEGIN
  operador := public."operador_con_permiso"("hash_identificador", 'plataforma.empresas.suscripcion');
  IF operador IS NULL THEN
    RETURN;
  END IF;
  PERFORM 1 FROM public."empresas" e WHERE e."id" = "empresa" FOR UPDATE;
  SELECT s."cerrada_en" INTO cierre FROM public."suscripciones" s
  WHERE s."id" = "suscripcion" AND s."empresa_id" = "empresa";
  IF NOT FOUND THEN
    "resultado" := 'inexistente';
  ELSIF cierre IS NULL THEN
    "resultado" := 'abierta';
  ELSIF "monto" IS NULL OR "monto" <= 0 OR motivo_limpio IS NULL OR char_length(motivo_limpio) NOT BETWEEN 1 AND 500
     OR COALESCE(registrar_saldo_suscripcion."sentido" NOT IN ('a_favor', 'a_cargo'), true)
     OR COALESCE("clave" !~ '^[A-Za-z0-9_-]{16,100}$', true) THEN
    "resultado" := 'invalido';
  ELSE
    SELECT b.* INTO previo FROM public."saldos_suscripcion" b WHERE b."clave_idempotencia" = "clave";
    IF FOUND THEN
      IF previo."suscripcion_id" = "suscripcion" AND previo."sentido" = registrar_saldo_suscripcion."sentido"
         AND previo."monto_cop" = "monto" AND previo."motivo" = motivo_limpio THEN
        "resultado" := 'repetido';
        "saldo" := previo."id";
      ELSE
        "resultado" := 'clave_en_uso';
      END IF;
    ELSE
      INSERT INTO public."saldos_suscripcion" AS b
        ("suscripcion_id", "sentido", "monto_cop", "motivo", "clave_idempotencia", "registrado_por")
      VALUES ("suscripcion", registrar_saldo_suscripcion."sentido", "monto", motivo_limpio, "clave", operador)
      RETURNING b."id" INTO "saldo";
      "resultado" := 'registrado';
    END IF;
  END IF;
  RETURN NEXT;
END;
$$;
REVOKE ALL ON FUNCTION "registrar_saldo_suscripcion"(text, integer, integer, text, numeric, text, text) FROM PUBLIC;

-- Anula un saldo una sola vez, con su motivo. Devuelve 'anulado', 'ya_anulado', 'invalido', 'inexistente' o NULL.
CREATE FUNCTION "anular_saldo_suscripcion"("hash_identificador" text, "empresa" integer, "saldo" integer, "motivo" text)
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
  SELECT b."anulado_en" INTO anulado FROM public."saldos_suscripcion" b
  JOIN public."suscripciones" s ON s."id" = b."suscripcion_id"
  WHERE b."id" = "saldo" AND s."empresa_id" = "empresa";
  IF NOT FOUND THEN
    RETURN 'inexistente';
  END IF;
  IF anulado IS NOT NULL THEN
    RETURN 'ya_anulado';
  END IF;
  UPDATE public."saldos_suscripcion" b SET "anulado_en" = now(), "anulado_por" = operador, "motivo_anulacion" = motivo_limpio
  WHERE b."id" = "saldo";
  RETURN 'anulado';
END;
$$;
REVOKE ALL ON FUNCTION "anular_saldo_suscripcion"(text, integer, integer, text) FROM PUBLIC;

-- Una empresa suspendida automáticamente con una suscripción abierta solo se reactiva con un pago: 'impago' para el intento manual.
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
    SELECT 1 FROM public."suscripciones" s WHERE s."empresa_id" = "empresa" AND s."cerrada_en" IS NULL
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

-- Los límites son los contratados en la suscripción. El de almacenamiento no se exige hasta medir las fotos reales.
CREATE OR REPLACE FUNCTION "limite_plan_empresa"("empresa" integer, "recurso" text) RETURNS bigint
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE "recurso" WHEN 'usuarios' THEN s."limite_usuarios" WHEN 'productos_activos' THEN s."limite_productos_activos"
    WHEN 'almacenamiento' THEN s."limite_almacenamiento_bytes" END
  FROM public."suscripciones" s
  WHERE s."empresa_id" = "empresa" AND s."cerrada_en" IS NULL;
$$;
DROP TRIGGER "producto_fotos_limite_plan" ON "producto_fotos";
DROP TRIGGER "devolucion_fotos_limite_plan" ON "devolucion_fotos";
