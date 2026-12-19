-- 20270211120000_cobros_y_suspension_impago (D254 a D262, docs/arquitectura-multiempresa.md, sección 10.4).
--
-- Se detiene sin cambiar nada si hay suscripciones (perderían su precio pactado, su historial y sus cobros) o eventos de estado
-- escritos por el sistema. Pierde el tamaño guardado de las fotos. Se ejecuta en una sola transacción, con el rol de migraciones
-- y después de volver a la versión anterior de la api; después se borra la fila de la migración en "_prisma_migrations" y se
-- ejecuta db:roles.

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "suscripciones") OR EXISTS (SELECT 1 FROM "eventos_estado_empresa" WHERE "origen" <> 'operador') THEN
    RAISE EXCEPTION 'reversion_cobros_y_suspension_impago' USING ERRCODE = 'check_violation';
  END IF;
END
$$;

DROP TRIGGER "usuarios_limite_plan_alta" ON "usuarios";
DROP TRIGGER "usuarios_limite_plan_cambio" ON "usuarios";
DROP TRIGGER "productos_limite_plan_alta" ON "productos";
DROP TRIGGER "productos_limite_plan_cambio" ON "productos";
DROP TRIGGER "producto_fotos_limite_plan" ON "producto_fotos";
DROP TRIGGER "devolucion_fotos_limite_plan" ON "devolucion_fotos";
DROP FUNCTION "exigir_limite_plan"();
DROP FUNCTION "limite_usuarios_alcanzado"();
DROP FUNCTION "uso_plan_empresa"(integer, text);
DROP FUNCTION "limite_plan_empresa"(integer, text);
ALTER TABLE "producto_fotos" DROP COLUMN "bytes";
ALTER TABLE "devolucion_fotos" DROP COLUMN "bytes";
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
DROP FUNCTION "anular_cobro_suscripcion"(text, integer, integer, text);
DROP FUNCTION "registrar_cobro_suscripcion"(text, integer, integer, date, numeric, date, text, text);
DROP FUNCTION "reemplazar_suscripcion_empresa"(text, integer, integer, integer, date, numeric, text);
DROP FUNCTION "registrar_suscripcion_empresa"(text, integer, integer, date, numeric);
DROP FUNCTION "impedimento_contratacion"(integer, date, numeric);
DROP FUNCTION "suspender_empresas_por_impago"();
DROP FUNCTION "cambiar_estado_por_sistema"(integer, text, text, integer, integer);
DROP FUNCTION "suspendida_por_impago"(integer);
DROP FUNCTION "situacion_suscripcion"(integer);
ALTER TABLE "eventos_estado_empresa" DROP CONSTRAINT "eventos_estado_empresa_origen_check";
ALTER TABLE "eventos_estado_empresa" DROP COLUMN "cobro_id";
ALTER TABLE "eventos_estado_empresa" DROP COLUMN "suscripcion_id";
ALTER TABLE "eventos_estado_empresa" DROP COLUMN "causa";
ALTER TABLE "eventos_estado_empresa" DROP COLUMN "origen";
ALTER TABLE "eventos_estado_empresa" ALTER COLUMN "operador_id" SET NOT NULL;
DROP TABLE "cobros_suscripcion";
DROP FUNCTION "cobros_suscripcion_reglas"();
DROP FUNCTION "inicio_periodo_suscripcion"(date, integer);
CREATE OR REPLACE FUNCTION "suscripciones_reglas"() RETURNS trigger LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF TG_OP <> 'INSERT'
     OR EXISTS (SELECT 1 FROM public."empresas" e WHERE e."id" = NEW."empresa_id" AND e."interna") THEN
    RAISE EXCEPTION 'suscripciones_reglas' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;
DROP INDEX "suscripciones_abierta_key";
DROP INDEX "suscripciones_empresa_id_idx";
ALTER TABLE "suscripciones" DROP CONSTRAINT "suscripciones_cierre_check";
ALTER TABLE "suscripciones" DROP COLUMN "motivo_cierre";
ALTER TABLE "suscripciones" DROP COLUMN "cerrada_por";
ALTER TABLE "suscripciones" DROP COLUMN "cerrada_en";
ALTER TABLE "suscripciones" DROP COLUMN "precio_pactado_cop";
ALTER TABLE "suscripciones" DROP COLUMN "contratada_el";
CREATE UNIQUE INDEX "suscripciones_empresa_id_key" ON "suscripciones"("empresa_id");
CREATE FUNCTION "registrar_suscripcion_empresa"("hash_identificador" text, "empresa" integer, "plan" integer)
RETURNS text
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  operador integer;
  es_interna boolean;
  plan_actual integer;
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
  PERFORM 1 FROM public."planes" p WHERE p."id" = "plan";
  IF NOT FOUND THEN
    RETURN 'plan_inexistente';
  END IF;
  SELECT s."plan_id" INTO plan_actual FROM public."suscripciones" s WHERE s."empresa_id" = "empresa";
  IF FOUND THEN
    RETURN CASE WHEN plan_actual = "plan" THEN 'sin_cambios' ELSE 'con_otro_plan' END;
  END IF;
  INSERT INTO public."suscripciones" ("empresa_id", "plan_id", "registrada_por") VALUES ("empresa", "plan", operador);
  RETURN 'registrada';
END;
$$;
REVOKE ALL ON FUNCTION "registrar_suscripcion_empresa"(text, integer, integer) FROM PUBLIC;
