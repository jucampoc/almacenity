-- D197 y D198: auditoría limitada de los reenvíos rechazados y plazo pedido por el proveedor de correo (Retry-After).
--
-- Es aditiva: las filas anteriores quedan sin plazo ni revisión, ninguna función cambia de firma y la versión previa de la
-- api sigue funcionando. Los permisos de los operadores no cambian (D195).

-- no_reintentar_antes_de es el plazo más tardío que ha pedido el proveedor para ese aviso. Sobrevive al último intento, a
-- los reinicios y a las generaciones siguientes, y nunca se acorta. revision_desde marca el aviso que pasó a revisión
-- operativa: sigue pendiente, pero ya no se programa solo.
ALTER TABLE "avisos_correccion_vinculo"
  ADD COLUMN "no_reintentar_antes_de" TIMESTAMPTZ(3),
  ADD COLUMN "revision_desde" TIMESTAMPTZ(3);
ALTER TABLE "avisos_correccion_vinculo" ADD CONSTRAINT "avisos_correccion_vinculo_revision_check" CHECK (
  "revision_desde" IS NULL OR ("no_reintentar_antes_de" IS NOT NULL AND "estado" <> 'no_entregado'));

-- La respuesta tardía de una generación anterior puede dejar en revisión un aviso que aún no gasta intentos en la nueva.
ALTER TABLE "reenvios_aviso_vinculo" DROP CONSTRAINT "reenvios_aviso_vinculo_datos_check";
ALTER TABLE "reenvios_aviso_vinculo" ADD CONSTRAINT "reenvios_aviso_vinculo_datos_check" CHECK (
  "generacion" >= 2 AND "intentos_anteriores" >= 0
  AND "motivo" = btrim("motivo") AND char_length("motivo") BETWEEN 10 AND 500);

-- Solo operador, aviso, motivo enumerado y fecha. aviso_id no tiene llave foránea: también se registra el intento sobre un
-- aviso que no existe. No guarda la empresa, el motivo escrito, correos, códigos, factores ni sesiones.
CREATE TYPE "motivo_rechazo_reenvio" AS ENUM (
  'sin_permiso', 'sin_reautenticacion', 'aviso_inexistente', 'estado_no_admitido', 'sin_correo_verificado',
  'plazo_proveedor', 'limite_reenvios');

CREATE TABLE "rechazos_reenvio_aviso" (
    "id" SERIAL NOT NULL,
    "operador_id" INTEGER NOT NULL,
    "aviso_id" INTEGER NOT NULL,
    "motivo" "motivo_rechazo_reenvio" NOT NULL,
    "rechazado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "rechazos_reenvio_aviso_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "rechazos_reenvio_aviso_operador_id_motivo_rechazado_en_idx"
  ON "rechazos_reenvio_aviso"("operador_id", "motivo", "rechazado_en");
ALTER TABLE "rechazos_reenvio_aviso" ADD CONSTRAINT "rechazos_reenvio_aviso_operador_id_fkey"
  FOREIGN KEY ("operador_id") REFERENCES "operadores_plataforma"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
CREATE TRIGGER "rechazos_reenvio_aviso_inmutables"
BEFORE UPDATE OR DELETE ON "rechazos_reenvio_aviso"
FOR EACH ROW EXECUTE FUNCTION "auditoria_reclamos_operador_inmutable"();

-- Los privilegios por omisión dan acceso a la api en cada tabla nueva: se retiran, porque es auditoría de operadores.
DO $$
DECLARE
  concedido record;
BEGIN
  FOR concedido IN
    SELECT DISTINCT c.relkind AS tipo, c.oid::regclass::text AS objeto, a.grantee::regrole::text AS rol
    FROM pg_class c
    CROSS JOIN LATERAL aclexplode(c.relacl) a
    WHERE c.oid IN ('"rechazos_reenvio_aviso"'::regclass, '"rechazos_reenvio_aviso_id_seq"'::regclass)
      AND a.grantee <> 0
      AND a.grantee <> c.relowner
  LOOP
    EXECUTE format('REVOKE ALL ON %s %s FROM %s',
      CASE WHEN concedido.tipo = 'S' THEN 'SEQUENCE' ELSE 'TABLE' END, concedido.objeto, concedido.rol);
  END LOOP;
END
$$;

-- Registra un rechazo con dos topes técnicos: el mismo operador, aviso y motivo se registra una vez cada 15 minutos, y cada
-- operador, 20 veces por motivo en 24 horas móviles. Agotar un motivo no oculta los demás. Quien la llama ya tiene
-- bloqueada la fila del operador (sesion_operador_para_mfa), así que dos intentos simultáneos no exceden los topes.
CREATE FUNCTION "registrar_rechazo_reenvio"("operador" integer, "aviso" integer, "codigo" public."motivo_rechazo_reenvio")
RETURNS void
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  ahora timestamptz := pg_catalog.clock_timestamp();
BEGIN
  IF "aviso" IS NULL OR EXISTS (
    SELECT 1 FROM public."rechazos_reenvio_aviso" r
    WHERE r."operador_id" = "operador" AND r."motivo" = "codigo" AND r."aviso_id" = "aviso"
      AND r."rechazado_en" > ahora - interval '15 minutes'
  ) OR (
    SELECT pg_catalog.count(*) FROM public."rechazos_reenvio_aviso" r
    WHERE r."operador_id" = "operador" AND r."motivo" = "codigo" AND r."rechazado_en" > ahora - interval '24 hours'
  ) >= 20 THEN
    RETURN;
  END IF;
  INSERT INTO public."rechazos_reenvio_aviso" ("operador_id", "aviso_id", "motivo", "rechazado_en")
  VALUES ("operador", "aviso", "codigo", ahora);
END;
$$;

-- Rechazo por falta de permiso, que la api decide antes de llegar al reenvío. Comprueba en la base que la sesión es válida,
-- con MFA, y que de verdad le falta el permiso; si no, no registra nada.
CREATE FUNCTION "rechazar_reenvio_sin_permiso_operador"("hash_identificador" text, "aviso" integer) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  actual record;
BEGIN
  SELECT * INTO actual FROM public."sesion_operador_para_mfa"("hash_identificador");
  IF actual."sesion_id" IS NULL OR NOT actual."mfa_completado"
     OR public."operador_con_permiso"("hash_identificador", 'plataforma.avisos_vinculo.reenviar') IS NOT NULL THEN
    RETURN;
  END IF;
  PERFORM public."registrar_rechazo_reenvio"(actual."operador_id", "aviso", 'sin_permiso');
END;
$$;

-- Igual que antes, y además: ningún intento empieza antes del plazo del proveedor, que nunca se acorta; un aviso en
-- revisión no gasta intentos ni se cierra solo, aunque sí admite la confirmación tardía de un envío; uno sin entregar solo
-- puede recibir un plazo mayor; y una generación nueva, también la que saca de revisión, exige que el plazo haya pasado.
CREATE OR REPLACE FUNCTION "avisos_correccion_vinculo_reglas"() RETURNS trigger LANGUAGE plpgsql
SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  valido boolean := false;
  disponible boolean;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    disponible := COALESCE(OLD."no_reintentar_antes_de" <= pg_catalog.clock_timestamp(), true);
    valido := (NEW."id", NEW."empresa_id", NEW."correccion_id", NEW."reclamo_id", NEW."usuario_id", NEW."tipo",
               NEW."identificador", NEW."creado_en")
      IS NOT DISTINCT FROM
        (OLD."id", OLD."empresa_id", OLD."correccion_id", OLD."reclamo_id", OLD."usuario_id", OLD."tipo",
         OLD."identificador", OLD."creado_en")
      AND COALESCE(NEW."no_reintentar_antes_de" >= OLD."no_reintentar_antes_de", OLD."no_reintentar_antes_de" IS NULL);
    IF valido AND NEW."generacion" = OLD."generacion" THEN
      valido := CASE OLD."estado"
        WHEN 'pendiente' THEN
          (NEW."intentos" = OLD."intentos"
            AND (OLD."revision_desde" IS NULL
              OR (NEW."estado" <> 'no_entregado' AND NEW."revision_desde" = OLD."revision_desde")))
          OR (NEW."intentos" = OLD."intentos" + 1 AND OLD."revision_desde" IS NULL AND disponible)
        WHEN 'no_entregado' THEN
          NEW."no_reintentar_antes_de" IS DISTINCT FROM OLD."no_reintentar_antes_de"
          AND (NEW."estado", NEW."intentos", NEW."ultimo_fallo", NEW."resuelto_en", NEW."revision_desde")
            IS NOT DISTINCT FROM
              (OLD."estado", OLD."intentos", OLD."ultimo_fallo", OLD."resuelto_en", OLD."revision_desde")
        ELSE false END;
    ELSIF valido THEN
      valido := (OLD."estado" = 'no_entregado' OR (OLD."estado" = 'pendiente' AND OLD."revision_desde" IS NOT NULL))
        AND disponible AND NEW."estado" = 'pendiente' AND NEW."intentos" = 0 AND NEW."ultimo_fallo" IS NULL
        AND NEW."revision_desde" IS NULL AND NEW."generacion" = OLD."generacion" + 1
        AND EXISTS (
          SELECT 1 FROM public."reenvios_aviso_vinculo" r
          WHERE r."empresa_id" = NEW."empresa_id" AND r."aviso_id" = NEW."id" AND r."generacion" = NEW."generacion");
    END IF;
  END IF;
  IF valido IS NOT TRUE THEN
    RAISE EXCEPTION 'avisos_correccion_vinculo_reglas' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

-- Igual que antes, sin los avisos en revisión ni los que aún esperan el plazo del proveedor.
CREATE OR REPLACE FUNCTION "empresas_con_avisos_pendientes"() RETURNS SETOF integer
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT DISTINCT a."empresa_id" FROM public."avisos_correccion_vinculo" a
  WHERE a."estado" = 'pendiente' AND a."proximo_intento_en" <= pg_catalog.now() AND a."revision_desde" IS NULL
    AND COALESCE(a."no_reintentar_antes_de" <= pg_catalog.now(), true)
  ORDER BY 1;
$$;

-- Plazo vigente del proveedor y revisión operativa de los avisos de una corrección o de un caso. Va aparte para no cambiar
-- las consultas que usa la versión previa de la api.
CREATE FUNCTION "plazos_aviso_operador"("hash_identificador" text, "correccion" integer, "reclamo" integer)
RETURNS TABLE ("id" integer, "plazo_proveedor_en" timestamptz, "en_revision" boolean)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF public."operador_con_permiso"("hash_identificador", 'plataforma.reclamos.ver') IS NULL THEN
    RAISE EXCEPTION 'operador_sin_permiso' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN QUERY
  SELECT a."id",
    CASE WHEN a."no_reintentar_antes_de" > pg_catalog.clock_timestamp() THEN a."no_reintentar_antes_de" END,
    a."estado" = 'pendiente' AND a."revision_desde" IS NOT NULL
  FROM public."avisos_correccion_vinculo" a
  WHERE a."correccion_id" = "correccion" OR a."reclamo_id" = "reclamo";
END;
$$;

-- Igual que antes, con el resultado 'plazo' (el proveedor pidió esperar más), los avisos en revisión como reenviables y la
-- auditoría de los rechazos. El plazo se comprueba con la fila del aviso bloqueada. Un motivo mal escrito no se audita.
CREATE OR REPLACE FUNCTION "reenviar_aviso_operador"(
  "hash_identificador" text, "aviso" integer, "generacion_vista" integer, "motivo_pedido" text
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
  IF previo."no_reintentar_antes_de" > pg_catalog.clock_timestamp() THEN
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
  "generacion" := previo."generacion" + 1;
  INSERT INTO public."reenvios_aviso_vinculo"
    ("empresa_id", "aviso_id", "generacion", "motivo", "solicitado_por", "solicitado_en", "intentos_anteriores",
     "fallo_anterior", "resuelto_anterior_en")
  VALUES (previo."empresa_id", previo."id", previo."generacion" + 1, texto, operador, pg_catalog.clock_timestamp(),
    previo."intentos", previo."ultimo_fallo", COALESCE(previo."resuelto_en", previo."revision_desde"));
  UPDATE public."avisos_correccion_vinculo" a
  SET "generacion" = previo."generacion" + 1, "estado" = 'pendiente', "intentos" = 0, "ultimo_fallo" = NULL,
    "resuelto_en" = NULL, "revision_desde" = NULL, "proximo_intento_en" = pg_catalog.now(),
    "actualizado_en" = pg_catalog.now()
  WHERE a."id" = previo."id";
  UPDATE public."sesiones_operador" SET "reautenticada_en" = NULL WHERE "identificador_hash" = "hash_identificador";
  "resultado" := 'registrada';
  RETURN NEXT;
END;
$$;

REVOKE ALL ON FUNCTION "registrar_rechazo_reenvio"(integer, integer, "motivo_rechazo_reenvio") FROM PUBLIC;
REVOKE ALL ON FUNCTION "rechazar_reenvio_sin_permiso_operador"(text, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION "plazos_aviso_operador"(text, integer, integer) FROM PUBLIC;
