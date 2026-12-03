-- Entrega 2 de la autenticación centralizada: código de empresa (D133, D146, D153).
-- Campo propio, distinto de "identificador" y de "subdominio": de 3 a 40 caracteres ASCII en minúsculas, letras,
-- números y guiones, empieza y termina en letra o número, y no puede ser un nombre reservado de D21. Es público,
-- único y estable: no concede acceso ni autoriza nada. NULL significa que el código está pendiente de que un
-- operador de plataforma lo asigne; la empresa no puede usar el nuevo acceso mientras siga pendiente.
-- "codigos_empresa" guarda todo código asignado, también los retirados, para que nunca se reutilice.
CREATE TABLE "codigos_empresa" (
    "codigo" TEXT NOT NULL,
    "empresa_id" INTEGER,
    "origen" TEXT NOT NULL,
    "asignado_por" INTEGER,
    "asignado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "retirado_en" TIMESTAMPTZ(3),

    CONSTRAINT "codigos_empresa_pkey" PRIMARY KEY ("codigo")
);

CREATE UNIQUE INDEX "codigos_empresa_empresa_id_key" ON "codigos_empresa"("empresa_id");
CREATE INDEX "codigos_empresa_asignado_por_idx" ON "codigos_empresa"("asignado_por");
ALTER TABLE "codigos_empresa" ADD CONSTRAINT "codigos_empresa_empresa_id_fkey"
  FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE SET NULL ON UPDATE RESTRICT;
ALTER TABLE "codigos_empresa" ADD CONSTRAINT "codigos_empresa_asignado_por_fkey"
  FOREIGN KEY ("asignado_por") REFERENCES "operadores_plataforma"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "codigos_empresa" ADD CONSTRAINT "codigos_empresa_codigo_check"
  CHECK ("codigo" ~ '^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$'
    AND "codigo" <> ALL (ARRAY['www', 'api', 'admin', 'app', 'mail', 'status']));
ALTER TABLE "codigos_empresa" ADD CONSTRAINT "codigos_empresa_origen_check"
  CHECK ("origen" IN ('subdominio_inicial', 'alta', 'operador'));
ALTER TABLE "codigos_empresa" ADD CONSTRAINT "codigos_empresa_operador_check"
  CHECK (("origen" = 'operador') = ("asignado_por" IS NOT NULL));
ALTER TABLE "codigos_empresa" ADD CONSTRAINT "codigos_empresa_retirado_check"
  CHECK ("empresa_id" IS NOT NULL OR "retirado_en" IS NOT NULL);

-- El registro no se borra ni se edita. La única actualización admitida es la que hace la llave foránea al borrar
-- la empresa: deja "empresa_id" vacío, solo si la empresa ya no existe, y marca el código como retirado, que sigue
-- ocupado para siempre.
CREATE FUNCTION "codigos_empresa_inmutables"() RETURNS trigger LANGUAGE plpgsql
SET search_path = public, pg_temp AS $$
BEGIN
  IF TG_OP = 'UPDATE'
     AND OLD."empresa_id" IS NOT NULL AND NEW."empresa_id" IS NULL
     AND NEW."codigo" = OLD."codigo" AND NEW."origen" = OLD."origen"
     AND NEW."asignado_por" IS NOT DISTINCT FROM OLD."asignado_por"
     AND NEW."asignado_en" = OLD."asignado_en"
     AND NEW."retirado_en" IS NOT DISTINCT FROM OLD."retirado_en"
     AND NOT EXISTS (SELECT 1 FROM "empresas" e WHERE e."id" = OLD."empresa_id") THEN
    NEW."retirado_en" := COALESCE(OLD."retirado_en", pg_catalog.now());
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'codigos_empresa_inmutables' USING ERRCODE = 'check_violation';
END;
$$;

CREATE TRIGGER "codigos_empresa_inmutables"
BEFORE UPDATE OR DELETE ON "codigos_empresa"
FOR EACH ROW EXECUTE FUNCTION "codigos_empresa_inmutables"();

DO $$
DECLARE
  concedido record;
BEGIN
  FOR concedido IN
    SELECT DISTINCT a.grantee::regrole::text AS rol
    FROM pg_class c
    CROSS JOIN LATERAL aclexplode(c.relacl) a
    WHERE c.oid = '"codigos_empresa"'::regclass
      AND a.grantee <> 0
      AND a.grantee <> c.relowner
  LOOP
    EXECUTE format('REVOKE ALL ON TABLE "codigos_empresa" FROM %s', concedido.rol);
  END LOOP;
END
$$;
REVOKE ALL ON TABLE "codigos_empresa" FROM PUBLIC;

ALTER TABLE "empresas" ADD COLUMN "codigo_empresa" TEXT;
CREATE UNIQUE INDEX "empresas_codigo_empresa_key" ON "empresas"("codigo_empresa");
ALTER TABLE "empresas" ADD CONSTRAINT "empresas_codigo_empresa_check"
  CHECK ("codigo_empresa" IS NULL
    OR ("codigo_empresa" ~ '^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$'
      AND "codigo_empresa" <> ALL (ARRAY['www', 'api', 'admin', 'app', 'mail', 'status'])));
COMMENT ON COLUMN "empresas"."codigo_empresa" IS
  'Código de empresa (D133, D146, D153). NULL: pendiente de asignación por un operador de plataforma.';

-- Código inicial de las empresas existentes (D153): su subdominio, solo si cumple D146 y no es reservado (D21).
-- Las demás quedan pendientes; no se normaliza ni se deriva ningún valor.
INSERT INTO "codigos_empresa" ("codigo", "empresa_id", "origen")
SELECT e."subdominio", e."id", 'subdominio_inicial'
FROM "empresas" e
WHERE e."subdominio" ~ '^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$'
  AND e."subdominio" <> ALL (ARRAY['www', 'api', 'admin', 'app', 'mail', 'status']);

UPDATE "empresas" e SET "codigo_empresa" = c."codigo"
FROM "codigos_empresa" c
WHERE c."empresa_id" = e."id";

-- Una empresa nueva toma su subdominio como código si cumple D146, no es reservado y nunca se asignó; si no,
-- queda pendiente del operador. El código no se escribe al crear la empresa, y una vez asignado no cambia
-- (tampoco al cambiar el subdominio). Solo se asigna un código pendiente que ya esté en el registro a su nombre.
-- El subdominio se lee con to_jsonb para no depender de la columna en las pruebas que rehacen migraciones antiguas.
CREATE FUNCTION "empresas_registrar_codigo"() RETURNS trigger LANGUAGE plpgsql
SET search_path = public, pg_temp AS $$
DECLARE
  candidato text;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW."codigo_empresa" IS NOT NULL THEN
      RAISE EXCEPTION 'empresas_codigo_por_asignacion' USING ERRCODE = 'check_violation';
    END IF;
    candidato := to_jsonb(NEW) ->> 'subdominio';
    IF candidato ~ '^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$'
       AND candidato <> ALL (ARRAY['www', 'api', 'admin', 'app', 'mail', 'status']) THEN
      PERFORM pg_catalog.pg_advisory_xact_lock(7303, 0);
      IF NOT EXISTS (SELECT 1 FROM "codigos_empresa" c WHERE c."codigo" = candidato)
         AND NOT EXISTS (SELECT 1 FROM "empresas" e WHERE e."codigo_empresa" = candidato) THEN
        NEW."codigo_empresa" := candidato;
      END IF;
    END IF;
    RETURN NEW;
  END IF;
  IF OLD."codigo_empresa" IS NOT NULL THEN
    IF NEW."codigo_empresa" IS DISTINCT FROM OLD."codigo_empresa" THEN
      RAISE EXCEPTION 'empresas_codigo_inmutable' USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
  END IF;
  IF NEW."codigo_empresa" IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM "codigos_empresa" c
    WHERE c."codigo" = NEW."codigo_empresa" AND c."empresa_id" = NEW."id" AND c."retirado_en" IS NULL
  ) THEN
    RAISE EXCEPTION 'empresas_codigo_sin_registro' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "empresas_registrar_codigo"
BEFORE INSERT OR UPDATE ON "empresas"
FOR EACH ROW EXECUTE FUNCTION "empresas_registrar_codigo"();

CREATE FUNCTION "empresas_registrar_codigo_alta"() RETURNS trigger LANGUAGE plpgsql
SET search_path = public, pg_temp AS $$
BEGIN
  IF NEW."codigo_empresa" IS NOT NULL THEN
    INSERT INTO "codigos_empresa" ("codigo", "empresa_id", "origen")
    VALUES (NEW."codigo_empresa", NEW."id", 'alta');
  END IF;
  RETURN NULL;
END;
$$;

CREATE TRIGGER "empresas_registrar_codigo_alta"
AFTER INSERT ON "empresas"
FOR EACH ROW EXECUTE FUNCTION "empresas_registrar_codigo_alta"();

-- Asignación inicial del código por un operador de plataforma con MFA y el permiso de alta de empresas, para las
-- empresas cuyo código quedó pendiente. Registra quién lo asignó y cuándo. No cambia un código ya asignado.
-- Devuelve 'asignado', 'sin_cambios', 'ya_asignado', 'invalido', 'ocupado', 'retirado', 'inexistente' o NULL
-- (sesión o permiso inválidos).
CREATE FUNCTION "asignar_codigo_empresa"("hash_identificador" text, "empresa" integer, "nuevo" text)
RETURNS text
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  operador integer;
  actual text;
  registrado record;
BEGIN
  operador := public."operador_con_permiso"("hash_identificador", 'plataforma.empresas.crear');
  IF operador IS NULL THEN
    RETURN NULL;
  END IF;
  SELECT e."codigo_empresa" INTO actual FROM public."empresas" e WHERE e."id" = "empresa" FOR UPDATE;
  IF NOT FOUND THEN
    RETURN 'inexistente';
  END IF;
  IF "nuevo" IS NULL OR "nuevo" !~ '^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$'
     OR "nuevo" = ANY (ARRAY['www', 'api', 'admin', 'app', 'mail', 'status']) THEN
    RETURN 'invalido';
  END IF;
  IF actual IS NOT NULL THEN
    IF actual = "nuevo" THEN
      RETURN 'sin_cambios';
    END IF;
    RETURN 'ya_asignado';
  END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(7303, 0);
  SELECT c."retirado_en" INTO registrado FROM public."codigos_empresa" c WHERE c."codigo" = "nuevo";
  IF FOUND THEN
    IF registrado."retirado_en" IS NOT NULL THEN
      RETURN 'retirado';
    END IF;
    RETURN 'ocupado';
  END IF;
  IF EXISTS (SELECT 1 FROM public."empresas" e WHERE e."codigo_empresa" = "nuevo") THEN
    RETURN 'ocupado';
  END IF;
  INSERT INTO public."codigos_empresa" ("codigo", "empresa_id", "origen", "asignado_por")
  VALUES ("nuevo", "empresa", 'operador', operador);
  UPDATE public."empresas" SET "codigo_empresa" = "nuevo", "actualizado_en" = pg_catalog.now()
  WHERE "id" = "empresa";
  RETURN 'asignado';
END;
$$;
REVOKE ALL ON FUNCTION "asignar_codigo_empresa"(text, integer, text) FROM PUBLIC;
