-- Soporte central de reclamos de perfiles (D170 a D172) y rechazos por teléfono sin el número (D173).
-- Los operadores de plataforma solo llegan a los reclamos con funciones SECURITY DEFINER que exigen sesión con MFA y
-- permiso; ninguna devuelve pedidos, nombres ni teléfonos de clientes.

-- Permisos mínimos del soporte central (D170). Quien atiende reclamos no administra empresas con la misma cuenta.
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
    'plataforma.rechazos_telefono.ver'
  ]::TEXT[]);
ALTER TABLE "operadores_plataforma" ADD CONSTRAINT "operadores_plataforma_soporte_separado_check"
  CHECK (NOT (
    "permisos" && ARRAY['plataforma.reclamos.ver', 'plataforma.reclamos.revisar', 'plataforma.reclamos.aprobar']::TEXT[]
    AND "permisos" && ARRAY['plataforma.empresas.ver', 'plataforma.empresas.crear', 'plataforma.empresas.subdominio',
      'plataforma.empresas.suspender']::TEXT[]));

-- Reautenticación del operador con un factor: sirve para una sola decisión y durante cinco minutos, la misma vigencia
-- de los desafíos de passkeys.
ALTER TABLE "sesiones_operador" ADD COLUMN "reautenticada_en" TIMESTAMPTZ(3);
ALTER TABLE "sesiones_operador" ADD CONSTRAINT "sesiones_operador_reautenticada_en_check"
  CHECK ("reautenticada_en" IS NULL OR "mfa_completado_en" IS NOT NULL);

-- Prueba de control del contacto que constaba en el perfil (D172). La escribe la API al confirmar el código del reclamo.
CREATE UNIQUE INDEX "reclamos_perfil_cliente_empresa_id_id_key" ON "reclamos_perfil_cliente"("empresa_id", "id");

CREATE TYPE "tipo_evidencia_reclamo" AS ENUM ('codigo_correo_contacto');

CREATE TABLE "evidencias_reclamo_perfil" (
    "id" SERIAL NOT NULL,
    "empresa_id" INTEGER NOT NULL,
    "reclamo_id" INTEGER NOT NULL,
    "cliente_id" INTEGER NOT NULL,
    "tipo" "tipo_evidencia_reclamo" NOT NULL,
    "demostrada_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "evidencias_reclamo_perfil_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "evidencias_reclamo_perfil_empresa_id_reclamo_id_id_key"
  ON "evidencias_reclamo_perfil"("empresa_id", "reclamo_id", "id");
CREATE INDEX "evidencias_reclamo_perfil_empresa_id_cliente_id_idx" ON "evidencias_reclamo_perfil"("empresa_id", "cliente_id");
ALTER TABLE "evidencias_reclamo_perfil" ADD CONSTRAINT "evidencias_reclamo_perfil_empresa_id_fkey"
  FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "evidencias_reclamo_perfil" ADD CONSTRAINT "evidencias_reclamo_perfil_reclamo_id_fkey"
  FOREIGN KEY ("empresa_id", "reclamo_id") REFERENCES "reclamos_perfil_cliente"("empresa_id", "id") ON DELETE CASCADE ON UPDATE RESTRICT;
ALTER TABLE "evidencias_reclamo_perfil" ADD CONSTRAINT "evidencias_reclamo_perfil_cliente_id_fkey"
  FOREIGN KEY ("empresa_id", "cliente_id") REFERENCES "clientes"("empresa_id", "id") ON DELETE CASCADE ON UPDATE RESTRICT;

CREATE FUNCTION "evidencias_reclamo_perfil_inmutables"() RETURNS trigger LANGUAGE plpgsql
SET search_path = public, pg_temp AS $$
BEGIN
  RAISE EXCEPTION 'evidencias_reclamo_perfil_inmutables' USING ERRCODE = 'check_violation';
END;
$$;
CREATE TRIGGER "evidencias_reclamo_perfil_inmutables"
BEFORE UPDATE ON "evidencias_reclamo_perfil"
FOR EACH ROW EXECUTE FUNCTION "evidencias_reclamo_perfil_inmutables"();

ALTER TABLE "evidencias_reclamo_perfil" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "evidencias_reclamo_perfil" FORCE ROW LEVEL SECURITY;
CREATE POLICY "evidencias_reclamo_perfil_empresa" ON "evidencias_reclamo_perfil"
  USING ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int)
  WITH CHECK ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int);

-- Auditoría de las revisiones y de la segunda aprobación (D165, D171): solo se agregan filas.
CREATE TYPE "decision_revision_reclamo" AS ENUM ('vincular', 'no_resuelto');
CREATE TYPE "decision_aprobacion_reclamo" AS ENUM ('aprobada', 'rechazada');

CREATE TABLE "revisiones_reclamo_operador" (
    "id" SERIAL NOT NULL,
    "empresa_id" INTEGER NOT NULL,
    "reclamo_id" INTEGER NOT NULL,
    "evidencia_id" INTEGER,
    "cliente_id" INTEGER,
    "cuenta_anterior_id" INTEGER,
    "decision" "decision_revision_reclamo" NOT NULL,
    "motivo" TEXT NOT NULL,
    "requiere_segunda_aprobacion" BOOLEAN NOT NULL,
    "revisada_por" INTEGER NOT NULL,
    "revisada_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "revisiones_reclamo_operador_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "revisiones_reclamo_operador_empresa_id_reclamo_id_idx" ON "revisiones_reclamo_operador"("empresa_id", "reclamo_id");
CREATE INDEX "revisiones_reclamo_operador_cliente_id_idx" ON "revisiones_reclamo_operador"("cliente_id");
CREATE INDEX "revisiones_reclamo_operador_revisada_por_idx" ON "revisiones_reclamo_operador"("revisada_por");
ALTER TABLE "revisiones_reclamo_operador" ADD CONSTRAINT "revisiones_reclamo_operador_empresa_id_fkey"
  FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "revisiones_reclamo_operador" ADD CONSTRAINT "revisiones_reclamo_operador_reclamo_id_fkey"
  FOREIGN KEY ("empresa_id", "reclamo_id") REFERENCES "reclamos_perfil_cliente"("empresa_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "revisiones_reclamo_operador" ADD CONSTRAINT "revisiones_reclamo_operador_evidencia_id_fkey"
  FOREIGN KEY ("empresa_id", "reclamo_id", "evidencia_id")
  REFERENCES "evidencias_reclamo_perfil"("empresa_id", "reclamo_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "revisiones_reclamo_operador" ADD CONSTRAINT "revisiones_reclamo_operador_revisada_por_fkey"
  FOREIGN KEY ("revisada_por") REFERENCES "operadores_plataforma"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "revisiones_reclamo_operador" ADD CONSTRAINT "revisiones_reclamo_operador_motivo_check"
  CHECK ("motivo" = btrim("motivo") AND char_length("motivo") BETWEEN 10 AND 500);
ALTER TABLE "revisiones_reclamo_operador" ADD CONSTRAINT "revisiones_reclamo_operador_decision_check"
  CHECK (("decision" = 'vincular' AND "evidencia_id" IS NOT NULL AND "cliente_id" IS NOT NULL)
    OR ("decision" = 'no_resuelto' AND NOT "requiere_segunda_aprobacion"));

CREATE TABLE "aprobaciones_reclamo_operador" (
    "id" SERIAL NOT NULL,
    "revision_id" INTEGER NOT NULL,
    "decision" "decision_aprobacion_reclamo" NOT NULL,
    "motivo" TEXT NOT NULL,
    "resuelta_por" INTEGER NOT NULL,
    "resuelta_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "aprobaciones_reclamo_operador_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "aprobaciones_reclamo_operador_revision_id_key" ON "aprobaciones_reclamo_operador"("revision_id");
CREATE INDEX "aprobaciones_reclamo_operador_resuelta_por_idx" ON "aprobaciones_reclamo_operador"("resuelta_por");
ALTER TABLE "aprobaciones_reclamo_operador" ADD CONSTRAINT "aprobaciones_reclamo_operador_revision_id_fkey"
  FOREIGN KEY ("revision_id") REFERENCES "revisiones_reclamo_operador"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "aprobaciones_reclamo_operador" ADD CONSTRAINT "aprobaciones_reclamo_operador_resuelta_por_fkey"
  FOREIGN KEY ("resuelta_por") REFERENCES "operadores_plataforma"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "aprobaciones_reclamo_operador" ADD CONSTRAINT "aprobaciones_reclamo_operador_motivo_check"
  CHECK ("motivo" = btrim("motivo") AND char_length("motivo") BETWEEN 10 AND 500);

CREATE FUNCTION "auditoria_reclamos_operador_inmutable"() RETURNS trigger LANGUAGE plpgsql
SET search_path = public, pg_temp AS $$
BEGIN
  RAISE EXCEPTION 'auditoria_reclamos_operador_inmutable' USING ERRCODE = 'check_violation';
END;
$$;
CREATE TRIGGER "revisiones_reclamo_operador_inmutables"
BEFORE UPDATE OR DELETE ON "revisiones_reclamo_operador"
FOR EACH ROW EXECUTE FUNCTION "auditoria_reclamos_operador_inmutable"();
CREATE TRIGGER "aprobaciones_reclamo_operador_inmutables"
BEFORE UPDATE OR DELETE ON "aprobaciones_reclamo_operador"
FOR EACH ROW EXECUTE FUNCTION "auditoria_reclamos_operador_inmutable"();

-- La segunda aprobación solo existe para revisiones que la exigen y nunca la da quien revisó (D171).
CREATE FUNCTION "aprobaciones_reclamo_operador_separacion"() RETURNS trigger LANGUAGE plpgsql
SET search_path = public, pg_temp AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM "revisiones_reclamo_operador" r
    WHERE r."id" = NEW."revision_id" AND r."requiere_segunda_aprobacion" AND r."revisada_por" <> NEW."resuelta_por"
  ) THEN
    RAISE EXCEPTION 'aprobaciones_reclamo_operador_separacion' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER "aprobaciones_reclamo_operador_separacion"
BEFORE INSERT ON "aprobaciones_reclamo_operador"
FOR EACH ROW EXECUTE FUNCTION "aprobaciones_reclamo_operador_separacion"();

ALTER TABLE "revisiones_reclamo_operador" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "revisiones_reclamo_operador" FORCE ROW LEVEL SECURITY;
CREATE POLICY "revisiones_reclamo_operador_empresa" ON "revisiones_reclamo_operador"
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
        '"revisiones_reclamo_operador"'::regclass, '"revisiones_reclamo_operador_id_seq"'::regclass,
        '"aprobaciones_reclamo_operador"'::regclass, '"aprobaciones_reclamo_operador_id_seq"'::regclass)
      AND a.grantee <> 0
      AND a.grantee <> c.relowner
  LOOP
    EXECUTE format('REVOKE ALL ON %s %s FROM %s',
      CASE WHEN concedido.tipo = 'S' THEN 'SEQUENCE' ELSE 'TABLE' END, concedido.objeto, concedido.rol);
  END LOOP;
END
$$;

-- Un vínculo ya hecho solo cambia en la misma transacción en que el soporte central completa las aprobaciones que
-- exige el caso, y exactamente a la cuenta del reclamo. SECURITY DEFINER: la api no lee la auditoría de operadores.
CREATE OR REPLACE FUNCTION "clientes_vinculo"() RETURNS trigger LANGUAGE plpgsql
SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF NEW."usuario_id" IS NOT DISTINCT FROM OLD."usuario_id" THEN
    RETURN NEW;
  END IF;
  IF NEW."correo_contacto_verificado_en" IS NULL THEN
    RAISE EXCEPTION 'clientes_vinculo' USING ERRCODE = 'check_violation';
  END IF;
  IF OLD."usuario_id" IS NULL THEN
    RETURN NEW;
  END IF;
  IF NEW."usuario_id" IS NULL OR NOT EXISTS (
    SELECT 1
    FROM public."revisiones_reclamo_operador" r
    JOIN public."reclamos_perfil_cliente" c ON c."empresa_id" = r."empresa_id" AND c."id" = r."reclamo_id"
    LEFT JOIN public."aprobaciones_reclamo_operador" a ON a."revision_id" = r."id"
    WHERE r."empresa_id" = NEW."empresa_id" AND r."cliente_id" = NEW."id" AND r."decision" = 'vincular'
      AND r."cuenta_anterior_id" = OLD."usuario_id" AND c."usuario_id" = NEW."usuario_id"
      AND ((NOT r."requiere_segunda_aprobacion" AND r."revisada_en" = pg_catalog.now()::timestamptz(3))
        OR (r."requiere_segunda_aprobacion" AND a."decision" = 'aprobada'
          AND a."resuelta_en" = pg_catalog.now()::timestamptz(3)))
  ) THEN
    RAISE EXCEPTION 'clientes_vinculo' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION "clientes_vinculo"() FROM PUBLIC;

-- Funciones internas, sin EXECUTE para ningún rol.

-- Hay historiales distintos (D96) cuando el perfil reclamado tiene pedidos y, además, ya es de otra cuenta o la cuenta
-- que reclama tiene pedidos en su propio perfil. Un vínculo sin pedidos no junta historiales.
CREATE FUNCTION "reclamo_junta_historiales"("empresa" integer, "cuenta" integer, "perfil" integer) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (SELECT 1 FROM public."pedidos" p WHERE p."empresa_id" = "empresa" AND p."cliente_id" = "perfil")
    AND (
      EXISTS (
        SELECT 1 FROM public."clientes" c
        WHERE c."empresa_id" = "empresa" AND c."id" = "perfil" AND c."usuario_id" IS NOT NULL AND c."usuario_id" <> "cuenta")
      OR EXISTS (
        SELECT 1 FROM public."clientes" c
        JOIN public."pedidos" p ON p."empresa_id" = c."empresa_id" AND p."cliente_id" = c."id"
        WHERE c."empresa_id" = "empresa" AND c."usuario_id" = "cuenta" AND c."id" <> "perfil"));
$$;

-- Motivo por el que el vínculo no se puede hacer ahora, o NULL. Una cuenta solo admite un perfil y ninguna decisión
-- dice qué pasa con el que ya tiene: ese caso queda bloqueado.
CREATE FUNCTION "impedimento_vinculo_reclamo"("empresa" integer, "cuenta" integer, "perfil" integer, "correo" text)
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

-- Estado del caso, deducido de la auditoría. Una prueba posterior a un cierre sin resolver lo vuelve a abrir.
CREATE FUNCTION "estado_reclamo_operador"("reclamo" integer) RETURNS text
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  ultima record;
BEGIN
  SELECT r."decision", r."requiere_segunda_aprobacion", r."revisada_en", a."decision" AS "aprobacion" INTO ultima
  FROM public."revisiones_reclamo_operador" r
  LEFT JOIN public."aprobaciones_reclamo_operador" a ON a."revision_id" = r."id"
  WHERE r."reclamo_id" = "reclamo"
  ORDER BY r."id" DESC LIMIT 1;
  IF NOT FOUND THEN
    RETURN 'pendiente';
  END IF;
  IF ultima."decision" = 'no_resuelto' THEN
    PERFORM 1 FROM public."evidencias_reclamo_perfil" e
    WHERE e."reclamo_id" = "reclamo" AND e."demostrada_en" > ultima."revisada_en";
    RETURN CASE WHEN FOUND THEN 'pendiente' ELSE 'no_resuelto' END;
  END IF;
  IF NOT ultima."requiere_segunda_aprobacion" OR ultima."aprobacion" = 'aprobada' THEN
    RETURN 'vinculado';
  END IF;
  RETURN CASE WHEN ultima."aprobacion" IS NULL THEN 'por_aprobar' ELSE 'pendiente' END;
END;
$$;

-- Bloquea en el orden de la api: cuenta y después perfil. El reclamo no usa FOR UPDATE para no chocar con la llave
-- foránea de una prueba que se está registrando.
CREATE FUNCTION "bloquear_reclamo_operador"("empresa" integer, "cuenta" integer, "perfil" integer) RETURNS void
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  PERFORM 1 FROM public."usuarios" u WHERE u."empresa_id" = "empresa" AND u."id" = "cuenta" FOR NO KEY UPDATE;
  PERFORM 1 FROM public."clientes" c WHERE c."empresa_id" = "empresa" AND c."id" = "perfil" FOR UPDATE;
END;
$$;

-- Vincula el perfil a la cuenta sin tocar pedidos ni otros perfiles, y retira la autorización de promociones de la
-- cuenta anterior, que era de esa persona (D166).
CREATE FUNCTION "vincular_reclamo_operador"("empresa" integer, "cuenta" integer, "perfil" integer) RETURNS void
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  UPDATE public."clientes"
  SET "usuario_id" = "cuenta", "correo_contacto_verificado_en" = pg_catalog.now(), "actualizado_en" = pg_catalog.now()
  WHERE "empresa_id" = "empresa" AND "id" = "perfil";
  UPDATE public."autorizaciones_promociones"
  SET "retirada_en" = pg_catalog.now(), "actualizado_en" = pg_catalog.now()
  WHERE "empresa_id" = "empresa" AND "cliente_id" = "perfil" AND "usuario_id" <> "cuenta" AND "retirada_en" IS NULL;
END;
$$;

CREATE FUNCTION "sesion_operador_reautenticada"("hash_identificador" text) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (
    SELECT 1 FROM public."sesiones_operador" s
    WHERE s."identificador_hash" = "hash_identificador"
      AND s."reautenticada_en" > pg_catalog.now() - interval '5 minutes');
$$;

REVOKE ALL ON FUNCTION "reclamo_junta_historiales"(integer, integer, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION "impedimento_vinculo_reclamo"(integer, integer, integer, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION "estado_reclamo_operador"(integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION "bloquear_reclamo_operador"(integer, integer, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION "vincular_reclamo_operador"(integer, integer, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION "sesion_operador_reautenticada"(text) FROM PUBLIC;

-- Reautenticación con TOTP: exige una sesión con el MFA completo y un paso posterior al último aceptado.
CREATE FUNCTION "reautenticar_totp_operador"("hash_identificador" text, "paso" bigint) RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  actual record;
  factor record;
BEGIN
  IF "paso" IS NULL OR "paso" < 0 THEN
    RETURN false;
  END IF;
  SELECT * INTO actual FROM public."sesion_operador_para_mfa"("hash_identificador");
  IF actual."sesion_id" IS NULL OR NOT actual."mfa_completado" THEN
    RETURN false;
  END IF;
  SELECT f."id", f."ultimo_paso" INTO factor
  FROM public."factores_totp_operador" f
  WHERE f."operador_id" = actual."operador_id" AND f."confirmado_en" IS NOT NULL
  FOR UPDATE;
  IF NOT FOUND OR "paso" <= COALESCE(factor."ultimo_paso", -1) THEN
    RETURN false;
  END IF;
  UPDATE public."factores_totp_operador" SET "ultimo_paso" = "paso" WHERE "id" = factor."id";
  UPDATE public."sesiones_operador" SET "reautenticada_en" = pg_catalog.now() WHERE "id" = actual."sesion_id";
  RETURN true;
END;
$$;

-- Desafío de passkey para reautenticar una sesión que ya completó el MFA.
CREATE FUNCTION "crear_desafio_reautenticacion_operador"("hash_identificador" text, "hash_desafio" text) RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  actual record;
BEGIN
  IF "hash_desafio" IS NULL OR "hash_desafio" !~ '^[0-9a-f]{64}$' THEN
    RETURN false;
  END IF;
  SELECT * INTO actual FROM public."sesion_operador_para_mfa"("hash_identificador");
  IF actual."sesion_id" IS NULL OR NOT actual."mfa_completado" OR NOT EXISTS (
       SELECT 1 FROM public."passkeys_operador" p WHERE p."operador_id" = actual."operador_id") THEN
    RETURN false;
  END IF;
  INSERT INTO public."desafios_webauthn_operador" ("sesion_id", "tipo", "desafio_hash", "vence_en")
  VALUES (actual."sesion_id", 'autenticacion', "hash_desafio", pg_catalog.now() + interval '5 minutes')
  ON CONFLICT ("sesion_id", "tipo") DO UPDATE
  SET "desafio_hash" = EXCLUDED."desafio_hash", "vence_en" = EXCLUDED."vence_en", "usado_en" = NULL;
  RETURN true;
END;
$$;

CREATE FUNCTION "reautenticar_passkey_operador"(
  "hash_identificador" text, "hash_desafio" text, "credencial" text, "contador_nuevo" bigint
) RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  actual record;
  passkey record;
BEGIN
  IF "hash_desafio" IS NULL OR "hash_desafio" !~ '^[0-9a-f]{64}$'
     OR "credencial" IS NULL OR "contador_nuevo" IS NULL OR "contador_nuevo" < 0 THEN
    RETURN false;
  END IF;
  SELECT * INTO actual FROM public."sesion_operador_para_mfa"("hash_identificador");
  IF actual."sesion_id" IS NULL OR NOT actual."mfa_completado" THEN
    RETURN false;
  END IF;
  SELECT p."id", p."contador" INTO passkey
  FROM public."passkeys_operador" p
  WHERE p."operador_id" = actual."operador_id" AND p."credencial_id" = "credencial"
  FOR UPDATE;
  IF NOT FOUND OR (("contador_nuevo" > 0 OR passkey."contador" > 0) AND "contador_nuevo" <= passkey."contador") THEN
    RETURN false;
  END IF;
  IF NOT public."consumir_desafio_webauthn_operador"(actual."sesion_id", 'autenticacion', "hash_desafio") THEN
    RETURN false;
  END IF;
  UPDATE public."passkeys_operador" SET "contador" = "contador_nuevo", "ultimo_uso_en" = pg_catalog.now()
  WHERE "id" = passkey."id";
  UPDATE public."sesiones_operador" SET "reautenticada_en" = pg_catalog.now() WHERE "id" = actual."sesion_id";
  RETURN true;
END;
$$;

-- Listado de casos: sin contactos ni identificadores de cuentas o perfiles.
CREATE FUNCTION "consultar_reclamos_operador"("hash_identificador" text, "estado_pedido" text, "limite" integer, "salto" integer)
RETURNS TABLE ("id" integer, "empresa" text, "via" text, "motivo" text, "estado" text, "con_evidencia" boolean,
  "creado_en" timestamptz, "total" integer)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF public."operador_con_permiso"("hash_identificador", 'plataforma.reclamos.ver') IS NULL THEN
    RAISE EXCEPTION 'operador_sin_permiso' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN QUERY
  SELECT f."id", f."empresa", f."via", f."motivo", f."estado", f."con_evidencia", f."creado_en",
    (pg_catalog.count(*) OVER ())::integer
  FROM (
    SELECT c."id", e."nombre" AS "empresa",
      CASE WHEN c."correo_declarado" IS NULL THEN 'telefono' ELSE 'correo' END AS "via",
      c."motivo"::text AS "motivo", public."estado_reclamo_operador"(c."id") AS "estado",
      EXISTS (SELECT 1 FROM public."evidencias_reclamo_perfil" v WHERE v."reclamo_id" = c."id") AS "con_evidencia",
      c."creado_en"::timestamptz AS "creado_en"
    FROM public."reclamos_perfil_cliente" c
    JOIN public."empresas" e ON e."id" = c."empresa_id"
  ) f
  WHERE "estado_pedido" IS NULL OR f."estado" = "estado_pedido"
  ORDER BY f."creado_en", f."id"
  LIMIT LEAST(GREATEST("limite", 1), 100) OFFSET GREATEST("salto", 0);
END;
$$;

-- Detalle de un caso con indicadores, no datos: el correo declarado va enmascarado y los historiales distintos son un
-- sí o un no.
CREATE FUNCTION "consultar_reclamo_operador"("hash_identificador" text, "reclamo" integer)
RETURNS TABLE ("id" integer, "empresa" text, "via" text, "motivo" text, "estado" text, "creado_en" timestamptz,
  "correo_enmascarado" text, "evidencia_id" integer, "evidencia_tipo" text, "evidencia_en" timestamptz,
  "contacto_vigente" boolean, "perfil_de_otra_cuenta" boolean, "cuenta_con_perfil" boolean,
  "historiales_distintos" boolean, "impedimento" text, "revision_id" integer, "revision_propia" boolean)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  operador integer;
  caso record;
  prueba record;
  perfil record;
  ultima record;
BEGIN
  operador := public."operador_con_permiso"("hash_identificador", 'plataforma.reclamos.ver');
  IF operador IS NULL THEN
    RAISE EXCEPTION 'operador_sin_permiso' USING ERRCODE = 'insufficient_privilege';
  END IF;
  SELECT c.*, e."nombre" AS "nombre_empresa" INTO caso
  FROM public."reclamos_perfil_cliente" c JOIN public."empresas" e ON e."id" = c."empresa_id"
  WHERE c."id" = "reclamo";
  IF NOT FOUND THEN
    RETURN;
  END IF;
  SELECT v."id", v."tipo", v."demostrada_en", v."cliente_id" INTO prueba
  FROM public."evidencias_reclamo_perfil" v WHERE v."reclamo_id" = caso."id" ORDER BY v."id" DESC LIMIT 1;
  SELECT c."id", c."usuario_id", c."correo_contacto" INTO perfil
  FROM public."clientes" c
  WHERE c."empresa_id" = caso."empresa_id" AND c."id" = COALESCE(prueba."cliente_id", caso."cliente_id");
  "id" := caso."id";
  "empresa" := caso."nombre_empresa";
  "via" := CASE WHEN caso."correo_declarado" IS NULL THEN 'telefono' ELSE 'correo' END;
  "motivo" := caso."motivo"::text;
  "estado" := public."estado_reclamo_operador"(caso."id");
  "creado_en" := caso."creado_en";
  "correo_enmascarado" := pg_catalog.left(caso."correo_declarado", 1) || '***@'
    || pg_catalog.split_part(caso."correo_declarado", '@', 2);
  "evidencia_id" := prueba."id";
  "evidencia_tipo" := prueba."tipo"::text;
  "evidencia_en" := prueba."demostrada_en";
  "contacto_vigente" := COALESCE(perfil."correo_contacto" = caso."correo_declarado", false);
  "perfil_de_otra_cuenta" := COALESCE(perfil."usuario_id" <> caso."usuario_id", false);
  "cuenta_con_perfil" := EXISTS (
    SELECT 1 FROM public."clientes" c
    WHERE c."empresa_id" = caso."empresa_id" AND c."usuario_id" = caso."usuario_id");
  "historiales_distintos" := perfil."id" IS NOT NULL
    AND public."reclamo_junta_historiales"(caso."empresa_id", caso."usuario_id", perfil."id");
  "impedimento" := CASE
    WHEN prueba."id" IS NULL THEN 'sin_evidencia'
    ELSE public."impedimento_vinculo_reclamo"(caso."empresa_id", caso."usuario_id", prueba."cliente_id", caso."correo_declarado")
  END;
  IF "estado" = 'por_aprobar' THEN
    SELECT r."id", r."revisada_por" INTO ultima FROM public."revisiones_reclamo_operador" r
    WHERE r."reclamo_id" = caso."id" ORDER BY r."id" DESC LIMIT 1;
    "revision_id" := ultima."id";
    "revision_propia" := ultima."revisada_por" = operador;
  END IF;
  RETURN NEXT;
END;
$$;

CREATE FUNCTION "historial_reclamo_operador"("hash_identificador" text, "reclamo" integer)
RETURNS TABLE ("id" integer, "decision" text, "motivo" text, "evidencia_tipo" text, "evidencia_en" timestamptz,
  "requiere_segunda_aprobacion" boolean, "revisada_por" text, "revisada_en" timestamptz, "aprobacion" text,
  "motivo_aprobacion" text, "aprobacion_por" text, "aprobacion_en" timestamptz)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF public."operador_con_permiso"("hash_identificador", 'plataforma.reclamos.ver') IS NULL THEN
    RAISE EXCEPTION 'operador_sin_permiso' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN QUERY
  SELECT r."id", r."decision"::text, r."motivo", v."tipo"::text, v."demostrada_en"::timestamptz,
    r."requiere_segunda_aprobacion", o."nombre", r."revisada_en"::timestamptz, a."decision"::text, a."motivo",
    s."nombre", a."resuelta_en"::timestamptz
  FROM public."revisiones_reclamo_operador" r
  JOIN public."operadores_plataforma" o ON o."id" = r."revisada_por"
  LEFT JOIN public."evidencias_reclamo_perfil" v ON v."id" = r."evidencia_id"
  LEFT JOIN public."aprobaciones_reclamo_operador" a ON a."revision_id" = r."id"
  LEFT JOIN public."operadores_plataforma" s ON s."id" = a."resuelta_por"
  WHERE r."reclamo_id" = "reclamo"
  ORDER BY r."id";
END;
$$;

-- Primera revisión. Vincula en la misma transacción solo si no junta historiales distintos; si los junta, deja el caso
-- a la espera de otra persona. Resultado: 'registrada', 'reautenticacion', 'inexistente', 'invalida', 'estado',
-- 'evidencia' o 'impedimento'; sin filas si la sesión o el permiso no valen.
CREATE FUNCTION "revisar_reclamo_operador"(
  "hash_identificador" text, "reclamo" integer, "decision_pedida" text, "motivo_pedido" text, "evidencia" integer
) RETURNS TABLE ("resultado" text, "impedimento" text, "estado" text)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  operador integer;
  caso record;
  prueba record;
  anterior integer;
  segunda boolean := false;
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
  IF "decision_pedida" IS NULL OR "decision_pedida" NOT IN ('vincular', 'no_resuelto')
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
  IF "estado" <> 'pendiente' THEN
    "resultado" := 'estado';
    RETURN NEXT;
    RETURN;
  END IF;
  SELECT v."id", v."cliente_id" INTO prueba
  FROM public."evidencias_reclamo_perfil" v WHERE v."reclamo_id" = caso."id" ORDER BY v."id" DESC LIMIT 1;
  IF "evidencia" IS DISTINCT FROM prueba."id" OR ("decision_pedida" = 'vincular' AND prueba."id" IS NULL) THEN
    "resultado" := 'evidencia';
    RETURN NEXT;
    RETURN;
  END IF;
  IF "decision_pedida" = 'vincular' THEN
    PERFORM public."bloquear_reclamo_operador"(caso."empresa_id", caso."usuario_id", prueba."cliente_id");
    "impedimento" := public."impedimento_vinculo_reclamo"(
      caso."empresa_id", caso."usuario_id", prueba."cliente_id", caso."correo_declarado");
    IF "impedimento" IS NOT NULL THEN
      "resultado" := 'impedimento';
      RETURN NEXT;
      RETURN;
    END IF;
    SELECT c."usuario_id" INTO anterior FROM public."clientes" c
    WHERE c."empresa_id" = caso."empresa_id" AND c."id" = prueba."cliente_id";
    segunda := public."reclamo_junta_historiales"(caso."empresa_id", caso."usuario_id", prueba."cliente_id");
  END IF;
  INSERT INTO public."revisiones_reclamo_operador"
    ("empresa_id", "reclamo_id", "evidencia_id", "cliente_id", "cuenta_anterior_id", "decision", "motivo",
     "requiere_segunda_aprobacion", "revisada_por", "revisada_en")
  VALUES (caso."empresa_id", caso."id", prueba."id",
    CASE WHEN "decision_pedida" = 'vincular' THEN prueba."cliente_id" END, anterior,
    "decision_pedida"::public."decision_revision_reclamo", texto, segunda, operador, pg_catalog.now());
  IF "decision_pedida" = 'vincular' AND NOT segunda THEN
    PERFORM public."vincular_reclamo_operador"(caso."empresa_id", caso."usuario_id", prueba."cliente_id");
  END IF;
  UPDATE public."sesiones_operador" SET "reautenticada_en" = NULL WHERE "identificador_hash" = "hash_identificador";
  "resultado" := 'registrada';
  "estado" := public."estado_reclamo_operador"(caso."id");
  RETURN NEXT;
END;
$$;

-- Segunda aprobación (D171), por una persona distinta. Aprobar vuelve a comprobar todo bajo bloqueo: la cuenta que
-- tenía el perfil, el contacto, la prueba y el estado deben ser los mismos de la revisión. Rechazar devuelve el caso a
-- revisión sin tocar ningún vínculo.
CREATE FUNCTION "aprobar_reclamo_operador"(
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
  END IF;
  UPDATE public."sesiones_operador" SET "reautenticada_en" = NULL WHERE "identificador_hash" = "hash_identificador";
  "resultado" := 'registrada';
  "estado" := public."estado_reclamo_operador"(caso."id");
  RETURN NEXT;
END;
$$;

-- Rechazos por teléfono duplicado sin el número (D173). El HMAC lo calcula la api con una clave que la base no conoce;
-- incluye la empresa y la versión de la clave. Sin clave configurada quedan vacíos los dos y el rechazo no se puede
-- correlacionar. Los números ya guardados se descartan: la migración no tiene la clave para convertirlos. La columna
-- "telefono" queda siempre vacía hasta que la contracción la retire.
ALTER TABLE "rechazos_telefono_cliente" DISABLE TRIGGER "rechazos_telefono_cliente_inmutables";
ALTER TABLE "rechazos_telefono_cliente" ALTER COLUMN "telefono" DROP NOT NULL;
UPDATE "rechazos_telefono_cliente" SET "telefono" = NULL;
ALTER TABLE "rechazos_telefono_cliente" ENABLE TRIGGER "rechazos_telefono_cliente_inmutables";
ALTER TABLE "rechazos_telefono_cliente" DROP CONSTRAINT "rechazos_telefono_cliente_telefono_check";
ALTER TABLE "rechazos_telefono_cliente" ADD CONSTRAINT "rechazos_telefono_cliente_sin_telefono_check"
  CHECK ("telefono" IS NULL);
ALTER TABLE "rechazos_telefono_cliente" ADD COLUMN "telefono_hmac" TEXT;
ALTER TABLE "rechazos_telefono_cliente" ADD COLUMN "version_clave" INTEGER;
ALTER TABLE "rechazos_telefono_cliente" ADD CONSTRAINT "rechazos_telefono_cliente_hmac_check"
  CHECK (("telefono_hmac" IS NULL AND "version_clave" IS NULL)
    OR ("telefono_hmac" ~ '^[0-9a-f]{64}$' AND "version_clave" >= 1));
CREATE INDEX "rechazos_telefono_cliente_empresa_id_telefono_hmac_idx"
  ON "rechazos_telefono_cliente"("empresa_id", "telefono_hmac");

-- Consulta mínima para correlacionar rechazos de una empresa: huella recortada, sin perfil ni persona.
CREATE FUNCTION "consultar_rechazos_telefono_operador"("hash_identificador" text, "empresa" integer, "limite" integer, "salto" integer)
RETURNS TABLE ("id" integer, "huella" text, "version_clave" integer, "operacion" text, "creado_en" timestamptz, "total" integer)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF public."operador_con_permiso"("hash_identificador", 'plataforma.rechazos_telefono.ver') IS NULL THEN
    RAISE EXCEPTION 'operador_sin_permiso' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN QUERY
  SELECT r."id", pg_catalog.left(r."telefono_hmac", 16), r."version_clave", r."operacion"::text,
    r."creado_en"::timestamptz, (pg_catalog.count(*) OVER ())::integer
  FROM public."rechazos_telefono_cliente" r
  WHERE r."empresa_id" = "empresa"
  ORDER BY r."creado_en" DESC, r."id" DESC
  LIMIT LEAST(GREATEST("limite", 1), 100) OFFSET GREATEST("salto", 0);
END;
$$;

REVOKE ALL ON FUNCTION "reautenticar_totp_operador"(text, bigint) FROM PUBLIC;
REVOKE ALL ON FUNCTION "crear_desafio_reautenticacion_operador"(text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION "reautenticar_passkey_operador"(text, text, text, bigint) FROM PUBLIC;
REVOKE ALL ON FUNCTION "consultar_reclamos_operador"(text, text, integer, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION "consultar_reclamo_operador"(text, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION "historial_reclamo_operador"(text, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION "revisar_reclamo_operador"(text, integer, text, text, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION "aprobar_reclamo_operador"(text, integer, integer, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION "consultar_rechazos_telefono_operador"(text, integer, integer, integer) FROM PUBLIC;
