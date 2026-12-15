-- Una cuenta de cliente tiene un solo perfil por empresa (D174). El reclamo ordinario ya no separa perfiles: un vínculo
-- equivocado solo lo corrige el soporte central con una operación aparte, que separa el perfil de la cuenta y no toca
-- pedidos ni otros perfiles. Migración aditiva: no cambia ningún vínculo existente.

-- Un perfil que el soporte separó no vuelve a vincularse solo: todo reclamo posterior pasa por el soporte.
ALTER TABLE "clientes" ADD COLUMN "vinculo_separado_en" TIMESTAMPTZ(3);

CREATE TABLE "correcciones_vinculo_operador" (
    "id" SERIAL NOT NULL,
    "empresa_id" INTEGER NOT NULL,
    "reclamo_id" INTEGER NOT NULL,
    "evidencia_id" INTEGER NOT NULL,
    "cliente_id" INTEGER NOT NULL,
    "cuenta_separada_id" INTEGER NOT NULL,
    "motivo" TEXT NOT NULL,
    "requiere_segunda_aprobacion" BOOLEAN NOT NULL,
    "propuesta_por" INTEGER NOT NULL,
    "propuesta_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "correcciones_vinculo_operador_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "correcciones_vinculo_operador_empresa_id_reclamo_id_idx" ON "correcciones_vinculo_operador"("empresa_id", "reclamo_id");
CREATE INDEX "correcciones_vinculo_operador_cliente_id_idx" ON "correcciones_vinculo_operador"("cliente_id");
CREATE INDEX "correcciones_vinculo_operador_propuesta_por_idx" ON "correcciones_vinculo_operador"("propuesta_por");
ALTER TABLE "correcciones_vinculo_operador" ADD CONSTRAINT "correcciones_vinculo_operador_empresa_id_fkey"
  FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "correcciones_vinculo_operador" ADD CONSTRAINT "correcciones_vinculo_operador_evidencia_id_fkey"
  FOREIGN KEY ("empresa_id", "reclamo_id", "evidencia_id")
  REFERENCES "evidencias_reclamo_perfil"("empresa_id", "reclamo_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "correcciones_vinculo_operador" ADD CONSTRAINT "correcciones_vinculo_operador_propuesta_por_fkey"
  FOREIGN KEY ("propuesta_por") REFERENCES "operadores_plataforma"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "correcciones_vinculo_operador" ADD CONSTRAINT "correcciones_vinculo_operador_motivo_check"
  CHECK ("motivo" = btrim("motivo") AND char_length("motivo") BETWEEN 10 AND 500);

CREATE TABLE "aprobaciones_correccion_operador" (
    "id" SERIAL NOT NULL,
    "correccion_id" INTEGER NOT NULL,
    "decision" "decision_aprobacion_reclamo" NOT NULL,
    "motivo" TEXT NOT NULL,
    "resuelta_por" INTEGER NOT NULL,
    "resuelta_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "aprobaciones_correccion_operador_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "aprobaciones_correccion_operador_correccion_id_key" ON "aprobaciones_correccion_operador"("correccion_id");
CREATE INDEX "aprobaciones_correccion_operador_resuelta_por_idx" ON "aprobaciones_correccion_operador"("resuelta_por");
ALTER TABLE "aprobaciones_correccion_operador" ADD CONSTRAINT "aprobaciones_correccion_operador_correccion_id_fkey"
  FOREIGN KEY ("correccion_id") REFERENCES "correcciones_vinculo_operador"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "aprobaciones_correccion_operador" ADD CONSTRAINT "aprobaciones_correccion_operador_resuelta_por_fkey"
  FOREIGN KEY ("resuelta_por") REFERENCES "operadores_plataforma"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "aprobaciones_correccion_operador" ADD CONSTRAINT "aprobaciones_correccion_operador_motivo_check"
  CHECK ("motivo" = btrim("motivo") AND char_length("motivo") BETWEEN 10 AND 500);

CREATE TRIGGER "correcciones_vinculo_operador_inmutables"
BEFORE UPDATE OR DELETE ON "correcciones_vinculo_operador"
FOR EACH ROW EXECUTE FUNCTION "auditoria_reclamos_operador_inmutable"();
CREATE TRIGGER "aprobaciones_correccion_operador_inmutables"
BEFORE UPDATE OR DELETE ON "aprobaciones_correccion_operador"
FOR EACH ROW EXECUTE FUNCTION "auditoria_reclamos_operador_inmutable"();

-- Quien propone la corrección no puede aprobarla (D96, D171, D174).
CREATE FUNCTION "aprobaciones_correccion_operador_separacion"() RETURNS trigger LANGUAGE plpgsql
SET search_path = public, pg_temp AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM "correcciones_vinculo_operador" c
    WHERE c."id" = NEW."correccion_id" AND c."requiere_segunda_aprobacion" AND c."propuesta_por" <> NEW."resuelta_por"
  ) THEN
    RAISE EXCEPTION 'aprobaciones_correccion_operador_separacion' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER "aprobaciones_correccion_operador_separacion"
BEFORE INSERT ON "aprobaciones_correccion_operador"
FOR EACH ROW EXECUTE FUNCTION "aprobaciones_correccion_operador_separacion"();

ALTER TABLE "correcciones_vinculo_operador" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "correcciones_vinculo_operador" FORCE ROW LEVEL SECURITY;
CREATE POLICY "correcciones_vinculo_operador_empresa" ON "correcciones_vinculo_operador"
  USING ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int)
  WITH CHECK ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int);

-- Los privilegios por omisión dan acceso a la api en cada tabla nueva: se retiran en las de operadores.
DO $$
DECLARE
  concedido record;
BEGIN
  FOR concedido IN
    SELECT DISTINCT c.relkind AS tipo, c.oid::regclass::text AS objeto, a.grantee::regrole::text AS rol
    FROM pg_class c
    CROSS JOIN LATERAL aclexplode(c.relacl) a
    WHERE c.oid IN (
        '"correcciones_vinculo_operador"'::regclass, '"correcciones_vinculo_operador_id_seq"'::regclass,
        '"aprobaciones_correccion_operador"'::regclass, '"aprobaciones_correccion_operador_id_seq"'::regclass)
      AND a.grantee <> 0
      AND a.grantee <> c.relowner
  LOOP
    EXECUTE format('REVOKE ALL ON %s %s FROM %s',
      CASE WHEN concedido.tipo = 'S' THEN 'SEQUENCE' ELSE 'TABLE' END, concedido.objeto, concedido.rol);
  END LOOP;
END
$$;

-- Cambios de vínculo admitidos en un perfil existente:
--   sin cuenta -> cuenta: con el contacto verificado y, si el soporte lo separó antes, solo con su aprobación ordinaria;
--   cuenta -> sin cuenta: solo en la transacción que completa una corrección excepcional de ese mismo vínculo;
--   cuenta -> otra cuenta: nunca (D174).
CREATE OR REPLACE FUNCTION "clientes_vinculo"() RETURNS trigger LANGUAGE plpgsql
SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  valido boolean;
BEGIN
  IF NEW."usuario_id" IS NOT DISTINCT FROM OLD."usuario_id"
     AND NEW."vinculo_separado_en" IS NOT DISTINCT FROM OLD."vinculo_separado_en" THEN
    RETURN NEW;
  END IF;
  IF OLD."usuario_id" IS NULL THEN
    valido := NEW."usuario_id" IS NOT NULL
      AND NEW."correo_contacto_verificado_en" IS NOT NULL
      AND NEW."vinculo_separado_en" IS NOT DISTINCT FROM OLD."vinculo_separado_en"
      AND (OLD."vinculo_separado_en" IS NULL OR EXISTS (
        SELECT 1
        FROM public."revisiones_reclamo_operador" r
        JOIN public."reclamos_perfil_cliente" c ON c."empresa_id" = r."empresa_id" AND c."id" = r."reclamo_id"
        LEFT JOIN public."aprobaciones_reclamo_operador" a ON a."revision_id" = r."id"
        WHERE r."empresa_id" = NEW."empresa_id" AND r."cliente_id" = NEW."id" AND r."decision" = 'vincular'
          AND r."cuenta_anterior_id" IS NULL AND c."usuario_id" = NEW."usuario_id"
          AND ((NOT r."requiere_segunda_aprobacion" AND r."revisada_en" = pg_catalog.now()::timestamptz(3))
            OR (r."requiere_segunda_aprobacion" AND a."decision" = 'aprobada'
              AND a."resuelta_en" = pg_catalog.now()::timestamptz(3)))));
  ELSE
    valido := NEW."usuario_id" IS NULL
      AND NEW."correo_contacto_verificado_en" IS NULL
      AND NEW."vinculo_separado_en" IS NOT DISTINCT FROM pg_catalog.now()::timestamptz(3)
      AND EXISTS (
        SELECT 1
        FROM public."correcciones_vinculo_operador" c
        LEFT JOIN public."aprobaciones_correccion_operador" a ON a."correccion_id" = c."id"
        WHERE c."empresa_id" = NEW."empresa_id" AND c."cliente_id" = NEW."id"
          AND c."cuenta_separada_id" = OLD."usuario_id"
          AND ((NOT c."requiere_segunda_aprobacion" AND c."propuesta_en" = pg_catalog.now()::timestamptz(3))
            OR (c."requiere_segunda_aprobacion" AND a."decision" = 'aprobada'
              AND a."resuelta_en" = pg_catalog.now()::timestamptz(3))));
  END IF;
  IF NOT valido THEN
    RAISE EXCEPTION 'clientes_vinculo' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER "clientes_vinculo" ON "clientes";
CREATE TRIGGER "clientes_vinculo"
BEFORE UPDATE OF "usuario_id", "vinculo_separado_en" ON "clientes"
FOR EACH ROW EXECUTE FUNCTION "clientes_vinculo"();

-- Un perfil con pedidos que el soporte separó de una cuenta conserva su historial: volver a vincularlo también exige la
-- segunda aprobación de D96.
CREATE OR REPLACE FUNCTION "reclamo_junta_historiales"("empresa" integer, "cuenta" integer, "perfil" integer) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (SELECT 1 FROM public."pedidos" p WHERE p."empresa_id" = "empresa" AND p."cliente_id" = "perfil")
    AND (
      EXISTS (
        SELECT 1 FROM public."clientes" c
        WHERE c."empresa_id" = "empresa" AND c."id" = "perfil"
          AND (c."usuario_id" <> "cuenta" OR c."vinculo_separado_en" IS NOT NULL))
      OR EXISTS (
        SELECT 1 FROM public."clientes" c
        JOIN public."pedidos" p ON p."empresa_id" = c."empresa_id" AND p."cliente_id" = c."id"
        WHERE c."empresa_id" = "empresa" AND c."usuario_id" = "cuenta" AND c."id" <> "perfil"));
$$;

-- Igual que antes, pero un perfil que es de otra cuenta ya no se vincula con la revisión ordinaria (D174).
CREATE OR REPLACE FUNCTION "impedimento_vinculo_reclamo"("empresa" integer, "cuenta" integer, "perfil" integer, "correo" text)
RETURNS text
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  destino record;
BEGIN
  PERFORM 1 FROM public."empresas" e
  WHERE e."id" = "empresa" AND e."activa" AND e."estado_operativo" = 'activa';
  IF NOT FOUND THEN
    RETURN 'empresa_no_disponible';
  END IF;
  PERFORM 1 FROM public."usuarios" u
  WHERE u."empresa_id" = "empresa" AND u."id" = "cuenta" AND u."clase" = 'cliente' AND u."activo"
    AND u."activada_en" IS NOT NULL AND u."correo_verificado_en" IS NOT NULL;
  IF NOT FOUND THEN
    RETURN 'cuenta_no_disponible';
  END IF;
  SELECT c."usuario_id", c."activo", c."correo_contacto" INTO destino
  FROM public."clientes" c WHERE c."empresa_id" = "empresa" AND c."id" = "perfil";
  IF NOT FOUND OR NOT destino."activo" THEN
    RETURN 'perfil_no_disponible';
  END IF;
  IF destino."usuario_id" = "cuenta" THEN
    RETURN 'ya_vinculado';
  END IF;
  PERFORM 1 FROM public."clientes" c WHERE c."empresa_id" = "empresa" AND c."usuario_id" = "cuenta";
  IF FOUND THEN
    RETURN 'cuenta_con_perfil';
  END IF;
  IF destino."usuario_id" IS NOT NULL THEN
    RETURN 'perfil_de_otra_cuenta';
  END IF;
  IF "correo" IS NULL OR destino."correo_contacto" IS DISTINCT FROM "correo" THEN
    RETURN 'contacto_cambiado';
  END IF;
  PERFORM 1 FROM public."clientes" c
  WHERE c."empresa_id" = "empresa" AND c."correo_contacto" = "correo" AND c."id" <> "perfil";
  IF FOUND THEN
    RETURN 'contacto_repetido';
  END IF;
  RETURN NULL;
END;
$$;

-- Igual que antes, pero una prueba posterior también reabre un caso vinculado: solo puede existir si el soporte separó
-- después ese vínculo, porque una cuenta con perfil no puede reclamar.
CREATE OR REPLACE FUNCTION "estado_reclamo_operador"("reclamo" integer) RETURNS text
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  ultima record;
  cerrado text;
BEGIN
  SELECT r."decision", r."requiere_segunda_aprobacion", COALESCE(a."resuelta_en", r."revisada_en") AS "decidida_en",
    a."decision" AS "aprobacion" INTO ultima
  FROM public."revisiones_reclamo_operador" r
  LEFT JOIN public."aprobaciones_reclamo_operador" a ON a."revision_id" = r."id"
  WHERE r."reclamo_id" = "reclamo"
  ORDER BY r."id" DESC LIMIT 1;
  IF NOT FOUND THEN
    RETURN 'pendiente';
  END IF;
  IF ultima."decision" = 'no_resuelto' THEN
    cerrado := 'no_resuelto';
  ELSIF NOT ultima."requiere_segunda_aprobacion" OR ultima."aprobacion" = 'aprobada' THEN
    cerrado := 'vinculado';
  ELSE
    RETURN CASE WHEN ultima."aprobacion" IS NULL THEN 'por_aprobar' ELSE 'pendiente' END;
  END IF;
  PERFORM 1 FROM public."evidencias_reclamo_perfil" e
  WHERE e."reclamo_id" = "reclamo" AND e."demostrada_en" > ultima."decidida_en";
  RETURN CASE WHEN FOUND THEN 'pendiente' ELSE cerrado END;
END;
$$;

-- Funciones internas de la corrección, sin EXECUTE para ningún rol.

CREATE FUNCTION "estado_correccion_vinculo"("correccion" integer) RETURNS text
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE
    WHEN NOT c."requiere_segunda_aprobacion" OR a."decision" = 'aprobada' THEN 'separado'
    WHEN a."decision" = 'rechazada' THEN 'rechazada'
    ELSE 'por_aprobar' END
  FROM public."correcciones_vinculo_operador" c
  LEFT JOIN public."aprobaciones_correccion_operador" a ON a."correccion_id" = c."id"
  WHERE c."id" = "correccion";
$$;

-- Motivo por el que la prueba no permite separar ahora el perfil de su cuenta, o NULL.
CREATE FUNCTION "impedimento_correccion_vinculo"("reclamo" integer, "evidencia" integer) RETURNS text
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  caso record;
BEGIN
  SELECT c."empresa_id", c."usuario_id" AS "reclamante", c."correo_declarado", p."id" AS "perfil",
    p."usuario_id" AS "cuenta", p."correo_contacto", e."activa" AND e."estado_operativo" = 'activa' AS "disponible"
  INTO caso
  FROM public."evidencias_reclamo_perfil" v
  JOIN public."reclamos_perfil_cliente" c ON c."empresa_id" = v."empresa_id" AND c."id" = v."reclamo_id"
  JOIN public."clientes" p ON p."empresa_id" = v."empresa_id" AND p."id" = v."cliente_id"
  JOIN public."empresas" e ON e."id" = v."empresa_id"
  WHERE v."id" = "evidencia" AND v."reclamo_id" = "reclamo";
  IF NOT FOUND THEN
    RETURN 'caso_cambiado';
  END IF;
  IF NOT caso."disponible" THEN
    RETURN 'empresa_no_disponible';
  END IF;
  IF caso."cuenta" IS NULL OR caso."cuenta" = caso."reclamante" THEN
    RETURN 'sin_otra_cuenta';
  END IF;
  IF caso."correo_contacto" IS DISTINCT FROM caso."correo_declarado" THEN
    RETURN 'contacto_cambiado';
  END IF;
  PERFORM 1 FROM public."clientes" c
  WHERE c."empresa_id" = caso."empresa_id" AND c."correo_contacto" = caso."correo_declarado" AND c."id" <> caso."perfil";
  IF FOUND THEN
    RETURN 'contacto_repetido';
  END IF;
  PERFORM 1 FROM public."correcciones_vinculo_operador" c
  WHERE c."evidencia_id" = "evidencia" AND public."estado_correccion_vinculo"(c."id") = 'separado';
  IF FOUND THEN
    RETURN 'prueba_usada';
  END IF;
  RETURN NULL;
END;
$$;

-- Separa el perfil de la cuenta. Los pedidos siguen en el perfil, la cuenta queda sin perfil y se retira la autorización
-- de promociones que esa persona dio para él (D166).
CREATE FUNCTION "separar_perfil_operador"("empresa" integer, "cuenta" integer, "perfil" integer) RETURNS void
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  UPDATE public."clientes"
  SET "usuario_id" = NULL, "correo_contacto_verificado_en" = NULL, "vinculo_separado_en" = pg_catalog.now(),
    "actualizado_en" = pg_catalog.now()
  WHERE "empresa_id" = "empresa" AND "id" = "perfil" AND "usuario_id" = "cuenta";
  IF NOT FOUND THEN
    RAISE EXCEPTION 'separar_perfil_operador' USING ERRCODE = 'check_violation';
  END IF;
  UPDATE public."autorizaciones_promociones"
  SET "retirada_en" = pg_catalog.now(), "actualizado_en" = pg_catalog.now()
  WHERE "empresa_id" = "empresa" AND "cliente_id" = "perfil" AND "retirada_en" IS NULL;
END;
$$;

REVOKE ALL ON FUNCTION "estado_correccion_vinculo"(integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION "impedimento_correccion_vinculo"(integer, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION "separar_perfil_operador"(integer, integer, integer) FROM PUBLIC;

-- Consulta de correcciones sin contactos, pedidos ni identificadores de cuentas o perfiles.
CREATE FUNCTION "consultar_correcciones_vinculo_operador"(
  "hash_identificador" text, "correccion" integer, "reclamo" integer, "estado_pedido" text, "limite" integer, "salto" integer
) RETURNS TABLE ("id" integer, "reclamo_id" integer, "empresa" text, "estado" text, "motivo" text, "evidencia_tipo" text,
  "evidencia_en" timestamptz, "requiere_segunda_aprobacion" boolean, "propuesta_por" text, "propuesta_en" timestamptz,
  "propia" boolean, "impedimento" text, "aprobacion" text, "motivo_aprobacion" text, "aprobacion_por" text,
  "aprobacion_en" timestamptz, "total" integer)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  operador integer;
BEGIN
  operador := public."operador_con_permiso"("hash_identificador", 'plataforma.reclamos.ver');
  IF operador IS NULL THEN
    RAISE EXCEPTION 'operador_sin_permiso' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN QUERY
  SELECT c."id", c."reclamo_id", e."nombre", s."estado", c."motivo", v."tipo"::text, v."demostrada_en"::timestamptz,
    c."requiere_segunda_aprobacion", o."nombre", c."propuesta_en"::timestamptz, c."propuesta_por" = operador,
    CASE WHEN s."estado" = 'por_aprobar'
      THEN public."impedimento_correccion_vinculo"(c."reclamo_id", c."evidencia_id") END,
    a."decision"::text, a."motivo", q."nombre", a."resuelta_en"::timestamptz, (pg_catalog.count(*) OVER ())::integer
  FROM public."correcciones_vinculo_operador" c
  CROSS JOIN LATERAL (SELECT public."estado_correccion_vinculo"(c."id") AS "estado") s
  JOIN public."empresas" e ON e."id" = c."empresa_id"
  JOIN public."evidencias_reclamo_perfil" v ON v."id" = c."evidencia_id"
  JOIN public."operadores_plataforma" o ON o."id" = c."propuesta_por"
  LEFT JOIN public."aprobaciones_correccion_operador" a ON a."correccion_id" = c."id"
  LEFT JOIN public."operadores_plataforma" q ON q."id" = a."resuelta_por"
  WHERE ("correccion" IS NULL OR c."id" = "correccion")
    AND ("reclamo" IS NULL OR c."reclamo_id" = "reclamo")
    AND ("estado_pedido" IS NULL OR s."estado" = "estado_pedido")
  ORDER BY c."propuesta_en" DESC, c."id" DESC
  LIMIT LEAST(GREATEST("limite", 1), 100) OFFSET GREATEST("salto", 0);
END;
$$;

-- Propone separar el perfil de su cuenta actual con la prueba de control de otra persona. Se ejecuta en la misma
-- transacción solo si el perfil no tiene pedidos; si los tiene, queda a la espera de otra persona. Resultado:
-- 'registrada', 'reautenticacion', 'inexistente', 'invalida', 'estado', 'evidencia' o 'impedimento'; sin filas si la
-- sesión o el permiso no valen.
CREATE FUNCTION "proponer_correccion_vinculo_operador"(
  "hash_identificador" text, "reclamo" integer, "evidencia" integer, "motivo_pedido" text
) RETURNS TABLE ("resultado" text, "impedimento" text, "correccion" integer, "estado" text)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  operador integer;
  caso record;
  prueba record;
  cuenta integer;
  segunda boolean;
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
  IF "evidencia" IS NULL OR texto IS NULL OR pg_catalog.char_length(texto) NOT BETWEEN 10 AND 500 THEN
    "resultado" := 'invalida';
    RETURN NEXT;
    RETURN;
  END IF;
  SELECT c."id", c."empresa_id", c."usuario_id" INTO caso
  FROM public."reclamos_perfil_cliente" c WHERE c."id" = "reclamo" FOR NO KEY UPDATE;
  IF NOT FOUND THEN
    "resultado" := 'inexistente';
    RETURN NEXT;
    RETURN;
  END IF;
  IF public."estado_reclamo_operador"(caso."id") <> 'pendiente' THEN
    "resultado" := 'estado';
    RETURN NEXT;
    RETURN;
  END IF;
  SELECT v."id", v."cliente_id" INTO prueba
  FROM public."evidencias_reclamo_perfil" v WHERE v."reclamo_id" = caso."id" ORDER BY v."id" DESC LIMIT 1;
  IF prueba."id" IS DISTINCT FROM "evidencia" THEN
    "resultado" := 'evidencia';
    RETURN NEXT;
    RETURN;
  END IF;
  SELECT c."usuario_id" INTO cuenta FROM public."clientes" c
  WHERE c."empresa_id" = caso."empresa_id" AND c."id" = prueba."cliente_id";
  PERFORM public."bloquear_reclamo_operador"(caso."empresa_id", cuenta, prueba."cliente_id");
  PERFORM 1 FROM public."clientes" c
  WHERE c."empresa_id" = caso."empresa_id" AND c."id" = prueba."cliente_id" AND c."usuario_id" IS NOT DISTINCT FROM cuenta;
  IF NOT FOUND OR EXISTS (
    SELECT 1 FROM public."correcciones_vinculo_operador" c
    WHERE c."cliente_id" = prueba."cliente_id" AND public."estado_correccion_vinculo"(c."id") = 'por_aprobar'
  ) THEN
    "resultado" := 'estado';
    RETURN NEXT;
    RETURN;
  END IF;
  "impedimento" := public."impedimento_correccion_vinculo"(caso."id", prueba."id");
  IF "impedimento" IS NOT NULL THEN
    "resultado" := 'impedimento';
    RETURN NEXT;
    RETURN;
  END IF;
  segunda := public."reclamo_junta_historiales"(caso."empresa_id", caso."usuario_id", prueba."cliente_id");
  INSERT INTO public."correcciones_vinculo_operador"
    ("empresa_id", "reclamo_id", "evidencia_id", "cliente_id", "cuenta_separada_id", "motivo",
     "requiere_segunda_aprobacion", "propuesta_por", "propuesta_en")
  VALUES (caso."empresa_id", caso."id", prueba."id", prueba."cliente_id", cuenta, texto, segunda, operador,
    pg_catalog.now())
  RETURNING "correcciones_vinculo_operador"."id" INTO "correccion";
  IF NOT segunda THEN
    PERFORM public."separar_perfil_operador"(caso."empresa_id", cuenta, prueba."cliente_id");
  END IF;
  UPDATE public."sesiones_operador" SET "reautenticada_en" = NULL WHERE "identificador_hash" = "hash_identificador";
  "resultado" := 'registrada';
  "estado" := public."estado_correccion_vinculo"("correccion");
  RETURN NEXT;
END;
$$;

-- Segunda aprobación, por una persona distinta. Aprobar vuelve a comprobar bajo bloqueo la cuenta, la prueba, el contacto
-- y el caso. Rechazar no toca ningún vínculo.
CREATE FUNCTION "aprobar_correccion_vinculo_operador"(
  "hash_identificador" text, "correccion_pedida" integer, "decision_pedida" text, "motivo_pedido" text
) RETURNS TABLE ("resultado" text, "impedimento" text, "correccion" integer, "estado" text)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  operador integer;
  previa record;
  cuenta integer;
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
  SELECT c.* INTO previa FROM public."correcciones_vinculo_operador" c WHERE c."id" = "correccion_pedida";
  IF NOT FOUND THEN
    "resultado" := 'inexistente';
    RETURN NEXT;
    RETURN;
  END IF;
  "correccion" := previa."id";
  PERFORM 1 FROM public."reclamos_perfil_cliente" c WHERE c."id" = previa."reclamo_id" FOR NO KEY UPDATE;
  "estado" := public."estado_correccion_vinculo"(previa."id");
  IF "estado" <> 'por_aprobar' THEN
    "resultado" := 'estado';
    RETURN NEXT;
    RETURN;
  END IF;
  IF previa."propuesta_por" = operador THEN
    "resultado" := 'misma_persona';
    RETURN NEXT;
    RETURN;
  END IF;
  IF "decision_pedida" = 'aprobada' THEN
    PERFORM public."bloquear_reclamo_operador"(previa."empresa_id", previa."cuenta_separada_id", previa."cliente_id");
    "impedimento" := public."impedimento_correccion_vinculo"(previa."reclamo_id", previa."evidencia_id");
    SELECT c."usuario_id" INTO cuenta FROM public."clientes" c
    WHERE c."empresa_id" = previa."empresa_id" AND c."id" = previa."cliente_id";
    SELECT pg_catalog.max(v."id") INTO prueba
    FROM public."evidencias_reclamo_perfil" v WHERE v."reclamo_id" = previa."reclamo_id";
    IF "impedimento" IS NULL AND (cuenta IS DISTINCT FROM previa."cuenta_separada_id"
       OR prueba IS DISTINCT FROM previa."evidencia_id"
       OR public."estado_reclamo_operador"(previa."reclamo_id") <> 'pendiente') THEN
      "impedimento" := 'caso_cambiado';
    END IF;
    IF "impedimento" IS NOT NULL THEN
      "resultado" := 'impedimento';
      RETURN NEXT;
      RETURN;
    END IF;
  END IF;
  INSERT INTO public."aprobaciones_correccion_operador" ("correccion_id", "decision", "motivo", "resuelta_por", "resuelta_en")
  VALUES (previa."id", "decision_pedida"::public."decision_aprobacion_reclamo", texto, operador, pg_catalog.now());
  IF "decision_pedida" = 'aprobada' THEN
    PERFORM public."separar_perfil_operador"(previa."empresa_id", previa."cuenta_separada_id", previa."cliente_id");
  END IF;
  UPDATE public."sesiones_operador" SET "reautenticada_en" = NULL WHERE "identificador_hash" = "hash_identificador";
  "resultado" := 'registrada';
  "estado" := public."estado_correccion_vinculo"(previa."id");
  RETURN NEXT;
END;
$$;

REVOKE ALL ON FUNCTION "consultar_correcciones_vinculo_operador"(text, integer, integer, text, integer, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION "proponer_correccion_vinculo_operador"(text, integer, integer, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION "aprobar_correccion_vinculo_operador"(text, integer, text, text) FROM PUBLIC;
