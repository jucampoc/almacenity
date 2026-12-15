-- Correcciones de vínculos (D176 y D179 a D182): segunda aprobación en todo cambio de cuenta de un perfil con pedidos,
-- también en el primer vínculo; retiro de una solicitud pendiente; avisos en una cola escrita en la misma transacción que
-- la corrección; y revisión del soporte si el contacto cambió alguna vez. Migración aditiva: no cambia vínculos, pedidos,
-- contactos ni solicitudes, y no crea avisos de correcciones anteriores.

-- Retiro de la solicitud (D179) y factor presentado al pedirla (D182). Solo la retira la cuenta que la pidió.
ALTER TABLE "solicitudes_separacion_perfil" ADD COLUMN "factor_verificado" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "solicitudes_separacion_perfil" ADD COLUMN "retirada_en" TIMESTAMPTZ(3);
ALTER TABLE "solicitudes_separacion_perfil" ADD COLUMN "retirada_por" INTEGER;
ALTER TABLE "solicitudes_separacion_perfil" ADD CONSTRAINT "solicitudes_separacion_perfil_retirada_check"
  CHECK (("retirada_en" IS NULL AND "retirada_por" IS NULL)
    OR ("retirada_en" >= "creado_en" AND "retirada_por" IS NOT NULL AND "retirada_por" = "usuario_id"));

-- Igual que antes, y además: una cuenta con un factor confirmado no puede pedirla sin presentarlo, y una solicitud admite
-- un único retiro mientras el soporte no la haya ejecutado. Una solicitud retirada ya no se confirma.
CREATE OR REPLACE FUNCTION "solicitudes_separacion_perfil_reglas"() RETURNS trigger LANGUAGE plpgsql
SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  valido boolean := false;
BEGIN
  IF TG_OP = 'INSERT' THEN
    valido := NEW."confirmada_en" IS NULL AND NEW."retirada_en" IS NULL
      AND (NEW."factor_verificado" OR NOT (
        EXISTS (
          SELECT 1 FROM public."mfa_totp_cuenta" t
          WHERE t."empresa_id" = NEW."empresa_id" AND t."usuario_id" = NEW."usuario_id" AND t."confirmado_en" IS NOT NULL)
        OR EXISTS (
          SELECT 1 FROM public."mfa_passkeys_cuenta" k
          WHERE k."empresa_id" = NEW."empresa_id" AND k."usuario_id" = NEW."usuario_id")));
  ELSIF TG_OP = 'UPDATE' THEN
    valido := OLD."retirada_en" IS NULL
      AND NEW."id" = OLD."id"
      AND NEW."empresa_id" = OLD."empresa_id"
      AND NEW."usuario_id" = OLD."usuario_id"
      AND NEW."cliente_id" = OLD."cliente_id"
      AND NEW."reautenticada_en" = OLD."reautenticada_en"
      AND NEW."factor_verificado" = OLD."factor_verificado"
      AND NEW."creado_en" = OLD."creado_en";
    IF valido AND NEW."retirada_en" IS NULL THEN
      valido := OLD."confirmada_en" IS NULL
        AND NEW."confirmada_en" = pg_catalog.now()::timestamptz(3)
        AND EXISTS (
          SELECT 1 FROM public."codigos_verificacion_cuenta" v
          WHERE v."empresa_id" = NEW."empresa_id" AND v."usuario_id" = NEW."usuario_id"
            AND v."proposito"::text = 'separacion_perfil' AND v."usado_en" = pg_catalog.now()::timestamptz(3)
            AND v."creado_en" >= OLD."creado_en");
    ELSIF valido THEN
      valido := NEW."retirada_en" = pg_catalog.now()::timestamptz(3)
        AND NEW."confirmada_en" IS NOT DISTINCT FROM OLD."confirmada_en"
        AND NOT EXISTS (
          SELECT 1 FROM public."correcciones_vinculo_operador" c
          WHERE c."solicitud_id" = NEW."id" AND public."estado_correccion_vinculo"(c."id") = 'separado');
    END IF;
  END IF;
  IF valido IS NOT TRUE THEN
    RAISE EXCEPTION 'solicitudes_separacion_perfil_reglas' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

-- Una corrección que esperaba aprobación queda retirada con su solicitud y ya no se puede aprobar.
CREATE OR REPLACE FUNCTION "estado_correccion_vinculo"("correccion" integer) RETURNS text
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE
    WHEN NOT c."requiere_segunda_aprobacion" OR a."decision" = 'aprobada'
      THEN CASE WHEN c."operacion" = 'revinculacion' THEN 'revinculado' ELSE 'separado' END
    WHEN a."decision" = 'rechazada' THEN 'rechazada'
    WHEN s."retirada_en" IS NOT NULL THEN 'retirada'
    ELSE 'por_aprobar' END
  FROM public."correcciones_vinculo_operador" c
  LEFT JOIN public."aprobaciones_correccion_operador" a ON a."correccion_id" = c."id"
  LEFT JOIN public."solicitudes_separacion_perfil" s ON s."id" = c."solicitud_id"
  WHERE c."id" = "correccion";
$$;

CREATE OR REPLACE FUNCTION "estado_solicitud_separacion"("solicitud" integer) RETURNS text
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  pedida record;
  resuelta text;
BEGIN
  SELECT s.*, c."usuario_id" = s."usuario_id" AND COALESCE(c."vinculo_separado_en" < s."creado_en", true) AS "vigente"
  INTO pedida
  FROM public."solicitudes_separacion_perfil" s
  JOIN public."clientes" c ON c."empresa_id" = s."empresa_id" AND c."id" = s."cliente_id"
  WHERE s."id" = "solicitud";
  SELECT public."estado_correccion_vinculo"(c."id") INTO resuelta
  FROM public."correcciones_vinculo_operador" c WHERE c."solicitud_id" = "solicitud" ORDER BY c."id" DESC LIMIT 1;
  IF resuelta = 'separado' THEN
    RETURN resuelta;
  END IF;
  IF pedida."retirada_en" IS NOT NULL THEN
    RETURN 'retirada';
  END IF;
  IF resuelta = 'por_aprobar' THEN
    RETURN resuelta;
  END IF;
  IF pedida."vigente" IS NOT TRUE THEN
    RETURN 'sin_efecto';
  END IF;
  PERFORM 1 FROM public."solicitudes_separacion_perfil" s
  WHERE s."empresa_id" = pedida."empresa_id" AND s."usuario_id" = pedida."usuario_id"
    AND s."cliente_id" = pedida."cliente_id" AND s."id" > pedida."id";
  IF FOUND THEN
    RETURN 'sin_efecto';
  END IF;
  RETURN CASE WHEN pedida."confirmada_en" IS NULL THEN 'sin_confirmar' ELSE 'confirmada' END;
END;
$$;

-- Cola de avisos (D180). La escribe la corrección en su misma transacción, uno por cuenta afectada, y la api los envía
-- después. No guarda el correo, el texto, códigos ni enlaces: el destinatario se lee al enviar. Un aviso fallido no
-- cambia la corrección.
CREATE TYPE "tipo_aviso_vinculo" AS ENUM ('perfil_separado', 'perfil_recibido');
CREATE TYPE "estado_aviso_vinculo" AS ENUM ('pendiente', 'enviado', 'no_entregado');
CREATE TYPE "fallo_aviso_vinculo" AS ENUM ('sin_correo_verificado', 'envio_fallido');

CREATE UNIQUE INDEX "correcciones_vinculo_operador_empresa_id_id_key" ON "correcciones_vinculo_operador"("empresa_id", "id");

CREATE TABLE "avisos_correccion_vinculo" (
    "id" SERIAL NOT NULL,
    "empresa_id" INTEGER NOT NULL,
    "correccion_id" INTEGER NOT NULL,
    "usuario_id" INTEGER NOT NULL,
    "tipo" "tipo_aviso_vinculo" NOT NULL,
    "estado" "estado_aviso_vinculo" NOT NULL DEFAULT 'pendiente',
    "intentos" INTEGER NOT NULL DEFAULT 0,
    "proximo_intento_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ultimo_fallo" "fallo_aviso_vinculo",
    "resuelto_en" TIMESTAMPTZ(3),
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "avisos_correccion_vinculo_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "avisos_correccion_vinculo_correccion_id_tipo_key" ON "avisos_correccion_vinculo"("correccion_id", "tipo");
CREATE INDEX "avisos_correccion_vinculo_empresa_id_correccion_id_idx" ON "avisos_correccion_vinculo"("empresa_id", "correccion_id");
CREATE INDEX "avisos_correccion_vinculo_estado_proximo_intento_en_idx"
  ON "avisos_correccion_vinculo"("estado", "proximo_intento_en");
ALTER TABLE "avisos_correccion_vinculo" ADD CONSTRAINT "avisos_correccion_vinculo_empresa_id_fkey"
  FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "avisos_correccion_vinculo" ADD CONSTRAINT "avisos_correccion_vinculo_correccion_id_fkey"
  FOREIGN KEY ("empresa_id", "correccion_id") REFERENCES "correcciones_vinculo_operador"("empresa_id", "id")
  ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "avisos_correccion_vinculo" ADD CONSTRAINT "avisos_correccion_vinculo_estado_check" CHECK (
  "intentos" >= 0
  AND CASE "estado"
    WHEN 'pendiente' THEN "resuelto_en" IS NULL
    WHEN 'enviado' THEN "resuelto_en" IS NOT NULL AND "ultimo_fallo" IS NULL AND "intentos" > 0
    ELSE "resuelto_en" IS NOT NULL AND "ultimo_fallo" IS NOT NULL AND "intentos" > 0 END);

-- Solo nacen de una corrección ejecutada y para sus cuentas: por eso usuario_id no necesita llave foránea, igual que las
-- cuentas de la corrección. Se comprueba después de las llaves foráneas.
CREATE FUNCTION "avisos_correccion_vinculo_alta"() RETURNS trigger LANGUAGE plpgsql
SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF NEW."estado" <> 'pendiente' OR NEW."intentos" <> 0 OR NOT EXISTS (
    SELECT 1 FROM public."correcciones_vinculo_operador" c
    WHERE c."empresa_id" = NEW."empresa_id" AND c."id" = NEW."correccion_id"
      AND public."estado_correccion_vinculo"(c."id") IN ('separado', 'revinculado')
      AND NEW."usuario_id" = CASE NEW."tipo"
        WHEN 'perfil_separado' THEN c."cuenta_separada_id" ELSE c."cuenta_destino_id" END
  ) THEN
    RAISE EXCEPTION 'avisos_correccion_vinculo_alta' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NULL;
END;
$$;
CREATE TRIGGER "avisos_correccion_vinculo_alta"
AFTER INSERT ON "avisos_correccion_vinculo"
FOR EACH ROW EXECUTE FUNCTION "avisos_correccion_vinculo_alta"();

-- Un aviso resuelto no cambia ni se borra, y sus datos de origen son fijos.
CREATE FUNCTION "avisos_correccion_vinculo_reglas"() RETURNS trigger LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF OLD."estado" = 'pendiente'
       AND (NEW."id", NEW."empresa_id", NEW."correccion_id", NEW."usuario_id", NEW."tipo", NEW."creado_en")
         = (OLD."id", OLD."empresa_id", OLD."correccion_id", OLD."usuario_id", OLD."tipo", OLD."creado_en")
       AND NEW."intentos" BETWEEN OLD."intentos" AND OLD."intentos" + 1 THEN
      RETURN NEW;
    END IF;
  END IF;
  RAISE EXCEPTION 'avisos_correccion_vinculo_reglas' USING ERRCODE = 'check_violation';
END;
$$;
CREATE TRIGGER "avisos_correccion_vinculo_reglas"
BEFORE UPDATE OR DELETE ON "avisos_correccion_vinculo"
FOR EACH ROW EXECUTE FUNCTION "avisos_correccion_vinculo_reglas"();

ALTER TABLE "avisos_correccion_vinculo" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "avisos_correccion_vinculo" FORCE ROW LEVEL SECURITY;
CREATE POLICY "avisos_correccion_vinculo_empresa" ON "avisos_correccion_vinculo"
  USING ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int)
  WITH CHECK ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int);

-- Identificadores de las empresas con avisos por enviar. Es lo único que la api consulta sin empresa: cada aviso se lee y
-- se envía dentro de la suya.
CREATE FUNCTION "empresas_con_avisos_pendientes"() RETURNS SETOF integer
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT DISTINCT a."empresa_id" FROM public."avisos_correccion_vinculo" a
  WHERE a."estado" = 'pendiente' AND a."proximo_intento_en" <= pg_catalog.now()
  ORDER BY 1;
$$;
REVOKE ALL ON FUNCTION "empresas_con_avisos_pendientes"() FROM PUBLIC;

-- Igual que antes, y en la misma transacción deja un aviso pendiente por cada cuenta afectada (D180).
CREATE OR REPLACE FUNCTION "ejecutar_correccion_operador"("correccion" integer) RETURNS void
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  previa record;
BEGIN
  SELECT c.* INTO previa FROM public."correcciones_vinculo_operador" c WHERE c."id" = "correccion";
  IF previa."cuenta_separada_id" IS NOT NULL THEN
    PERFORM public."separar_perfil_operador"(previa."empresa_id", previa."cuenta_separada_id", previa."cliente_id");
  END IF;
  IF previa."operacion" = 'revinculacion' THEN
    PERFORM public."vincular_reclamo_operador"(previa."empresa_id", previa."cuenta_destino_id", previa."cliente_id");
  END IF;
  INSERT INTO public."avisos_correccion_vinculo" ("empresa_id", "correccion_id", "usuario_id", "tipo")
  SELECT previa."empresa_id", previa."id", f."cuenta", f."tipo"::public."tipo_aviso_vinculo"
  FROM (VALUES (previa."cuenta_separada_id", 'perfil_separado'), (previa."cuenta_destino_id", 'perfil_recibido'))
    AS f ("cuenta", "tipo")
  WHERE f."cuenta" IS NOT NULL;
END;
$$;

-- Todo cambio de cuenta de un perfil con pedidos exige otra persona (D176), también el primer vínculo y aunque el
-- contacto haya cambiado. Conserva su nombre por los llamados de la revisión ordinaria.
CREATE OR REPLACE FUNCTION "reclamo_junta_historiales"("empresa" integer, "cuenta" integer, "perfil" integer) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT public."perfil_con_pedidos"("empresa", "perfil");
$$;

CREATE FUNCTION "revisiones_reclamo_operador_alta"() RETURNS trigger LANGUAGE plpgsql
SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF NEW."decision" = 'vincular' AND NOT NEW."requiere_segunda_aprobacion"
     AND public."perfil_con_pedidos"(NEW."empresa_id", NEW."cliente_id") THEN
    RAISE EXCEPTION 'revisiones_reclamo_operador_alta' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER "revisiones_reclamo_operador_alta"
BEFORE INSERT ON "revisiones_reclamo_operador"
FOR EACH ROW EXECUTE FUNCTION "revisiones_reclamo_operador_alta"();

-- Cambios de vínculo admitidos en un perfil existente, igual que antes salvo lo siguiente: un perfil sin cuenta que tiene
-- pedidos (D176) o cuyo contacto cambió alguna vez (D181) solo se vincula con una revisión completa del soporte, y con
-- pedidos ninguna decisión de una sola persona vale.
CREATE OR REPLACE FUNCTION "clientes_vinculo"() RETURNS trigger LANGUAGE plpgsql
SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  valido boolean;
  ahora timestamptz(3) := pg_catalog.now();
  con_pedidos boolean;
BEGIN
  IF NEW."usuario_id" IS NOT DISTINCT FROM OLD."usuario_id"
     AND NEW."vinculo_separado_en" IS NOT DISTINCT FROM OLD."vinculo_separado_en" THEN
    RETURN NEW;
  END IF;
  con_pedidos := public."perfil_con_pedidos"(NEW."empresa_id", NEW."id");
  IF OLD."usuario_id" IS NULL THEN
    valido := NEW."usuario_id" IS NOT NULL
      AND NEW."correo_contacto_verificado_en" IS NOT NULL
      AND NEW."vinculo_separado_en" IS NOT DISTINCT FROM OLD."vinculo_separado_en";
    IF valido AND OLD."vinculo_separado_en" IS NOT NULL THEN
      valido := EXISTS (
        SELECT 1
        FROM public."correcciones_vinculo_operador" c
        LEFT JOIN public."aprobaciones_correccion_operador" a ON a."correccion_id" = c."id"
        WHERE c."empresa_id" = NEW."empresa_id" AND c."cliente_id" = NEW."id" AND c."operacion" = 'revinculacion'
          AND c."cuenta_destino_id" = NEW."usuario_id"
          AND ((NOT con_pedidos AND NOT c."requiere_segunda_aprobacion" AND c."propuesta_en" = ahora)
            OR (c."requiere_segunda_aprobacion" AND a."decision" = 'aprobada' AND a."resuelta_en" = ahora)));
    ELSIF valido AND (con_pedidos OR EXISTS (
      SELECT 1 FROM public."cambios_correo_contacto" h
      WHERE h."empresa_id" = NEW."empresa_id" AND h."cliente_id" = NEW."id"
    )) THEN
      valido := EXISTS (
        SELECT 1
        FROM public."revisiones_reclamo_operador" r
        JOIN public."reclamos_perfil_cliente" c ON c."empresa_id" = r."empresa_id" AND c."id" = r."reclamo_id"
        LEFT JOIN public."aprobaciones_reclamo_operador" a ON a."revision_id" = r."id"
        WHERE r."empresa_id" = NEW."empresa_id" AND r."cliente_id" = NEW."id" AND r."decision" = 'vincular'
          AND c."usuario_id" = NEW."usuario_id"
          AND ((NOT con_pedidos AND NOT r."requiere_segunda_aprobacion" AND r."revisada_en" = ahora)
            OR (r."requiere_segunda_aprobacion" AND a."decision" = 'aprobada' AND a."resuelta_en" = ahora)));
    END IF;
  ELSE
    valido := NEW."usuario_id" IS NULL
      AND NEW."correo_contacto_verificado_en" IS NULL
      AND NEW."vinculo_separado_en" IS NOT DISTINCT FROM ahora
      AND EXISTS (
        SELECT 1
        FROM public."correcciones_vinculo_operador" c
        LEFT JOIN public."aprobaciones_correccion_operador" a ON a."correccion_id" = c."id"
        WHERE c."empresa_id" = NEW."empresa_id" AND c."cliente_id" = NEW."id"
          AND c."operacion" IN ('separacion_solicitada', 'revinculacion')
          AND c."cuenta_separada_id" = OLD."usuario_id"
          AND ((NOT con_pedidos AND NOT c."requiere_segunda_aprobacion" AND c."propuesta_en" = ahora)
            OR (c."requiere_segunda_aprobacion" AND a."decision" = 'aprobada' AND a."resuelta_en" = ahora)));
  END IF;
  IF NOT valido THEN
    RAISE EXCEPTION 'clientes_vinculo' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

-- Igual que antes, pero el caso registra que exige la segunda aprobación siempre que el perfil tenga pedidos (D176).
CREATE OR REPLACE FUNCTION "registrar_cambio_correo_contacto"() RETURNS trigger LANGUAGE plpgsql
SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  codigo record;
  actor integer := NULLIF(pg_catalog.current_setting('app.actor_id', true), '')::integer;
  en_curso boolean;
  segunda boolean;
BEGIN
  IF NEW."correo_contacto" IS NOT DISTINCT FROM OLD."correo_contacto" THEN
    RETURN NULL;
  END IF;
  en_curso := EXISTS (
    SELECT 1 FROM public."reclamos_perfil_cliente" r
    WHERE r."empresa_id" = NEW."empresa_id" AND r."usuario_id" IS DISTINCT FROM NEW."usuario_id"
      AND (r."cliente_id" = NEW."id" OR EXISTS (
        SELECT 1 FROM public."evidencias_reclamo_perfil" e WHERE e."reclamo_id" = r."id" AND e."cliente_id" = NEW."id"))
      AND public."estado_reclamo_operador"(r."id") IN ('pendiente', 'por_aprobar'));
  segunda := public."perfil_con_pedidos"(NEW."empresa_id", NEW."id");
  FOR codigo IN
    UPDATE public."codigos_verificacion_cuenta" v
    SET "invalidado_en" = pg_catalog.now(), "actualizado_en" = pg_catalog.now()
    WHERE v."empresa_id" = NEW."empresa_id" AND v."cliente_id" = NEW."id" AND v."proposito"::text = 'reclamo_perfil'
      AND v."usado_en" IS NULL AND v."invalidado_en" IS NULL
    RETURNING v."usuario_id", v."correo", v."vence_en"
  LOOP
    CONTINUE WHEN codigo."vence_en" <= pg_catalog.now();
    en_curso := true;
    INSERT INTO public."reclamos_perfil_cliente"
      ("empresa_id", "usuario_id", "cliente_id", "correo_declarado", "motivo", "requiere_segunda_aprobacion", "origen")
    VALUES (NEW."empresa_id", codigo."usuario_id", NEW."id", codigo."correo", 'conflicto', segunda, 'compra')
    ON CONFLICT DO NOTHING;
  END LOOP;
  INSERT INTO public."cambios_correo_contacto"
    ("empresa_id", "cliente_id", "autor", "cambiado_por", "anterior_enmascarado", "nuevo_enmascarado", "durante_reclamo",
     "creado_en", "actualizado_en")
  VALUES (NEW."empresa_id", NEW."id",
    (CASE WHEN actor IS NULL THEN 'desconocido' WHEN actor = NEW."usuario_id" THEN 'titular' ELSE 'personal' END)
      ::public."autor_cambio_contacto",
    actor, public."enmascarar_correo"(OLD."correo_contacto"), public."enmascarar_correo"(NEW."correo_contacto"),
    en_curso, pg_catalog.now(), pg_catalog.now());
  RETURN NULL;
END;
$$;

-- Consultas del soporte: la solicitud muestra su retiro y si se presentó un factor; la corrección, el estado de sus
-- avisos, sin destinatario.
DROP FUNCTION "consultar_solicitudes_separacion_operador"(text, integer, text, integer, integer);
CREATE FUNCTION "consultar_solicitudes_separacion_operador"(
  "hash_identificador" text, "solicitud" integer, "estado_pedido" text, "limite" integer, "salto" integer
) RETURNS TABLE ("id" integer, "empresa" text, "estado" text, "solicitada_en" timestamptz, "reautenticada_en" timestamptz,
  "confirmada_en" timestamptz, "retirada_en" timestamptz, "con_factor" boolean, "con_pedidos" boolean, "impedimento" text, "total" integer)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF public."operador_con_permiso"("hash_identificador", 'plataforma.reclamos.ver') IS NULL THEN
    RAISE EXCEPTION 'operador_sin_permiso' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN QUERY
  SELECT s."id", e."nombre", f."estado", s."creado_en"::timestamptz, s."reautenticada_en"::timestamptz,
    s."confirmada_en"::timestamptz, s."retirada_en"::timestamptz, s."factor_verificado",
    public."perfil_con_pedidos"(s."empresa_id", s."cliente_id"),
    CASE WHEN f."estado" NOT IN ('separado', 'retirada') THEN public."impedimento_separacion_solicitada"(s."id") END,
    (pg_catalog.count(*) OVER ())::integer
  FROM public."solicitudes_separacion_perfil" s
  CROSS JOIN LATERAL (SELECT public."estado_solicitud_separacion"(s."id") AS "estado") f
  JOIN public."empresas" e ON e."id" = s."empresa_id"
  WHERE ("solicitud" IS NULL OR s."id" = "solicitud")
    AND ("estado_pedido" IS NULL OR f."estado" = "estado_pedido")
  ORDER BY s."creado_en", s."id"
  LIMIT LEAST(GREATEST("limite", 1), 100) OFFSET GREATEST("salto", 0);
END;
$$;

CREATE FUNCTION "avisos_correccion_operador"("hash_identificador" text, "correccion" integer)
RETURNS TABLE ("tipo" text, "estado" text, "intentos" integer, "fallo" text, "resuelto_en" timestamptz)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF public."operador_con_permiso"("hash_identificador", 'plataforma.reclamos.ver') IS NULL THEN
    RAISE EXCEPTION 'operador_sin_permiso' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN QUERY
  SELECT a."tipo"::text, a."estado"::text, a."intentos", a."ultimo_fallo"::text, a."resuelto_en"::timestamptz
  FROM public."avisos_correccion_vinculo" a
  WHERE a."correccion_id" = "correccion"
  ORDER BY a."id";
END;
$$;

REVOKE ALL ON FUNCTION "consultar_solicitudes_separacion_operador"(text, integer, text, integer, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION "avisos_correccion_operador"(text, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION "solicitudes_separacion_perfil_reglas"() FROM PUBLIC;
REVOKE ALL ON FUNCTION "avisos_correccion_vinculo_alta"() FROM PUBLIC;
REVOKE ALL ON FUNCTION "revisiones_reclamo_operador_alta"() FROM PUBLIC;
