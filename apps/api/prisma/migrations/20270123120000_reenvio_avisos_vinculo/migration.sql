-- Generaciones de entrega y reenvío manual de los avisos de vinculación (D187, D188). Migración aditiva: no cambia vínculos,
-- pedidos, casos, correcciones ni el estado de los avisos existentes, que quedan en su primera generación.

-- El aviso conserva su identificador; cada reenvío manual abre otra generación con sus propios intentos. La clave de
-- idempotencia de cada generación es el identificador con su número.
ALTER TABLE "avisos_correccion_vinculo" ADD COLUMN "generacion" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "avisos_correccion_vinculo" ADD CONSTRAINT "avisos_correccion_vinculo_generacion_check" CHECK ("generacion" >= 1);
CREATE UNIQUE INDEX "avisos_correccion_vinculo_empresa_id_id_key" ON "avisos_correccion_vinculo"("empresa_id", "id");

-- Quién pidió cada reenvío, cuándo y por qué, con el resultado de la generación anterior. El de la última está en el aviso.
CREATE TABLE "reenvios_aviso_vinculo" (
    "id" SERIAL NOT NULL,
    "empresa_id" INTEGER NOT NULL,
    "aviso_id" INTEGER NOT NULL,
    "generacion" INTEGER NOT NULL,
    "motivo" TEXT NOT NULL,
    "solicitado_por" INTEGER NOT NULL,
    "solicitado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "intentos_anteriores" INTEGER NOT NULL,
    "fallo_anterior" "fallo_aviso_vinculo" NOT NULL,
    "resuelto_anterior_en" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "reenvios_aviso_vinculo_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "reenvios_aviso_vinculo_aviso_id_generacion_key" ON "reenvios_aviso_vinculo"("aviso_id", "generacion");
CREATE INDEX "reenvios_aviso_vinculo_empresa_id_aviso_id_idx" ON "reenvios_aviso_vinculo"("empresa_id", "aviso_id");
CREATE INDEX "reenvios_aviso_vinculo_solicitado_por_idx" ON "reenvios_aviso_vinculo"("solicitado_por");
ALTER TABLE "reenvios_aviso_vinculo" ADD CONSTRAINT "reenvios_aviso_vinculo_empresa_id_fkey"
  FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "reenvios_aviso_vinculo" ADD CONSTRAINT "reenvios_aviso_vinculo_aviso_id_fkey"
  FOREIGN KEY ("empresa_id", "aviso_id") REFERENCES "avisos_correccion_vinculo"("empresa_id", "id")
  ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "reenvios_aviso_vinculo" ADD CONSTRAINT "reenvios_aviso_vinculo_solicitado_por_fkey"
  FOREIGN KEY ("solicitado_por") REFERENCES "operadores_plataforma"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "reenvios_aviso_vinculo" ADD CONSTRAINT "reenvios_aviso_vinculo_datos_check" CHECK (
  "generacion" >= 2 AND "intentos_anteriores" > 0
  AND "motivo" = btrim("motivo") AND char_length("motivo") BETWEEN 10 AND 500);
CREATE TRIGGER "reenvios_aviso_vinculo_inmutables"
BEFORE UPDATE OR DELETE ON "reenvios_aviso_vinculo"
FOR EACH ROW EXECUTE FUNCTION "auditoria_reclamos_operador_inmutable"();

ALTER TABLE "reenvios_aviso_vinculo" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "reenvios_aviso_vinculo" FORCE ROW LEVEL SECURITY;
CREATE POLICY "reenvios_aviso_vinculo_empresa" ON "reenvios_aviso_vinculo"
  USING ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int)
  WITH CHECK ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int);

-- Los privilegios por omisión dan acceso a la api en cada tabla nueva: se retiran, porque es auditoría de operadores.
DO $$
DECLARE
  concedido record;
BEGIN
  FOR concedido IN
    SELECT DISTINCT c.relkind AS tipo, c.oid::regclass::text AS objeto, a.grantee::regrole::text AS rol
    FROM pg_class c
    CROSS JOIN LATERAL aclexplode(c.relacl) a
    WHERE c.oid IN ('"reenvios_aviso_vinculo"'::regclass, '"reenvios_aviso_vinculo_id_seq"'::regclass)
      AND a.grantee <> 0
      AND a.grantee <> c.relowner
  LOOP
    EXECUTE format('REVOKE ALL ON %s %s FROM %s',
      CASE WHEN concedido.tipo = 'S' THEN 'SEQUENCE' ELSE 'TABLE' END, concedido.objeto, concedido.rol);
  END LOOP;
END
$$;

-- Igual que antes, y un aviso siempre nace en su primera generación.
CREATE OR REPLACE FUNCTION "avisos_correccion_vinculo_alta"() RETURNS trigger LANGUAGE plpgsql
SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF NEW."estado" <> 'pendiente' OR NEW."intentos" <> 0 OR NEW."generacion" <> 1 OR NOT (
    EXISTS (
      SELECT 1 FROM public."correcciones_vinculo_operador" c
      WHERE c."empresa_id" = NEW."empresa_id" AND c."id" = NEW."correccion_id"
        AND public."estado_correccion_vinculo"(c."id") IN ('separado', 'revinculado')
        AND NEW."usuario_id" = CASE NEW."tipo"
          WHEN 'perfil_separado' THEN c."cuenta_separada_id" ELSE c."cuenta_destino_id" END)
    OR EXISTS (
      SELECT 1 FROM public."reclamos_perfil_cliente" c
      JOIN public."revisiones_reclamo_operador" r ON r."empresa_id" = c."empresa_id" AND r."reclamo_id" = c."id"
      JOIN public."aprobaciones_reclamo_operador" a ON a."revision_id" = r."id"
      JOIN public."clientes" p ON p."empresa_id" = r."empresa_id" AND p."id" = r."cliente_id"
      WHERE c."empresa_id" = NEW."empresa_id" AND c."id" = NEW."reclamo_id" AND c."usuario_id" = NEW."usuario_id"
        AND r."decision" = 'vincular' AND r."requiere_segunda_aprobacion" AND a."decision" = 'aprobada'
        AND p."usuario_id" = NEW."usuario_id" AND public."perfil_con_pedidos"(p."empresa_id", p."id"))
  ) THEN
    RAISE EXCEPTION 'avisos_correccion_vinculo_alta' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NULL;
END;
$$;

-- Igual que antes, y además un aviso sin entregar vuelve a la cola solo con la generación siguiente y su reenvío ya
-- registrado, que la api no puede escribir. Un aviso enviado sigue sin cambiar.
CREATE OR REPLACE FUNCTION "avisos_correccion_vinculo_reglas"() RETURNS trigger LANGUAGE plpgsql
SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  valido boolean := false;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    valido := (NEW."id", NEW."empresa_id", NEW."correccion_id", NEW."reclamo_id", NEW."usuario_id", NEW."tipo",
               NEW."identificador", NEW."creado_en")
      IS NOT DISTINCT FROM
        (OLD."id", OLD."empresa_id", OLD."correccion_id", OLD."reclamo_id", OLD."usuario_id", OLD."tipo",
         OLD."identificador", OLD."creado_en");
    IF valido AND NEW."generacion" = OLD."generacion" THEN
      valido := OLD."estado" = 'pendiente' AND NEW."intentos" BETWEEN OLD."intentos" AND OLD."intentos" + 1;
    ELSIF valido THEN
      valido := OLD."estado" = 'no_entregado' AND NEW."estado" = 'pendiente' AND NEW."intentos" = 0
        AND NEW."ultimo_fallo" IS NULL AND NEW."generacion" = OLD."generacion" + 1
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

-- Avisos de una corrección o de un caso para el soporte, con sus reenvíos. Las dos consultas anteriores se conservan
-- para la versión previa de la api. No incluye el destinatario, la cuenta ni el identificador.
CREATE FUNCTION "avisos_vinculo_operador"("hash_identificador" text, "correccion" integer, "reclamo" integer)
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

-- Reenvío manual (D188). Solo toca el aviso y su auditoría: no llama a ninguna función que vincule, separe o revincule.
-- Resultado: 'registrada', 'reautenticacion', 'invalida', 'inexistente' o 'estado' (ya no está sin entregar, o la
-- generación cambió); sin filas si la sesión o el permiso no valen.
CREATE FUNCTION "reenviar_aviso_operador"(
  "hash_identificador" text, "aviso" integer, "generacion_vista" integer, "motivo_pedido" text
) RETURNS TABLE ("resultado" text, "generacion" integer)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  operador integer;
  previo record;
  texto text := pg_catalog.btrim("motivo_pedido");
BEGIN
  operador := public."operador_con_permiso"("hash_identificador", 'plataforma.reclamos.revisar');
  IF operador IS NULL THEN
    RETURN;
  END IF;
  IF NOT public."sesion_operador_reautenticada"("hash_identificador") THEN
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
    "resultado" := 'inexistente';
    RETURN NEXT;
    RETURN;
  END IF;
  IF previo."estado" <> 'no_entregado' OR previo."generacion" IS DISTINCT FROM "generacion_vista" THEN
    "resultado" := 'estado';
    RETURN NEXT;
    RETURN;
  END IF;
  "generacion" := previo."generacion" + 1;
  INSERT INTO public."reenvios_aviso_vinculo"
    ("empresa_id", "aviso_id", "generacion", "motivo", "solicitado_por", "solicitado_en", "intentos_anteriores",
     "fallo_anterior", "resuelto_anterior_en")
  VALUES (previo."empresa_id", previo."id", previo."generacion" + 1, texto, operador, pg_catalog.now(), previo."intentos",
    previo."ultimo_fallo", previo."resuelto_en");
  UPDATE public."avisos_correccion_vinculo" a
  SET "generacion" = previo."generacion" + 1, "estado" = 'pendiente', "intentos" = 0, "ultimo_fallo" = NULL,
    "resuelto_en" = NULL, "proximo_intento_en" = pg_catalog.now(), "actualizado_en" = pg_catalog.now()
  WHERE a."id" = previo."id";
  UPDATE public."sesiones_operador" SET "reautenticada_en" = NULL WHERE "identificador_hash" = "hash_identificador";
  "resultado" := 'registrada';
  RETURN NEXT;
END;
$$;

REVOKE ALL ON FUNCTION "avisos_vinculo_operador"(text, integer, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION "reenviar_aviso_operador"(text, integer, integer, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION "avisos_correccion_vinculo_reglas"() FROM PUBLIC;
