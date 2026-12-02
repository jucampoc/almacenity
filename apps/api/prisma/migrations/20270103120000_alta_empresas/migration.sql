-- 15e: alta de empresas (D16) e invitación del primer dueño (D17).
CREATE TABLE "invitaciones_dueno" (
    "id" SERIAL NOT NULL,
    "empresa_id" INTEGER NOT NULL,
    "telefono" TEXT NOT NULL,
    "token_hash" TEXT NOT NULL,
    "vence_en" TIMESTAMPTZ(3) NOT NULL,
    "usada_en" TIMESTAMPTZ(3),
    "revocada_en" TIMESTAMPTZ(3),
    "usuario_id" INTEGER,
    "emitida_por" INTEGER NOT NULL,
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "invitaciones_dueno_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "invitaciones_dueno_token_hash_key" ON "invitaciones_dueno"("token_hash");
CREATE UNIQUE INDEX "invitaciones_dueno_usuario_id_key" ON "invitaciones_dueno"("usuario_id");
CREATE INDEX "invitaciones_dueno_empresa_id_usuario_id_idx" ON "invitaciones_dueno"("empresa_id", "usuario_id");
CREATE INDEX "invitaciones_dueno_emitida_por_idx" ON "invitaciones_dueno"("emitida_por");
CREATE UNIQUE INDEX "invitaciones_dueno_pendiente_key" ON "invitaciones_dueno"("empresa_id")
  WHERE "usada_en" IS NULL AND "revocada_en" IS NULL;

ALTER TABLE "invitaciones_dueno" ADD CONSTRAINT "invitaciones_dueno_empresa_id_fkey"
  FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "invitaciones_dueno" ADD CONSTRAINT "invitaciones_dueno_usuario_id_fkey"
  FOREIGN KEY ("empresa_id", "usuario_id") REFERENCES "usuarios"("empresa_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "invitaciones_dueno" ADD CONSTRAINT "invitaciones_dueno_emitida_por_fkey"
  FOREIGN KEY ("emitida_por") REFERENCES "operadores_plataforma"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "invitaciones_dueno" ADD CONSTRAINT "invitaciones_dueno_telefono_check"
  CHECK ("telefono" ~ '^[0-9]{7,15}$');
ALTER TABLE "invitaciones_dueno" ADD CONSTRAINT "invitaciones_dueno_token_hash_check"
  CHECK ("token_hash" ~ '^[0-9a-f]{64}$');
ALTER TABLE "invitaciones_dueno" ADD CONSTRAINT "invitaciones_dueno_estado_check"
  CHECK (NOT ("usada_en" IS NOT NULL AND "revocada_en" IS NOT NULL)
    AND ("usada_en" IS NULL) = ("usuario_id" IS NULL));
ALTER TABLE "invitaciones_dueno" ADD CONSTRAINT "invitaciones_dueno_vence_en_check"
  CHECK ("vence_en" > "creado_en" AND "vence_en" <= "creado_en" + interval '24 hours');

-- Una invitación solo pasa de pendiente a usada o a revocada, una vez; nada más cambia y no se borra.
CREATE FUNCTION "invitaciones_dueno_inmutables"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE'
     OR NEW."id" IS DISTINCT FROM OLD."id"
     OR NEW."empresa_id" IS DISTINCT FROM OLD."empresa_id"
     OR NEW."telefono" IS DISTINCT FROM OLD."telefono"
     OR NEW."token_hash" IS DISTINCT FROM OLD."token_hash"
     OR NEW."vence_en" IS DISTINCT FROM OLD."vence_en"
     OR NEW."emitida_por" IS DISTINCT FROM OLD."emitida_por"
     OR NEW."creado_en" IS DISTINCT FROM OLD."creado_en"
     OR OLD."usada_en" IS NOT NULL
     OR OLD."revocada_en" IS NOT NULL THEN
    RAISE EXCEPTION 'invitaciones_dueno_inmutables' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "invitaciones_dueno_inmutables"
BEFORE UPDATE OR DELETE ON "invitaciones_dueno"
FOR EACH ROW EXECUTE FUNCTION "invitaciones_dueno_inmutables"();

DO $$
DECLARE
  concedido record;
BEGIN
  FOR concedido IN
    SELECT DISTINCT a.grantee::regrole::text AS rol
    FROM pg_class c
    CROSS JOIN LATERAL aclexplode(c.relacl) a
    WHERE c.oid IN ('"invitaciones_dueno"'::regclass, '"invitaciones_dueno_id_seq"'::regclass)
      AND a.grantee <> 0
      AND a.grantee <> c.relowner
  LOOP
    EXECUTE format('REVOKE ALL ON TABLE "invitaciones_dueno" FROM %s', concedido.rol);
    EXECUTE format('REVOKE ALL ON SEQUENCE "invitaciones_dueno_id_seq" FROM %s', concedido.rol);
  END LOOP;
END
$$;
REVOKE ALL ON TABLE "invitaciones_dueno" FROM PUBLIC;
REVOKE ALL ON SEQUENCE "invitaciones_dueno_id_seq" FROM PUBLIC;

-- Las funciones de trigger que alcanzan crear_empresa y aceptar_invitacion_dueno usan nombres sin esquema. Las
-- funciones SECURITY DEFINER fijan search_path = pg_catalog, pg_temp, así que estas fijan el suyo en public
-- (sin CREATE para PUBLIC) y no dependen del search_path de quien las invoca. Un CREATE OR REPLACE futuro debe
-- conservar el SET.
ALTER FUNCTION public."empresas_crear_roles"() SET search_path = public, pg_temp;
ALTER FUNCTION public."empresas_ranura_unica"() SET search_path = public, pg_temp;
ALTER FUNCTION public."roles_crear_predeterminados"(integer) SET search_path = public, pg_temp;
ALTER FUNCTION public."roles_permisos_predeterminados"() SET search_path = public, pg_temp;
ALTER FUNCTION public."roles_proteger"() SET search_path = public, pg_temp;
ALTER FUNCTION public."rol_permisos_validar"() SET search_path = public, pg_temp;
ALTER FUNCTION public."historial_pagos_inmutable"() SET search_path = public, pg_temp;
ALTER FUNCTION public."usuarios_empresa_inmutable"() SET search_path = public, pg_temp;
ALTER FUNCTION public."usuarios_proteger_desarrollador"() SET search_path = public, pg_temp;

-- Crea una empresa sin la marca interna; el trigger empresas_crear_roles crea sus roles predeterminados.
-- Resultados: 'creada' con su id, 'invalida', 'ocupada', 'una_sola_empresa' o NULL (sesión o permiso inválidos).
CREATE FUNCTION "crear_empresa"("hash_identificador" text, "nombre" text, "identificador" text, "subdominio" text)
RETURNS TABLE ("resultado" text, "empresa_id" integer)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  operador integer;
  restriccion text;
BEGIN
  operador := public."operador_con_permiso"("hash_identificador", 'plataforma.empresas.crear');
  IF operador IS NULL THEN
    RETURN;
  END IF;
  IF "nombre" IS NULL OR "identificador" IS NULL OR "subdominio" IS NULL THEN
    "resultado" := 'invalida';
    RETURN NEXT;
    RETURN;
  END IF;
  BEGIN
    INSERT INTO public."empresas" ("nombre", "identificador", "subdominio", "interna", "actualizado_en")
    VALUES ("nombre", "identificador", "subdominio", false, pg_catalog.now())
    RETURNING public."empresas"."id" INTO "empresa_id";
    "resultado" := 'creada';
  EXCEPTION
    WHEN check_violation THEN
      "resultado" := 'invalida';
      "empresa_id" := NULL;
    WHEN unique_violation THEN
      GET STACKED DIAGNOSTICS restriccion = CONSTRAINT_NAME;
      "resultado" := CASE WHEN restriccion = 'empresas_ranura_unica_key' THEN 'una_sola_empresa' ELSE 'ocupada' END;
      "empresa_id" := NULL;
  END;
  RETURN NEXT;
END;
$$;
REVOKE ALL ON FUNCTION "crear_empresa"(text, text, text, text) FROM PUBLIC;

-- Emite la invitación del primer dueño: revoca la pendiente de la empresa y guarda solo el hash del token, con
-- 24 horas de vigencia. Resultados: 'emitida' con su vencimiento y el subdominio de la empresa (para el enlace),
-- 'inexistente', 'con_dueno', 'invalida' o NULL (sesión o permiso inválidos).
CREATE FUNCTION "emitir_invitacion_dueno"("hash_identificador" text, "empresa" integer, "telefono" text, "token_hash" text)
RETURNS TABLE ("resultado" text, "vence_en" timestamptz, "subdominio" text)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  operador integer;
  interna boolean;
BEGIN
  operador := public."operador_con_permiso"("hash_identificador", 'plataforma.empresas.crear');
  IF operador IS NULL THEN
    RETURN;
  END IF;
  SELECT e."interna", e."subdominio" INTO interna, "subdominio"
  FROM public."empresas" e WHERE e."id" = "empresa" FOR UPDATE;
  IF NOT FOUND THEN
    "resultado" := 'inexistente';
    RETURN NEXT;
    RETURN;
  END IF;
  IF interna OR EXISTS (
    SELECT 1 FROM public."usuarios" u WHERE u."empresa_id" = "empresa" AND u."clase" = 'dueno'
  ) THEN
    "resultado" := 'con_dueno';
    RETURN NEXT;
    RETURN;
  END IF;
  IF "telefono" IS NULL OR "telefono" !~ '^[0-9]{7,15}$'
     OR "token_hash" IS NULL OR "token_hash" !~ '^[0-9a-f]{64}$' THEN
    "resultado" := 'invalida';
    RETURN NEXT;
    RETURN;
  END IF;
  UPDATE public."invitaciones_dueno" i SET "revocada_en" = pg_catalog.now()
  WHERE i."empresa_id" = "empresa" AND i."usada_en" IS NULL AND i."revocada_en" IS NULL;
  INSERT INTO public."invitaciones_dueno" ("empresa_id", "telefono", "token_hash", "vence_en", "emitida_por", "creado_en")
  VALUES ("empresa", "telefono", "token_hash", pg_catalog.now() + interval '24 hours', operador, pg_catalog.now())
  RETURNING public."invitaciones_dueno"."vence_en" INTO "vence_en";
  "resultado" := 'emitida';
  RETURN NEXT;
END;
$$;
REVOKE ALL ON FUNCTION "emitir_invitacion_dueno"(text, integer, text, text) FROM PUBLIC;

-- Acepta la invitación en el subdominio de su empresa: la consume y crea al primer dueño con el rol Dueño
-- predeterminado, en una sola transacción. La empresa y el rol salen de la invitación y de la plantilla.
-- Resultados: 'aceptada' con el usuario o 'invalida' (vencida, usada, revocada, de otra empresa u otro teléfono).
CREATE FUNCTION "aceptar_invitacion_dueno"("token_hash" text, "empresa" integer, "telefono" text, "nombre" text, "contrasena_hash" text)
RETURNS TABLE ("resultado" text, "usuario_id" integer)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  invitacion record;
  rol integer;
BEGIN
  "resultado" := 'invalida';
  IF aceptar_invitacion_dueno."token_hash" IS NULL
     OR aceptar_invitacion_dueno."token_hash" !~ '^[0-9a-f]{64}$' THEN
    RETURN NEXT;
    RETURN;
  END IF;
  SELECT i."id", i."empresa_id", i."telefono" INTO invitacion
  FROM public."invitaciones_dueno" i
  WHERE i."token_hash" = aceptar_invitacion_dueno."token_hash" AND i."usada_en" IS NULL AND i."revocada_en" IS NULL
    AND pg_catalog.now() < i."vence_en"
  FOR UPDATE;
  IF NOT FOUND OR invitacion."empresa_id" IS DISTINCT FROM "empresa"
     OR invitacion."telefono" IS DISTINCT FROM "telefono" THEN
    RETURN NEXT;
    RETURN;
  END IF;
  SELECT r."id" INTO rol FROM public."roles" r
  WHERE r."empresa_id" = invitacion."empresa_id" AND r."predeterminado" AND r."rol_origen" = 'dueno'
    AND r."clase" = 'dueno';
  IF rol IS NULL OR EXISTS (
    SELECT 1 FROM public."usuarios" u
    WHERE u."empresa_id" = invitacion."empresa_id"
      AND (u."clase" = 'dueno' OR u."telefono" = invitacion."telefono")
  ) THEN
    RETURN NEXT;
    RETURN;
  END IF;
  INSERT INTO public."usuarios" ("empresa_id", "nombre", "telefono", "contrasena_hash", "clase", "rol_id", "activo", "actualizado_en")
  VALUES (invitacion."empresa_id", "nombre", invitacion."telefono", "contrasena_hash", 'dueno', rol, true, pg_catalog.now())
  RETURNING public."usuarios"."id" INTO "usuario_id";
  UPDATE public."invitaciones_dueno" SET "usada_en" = pg_catalog.now(), "usuario_id" = aceptar_invitacion_dueno."usuario_id"
  WHERE "id" = invitacion."id";
  "resultado" := 'aceptada';
  RETURN NEXT;
END;
$$;
REVOKE ALL ON FUNCTION "aceptar_invitacion_dueno"(text, integer, text, text, text) FROM PUBLIC;
