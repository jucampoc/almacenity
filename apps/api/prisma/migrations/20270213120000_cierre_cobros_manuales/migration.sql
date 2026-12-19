-- Cierre de las fases 18 y 20 (D274 a D283, docs/arquitectura-multiempresa.md, sección 10.6): liquidación explícita de saldos,
-- terminación al final del periodo pagado, paso de una suspensión por impago a manual, aviso en el panel de la empresa y prueba del
-- correo antes de contratar o cobrar.
--
-- No crea planes, no concede permisos a operadores y no cambia ninguna fila existente.

-- Liquidación de un saldo: una constancia más, que no toca cobros ni suscripciones. Un saldo liquidado se puede anular para
-- corregirlo y conserva quién lo liquidó; uno anulado no se puede liquidar.
ALTER TABLE "saldos_suscripcion" ADD COLUMN "liquidado_en" TIMESTAMPTZ(3);
ALTER TABLE "saldos_suscripcion" ADD COLUMN "liquidado_por" INTEGER;
ALTER TABLE "saldos_suscripcion" ADD COLUMN "motivo_liquidacion" TEXT;
CREATE INDEX "saldos_suscripcion_liquidado_por_idx" ON "saldos_suscripcion"("liquidado_por");
ALTER TABLE "saldos_suscripcion" ADD CONSTRAINT "saldos_suscripcion_liquidado_por_fkey"
  FOREIGN KEY ("liquidado_por") REFERENCES "operadores_plataforma"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "saldos_suscripcion" ADD CONSTRAINT "saldos_suscripcion_liquidacion_check"
  CHECK (("liquidado_en" IS NULL AND "liquidado_por" IS NULL AND "motivo_liquidacion" IS NULL)
    OR ("liquidado_en" IS NOT NULL AND "liquidado_por" IS NOT NULL AND "motivo_liquidacion" IS NOT NULL
        AND "motivo_liquidacion" = btrim("motivo_liquidacion") AND char_length("motivo_liquidacion") BETWEEN 1 AND 500));

CREATE OR REPLACE FUNCTION "saldos_suscripcion_reglas"() RETURNS trigger LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  anulacion CONSTANT text[] := ARRAY['anulado_en', 'anulado_por', 'motivo_anulacion'];
  liquidacion CONSTANT text[] := ARRAY['liquidado_en', 'liquidado_por', 'motivo_liquidacion'];
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW."anulado_en" IS NULL AND NEW."liquidado_en" IS NULL AND EXISTS (SELECT 1 FROM public."suscripciones" s
      WHERE s."id" = NEW."suscripcion_id" AND s."cerrada_en" IS NOT NULL) THEN
      RETURN NEW;
    END IF;
  ELSIF TG_OP = 'UPDATE' THEN
    IF OLD."anulado_en" IS NULL AND NEW."anulado_en" IS NOT NULL
       AND to_jsonb(NEW) - anulacion = to_jsonb(OLD) - anulacion THEN
      RETURN NEW;
    END IF;
    IF OLD."anulado_en" IS NULL AND OLD."liquidado_en" IS NULL AND NEW."liquidado_en" IS NOT NULL
       AND to_jsonb(NEW) - liquidacion = to_jsonb(OLD) - liquidacion THEN
      RETURN NEW;
    END IF;
  END IF;
  RAISE EXCEPTION 'saldos_suscripcion_reglas' USING ERRCODE = 'check_violation';
END;
$$;

-- Deja constancia de que un saldo se liquidó, una sola vez y con motivo. No crea pagos. Devuelve 'liquidado', 'ya_liquidado',
-- 'anulado', 'invalido', 'inexistente' o NULL (sesión o permiso inválidos).
CREATE FUNCTION "liquidar_saldo_suscripcion"("hash_identificador" text, "empresa" integer, "saldo" integer, "motivo" text)
RETURNS text
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  operador integer;
  previo record;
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
  SELECT b."anulado_en", b."liquidado_en" INTO previo FROM public."saldos_suscripcion" b
  JOIN public."suscripciones" s ON s."id" = b."suscripcion_id"
  WHERE b."id" = "saldo" AND s."empresa_id" = "empresa";
  IF NOT FOUND THEN
    RETURN 'inexistente';
  END IF;
  IF previo."anulado_en" IS NOT NULL THEN
    RETURN 'anulado';
  END IF;
  IF previo."liquidado_en" IS NOT NULL THEN
    RETURN 'ya_liquidado';
  END IF;
  UPDATE public."saldos_suscripcion" b SET "liquidado_en" = now(), "liquidado_por" = operador,
    "motivo_liquidacion" = motivo_limpio
  WHERE b."id" = "saldo";
  RETURN 'liquidado';
END;
$$;
REVOKE ALL ON FUNCTION "liquidar_saldo_suscripcion"(text, integer, integer, text) FROM PUBLIC;

-- Terminaciones pedidas por un operador. La fecha de cierre no se guarda aquí: se deriva de los pagos y solo queda fija al cerrar.
CREATE TABLE "terminaciones_suscripcion" (
    "id" SERIAL NOT NULL,
    "suscripcion_id" INTEGER NOT NULL,
    "motivo" TEXT NOT NULL,
    "solicitada_por" INTEGER NOT NULL,
    "solicitada_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "anulada_en" TIMESTAMPTZ(3),
    "anulada_por" INTEGER,
    "motivo_anulacion" TEXT,

    CONSTRAINT "terminaciones_suscripcion_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "terminaciones_suscripcion_vigente_key" ON "terminaciones_suscripcion"("suscripcion_id")
  WHERE "anulada_en" IS NULL;
CREATE INDEX "terminaciones_suscripcion_suscripcion_id_idx" ON "terminaciones_suscripcion"("suscripcion_id");
CREATE INDEX "terminaciones_suscripcion_solicitada_por_idx" ON "terminaciones_suscripcion"("solicitada_por");
CREATE INDEX "terminaciones_suscripcion_anulada_por_idx" ON "terminaciones_suscripcion"("anulada_por");
ALTER TABLE "terminaciones_suscripcion" ADD CONSTRAINT "terminaciones_suscripcion_suscripcion_id_fkey"
  FOREIGN KEY ("suscripcion_id") REFERENCES "suscripciones"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "terminaciones_suscripcion" ADD CONSTRAINT "terminaciones_suscripcion_solicitada_por_fkey"
  FOREIGN KEY ("solicitada_por") REFERENCES "operadores_plataforma"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "terminaciones_suscripcion" ADD CONSTRAINT "terminaciones_suscripcion_anulada_por_fkey"
  FOREIGN KEY ("anulada_por") REFERENCES "operadores_plataforma"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "terminaciones_suscripcion" ADD CONSTRAINT "terminaciones_suscripcion_motivo_check"
  CHECK ("motivo" = btrim("motivo") AND char_length("motivo") BETWEEN 1 AND 500);
ALTER TABLE "terminaciones_suscripcion" ADD CONSTRAINT "terminaciones_suscripcion_anulacion_check"
  CHECK (("anulada_en" IS NULL AND "anulada_por" IS NULL AND "motivo_anulacion" IS NULL)
    OR ("anulada_en" IS NOT NULL AND "anulada_por" IS NOT NULL AND "motivo_anulacion" IS NOT NULL
        AND "motivo_anulacion" = btrim("motivo_anulacion") AND char_length("motivo_anulacion") BETWEEN 1 AND 500));

CREATE FUNCTION "terminaciones_suscripcion_reglas"() RETURNS trigger LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  anulacion CONSTANT text[] := ARRAY['anulada_en', 'anulada_por', 'motivo_anulacion'];
BEGIN
  IF TG_OP IN ('INSERT', 'UPDATE') THEN
    IF EXISTS (SELECT 1 FROM public."suscripciones" s WHERE s."id" = NEW."suscripcion_id" AND s."cerrada_en" IS NULL) THEN
      IF TG_OP = 'INSERT' THEN
        IF NEW."anulada_en" IS NULL THEN
          RETURN NEW;
        END IF;
      ELSIF OLD."anulada_en" IS NULL AND NEW."anulada_en" IS NOT NULL
         AND to_jsonb(NEW) - anulacion = to_jsonb(OLD) - anulacion THEN
        RETURN NEW;
      END IF;
    END IF;
  END IF;
  RAISE EXCEPTION 'terminaciones_suscripcion_reglas' USING ERRCODE = 'check_violation';
END;
$$;
REVOKE ALL ON FUNCTION "terminaciones_suscripcion_reglas"() FROM PUBLIC;

CREATE TRIGGER "terminaciones_suscripcion_reglas"
BEFORE INSERT OR UPDATE OR DELETE ON "terminaciones_suscripcion"
FOR EACH ROW EXECUTE FUNCTION "terminaciones_suscripcion_reglas"();

CREATE TRIGGER "terminaciones_suscripcion_sin_vaciar"
BEFORE TRUNCATE ON "terminaciones_suscripcion"
FOR EACH STATEMENT EXECUTE FUNCTION "terminaciones_suscripcion_reglas"();

-- Pruebas del correo: un operador pide un código a su propio correo y confirma que le llegó. Quedan ligadas al proveedor usado.
CREATE TABLE "pruebas_correo_cobros" (
    "id" SERIAL NOT NULL,
    "ambito_hash" TEXT NOT NULL,
    "operador_id" INTEGER NOT NULL,
    "codigo_hash" TEXT NOT NULL,
    "solicitada_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "vence_en" TIMESTAMPTZ(3) NOT NULL,
    "confirmada_en" TIMESTAMPTZ(3),

    CONSTRAINT "pruebas_correo_cobros_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "pruebas_correo_cobros_codigo_hash_key" ON "pruebas_correo_cobros"("codigo_hash");
CREATE INDEX "pruebas_correo_cobros_ambito_hash_idx" ON "pruebas_correo_cobros"("ambito_hash");
CREATE INDEX "pruebas_correo_cobros_operador_id_idx" ON "pruebas_correo_cobros"("operador_id");
ALTER TABLE "pruebas_correo_cobros" ADD CONSTRAINT "pruebas_correo_cobros_operador_id_fkey"
  FOREIGN KEY ("operador_id") REFERENCES "operadores_plataforma"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "pruebas_correo_cobros" ADD CONSTRAINT "pruebas_correo_cobros_datos_check"
  CHECK ("ambito_hash" ~ '^[0-9a-f]{64}$' AND "codigo_hash" ~ '^[0-9a-f]{64}$' AND "vence_en" > "solicitada_en"
    AND ("confirmada_en" IS NULL OR "confirmada_en" BETWEEN "solicitada_en" AND "vence_en"));

CREATE FUNCTION "pruebas_correo_cobros_reglas"() RETURNS trigger LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW."confirmada_en" IS NULL THEN
      RETURN NEW;
    END IF;
  ELSIF TG_OP = 'UPDATE' THEN
    IF OLD."confirmada_en" IS NULL AND NEW."confirmada_en" IS NOT NULL
       AND to_jsonb(NEW) - 'confirmada_en' = to_jsonb(OLD) - 'confirmada_en' THEN
      RETURN NEW;
    END IF;
  END IF;
  RAISE EXCEPTION 'pruebas_correo_cobros_reglas' USING ERRCODE = 'check_violation';
END;
$$;
REVOKE ALL ON FUNCTION "pruebas_correo_cobros_reglas"() FROM PUBLIC;

CREATE TRIGGER "pruebas_correo_cobros_reglas"
BEFORE INSERT OR UPDATE OR DELETE ON "pruebas_correo_cobros"
FOR EACH ROW EXECUTE FUNCTION "pruebas_correo_cobros_reglas"();

CREATE TRIGGER "pruebas_correo_cobros_sin_vaciar"
BEFORE TRUNCATE ON "pruebas_correo_cobros"
FOR EACH STATEMENT EXECUTE FUNCTION "pruebas_correo_cobros_reglas"();

DO $$
DECLARE
  concedido record;
BEGIN
  FOR concedido IN
    SELECT DISTINCT c.oid::regclass::text AS objeto, c.relkind AS tipo, a.grantee::regrole::text AS rol
    FROM pg_class c
    CROSS JOIN LATERAL aclexplode(c.relacl) a
    WHERE c.oid IN ('"terminaciones_suscripcion"'::regclass, '"terminaciones_suscripcion_id_seq"'::regclass,
                    '"pruebas_correo_cobros"'::regclass, '"pruebas_correo_cobros_id_seq"'::regclass)
      AND a.grantee <> 0
      AND a.grantee <> c.relowner
  LOOP
    EXECUTE format('REVOKE ALL ON %s %s FROM %s',
      CASE WHEN concedido.tipo = 'S' THEN 'SEQUENCE' ELSE 'TABLE' END, concedido.objeto, concedido.rol);
  END LOOP;
END
$$;
REVOKE ALL ON TABLE "terminaciones_suscripcion", "pruebas_correo_cobros" FROM PUBLIC;
REVOKE ALL ON SEQUENCE "terminaciones_suscripcion_id_seq", "pruebas_correo_cobros_id_seq" FROM PUBLIC;

-- Registra la prueba y devuelve el correo verificado del propio operador, único destino posible: 'solicitada', 'sin_correo' o
-- ninguna fila (sesión o permiso inválidos).
CREATE FUNCTION "solicitar_prueba_correo"("hash_identificador" text, "ambito" text, "codigo" text)
RETURNS TABLE ("resultado" text, "correo" text, "vence_en" timestamptz)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  operador integer;
BEGIN
  operador := public."operador_con_permiso"("hash_identificador", 'plataforma.empresas.suscripcion');
  IF operador IS NULL THEN
    RETURN;
  END IF;
  SELECT o."correo" INTO "correo" FROM public."operadores_plataforma" o
  WHERE o."id" = operador AND o."correo_verificado_en" IS NOT NULL;
  IF NOT FOUND THEN
    "resultado" := 'sin_correo';
  ELSE
    INSERT INTO public."pruebas_correo_cobros" AS p ("ambito_hash", "operador_id", "codigo_hash", "vence_en")
    VALUES ("ambito", operador, "codigo", now() + interval '10 minutes')
    RETURNING p."vence_en" INTO "vence_en";
    "resultado" := 'solicitada';
  END IF;
  RETURN NEXT;
END;
$$;
REVOKE ALL ON FUNCTION "solicitar_prueba_correo"(text, text, text) FROM PUBLIC;

-- Confirma una prueba propia, vigente y del mismo proveedor. Devuelve 'confirmada', 'incorrecta' o NULL.
CREATE FUNCTION "confirmar_prueba_correo"("hash_identificador" text, "ambito" text, "codigo" text) RETURNS text
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  operador integer;
BEGIN
  operador := public."operador_con_permiso"("hash_identificador", 'plataforma.empresas.suscripcion');
  IF operador IS NULL THEN
    RETURN NULL;
  END IF;
  UPDATE public."pruebas_correo_cobros" p SET "confirmada_en" = now()
  WHERE p."codigo_hash" = "codigo" AND p."ambito_hash" = "ambito" AND p."operador_id" = operador
    AND p."confirmada_en" IS NULL AND p."vence_en" > now();
  RETURN CASE WHEN FOUND THEN 'confirmada' ELSE 'incorrecta' END;
END;
$$;
REVOKE ALL ON FUNCTION "confirmar_prueba_correo"(text, text, text) FROM PUBLIC;

-- Última prueba confirmada de un proveedor, sin códigos ni correos. Ninguna fila si no hay.
CREATE FUNCTION "prueba_correo_confirmada"("ambito" text) RETURNS TABLE ("confirmada_en" timestamptz, "operador" text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT p."confirmada_en", o."nombre" FROM public."pruebas_correo_cobros" p
  JOIN public."operadores_plataforma" o ON o."id" = p."operador_id"
  WHERE p."ambito_hash" = "ambito" AND p."confirmada_en" IS NOT NULL
  ORDER BY p."confirmada_en" DESC LIMIT 1;
$$;
REVOKE ALL ON FUNCTION "prueba_correo_confirmada"(text) FROM PUBLIC;

-- Primer día que ya no cubre ningún pago vigente: el siguiente al último periodo pagado o, si nunca se pagó, el de contratación.
CREATE FUNCTION "fin_pagado_suscripcion"("suscripcion" integer) RETURNS date
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT COALESCE((SELECT max(c."periodo_hasta") + 1 FROM public."cobros_suscripcion" c
    WHERE c."suscripcion_id" = s."id" AND c."anulado_en" IS NULL), s."contratada_el")
  FROM public."suscripciones" s WHERE s."id" = fin_pagado_suscripcion."suscripcion";
$$;
REVOKE ALL ON FUNCTION "fin_pagado_suscripcion"(integer) FROM PUBLIC;

-- Uso interno: cierra la suscripción de una empresa ya bloqueada si tiene una terminación vigente y su periodo pagado acabó. La
-- cierra quien pidió la terminación. No toca el estado operativo. Devuelve si la cerró.
CREATE FUNCTION "cerrar_suscripcion_terminada"("empresa" integer) RETURNS boolean
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  UPDATE public."suscripciones" s SET "cerrada_en" = now(), "cerrada_por" = t."solicitada_por", "motivo_cierre" = t."motivo",
    "tipo_cierre" = 'terminacion', "cerrada_el" = public."fin_pagado_suscripcion"(s."id")
  FROM public."terminaciones_suscripcion" t
  WHERE s."empresa_id" = "empresa" AND s."cerrada_en" IS NULL AND t."suscripcion_id" = s."id" AND t."anulada_en" IS NULL
    AND public."fin_pagado_suscripcion"(s."id") <= (now() AT TIME ZONE 'America/Bogota')::date;
  RETURN FOUND;
END;
$$;
REVOKE ALL ON FUNCTION "cerrar_suscripcion_terminada"(integer) FROM PUBLIC;

-- Antes de suspender, cierra la suscripción si su terminación ya corresponde: terminar no suspende.
CREATE OR REPLACE FUNCTION "suspender_si_vencida"("empresa" integer) RETURNS boolean
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  vencida record;
BEGIN
  IF public."cerrar_suscripcion_terminada"("empresa") THEN
    RETURN false;
  END IF;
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

-- Igual que antes, sin avisar de un vencimiento a quien ya tiene una terminación vigente.
CREATE OR REPLACE FUNCTION "programar_avisos_suscripcion"() RETURNS integer
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT COALESCE(sum(public."avisar_suscripcion"(s."id",
    CASE WHEN x."estado" = 'al_dia' THEN 'vencimiento' WHEN h."hoy" = x."gracia_hasta" THEN 'fin_gracia' ELSE 'inicio_gracia' END,
    x."desde", NULL)), 0)::integer
  FROM public."suscripciones" s
  JOIN public."empresas" e ON e."id" = s."empresa_id" AND e."estado_operativo" = 'activa' AND NOT e."interna"
  CROSS JOIN LATERAL public."situacion_suscripcion"(s."id") x
  CROSS JOIN (SELECT (now() AT TIME ZONE 'America/Bogota')::date AS "hoy") h
  WHERE s."cerrada_en" IS NULL AND (x."estado" = 'en_gracia' OR h."hoy" = x."desde")
    AND NOT EXISTS (SELECT 1 FROM public."terminaciones_suscripcion" t
      WHERE t."suscripcion_id" = s."id" AND t."anulada_en" IS NULL);
$$;

-- Aviso que debe verse hoy en el panel de la empresa de la sesión. Se calcula, no depende de que haya salido el correo. Ninguna fila
-- si está al día, sin suscripción, en terminación o suspendida a mano. Sin montos ni datos de otras empresas.
CREATE FUNCTION "aviso_suscripcion_panel"() RETURNS TABLE ("tipo" text, "periodo_desde" date, "gracia_hasta" date)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE WHEN e."estado_operativo" = 'suspendida' THEN 'suspension' WHEN x."estado" = 'al_dia' THEN 'vencimiento'
      WHEN h."hoy" >= x."gracia_hasta" THEN 'fin_gracia' ELSE 'inicio_gracia' END,
    x."desde", x."gracia_hasta"
  FROM public."empresas" e
  JOIN public."suscripciones" s ON s."empresa_id" = e."id" AND s."cerrada_en" IS NULL
  CROSS JOIN LATERAL public."situacion_suscripcion"(s."id") x
  CROSS JOIN (SELECT (now() AT TIME ZONE 'America/Bogota')::date AS "hoy") h
  WHERE e."id" = NULLIF(current_setting('app.empresa_id', true), '')::integer AND NOT e."interna"
    AND CASE WHEN e."estado_operativo" = 'suspendida' THEN public."suspendida_por_impago"(e."id")
      ELSE h."hoy" >= x."desde" AND NOT EXISTS (SELECT 1 FROM public."terminaciones_suscripcion" t
        WHERE t."suscripcion_id" = s."id" AND t."anulada_en" IS NULL) END;
$$;
REVOKE ALL ON FUNCTION "aviso_suscripcion_panel"() FROM PUBLIC;

-- Registra la terminación de la suscripción abierta. Nadie escribe la fecha: cierra al final del periodo pagado, en el acto si ya
-- acabó o en la revisión periódica si sigue corriendo. Devuelve 'terminada' (ya cerrada), 'programada', 'en_terminacion',
-- 'sin_suscripcion', 'suscripcion_cambiada', 'invalido', 'inexistente' o ninguna fila (sesión o permiso inválidos).
DROP FUNCTION "terminar_suscripcion_empresa"(text, integer, integer, date, text);
CREATE FUNCTION "terminar_suscripcion_empresa"("hash_identificador" text, "empresa" integer, "suscripcion" integer, "motivo" text)
RETURNS TABLE ("resultado" text, "cierra_el" date)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  operador integer;
  abierta integer;
  motivo_limpio text := btrim(terminar_suscripcion_empresa."motivo");
BEGIN
  operador := public."operador_con_permiso"("hash_identificador", 'plataforma.empresas.suscripcion');
  IF operador IS NULL THEN
    RETURN;
  END IF;
  PERFORM 1 FROM public."empresas" e WHERE e."id" = "empresa" FOR UPDATE;
  IF NOT FOUND THEN
    "resultado" := 'inexistente';
  ELSIF motivo_limpio IS NULL OR char_length(motivo_limpio) NOT BETWEEN 1 AND 500 THEN
    "resultado" := 'invalido';
  ELSE
    SELECT s."id" INTO abierta FROM public."suscripciones" s WHERE s."empresa_id" = "empresa" AND s."cerrada_en" IS NULL;
    IF NOT FOUND THEN
      "resultado" := 'sin_suscripcion';
    ELSIF abierta IS DISTINCT FROM "suscripcion" THEN
      "resultado" := 'suscripcion_cambiada';
    ELSIF EXISTS (SELECT 1 FROM public."terminaciones_suscripcion" t
      WHERE t."suscripcion_id" = abierta AND t."anulada_en" IS NULL) THEN
      "resultado" := 'en_terminacion';
    ELSE
      INSERT INTO public."terminaciones_suscripcion" ("suscripcion_id", "motivo", "solicitada_por")
      VALUES (abierta, motivo_limpio, operador);
      "cierra_el" := public."fin_pagado_suscripcion"(abierta);
      "resultado" := CASE WHEN public."cerrar_suscripcion_terminada"("empresa") THEN 'terminada' ELSE 'programada' END;
    END IF;
  END IF;
  RETURN NEXT;
END;
$$;
REVOKE ALL ON FUNCTION "terminar_suscripcion_empresa"(text, integer, integer, text) FROM PUBLIC;

-- Anula una terminación que todavía no cerró la suscripción. Devuelve 'anulada', 'sin_terminacion', 'sin_suscripcion',
-- 'suscripcion_cambiada', 'invalido', 'inexistente' o NULL (sesión o permiso inválidos).
CREATE FUNCTION "anular_terminacion_suscripcion"("hash_identificador" text, "empresa" integer, "suscripcion" integer, "motivo" text)
RETURNS text
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  operador integer;
  abierta integer;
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
  PERFORM public."cerrar_suscripcion_terminada"("empresa");
  SELECT s."id" INTO abierta FROM public."suscripciones" s WHERE s."empresa_id" = "empresa" AND s."cerrada_en" IS NULL;
  IF NOT FOUND THEN
    RETURN 'sin_suscripcion';
  END IF;
  IF abierta IS DISTINCT FROM "suscripcion" THEN
    RETURN 'suscripcion_cambiada';
  END IF;
  UPDATE public."terminaciones_suscripcion" t SET "anulada_en" = now(), "anulada_por" = operador,
    "motivo_anulacion" = motivo_limpio
  WHERE t."suscripcion_id" = abierta AND t."anulada_en" IS NULL;
  RETURN CASE WHEN FOUND THEN 'anulada' ELSE 'sin_terminacion' END;
END;
$$;
REVOKE ALL ON FUNCTION "anular_terminacion_suscripcion"(text, integer, integer, text) FROM PUBLIC;

-- Paso de una suspensión automática a manual: la empresa sigue suspendida, así que la versión sube sin cambio de estado. Solo se
-- admite en una empresa suspendida.
CREATE OR REPLACE FUNCTION "empresas_proteger_estado"() RETURNS trigger LANGUAGE plpgsql
SET search_path = public, pg_temp AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW."estado_operativo" <> 'activa' OR NEW."version_estado" <> 0 THEN
      RAISE EXCEPTION 'empresas_proteger_estado' USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
  END IF;
  IF NEW."version_estado" IS DISTINCT FROM OLD."version_estado" THEN
    IF NEW."version_estado" <> OLD."version_estado" + 1
       OR (NEW."estado_operativo" = OLD."estado_operativo" AND NEW."estado_operativo" <> 'suspendida') THEN
      RAISE EXCEPTION 'empresas_proteger_estado' USING ERRCODE = 'check_violation';
    END IF;
  ELSIF NEW."estado_operativo" IS DISTINCT FROM OLD."estado_operativo" THEN
    RAISE EXCEPTION 'empresas_proteger_estado' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

ALTER TABLE "eventos_estado_empresa" DROP CONSTRAINT "eventos_estado_empresa_transicion_check";
ALTER TABLE "eventos_estado_empresa" ADD CONSTRAINT "eventos_estado_empresa_transicion_check"
  CHECK (("accion" = 'suspendida' AND "estado_anterior" = 'activa' AND "estado_nuevo" = 'suspendida')
    OR ("accion" = 'reactivada' AND "estado_anterior" = 'suspendida' AND "estado_nuevo" = 'activa')
    OR ("accion" = 'convertida_manual' AND "origen" = 'operador' AND "estado_anterior" = 'suspendida'
        AND "estado_nuevo" = 'suspendida'));

-- Desde aquí el último evento ya no es una suspensión del sistema, así que un pago no reactiva la empresa. Devuelve 'cambiado',
-- 'repetido', 'clave_en_uso', 'version', 'no_impago', 'invalido', 'inexistente' o ninguna fila (sesión o permiso inválidos).
CREATE FUNCTION "convertir_suspension_manual"("hash_identificador" text, "empresa" integer, "motivo" text,
  "version_esperada" integer, "clave" text)
RETURNS TABLE ("resultado" text, "estado" text, "version" integer)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  operador integer;
  previo record;
  motivo_limpio text := btrim(convertir_suspension_manual."motivo");
BEGIN
  operador := public."operador_con_permiso"("hash_identificador", 'plataforma.empresas.suspender');
  IF operador IS NULL THEN
    RETURN;
  END IF;
  SELECT e."estado_operativo", e."version_estado" INTO "estado", "version"
  FROM public."empresas" e WHERE e."id" = "empresa" FOR UPDATE;
  IF NOT FOUND THEN
    "resultado" := 'inexistente';
    RETURN NEXT;
    RETURN;
  END IF;
  IF motivo_limpio IS NULL OR char_length(motivo_limpio) NOT BETWEEN 1 AND 500 OR "version_esperada" IS NULL
     OR "clave" IS NULL OR "clave" !~ '^[A-Za-z0-9_-]{16,100}$' THEN
    "resultado" := 'invalido';
    RETURN NEXT;
    RETURN;
  END IF;
  SELECT v."empresa_id", v."accion", v."motivo", v."version" INTO previo
  FROM public."eventos_estado_empresa" v WHERE v."clave_idempotencia" = "clave";
  IF FOUND THEN
    IF previo."empresa_id" = "empresa" AND previo."accion" = 'convertida_manual' AND previo."motivo" = motivo_limpio THEN
      "resultado" := 'repetido';
      "estado" := 'suspendida';
      "version" := previo."version";
    ELSE
      "resultado" := 'clave_en_uso';
    END IF;
  ELSIF "version" <> "version_esperada" THEN
    "resultado" := 'version';
  ELSIF "estado" <> 'suspendida' OR NOT public."suspendida_por_impago"("empresa") THEN
    "resultado" := 'no_impago';
  ELSE
    "version" := "version" + 1;
    UPDATE public."empresas" e SET "version_estado" = convertir_suspension_manual."version", "actualizado_en" = now()
    WHERE e."id" = "empresa";
    INSERT INTO public."eventos_estado_empresa"
      ("empresa_id", "operador_id", "accion", "motivo", "estado_anterior", "estado_nuevo", "version", "clave_idempotencia")
    VALUES ("empresa", operador, 'convertida_manual', motivo_limpio, 'suspendida', 'suspendida',
      convertir_suspension_manual."version", "clave");
    "resultado" := 'cambiado';
  END IF;
  RETURN NEXT;
END;
$$;
REVOKE ALL ON FUNCTION "convertir_suspension_manual"(text, integer, text, integer, text) FROM PUBLIC;
