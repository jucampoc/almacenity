-- 15g: retira la restricción temporal de una sola empresa (fase 1). Desde aquí la base admite varias empresas
-- sin el parámetro almacenity.permitir_varias_empresas. La reversión está en
-- prisma/reversiones/20270104120000_varias_empresas.sql y solo es posible con una sola empresa.
DROP TRIGGER "empresas_ranura_unica" ON "empresas";
DROP FUNCTION "empresas_ranura_unica"();
ALTER TABLE "empresas" DROP COLUMN "ranura_unica";

-- crear_empresa ya no devuelve 'una_sola_empresa'. CREATE OR REPLACE conserva el propietario, SECURITY DEFINER
-- y los privilegios de EXECUTE. Resultados: 'creada' con su id, 'invalida', 'ocupada' o NULL.
CREATE OR REPLACE FUNCTION "crear_empresa"("hash_identificador" text, "nombre" text, "identificador" text, "subdominio" text)
RETURNS TABLE ("resultado" text, "empresa_id" integer)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  operador integer;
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
      "resultado" := 'ocupada';
      "empresa_id" := NULL;
  END;
  RETURN NEXT;
END;
$$;

