-- D206 y D209: permiso propio para cerrar avisos inciertos y auditoría limitada de los cierres y reanudaciones rechazados.
--
-- Es aditiva: no cambia filas ni la firma de ninguna función. Nadie recibe el permiso nuevo: quien cerraba avisos con el de
-- reenviar deja de poder hacerlo hasta que se le asigne con operadores:aprovisionar.

ALTER TABLE "operadores_plataforma" DROP CONSTRAINT "operadores_plataforma_permisos_check";
ALTER TABLE "operadores_plataforma" ADD CONSTRAINT "operadores_plataforma_permisos_check"
  CHECK ("permisos" <@ ARRAY[
    'plataforma.empresas.ver',
    'plataforma.empresas.crear',
    'plataforma.empresas.subdominio',
    'plataforma.empresas.suspender',
    'plataforma.reclamos.ver',
    'plataforma.reclamos.revisar',
    'plataforma.reclamos.aprobar',
    'plataforma.avisos_vinculo.reenviar',
    'plataforma.avisos_vinculo.cerrar',
    'plataforma.cola_correo.reanudar',
    'plataforma.rechazos_telefono.ver'
  ]::TEXT[]);
ALTER TABLE "operadores_plataforma" ADD CONSTRAINT "operadores_plataforma_cierre_separado_check"
  CHECK (NOT (
    "permisos" @> ARRAY['plataforma.avisos_vinculo.cerrar']::TEXT[]
    AND "permisos" && ARRAY['plataforma.empresas.ver', 'plataforma.empresas.crear', 'plataforma.empresas.subdominio',
      'plataforma.empresas.suspender']::TEXT[]));

-- Igual que antes, con el permiso de cerrar en lugar del de reenviar.
CREATE OR REPLACE FUNCTION "preparar_cierre_aviso_operador"("hash_identificador" text, "aviso" integer, "generacion_vista" integer)
RETURNS TABLE ("resultado" text, "identificador" text, "ambito" text)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF public."operador_con_permiso"("hash_identificador", 'plataforma.avisos_vinculo.cerrar') IS NULL THEN
    RETURN;
  END IF;
  IF NOT public."sesion_operador_reautenticada"("hash_identificador") THEN
    "resultado" := 'reautenticacion';
    RETURN NEXT;
    RETURN;
  END IF;
  SELECT CASE WHEN a."estado" = 'pendiente' AND a."resultado_incierto" AND a."generacion" = "generacion_vista"
      THEN 'lista' ELSE 'estado' END, a."identificador"::text, i."ambito_hash"
    INTO "resultado", "identificador", "ambito"
  FROM public."avisos_correccion_vinculo" a
  LEFT JOIN public."intentos_aviso_vinculo" i
    ON i."aviso_id" = a."id" AND i."generacion" = a."generacion" AND i."intento" = a."intentos"
  WHERE a."id" = "aviso";
  "resultado" := COALESCE("resultado", 'inexistente');
  RETURN NEXT;
END;
$$;

-- Igual que antes, con el permiso de cerrar en lugar del de reenviar.
CREATE OR REPLACE FUNCTION "cerrar_aviso_incierto_operador"(
  "hash_identificador" text, "aviso" integer, "generacion_vista" integer, "motivo_pedido" text, "evidencia_pedida" text
) RETURNS TABLE ("resultado" text)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  operador integer;
  previo record;
  texto text := pg_catalog.btrim("motivo_pedido");
  ahora timestamptz := pg_catalog.clock_timestamp();
BEGIN
  operador := public."operador_con_permiso"("hash_identificador", 'plataforma.avisos_vinculo.cerrar');
  IF operador IS NULL THEN
    RETURN;
  END IF;
  IF NOT public."sesion_operador_reautenticada"("hash_identificador") THEN
    "resultado" := 'reautenticacion';
    RETURN NEXT;
    RETURN;
  END IF;
  IF NOT public."motivo_soporte_admitido"(texto) THEN
    "resultado" := 'invalida';
    RETURN NEXT;
    RETURN;
  END IF;
  SELECT a.* INTO previo FROM public."avisos_correccion_vinculo" a WHERE a."id" = "aviso" FOR UPDATE;
  IF NOT FOUND THEN
    "resultado" := 'inexistente';
    RETURN NEXT;
    RETURN;
  END IF;
  IF previo."estado" <> 'pendiente' OR NOT previo."resultado_incierto"
     OR previo."generacion" IS DISTINCT FROM "generacion_vista" THEN
    "resultado" := 'estado';
    RETURN NEXT;
    RETURN;
  END IF;
  INSERT INTO public."cierres_aviso_vinculo"
    ("empresa_id", "aviso_id", "generacion", "intento", "resultado", "evidencia", "evidencia_en", "motivo", "cerrado_por",
     "cerrado_en")
  VALUES (previo."empresa_id", previo."id", previo."generacion", previo."intentos",
    CASE WHEN "evidencia_pedida" IS NULL THEN 'entrega_no_confirmada' ELSE 'entrega_confirmada'
      END::public."resultado_cierre_aviso",
    "evidencia_pedida"::public."evidencia_cierre_aviso", CASE WHEN "evidencia_pedida" IS NOT NULL THEN ahora END, texto,
    operador, ahora);
  IF "evidencia_pedida" IS NOT NULL THEN
    UPDATE public."intentos_aviso_vinculo" i
    SET "estado" = 'aceptado', "resuelto_en" = ahora, "proxima_consulta_en" = NULL
    WHERE i."aviso_id" = previo."id" AND i."generacion" = previo."generacion" AND i."intento" = previo."intentos"
      AND i."estado" = 'incierto';
  END IF;
  UPDATE public."avisos_correccion_vinculo" a
  SET "estado" = 'cerrado', "resultado_incierto" = false, "revision_desde" = NULL, "resuelto_en" = ahora,
    "actualizado_en" = ahora
  WHERE a."id" = previo."id";
  UPDATE public."sesiones_operador" SET "reautenticada_en" = NULL WHERE "identificador_hash" = "hash_identificador";
  "resultado" := 'registrada';
  RETURN NEXT;
END;
$$;

-- Cierres de avisos y reanudaciones de colas rechazados. Solo operador, acción, aviso o cola, código fijo y fecha. No guarda el
-- motivo escrito, nombres, direcciones, correos, enlaces, códigos, factores ni sesiones. Sin llaves foráneas al aviso o a la
-- cola: también se registra el intento sobre uno que no existe.
CREATE TYPE "accion_soporte_avisos" AS ENUM ('cierre_aviso', 'reanudacion_cola');
CREATE TYPE "codigo_rechazo_accion" AS ENUM (
  'sin_permiso', 'sin_reautenticacion', 'objeto_inexistente', 'estado_no_admitido', 'plazo_proveedor', 'sin_evidencia',
  'motivo_no_admitido');

CREATE TABLE "rechazos_accion_soporte" (
    "id" SERIAL NOT NULL,
    "operador_id" INTEGER NOT NULL,
    "accion" "accion_soporte_avisos" NOT NULL,
    "aviso_id" INTEGER,
    "cola_id" UUID,
    "codigo" "codigo_rechazo_accion" NOT NULL,
    "rechazado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "rechazos_accion_soporte_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "rechazos_accion_soporte_operador_id_accion_codigo_rechazado_idx"
  ON "rechazos_accion_soporte"("operador_id", "accion", "codigo", "rechazado_en");
ALTER TABLE "rechazos_accion_soporte" ADD CONSTRAINT "rechazos_accion_soporte_operador_id_fkey"
  FOREIGN KEY ("operador_id") REFERENCES "operadores_plataforma"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "rechazos_accion_soporte" ADD CONSTRAINT "rechazos_accion_soporte_objeto_check" CHECK (
  ("accion" = 'cierre_aviso') = ("aviso_id" IS NOT NULL) AND ("accion" = 'reanudacion_cola') = ("cola_id" IS NOT NULL)
  AND ("accion" = 'cierre_aviso' OR "codigo" <> 'sin_evidencia'));
CREATE TRIGGER "rechazos_accion_soporte_inmutables" BEFORE UPDATE OR DELETE ON "rechazos_accion_soporte"
FOR EACH ROW EXECUTE FUNCTION "registro_soporte_avisos_inmutable"();

-- Los que un tope no dejó registrar. Una fila por acción, código, tope y día (UTC): como máximo 28 al día.
CREATE TABLE "rechazos_accion_suprimidos" (
    "accion" "accion_soporte_avisos" NOT NULL,
    "codigo" "codigo_rechazo_accion" NOT NULL,
    "tope" "tope_rechazo_reenvio" NOT NULL,
    "ventana_desde" TIMESTAMPTZ(3) NOT NULL,
    "ventana_hasta" TIMESTAMPTZ(3) NOT NULL,
    "total" BIGINT NOT NULL,

    CONSTRAINT "rechazos_accion_suprimidos_pkey" PRIMARY KEY ("accion", "codigo", "tope", "ventana_desde")
);
ALTER TABLE "rechazos_accion_suprimidos" ADD CONSTRAINT "rechazos_accion_suprimidos_datos_check" CHECK (
  "total" > 0 AND "ventana_hasta" = "ventana_desde" + interval '24 hours'
  AND date_trunc('day', "ventana_desde" AT TIME ZONE 'UTC') = "ventana_desde" AT TIME ZONE 'UTC');
CREATE FUNCTION "rechazos_accion_suprimidos_reglas"() RETURNS trigger LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW."total" = OLD."total" + 1
     AND (NEW."accion", NEW."codigo", NEW."tope", NEW."ventana_desde", NEW."ventana_hasta")
       = (OLD."accion", OLD."codigo", OLD."tope", OLD."ventana_desde", OLD."ventana_hasta") THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'rechazos_accion_suprimidos_reglas' USING ERRCODE = 'check_violation';
END;
$$;
CREATE TRIGGER "rechazos_accion_suprimidos_reglas" BEFORE UPDATE OR DELETE ON "rechazos_accion_suprimidos"
FOR EACH ROW EXECUTE FUNCTION "rechazos_accion_suprimidos_reglas"();

-- Los privilegios por omisión dan acceso a la api en cada tabla nueva: se retiran, porque es auditoría de operadores.
DO $$
DECLARE
  concedido record;
BEGIN
  FOR concedido IN
    SELECT DISTINCT c.relkind AS tipo, c.oid::regclass::text AS objeto, a.grantee::regrole::text AS rol
    FROM pg_class c
    CROSS JOIN LATERAL aclexplode(c.relacl) a
    WHERE c.oid IN ('"rechazos_accion_soporte"'::regclass, '"rechazos_accion_soporte_id_seq"'::regclass,
                    '"rechazos_accion_suprimidos"'::regclass)
      AND a.grantee <> 0
      AND a.grantee <> c.relowner
  LOOP
    EXECUTE format('REVOKE ALL ON %s %s FROM %s',
      CASE WHEN concedido.tipo = 'S' THEN 'SEQUENCE' ELSE 'TABLE' END, concedido.objeto, concedido.rol);
  END LOOP;
END
$$;

-- Registra un rechazo que la api ya decidió, o lo suma al contador si un tope no lo deja. Los topes son configuración de la
-- api y llegan en cada llamada; la base solo impide valores que desactiven el límite. Comprueba que la sesión es válida, con
-- MFA, y que al operador le falta o no el permiso, según el código: si no coincide, no registra nada. La fila del operador
-- queda bloqueada (sesion_operador_para_mfa), así que dos intentos simultáneos no exceden los topes.
CREATE FUNCTION "registrar_rechazo_accion_operador"(
  "hash_identificador" text, "accion_pedida" text, "objeto" text, "codigo_pedido" text, "repeticion_minutos" integer,
  "maximo_diario" integer
) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  actual record;
  operacion public."accion_soporte_avisos" := "accion_pedida";
  rechazo public."codigo_rechazo_accion" := "codigo_pedido";
  aviso integer := CASE WHEN "accion_pedida" = 'cierre_aviso' THEN "objeto"::integer END;
  cola uuid := CASE WHEN "accion_pedida" = 'reanudacion_cola' THEN "objeto"::uuid END;
  ahora timestamptz := pg_catalog.clock_timestamp();
  desde timestamptz := pg_catalog.date_trunc('day', ahora AT TIME ZONE 'UTC') AT TIME ZONE 'UTC';
  alcanzado public."tope_rechazo_reenvio";
BEGIN
  IF ("repeticion_minutos" BETWEEN 1 AND 1440 AND "maximo_diario" BETWEEN 1 AND 1000) IS NOT TRUE THEN
    RAISE EXCEPTION 'topes_rechazo_no_validos' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  SELECT * INTO actual FROM public."sesion_operador_para_mfa"("hash_identificador");
  IF actual."sesion_id" IS NULL OR NOT actual."mfa_completado" OR (rechazo = 'sin_permiso') <> (
    public."operador_con_permiso"("hash_identificador", CASE operacion
      WHEN 'cierre_aviso' THEN 'plataforma.avisos_vinculo.cerrar' ELSE 'plataforma.cola_correo.reanudar' END) IS NULL) THEN
    RETURN;
  END IF;
  IF EXISTS (
    SELECT 1 FROM public."rechazos_accion_soporte" r
    WHERE r."operador_id" = actual."operador_id" AND r."accion" = operacion AND r."codigo" = rechazo
      AND (r."aviso_id" = aviso OR r."cola_id" = cola)
      AND r."rechazado_en" > ahora - interval '1 minute' * "repeticion_minutos"
  ) THEN
    alcanzado := 'repetido';
  ELSIF (
    SELECT pg_catalog.count(*) FROM public."rechazos_accion_soporte" r
    WHERE r."operador_id" = actual."operador_id" AND r."accion" = operacion AND r."codigo" = rechazo
      AND r."rechazado_en" > ahora - interval '24 hours'
  ) >= "maximo_diario" THEN
    alcanzado := 'maximo';
  END IF;
  IF alcanzado IS NULL THEN
    INSERT INTO public."rechazos_accion_soporte" ("operador_id", "accion", "aviso_id", "cola_id", "codigo", "rechazado_en")
    VALUES (actual."operador_id", operacion, aviso, cola, rechazo, ahora);
    RETURN;
  END IF;
  INSERT INTO public."rechazos_accion_suprimidos" AS s
    ("accion", "codigo", "tope", "ventana_desde", "ventana_hasta", "total")
  VALUES (operacion, rechazo, alcanzado, desde, desde + interval '24 hours', 1)
  ON CONFLICT ("accion", "codigo", "tope", "ventana_desde") DO UPDATE SET "total" = s."total" + 1;
END;
$$;

REVOKE ALL ON FUNCTION "rechazos_accion_suprimidos_reglas"() FROM PUBLIC;
REVOKE ALL ON FUNCTION "registrar_rechazo_accion_operador"(text, text, text, text, integer, integer) FROM PUBLIC;
