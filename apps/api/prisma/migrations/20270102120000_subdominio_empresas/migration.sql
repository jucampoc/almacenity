-- 15d: subdominio separado del identificador (D19), subdominios reservados (D21) y empresa interna protegida (D8).
-- Si algún identificador existente no sirve como subdominio, la migración se detiene antes de cambiar nada.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public."empresas" e
    WHERE e."identificador" !~ '^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$'
       OR e."identificador" = ANY (ARRAY['www', 'api', 'admin', 'app', 'mail', 'status'])
  ) THEN
    RAISE EXCEPTION 'empresas_subdominio_migracion: hay identificadores que no son subdominios válidos'
      USING ERRCODE = 'check_violation';
  END IF;
END;
$$;

ALTER TABLE "empresas" ADD COLUMN "subdominio" TEXT;
ALTER TABLE "empresas" ADD COLUMN "interna" BOOLEAN NOT NULL DEFAULT false;

UPDATE "empresas" SET "subdominio" = "identificador";
UPDATE "empresas" SET "interna" = true WHERE "id" = 1;

ALTER TABLE "empresas" ALTER COLUMN "subdominio" SET NOT NULL;
CREATE UNIQUE INDEX "empresas_subdominio_key" ON "empresas"("subdominio");
CREATE UNIQUE INDEX "empresas_interna_key" ON "empresas"("interna") WHERE "interna";
ALTER TABLE "empresas" ADD CONSTRAINT "empresas_subdominio_check"
  CHECK ("subdominio" ~ '^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$'
    AND "subdominio" <> ALL (ARRAY['www', 'api', 'admin', 'app', 'mail', 'status']));

-- Sin subdominio explícito, una empresa nueva toma su identificador (compatibilidad con las altas existentes).
-- El identificador no cambia nunca; la marca interna no se pone en una empresa nueva ni se quita o se mueve.
CREATE FUNCTION "empresas_proteger_identidad"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW."subdominio" IS NULL THEN
      NEW."subdominio" := NEW."identificador";
    END IF;
    IF NEW."interna" THEN
      RAISE EXCEPTION 'empresas_interna_protegida' USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
  END IF;
  IF NEW."identificador" IS DISTINCT FROM OLD."identificador" THEN
    RAISE EXCEPTION 'empresas_identificador_inmutable' USING ERRCODE = 'check_violation';
  END IF;
  IF NEW."interna" IS DISTINCT FROM OLD."interna" THEN
    RAISE EXCEPTION 'empresas_interna_protegida' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "empresas_proteger_identidad"
BEFORE INSERT OR UPDATE ON "empresas"
FOR EACH ROW EXECUTE FUNCTION "empresas_proteger_identidad"();

-- Auditoría inmutable de los cambios de subdominio: quién, cuándo, valor anterior y nuevo.
CREATE TABLE "cambios_subdominio_empresa" (
    "id" SERIAL NOT NULL,
    "empresa_id" INTEGER NOT NULL,
    "operador_id" INTEGER NOT NULL,
    "anterior" TEXT NOT NULL,
    "nuevo" TEXT NOT NULL,
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "cambios_subdominio_empresa_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "cambios_subdominio_empresa_empresa_id_idx" ON "cambios_subdominio_empresa"("empresa_id");
CREATE INDEX "cambios_subdominio_empresa_operador_id_idx" ON "cambios_subdominio_empresa"("operador_id");
ALTER TABLE "cambios_subdominio_empresa" ADD CONSTRAINT "cambios_subdominio_empresa_empresa_id_fkey"
  FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "cambios_subdominio_empresa" ADD CONSTRAINT "cambios_subdominio_empresa_operador_id_fkey"
  FOREIGN KEY ("operador_id") REFERENCES "operadores_plataforma"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "cambios_subdominio_empresa" ADD CONSTRAINT "cambios_subdominio_empresa_distintos_check"
  CHECK ("anterior" <> "nuevo");

CREATE FUNCTION "cambios_subdominio_empresa_inmutables"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'cambios_subdominio_empresa_inmutables' USING ERRCODE = 'check_violation';
END;
$$;

CREATE TRIGGER "cambios_subdominio_empresa_inmutables"
BEFORE UPDATE OR DELETE ON "cambios_subdominio_empresa"
FOR EACH ROW EXECUTE FUNCTION "cambios_subdominio_empresa_inmutables"();

DO $$
DECLARE
  concedido record;
BEGIN
  FOR concedido IN
    SELECT DISTINCT a.grantee::regrole::text AS rol
    FROM pg_class c
    CROSS JOIN LATERAL aclexplode(c.relacl) a
    WHERE c.oid IN ('"cambios_subdominio_empresa"'::regclass, '"cambios_subdominio_empresa_id_seq"'::regclass)
      AND a.grantee <> 0
      AND a.grantee <> c.relowner
  LOOP
    EXECUTE format('REVOKE ALL ON TABLE "cambios_subdominio_empresa" FROM %s', concedido.rol);
    EXECUTE format('REVOKE ALL ON SEQUENCE "cambios_subdominio_empresa_id_seq" FROM %s', concedido.rol);
  END LOOP;
END
$$;
REVOKE ALL ON TABLE "cambios_subdominio_empresa" FROM PUBLIC;
REVOKE ALL ON SEQUENCE "cambios_subdominio_empresa_id_seq" FROM PUBLIC;

-- Interna: operador de la sesión con MFA completo y el permiso pedido; NULL si no.
CREATE FUNCTION "operador_con_permiso"("hash_identificador" text, "permiso" text) RETURNS integer
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  actual record;
BEGIN
  SELECT * INTO actual FROM public."sesion_operador_para_mfa"("hash_identificador");
  IF actual."sesion_id" IS NULL OR NOT actual."mfa_completado" THEN
    RETURN NULL;
  END IF;
  PERFORM 1 FROM public."operadores_plataforma" o
  WHERE o."id" = actual."operador_id" AND "permiso" = ANY (o."permisos");
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;
  RETURN actual."operador_id";
END;
$$;
REVOKE ALL ON FUNCTION "operador_con_permiso"(text, text) FROM PUBLIC;

-- Cambia el subdominio de una empresa y deja la auditoría en la misma transacción.
-- Devuelve 'cambiado', 'sin_cambios', 'invalido', 'ocupado', 'inexistente' o NULL (sesión o permiso inválidos).
CREATE FUNCTION "cambiar_subdominio_empresa"("hash_identificador" text, "empresa" integer, "nuevo" text)
RETURNS text
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  operador integer;
  anterior text;
BEGIN
  operador := public."operador_con_permiso"("hash_identificador", 'plataforma.empresas.subdominio');
  IF operador IS NULL THEN
    RETURN NULL;
  END IF;
  SELECT e."subdominio" INTO anterior FROM public."empresas" e WHERE e."id" = "empresa" FOR UPDATE;
  IF NOT FOUND THEN
    RETURN 'inexistente';
  END IF;
  IF "nuevo" IS NULL OR "nuevo" !~ '^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$'
     OR "nuevo" = ANY (ARRAY['www', 'api', 'admin', 'app', 'mail', 'status']) THEN
    RETURN 'invalido';
  END IF;
  IF "nuevo" = anterior THEN
    RETURN 'sin_cambios';
  END IF;
  BEGIN
    UPDATE public."empresas" SET "subdominio" = "nuevo", "actualizado_en" = pg_catalog.now()
    WHERE "id" = "empresa";
  EXCEPTION WHEN unique_violation THEN
    RETURN 'ocupado';
  END;
  INSERT INTO public."cambios_subdominio_empresa" ("empresa_id", "operador_id", "anterior", "nuevo")
  VALUES ("empresa", operador, anterior, "nuevo");
  RETURN 'cambiado';
END;
$$;
REVOKE ALL ON FUNCTION "cambiar_subdominio_empresa"(text, integer, text) FROM PUBLIC;
