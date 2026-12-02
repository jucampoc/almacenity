-- Reversión de la migración 20270104120000_varias_empresas (15g, docs/arquitectura-multiempresa.md, sección 10.1).
-- Restaura la restricción de una sola empresa de la fase 1 y la versión de crear_empresa de 15e. Solo es posible
-- con una sola empresa: con más, se detiene sin cambios. Se ejecuta con el rol de migraciones, con la api
-- detenida, y después se borra la fila de la migración en "_prisma_migrations".

DO $$
BEGIN
  IF (SELECT count(*) FROM "empresas") > 1 THEN
    RAISE EXCEPTION 'La reversión de 15g solo es posible con una sola empresa.' USING ERRCODE = 'check_violation';
  END IF;
END
$$;

ALTER TABLE "empresas" ADD COLUMN "ranura_unica" BOOLEAN;
CREATE UNIQUE INDEX "empresas_ranura_unica_key" ON "empresas"("ranura_unica");
ALTER TABLE "empresas" ADD CONSTRAINT "empresas_ranura_unica_check" CHECK ("ranura_unica");

CREATE FUNCTION "empresas_ranura_unica"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_db_role_setting s
    JOIN pg_database d ON d."oid" = s."setdatabase"
    WHERE d."datname" = current_database()
      AND s."setrole" = 0
      AND 'almacenity.permitir_varias_empresas=on' = ANY (s."setconfig")
  ) THEN
    NEW."ranura_unica" := NULL;
  ELSE
    NEW."ranura_unica" := true;
  END IF;
  RETURN NEW;
END;
$$;
ALTER FUNCTION "empresas_ranura_unica"() SET search_path = public, pg_temp;

CREATE TRIGGER "empresas_ranura_unica"
BEFORE INSERT OR UPDATE ON "empresas"
FOR EACH ROW EXECUTE FUNCTION "empresas_ranura_unica"();

UPDATE "empresas" SET "nombre" = "nombre";

CREATE OR REPLACE FUNCTION "crear_empresa"("hash_identificador" text, "nombre" text, "identificador" text, "subdominio" text)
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
