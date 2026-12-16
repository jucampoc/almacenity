-- D199 a D202: contador de rechazos suprimidos, plazo del proveedor de correo compartido por ámbito, resultado incierto de
-- un envío y vista general de los avisos en revisión.
--
-- Es aditiva: las filas anteriores no cambian y ninguna función existente cambia de firma. Los permisos de los operadores
-- no cambian (D195). Los valores nuevos de los tipos solo se usan dentro de funciones, después de confirmar la migración.

ALTER TYPE "fallo_aviso_vinculo" ADD VALUE 'plazo_proveedor';
ALTER TYPE "fallo_aviso_vinculo" ADD VALUE 'resultado_incierto';
ALTER TYPE "motivo_rechazo_reenvio" ADD VALUE 'resultado_incierto';

-- Rechazos que los topes no dejaron registrar. Una fila por motivo, tope y día (UTC), así que el contador no crece con el
-- número de intentos. No guarda operador, aviso, texto, correos, códigos, factores ni sesiones.
CREATE TYPE "tope_rechazo_reenvio" AS ENUM ('repetido', 'maximo');

CREATE TABLE "rechazos_reenvio_suprimidos" (
    "motivo" "motivo_rechazo_reenvio" NOT NULL,
    "tope" "tope_rechazo_reenvio" NOT NULL,
    "ventana_desde" TIMESTAMPTZ(3) NOT NULL,
    "ventana_hasta" TIMESTAMPTZ(3) NOT NULL,
    "total" BIGINT NOT NULL,

    CONSTRAINT "rechazos_reenvio_suprimidos_pkey" PRIMARY KEY ("motivo", "tope", "ventana_desde")
);
ALTER TABLE "rechazos_reenvio_suprimidos" ADD CONSTRAINT "rechazos_reenvio_suprimidos_datos_check" CHECK (
  "total" > 0 AND "ventana_hasta" = "ventana_desde" + interval '24 hours'
  AND date_trunc('day', "ventana_desde" AT TIME ZONE 'UTC') = "ventana_desde" AT TIME ZONE 'UTC');

CREATE FUNCTION "rechazos_reenvio_suprimidos_reglas"() RETURNS trigger LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW."total" = OLD."total" + 1
     AND (NEW."motivo", NEW."tope", NEW."ventana_desde", NEW."ventana_hasta")
       = (OLD."motivo", OLD."tope", OLD."ventana_desde", OLD."ventana_hasta") THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'rechazos_reenvio_suprimidos_reglas' USING ERRCODE = 'check_violation';
END;
$$;
CREATE TRIGGER "rechazos_reenvio_suprimidos_reglas"
BEFORE UPDATE OR DELETE ON "rechazos_reenvio_suprimidos"
FOR EACH ROW EXECUTE FUNCTION "rechazos_reenvio_suprimidos_reglas"();

-- Igual que antes, con los mismos topes, y lo que suprime cada uno suma en el contador. La suma es atómica entre operadores.
CREATE OR REPLACE FUNCTION "registrar_rechazo_reenvio"("operador" integer, "aviso" integer, "codigo" public."motivo_rechazo_reenvio")
RETURNS void
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  ahora timestamptz := pg_catalog.clock_timestamp();
  desde timestamptz := pg_catalog.date_trunc('day', ahora AT TIME ZONE 'UTC') AT TIME ZONE 'UTC';
  alcanzado public."tope_rechazo_reenvio";
BEGIN
  IF "aviso" IS NULL THEN
    RETURN;
  END IF;
  IF EXISTS (
    SELECT 1 FROM public."rechazos_reenvio_aviso" r
    WHERE r."operador_id" = "operador" AND r."motivo" = "codigo" AND r."aviso_id" = "aviso"
      AND r."rechazado_en" > ahora - interval '15 minutes'
  ) THEN
    alcanzado := 'repetido';
  ELSIF (
    SELECT pg_catalog.count(*) FROM public."rechazos_reenvio_aviso" r
    WHERE r."operador_id" = "operador" AND r."motivo" = "codigo" AND r."rechazado_en" > ahora - interval '24 hours'
  ) >= 20 THEN
    alcanzado := 'maximo';
  END IF;
  IF alcanzado IS NULL THEN
    INSERT INTO public."rechazos_reenvio_aviso" ("operador_id", "aviso_id", "motivo", "rechazado_en")
    VALUES ("operador", "aviso", "codigo", ahora);
    RETURN;
  END IF;
  INSERT INTO public."rechazos_reenvio_suprimidos" AS s ("motivo", "tope", "ventana_desde", "ventana_hasta", "total")
  VALUES ("codigo", alcanzado, desde, desde + interval '24 hours', 1)
  ON CONFLICT ("motivo", "tope", "ventana_desde") DO UPDATE SET "total" = s."total" + 1;
END;
$$;

-- Plazo del proveedor por ámbito: la cuenta, la credencial o la instancia que limita el proveedor, según declare el
-- adaptador. Solo se guarda su huella SHA-256, nunca una credencial. El plazo nunca se acorta.
CREATE TYPE "tipo_ambito_correo" AS ENUM ('cuenta', 'credencial', 'instancia');

CREATE TABLE "plazos_proveedor_correo" (
    "ambito_hash" TEXT NOT NULL,
    "tipo" "tipo_ambito_correo" NOT NULL,
    "no_enviar_antes_de" TIMESTAMPTZ(3) NOT NULL,
    "actualizado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "plazos_proveedor_correo_pkey" PRIMARY KEY ("ambito_hash")
);
ALTER TABLE "plazos_proveedor_correo" ADD CONSTRAINT "plazos_proveedor_correo_ambito_check"
  CHECK ("ambito_hash" ~ '^[0-9a-f]{64}$');

CREATE FUNCTION "plazos_proveedor_correo_reglas"() RETURNS trigger LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW."ambito_hash" = OLD."ambito_hash" AND NEW."tipo" = OLD."tipo"
     AND NEW."no_enviar_antes_de" >= OLD."no_enviar_antes_de" THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'plazos_proveedor_correo_reglas' USING ERRCODE = 'check_violation';
END;
$$;
CREATE TRIGGER "plazos_proveedor_correo_reglas"
BEFORE UPDATE OR DELETE ON "plazos_proveedor_correo"
FOR EACH ROW EXECUTE FUNCTION "plazos_proveedor_correo_reglas"();

-- Los privilegios por omisión dan acceso a la api en cada tabla nueva: se retiran, porque una es auditoría de operadores y la otra solo se
-- escribe y se lee con sus funciones.
DO $$
DECLARE
  concedido record;
BEGIN
  FOR concedido IN
    SELECT DISTINCT c.relkind AS tipo, c.oid::regclass::text AS objeto, a.grantee::regrole::text AS rol
    FROM pg_class c
    CROSS JOIN LATERAL aclexplode(c.relacl) a
    WHERE c.oid IN ('"rechazos_reenvio_suprimidos"'::regclass, '"plazos_proveedor_correo"'::regclass)
      AND a.grantee <> 0
      AND a.grantee <> c.relowner
  LOOP
    EXECUTE format('REVOKE ALL ON %s %s FROM %s',
      CASE WHEN concedido.tipo = 'S' THEN 'SEQUENCE' ELSE 'TABLE' END, concedido.objeto, concedido.rol);
  END LOOP;
END
$$;

CREATE FUNCTION "registrar_plazo_correo"("tipo_ambito" text, "ambito" text, "espera_ms" double precision) RETURNS void
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  INSERT INTO public."plazos_proveedor_correo" AS p ("ambito_hash", "tipo", "no_enviar_antes_de")
  VALUES ("ambito", "tipo_ambito"::public."tipo_ambito_correo",
    pg_catalog.clock_timestamp() + interval '1 millisecond' * "espera_ms")
  ON CONFLICT ("ambito_hash") DO UPDATE
  SET "no_enviar_antes_de" = GREATEST(p."no_enviar_antes_de", EXCLUDED."no_enviar_antes_de"),
    "actualizado_en" = pg_catalog.now();
$$;

-- Plazo vigente del ámbito, o nulo. Bloquea la fila en modo compartido: si otra respuesta la está ampliando, espera y ve
-- el plazo nuevo.
CREATE FUNCTION "plazo_correo_vigente"("ambito" text) RETURNS timestamptz
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  plazo timestamptz;
BEGIN
  SELECT p."no_enviar_antes_de" INTO plazo FROM public."plazos_proveedor_correo" p
  WHERE p."ambito_hash" = "ambito" FOR SHARE;
  RETURN CASE WHEN plazo > pg_catalog.clock_timestamp() THEN plazo END;
END;
$$;

-- Cada llamada al proveedor se registra antes de hacerla. Sin una respuesta guardada, el intento queda incierto y no se
-- repite solo. Las consultas solo existen si el proveedor permite preguntar por el resultado.
CREATE TYPE "estado_intento_aviso" AS ENUM ('en_curso', 'aceptado', 'rechazado', 'incierto');

CREATE TABLE "intentos_aviso_vinculo" (
    "id" SERIAL NOT NULL,
    "empresa_id" INTEGER NOT NULL,
    "aviso_id" INTEGER NOT NULL,
    "generacion" INTEGER NOT NULL,
    "intento" INTEGER NOT NULL,
    "ambito_hash" TEXT NOT NULL,
    "estado" "estado_intento_aviso" NOT NULL DEFAULT 'en_curso',
    "iniciado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resuelto_en" TIMESTAMPTZ(3),
    "consultas" INTEGER NOT NULL DEFAULT 0,
    "proxima_consulta_en" TIMESTAMPTZ(3),

    CONSTRAINT "intentos_aviso_vinculo_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "intentos_aviso_vinculo_aviso_id_generacion_intento_key"
  ON "intentos_aviso_vinculo"("aviso_id", "generacion", "intento");
CREATE INDEX "intentos_aviso_vinculo_empresa_id_aviso_id_idx" ON "intentos_aviso_vinculo"("empresa_id", "aviso_id");
ALTER TABLE "intentos_aviso_vinculo" ADD CONSTRAINT "intentos_aviso_vinculo_empresa_id_fkey"
  FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "intentos_aviso_vinculo" ADD CONSTRAINT "intentos_aviso_vinculo_aviso_id_fkey"
  FOREIGN KEY ("empresa_id", "aviso_id") REFERENCES "avisos_correccion_vinculo"("empresa_id", "id")
  ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "intentos_aviso_vinculo" ADD CONSTRAINT "intentos_aviso_vinculo_datos_check" CHECK (
  "generacion" > 0 AND "intento" > 0 AND "consultas" >= 0 AND "ambito_hash" ~ '^[0-9a-f]{64}$'
  AND ("estado" IN ('aceptado', 'rechazado')) = ("resuelto_en" IS NOT NULL)
  AND ("proxima_consulta_en" IS NULL OR "estado" = 'incierto'));

ALTER TABLE "intentos_aviso_vinculo" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "intentos_aviso_vinculo" FORCE ROW LEVEL SECURITY;
CREATE POLICY "intentos_aviso_vinculo_empresa" ON "intentos_aviso_vinculo"
  USING ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int)
  WITH CHECK ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int);

ALTER TABLE "avisos_correccion_vinculo" ADD COLUMN "resultado_incierto" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "avisos_correccion_vinculo" DROP CONSTRAINT "avisos_correccion_vinculo_revision_check";
ALTER TABLE "avisos_correccion_vinculo" ADD CONSTRAINT "avisos_correccion_vinculo_revision_check" CHECK (
  CASE WHEN "resultado_incierto" THEN "revision_desde" IS NOT NULL AND "estado" = 'pendiente'
    ELSE "revision_desde" IS NULL OR ("no_reintentar_antes_de" IS NOT NULL AND "estado" <> 'no_entregado') END);
ALTER TABLE "reenvios_aviso_vinculo" ADD COLUMN "acepto_duplicado" BOOLEAN NOT NULL DEFAULT false;

-- Un intento solo empieza para el aviso recién tomado y fuera del plazo de su ámbito. Un resultado definitivo no cambia;
-- uno incierto se puede resolver después, con una respuesta tardía o una consulta.
CREATE FUNCTION "intentos_aviso_vinculo_reglas"() RETURNS trigger LANGUAGE plpgsql
SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  valido boolean := false;
BEGIN
  IF TG_OP = 'INSERT' THEN
    valido := NEW."estado" = 'en_curso' AND public."plazo_correo_vigente"(NEW."ambito_hash") IS NULL AND EXISTS (
      SELECT 1 FROM public."avisos_correccion_vinculo" a
      WHERE a."id" = NEW."aviso_id" AND a."estado" = 'pendiente'
        AND a."generacion" = NEW."generacion" AND a."intentos" = NEW."intento" AND a."revision_desde" IS NULL);
  ELSIF TG_OP = 'UPDATE' THEN
    valido := (NEW."id", NEW."empresa_id", NEW."aviso_id", NEW."generacion", NEW."intento", NEW."ambito_hash",
               NEW."iniciado_en")
      = (OLD."id", OLD."empresa_id", OLD."aviso_id", OLD."generacion", OLD."intento", OLD."ambito_hash",
         OLD."iniciado_en")
      AND OLD."estado" IN ('en_curso', 'incierto') AND NEW."estado" <> 'en_curso'
      AND NEW."consultas" BETWEEN OLD."consultas" AND OLD."consultas" + 1;
  END IF;
  IF valido IS NOT TRUE THEN
    RAISE EXCEPTION 'intentos_aviso_vinculo_reglas' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER "intentos_aviso_vinculo_reglas"
BEFORE INSERT OR UPDATE OR DELETE ON "intentos_aviso_vinculo"
FOR EACH ROW EXECUTE FUNCTION "intentos_aviso_vinculo_reglas"();

-- Igual que antes, y además: no empieza otro intento ni se cierra el aviso mientras el último no tenga resultado; un aviso
-- incierto solo sale de ese estado con el resultado de ese intento o con un reenvío que aceptó el posible duplicado.
CREATE OR REPLACE FUNCTION "avisos_correccion_vinculo_reglas"() RETURNS trigger LANGUAGE plpgsql
SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  valido boolean := false;
  disponible boolean;
  ultimo text;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    disponible := COALESCE(OLD."no_reintentar_antes_de" <= pg_catalog.clock_timestamp(), true);
    SELECT i."estado"::text INTO ultimo FROM public."intentos_aviso_vinculo" i
    WHERE i."aviso_id" = OLD."id" AND i."generacion" = OLD."generacion" AND i."intento" = OLD."intentos";
    ultimo := COALESCE(ultimo, 'ninguno');
    valido := (NEW."id", NEW."empresa_id", NEW."correccion_id", NEW."reclamo_id", NEW."usuario_id", NEW."tipo",
               NEW."identificador", NEW."creado_en")
      IS NOT DISTINCT FROM
        (OLD."id", OLD."empresa_id", OLD."correccion_id", OLD."reclamo_id", OLD."usuario_id", OLD."tipo",
         OLD."identificador", OLD."creado_en")
      AND COALESCE(NEW."no_reintentar_antes_de" >= OLD."no_reintentar_antes_de", OLD."no_reintentar_antes_de" IS NULL);
    IF valido AND NEW."generacion" = OLD."generacion" AND OLD."estado" = 'pendiente' THEN
      valido := CASE
        WHEN NEW."intentos" = OLD."intentos" + 1 THEN
          OLD."revision_desde" IS NULL AND NEW."revision_desde" IS NULL AND disponible
          AND ultimo NOT IN ('en_curso', 'incierto')
        WHEN NEW."intentos" <> OLD."intentos" THEN false
        WHEN NEW."estado" = 'no_entregado' AND ultimo IN ('en_curso', 'incierto') THEN false
        WHEN OLD."resultado_incierto" AND NEW."resultado_incierto" THEN NEW."revision_desde" = OLD."revision_desde"
        WHEN OLD."resultado_incierto" THEN
          ultimo = CASE WHEN NEW."estado" = 'enviado' THEN 'aceptado' ELSE 'rechazado' END
        WHEN NEW."resultado_incierto" THEN
          ultimo = 'incierto' AND NEW."revision_desde" = COALESCE(OLD."revision_desde", NEW."revision_desde")
        WHEN OLD."revision_desde" IS NOT NULL THEN
          NEW."estado" <> 'no_entregado' AND NEW."revision_desde" = OLD."revision_desde"
        ELSE true END;
    ELSIF valido AND NEW."generacion" = OLD."generacion" THEN
      valido := OLD."estado" = 'no_entregado'
        AND NEW."no_reintentar_antes_de" IS DISTINCT FROM OLD."no_reintentar_antes_de"
        AND (NEW."estado", NEW."intentos", NEW."ultimo_fallo", NEW."resuelto_en", NEW."revision_desde",
             NEW."resultado_incierto")
          IS NOT DISTINCT FROM
            (OLD."estado", OLD."intentos", OLD."ultimo_fallo", OLD."resuelto_en", OLD."revision_desde",
             OLD."resultado_incierto");
    ELSIF valido THEN
      valido := (OLD."estado" = 'no_entregado' OR (OLD."estado" = 'pendiente' AND OLD."revision_desde" IS NOT NULL))
        AND disponible AND NEW."estado" = 'pendiente' AND NEW."intentos" = 0 AND NEW."ultimo_fallo" IS NULL
        AND NEW."revision_desde" IS NULL AND NOT NEW."resultado_incierto"
        AND NEW."generacion" = OLD."generacion" + 1
        AND EXISTS (
          SELECT 1 FROM public."reenvios_aviso_vinculo" r
          WHERE r."empresa_id" = NEW."empresa_id" AND r."aviso_id" = NEW."id" AND r."generacion" = NEW."generacion"
            AND (r."acepto_duplicado" OR NOT OLD."resultado_incierto"));
    END IF;
  END IF;
  IF valido IS NOT TRUE THEN
    RAISE EXCEPTION 'avisos_correccion_vinculo_reglas' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

-- Igual que antes, y además las empresas con un resultado incierto que toca consultar al proveedor.
CREATE OR REPLACE FUNCTION "empresas_con_avisos_pendientes"() RETURNS SETOF integer
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT a."empresa_id" FROM public."avisos_correccion_vinculo" a
  WHERE a."estado" = 'pendiente' AND a."proximo_intento_en" <= pg_catalog.now() AND a."revision_desde" IS NULL
    AND COALESCE(a."no_reintentar_antes_de" <= pg_catalog.now(), true)
  UNION
  SELECT a."empresa_id" FROM public."avisos_correccion_vinculo" a
  JOIN public."intentos_aviso_vinculo" i
    ON i."aviso_id" = a."id" AND i."generacion" = a."generacion" AND i."intento" = a."intentos"
  WHERE a."estado" = 'pendiente' AND a."resultado_incierto" AND i."estado" = 'incierto'
    AND i."proxima_consulta_en" <= pg_catalog.now()
  ORDER BY 1;
$$;

-- Igual que antes, y cada reenvío dice si quien lo pidió aceptó un posible duplicado.
CREATE OR REPLACE FUNCTION "avisos_vinculo_operador"("hash_identificador" text, "correccion" integer, "reclamo" integer)
RETURNS TABLE ("id" integer, "tipo" text, "generacion" integer, "estado" text, "intentos" integer, "fallo" text,
  "proximo_intento_en" timestamptz, "resuelto_en" timestamptz, "reenvios" jsonb)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF public."operador_con_permiso"("hash_identificador", 'plataforma.reclamos.ver') IS NULL THEN
    RAISE EXCEPTION 'operador_sin_permiso' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN QUERY
  SELECT a."id", a."tipo"::text, a."generacion", a."estado"::text, a."intentos", a."ultimo_fallo"::text,
    CASE WHEN a."estado" = 'pendiente' THEN a."proximo_intento_en"::timestamptz END, a."resuelto_en"::timestamptz,
    COALESCE((
      SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'generacion', r."generacion", 'motivo', r."motivo", 'solicitadoPor', o."nombre", 'solicitadoEn', r."solicitado_en",
        'aceptoDuplicado', r."acepto_duplicado",
        'anterior', pg_catalog.jsonb_build_object('intentos', r."intentos_anteriores", 'fallo', r."fallo_anterior",
          'resueltoEn', r."resuelto_anterior_en")) ORDER BY r."generacion")
      FROM public."reenvios_aviso_vinculo" r
      JOIN public."operadores_plataforma" o ON o."id" = r."solicitado_por"
      WHERE r."aviso_id" = a."id"), '[]'::jsonb)
  FROM public."avisos_correccion_vinculo" a
  WHERE a."correccion_id" = "correccion" OR a."reclamo_id" = "reclamo"
  ORDER BY a."id";
END;
$$;

-- Reemplaza a reenviar_aviso_operador: el plazo también es el del ámbito actual, y un resultado incierto exige aceptar de
-- forma explícita que el correo puede llegar dos veces. La aceptación queda en el registro del reenvío.
CREATE FUNCTION "reenviar_aviso_revisado_operador"(
  "hash_identificador" text, "aviso" integer, "generacion_vista" integer, "motivo_pedido" text, "ambito" text,
  "acepta_duplicado" boolean
) RETURNS TABLE ("resultado" text, "generacion" integer)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  operador integer;
  previo record;
  texto text := pg_catalog.btrim("motivo_pedido");
BEGIN
  operador := public."operador_con_permiso"("hash_identificador", 'plataforma.avisos_vinculo.reenviar');
  IF operador IS NULL THEN
    PERFORM public."rechazar_reenvio_sin_permiso_operador"("hash_identificador", "aviso");
    RETURN;
  END IF;
  IF NOT public."sesion_operador_reautenticada"("hash_identificador") THEN
    PERFORM public."registrar_rechazo_reenvio"(operador, "aviso", 'sin_reautenticacion');
    "resultado" := 'reautenticacion';
    RETURN NEXT;
    RETURN;
  END IF;
  IF texto IS NULL OR pg_catalog.char_length(texto) NOT BETWEEN 10 AND 500 THEN
    "resultado" := 'invalida';
    RETURN NEXT;
    RETURN;
  END IF;
  SELECT a.* INTO previo FROM public."avisos_correccion_vinculo" a WHERE a."id" = "aviso" FOR UPDATE;
  IF NOT FOUND THEN
    PERFORM public."registrar_rechazo_reenvio"(operador, "aviso", 'aviso_inexistente');
    "resultado" := 'inexistente';
    RETURN NEXT;
    RETURN;
  END IF;
  IF NOT (previo."estado" = 'no_entregado' OR (previo."estado" = 'pendiente' AND previo."revision_desde" IS NOT NULL))
     OR previo."generacion" IS DISTINCT FROM "generacion_vista" THEN
    PERFORM public."registrar_rechazo_reenvio"(operador, "aviso", 'estado_no_admitido');
    "resultado" := 'estado';
    RETURN NEXT;
    RETURN;
  END IF;
  IF NOT public."destinatario_aviso_verificado"(previo."empresa_id", previo."usuario_id") THEN
    PERFORM public."registrar_rechazo_reenvio"(operador, "aviso", 'sin_correo_verificado');
    "resultado" := 'sin_correo';
    RETURN NEXT;
    RETURN;
  END IF;
  IF previo."no_reintentar_antes_de" > pg_catalog.clock_timestamp() OR public."plazo_correo_vigente"("ambito") IS NOT NULL THEN
    PERFORM public."registrar_rechazo_reenvio"(operador, "aviso", 'plazo_proveedor');
    "resultado" := 'plazo';
    RETURN NEXT;
    RETURN;
  END IF;
  IF public."reenvio_aviso_disponible_en"(previo."id") > pg_catalog.clock_timestamp() THEN
    PERFORM public."registrar_rechazo_reenvio"(operador, "aviso", 'limite_reenvios');
    "resultado" := 'limite';
    RETURN NEXT;
    RETURN;
  END IF;
  IF previo."resultado_incierto" AND "acepta_duplicado" IS NOT TRUE THEN
    PERFORM public."registrar_rechazo_reenvio"(operador, "aviso", 'resultado_incierto');
    "resultado" := 'incierto';
    RETURN NEXT;
    RETURN;
  END IF;
  "generacion" := previo."generacion" + 1;
  INSERT INTO public."reenvios_aviso_vinculo"
    ("empresa_id", "aviso_id", "generacion", "motivo", "solicitado_por", "solicitado_en", "intentos_anteriores",
     "fallo_anterior", "resuelto_anterior_en", "acepto_duplicado")
  VALUES (previo."empresa_id", previo."id", previo."generacion" + 1, texto, operador, pg_catalog.clock_timestamp(),
    previo."intentos", previo."ultimo_fallo", COALESCE(previo."resuelto_en", previo."revision_desde"),
    previo."resultado_incierto");
  UPDATE public."avisos_correccion_vinculo" a
  SET "generacion" = previo."generacion" + 1, "estado" = 'pendiente', "intentos" = 0, "ultimo_fallo" = NULL,
    "resuelto_en" = NULL, "revision_desde" = NULL, "resultado_incierto" = false, "proximo_intento_en" = pg_catalog.now(),
    "actualizado_en" = pg_catalog.now()
  WHERE a."id" = previo."id";
  UPDATE public."sesiones_operador" SET "reautenticada_en" = NULL WHERE "identificador_hash" = "hash_identificador";
  "resultado" := 'registrada';
  RETURN NEXT;
END;
$$;

-- La versión previa de la api sigue llamando a esta función: nunca acepta un duplicado.
CREATE OR REPLACE FUNCTION "reenviar_aviso_operador"(
  "hash_identificador" text, "aviso" integer, "generacion_vista" integer, "motivo_pedido" text
) RETURNS TABLE ("resultado" text, "generacion" integer)
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT r."resultado", r."generacion"
  FROM public."reenviar_aviso_revisado_operador"("hash_identificador", "aviso", "generacion_vista", "motivo_pedido",
    NULL, false) r;
$$;

-- Plazo vigente (el mayor entre el del aviso y el de su ámbito), motivo de la revisión y último intento de un aviso.
CREATE FUNCTION "revision_de_aviso"("aviso" integer, "ambito" text)
RETURNS TABLE ("plazo_proveedor_en" timestamptz, "motivo_revision" text, "ultimo_intento" jsonb)
LANGUAGE sql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE WHEN a."estado" <> 'enviado' AND p."plazo" > pg_catalog.clock_timestamp() THEN p."plazo" END,
    CASE WHEN a."estado" <> 'pendiente' OR a."revision_desde" IS NULL THEN NULL
      WHEN a."resultado_incierto" THEN 'resultado_incierto' ELSE 'plazo_proveedor' END,
    (SELECT pg_catalog.jsonb_build_object('generacion', i."generacion", 'estado', i."estado", 'iniciadoEn', i."iniciado_en",
       'resueltoEn', i."resuelto_en")
     FROM public."intentos_aviso_vinculo" i WHERE i."aviso_id" = a."id"
     ORDER BY i."generacion" DESC, i."intento" DESC LIMIT 1)
  FROM public."avisos_correccion_vinculo" a
  CROSS JOIN LATERAL (
    SELECT GREATEST(a."no_reintentar_antes_de", (
      SELECT c."no_enviar_antes_de" FROM public."plazos_proveedor_correo" c WHERE c."ambito_hash" = "ambito")) AS "plazo") p
  WHERE a."id" = "aviso";
$$;

-- Reemplaza a plazos_aviso_operador, que se conserva para la versión previa de la api.
CREATE FUNCTION "revision_avisos_operador"("hash_identificador" text, "correccion" integer, "reclamo" integer, "ambito" text)
RETURNS TABLE ("id" integer, "plazo_proveedor_en" timestamptz, "motivo_revision" text, "ultimo_intento" jsonb)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF public."operador_con_permiso"("hash_identificador", 'plataforma.reclamos.ver') IS NULL THEN
    RAISE EXCEPTION 'operador_sin_permiso' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN QUERY
  SELECT a."id", r."plazo_proveedor_en", r."motivo_revision", r."ultimo_intento"
  FROM public."avisos_correccion_vinculo" a
  CROSS JOIN LATERAL public."revision_de_aviso"(a."id", "ambito") r
  WHERE a."correccion_id" = "correccion" OR a."reclamo_id" = "reclamo";
END;
$$;

-- Todos los avisos en revisión, de cualquier empresa, del más antiguo al más reciente. No devuelve la cuenta, el perfil, el
-- correo ni el identificador del aviso.
CREATE FUNCTION "avisos_en_revision_operador"(
  "hash_identificador" text, "motivo_pedido" text, "ambito" text, "desplazamiento" integer, "limite" integer
) RETURNS TABLE ("id" integer, "empresa" text, "tipo" text, "correccion_id" integer, "reclamo_id" integer,
  "generacion" integer, "intentos" integer, "revision_desde" timestamptz, "motivo_revision" text,
  "plazo_proveedor_en" timestamptz, "ultimo_intento" jsonb, "destinatario_verificado" boolean,
  "reenvio_disponible_en" timestamptz, "total" integer)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF public."operador_con_permiso"("hash_identificador", 'plataforma.reclamos.ver') IS NULL THEN
    RAISE EXCEPTION 'operador_sin_permiso' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN QUERY
  WITH elegidos AS (
    SELECT a.*, pg_catalog.count(*) OVER ()::integer AS "cantidad"
    FROM public."avisos_correccion_vinculo" a
    WHERE a."estado" = 'pendiente' AND a."revision_desde" IS NOT NULL
      AND ("motivo_pedido" IS NULL OR a."resultado_incierto" = ("motivo_pedido" = 'resultado_incierto'))
    ORDER BY a."revision_desde", a."id"
    OFFSET GREATEST("desplazamiento", 0) LIMIT LEAST(GREATEST("limite", 1), 100)
  )
  SELECT e."id", m."nombre"::text, e."tipo"::text, e."correccion_id", e."reclamo_id", e."generacion", e."intentos",
    e."revision_desde"::timestamptz, r."motivo_revision", r."plazo_proveedor_en", r."ultimo_intento",
    public."destinatario_aviso_verificado"(e."empresa_id", e."usuario_id"),
    CASE WHEN d."desde" > pg_catalog.clock_timestamp() THEN d."desde" END, e."cantidad"
  FROM elegidos e
  JOIN public."empresas" m ON m."id" = e."empresa_id"
  CROSS JOIN LATERAL public."revision_de_aviso"(e."id", "ambito") r
  CROSS JOIN LATERAL (SELECT public."reenvio_aviso_disponible_en"(e."id") AS "desde") d
  ORDER BY e."revision_desde", e."id";
END;
$$;

REVOKE ALL ON FUNCTION "rechazos_reenvio_suprimidos_reglas"() FROM PUBLIC;
REVOKE ALL ON FUNCTION "plazos_proveedor_correo_reglas"() FROM PUBLIC;
REVOKE ALL ON FUNCTION "intentos_aviso_vinculo_reglas"() FROM PUBLIC;
REVOKE ALL ON FUNCTION "registrar_plazo_correo"(text, text, double precision) FROM PUBLIC;
REVOKE ALL ON FUNCTION "plazo_correo_vigente"(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION "revision_de_aviso"(integer, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION "revision_avisos_operador"(text, integer, integer, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION "avisos_en_revision_operador"(text, text, text, integer, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION "reenviar_aviso_revisado_operador"(text, integer, integer, text, text, boolean) FROM PUBLIC;
