-- Avisos del primer vínculo con pedidos (D184) e identificador estable de cada aviso (D185). Migración aditiva: no cambia
-- vínculos, pedidos, casos ni el estado de los avisos existentes, y no crea avisos de vínculos anteriores.

-- El identificador es fijo desde que nace el aviso y acompaña cada intento de envío, para que un proveedor con clave de
-- idempotencia descarte repetidos. No deriva de la cuenta, el perfil ni el correo.
ALTER TABLE "avisos_correccion_vinculo" ADD COLUMN "identificador" UUID NOT NULL DEFAULT gen_random_uuid();
CREATE UNIQUE INDEX "avisos_correccion_vinculo_identificador_key" ON "avisos_correccion_vinculo"("identificador");

-- Un aviso nace de una corrección o del reclamo que completó el primer vínculo, nunca de ambos.
ALTER TABLE "avisos_correccion_vinculo" ALTER COLUMN "correccion_id" DROP NOT NULL;
ALTER TABLE "avisos_correccion_vinculo" ADD COLUMN "reclamo_id" INTEGER;
CREATE UNIQUE INDEX "avisos_correccion_vinculo_reclamo_id_key" ON "avisos_correccion_vinculo"("reclamo_id");
CREATE INDEX "avisos_correccion_vinculo_empresa_id_reclamo_id_idx" ON "avisos_correccion_vinculo"("empresa_id", "reclamo_id");
ALTER TABLE "avisos_correccion_vinculo" ADD CONSTRAINT "avisos_correccion_vinculo_reclamo_id_fkey"
  FOREIGN KEY ("empresa_id", "reclamo_id") REFERENCES "reclamos_perfil_cliente"("empresa_id", "id")
  ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "avisos_correccion_vinculo" ADD CONSTRAINT "avisos_correccion_vinculo_origen_check" CHECK (
  ("correccion_id" IS NOT NULL AND "reclamo_id" IS NULL)
  OR ("correccion_id" IS NULL AND "reclamo_id" IS NOT NULL AND "tipo" = 'perfil_recibido'));

-- Igual que antes, y además admite el aviso de un reclamo: solo para su cuenta, con el perfil ya vinculado a ella, con
-- pedidos y con la aprobación de otra persona (D176).
CREATE OR REPLACE FUNCTION "avisos_correccion_vinculo_alta"() RETURNS trigger LANGUAGE plpgsql
SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF NEW."estado" <> 'pendiente' OR NEW."intentos" <> 0 OR NOT (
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

-- Igual que antes, con el origen y el identificador también fijos.
CREATE OR REPLACE FUNCTION "avisos_correccion_vinculo_reglas"() RETURNS trigger LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF OLD."estado" = 'pendiente'
       AND (NEW."id", NEW."empresa_id", NEW."correccion_id", NEW."reclamo_id", NEW."usuario_id", NEW."tipo",
            NEW."identificador", NEW."creado_en")
         IS NOT DISTINCT FROM
           (OLD."id", OLD."empresa_id", OLD."correccion_id", OLD."reclamo_id", OLD."usuario_id", OLD."tipo",
            OLD."identificador", OLD."creado_en")
       AND NEW."intentos" BETWEEN OLD."intentos" AND OLD."intentos" + 1 THEN
      RETURN NEW;
    END IF;
  END IF;
  RAISE EXCEPTION 'avisos_correccion_vinculo_reglas' USING ERRCODE = 'check_violation';
END;
$$;

-- Segunda aprobación, igual que antes, y al vincular un perfil con pedidos deja el aviso pendiente en la misma
-- transacción (D184). La revisión ordinaria solo hace primeros vínculos: los demás son correcciones (D175).
CREATE OR REPLACE FUNCTION "aprobar_reclamo_operador"(
  "hash_identificador" text, "reclamo" integer, "revision" integer, "decision_pedida" text, "motivo_pedido" text
) RETURNS TABLE ("resultado" text, "impedimento" text, "estado" text)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  operador integer;
  caso record;
  previa record;
  anterior integer;
  prueba integer;
  texto text := pg_catalog.btrim("motivo_pedido");
BEGIN
  operador := public."operador_con_permiso"("hash_identificador", 'plataforma.reclamos.aprobar');
  IF operador IS NULL THEN
    RETURN;
  END IF;
  IF NOT public."sesion_operador_reautenticada"("hash_identificador") THEN
    "resultado" := 'reautenticacion';
    RETURN NEXT;
    RETURN;
  END IF;
  IF "decision_pedida" IS NULL OR "decision_pedida" NOT IN ('aprobada', 'rechazada')
     OR texto IS NULL OR pg_catalog.char_length(texto) NOT BETWEEN 10 AND 500 THEN
    "resultado" := 'invalida';
    RETURN NEXT;
    RETURN;
  END IF;
  SELECT c."id", c."empresa_id", c."usuario_id", c."correo_declarado" INTO caso
  FROM public."reclamos_perfil_cliente" c WHERE c."id" = "reclamo" FOR NO KEY UPDATE;
  IF NOT FOUND THEN
    "resultado" := 'inexistente';
    RETURN NEXT;
    RETURN;
  END IF;
  "estado" := public."estado_reclamo_operador"(caso."id");
  SELECT r."id", r."cliente_id", r."cuenta_anterior_id", r."evidencia_id", r."revisada_por" INTO previa
  FROM public."revisiones_reclamo_operador" r WHERE r."reclamo_id" = caso."id" ORDER BY r."id" DESC LIMIT 1;
  IF "estado" <> 'por_aprobar' OR previa."id" IS DISTINCT FROM "revision" THEN
    "resultado" := 'estado';
    RETURN NEXT;
    RETURN;
  END IF;
  IF previa."revisada_por" = operador THEN
    "resultado" := 'misma_persona';
    RETURN NEXT;
    RETURN;
  END IF;
  IF "decision_pedida" = 'aprobada' THEN
    PERFORM public."bloquear_reclamo_operador"(caso."empresa_id", caso."usuario_id", previa."cliente_id");
    "impedimento" := public."impedimento_vinculo_reclamo"(
      caso."empresa_id", caso."usuario_id", previa."cliente_id", caso."correo_declarado");
    SELECT c."usuario_id" INTO anterior FROM public."clientes" c
    WHERE c."empresa_id" = caso."empresa_id" AND c."id" = previa."cliente_id";
    SELECT pg_catalog.max(v."id") INTO prueba FROM public."evidencias_reclamo_perfil" v WHERE v."reclamo_id" = caso."id";
    IF "impedimento" IS NULL AND (anterior IS DISTINCT FROM previa."cuenta_anterior_id"
       OR prueba IS DISTINCT FROM previa."evidencia_id") THEN
      "impedimento" := 'caso_cambiado';
    END IF;
    IF "impedimento" IS NOT NULL THEN
      "resultado" := 'impedimento';
      RETURN NEXT;
      RETURN;
    END IF;
  END IF;
  INSERT INTO public."aprobaciones_reclamo_operador" ("revision_id", "decision", "motivo", "resuelta_por", "resuelta_en")
  VALUES (previa."id", "decision_pedida"::public."decision_aprobacion_reclamo", texto, operador, pg_catalog.now());
  IF "decision_pedida" = 'aprobada' THEN
    PERFORM public."vincular_reclamo_operador"(caso."empresa_id", caso."usuario_id", previa."cliente_id");
    INSERT INTO public."avisos_correccion_vinculo" ("empresa_id", "reclamo_id", "usuario_id", "tipo")
    SELECT caso."empresa_id", caso."id", caso."usuario_id", 'perfil_recibido'::public."tipo_aviso_vinculo"
    WHERE public."perfil_con_pedidos"(caso."empresa_id", previa."cliente_id");
  END IF;
  UPDATE public."sesiones_operador" SET "reautenticada_en" = NULL WHERE "identificador_hash" = "hash_identificador";
  "resultado" := 'registrada';
  "estado" := public."estado_reclamo_operador"(caso."id");
  RETURN NEXT;
END;
$$;

-- Estado de los avisos de un caso para el soporte, sin destinatario ni identificador.
CREATE FUNCTION "avisos_reclamo_operador"("hash_identificador" text, "reclamo" integer)
RETURNS TABLE ("tipo" text, "estado" text, "intentos" integer, "fallo" text, "resuelto_en" timestamptz)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF public."operador_con_permiso"("hash_identificador", 'plataforma.reclamos.ver') IS NULL THEN
    RAISE EXCEPTION 'operador_sin_permiso' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN QUERY
  SELECT a."tipo"::text, a."estado"::text, a."intentos", a."ultimo_fallo"::text, a."resuelto_en"::timestamptz
  FROM public."avisos_correccion_vinculo" a
  WHERE a."reclamo_id" = "reclamo"
  ORDER BY a."id";
END;
$$;
REVOKE ALL ON FUNCTION "avisos_reclamo_operador"(text, integer) FROM PUBLIC;
