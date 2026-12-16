-- D221: rotación de la clave que protege los contadores de límites.
--
-- Es aditiva: agrega una columna vacía y tres funciones. No cambia filas ni ninguna función existente. clave_id identifica la
-- clave con la que se calculó la huella, sin revelarla: sirve para saber si todavía hay contadores vigentes de una clave
-- que se quiere retirar. Los contadores anteriores quedan sin él y vencen solos.

ALTER TABLE "limites_plataforma" ADD COLUMN "clave_id" TEXT;
ALTER TABLE "limites_plataforma" ADD CONSTRAINT "limites_plataforma_clave_id_check"
  CHECK ("clave_id" IS NULL OR "clave_id" ~ '^[0-9a-f]{16}$');

-- Igual que contar_limite_operacion, y anota la clave. Solo escribe la anotación cuando el contador es nuevo.
CREATE FUNCTION "contar_limite_versionado"("clave" text, "ventana_ms" integer, "id_clave" text)
RETURNS TABLE ("total" integer, "restante_ms" double precision)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  SELECT c."total", c."restante_ms" INTO "total", "restante_ms"
  FROM public."contar_limite_operacion"("clave", "ventana_ms") c;
  UPDATE public."limites_plataforma" l SET "clave_id" = "id_clave"
  WHERE l."clave_hash" = "clave" AND l."clave_id" IS DISTINCT FROM "id_clave";
  RETURN NEXT;
END;
$$;

-- Igual que registrar_fallos_limites_plataforma, y anota la clave.
CREATE FUNCTION "registrar_fallos_limites_versionados"("claves" text[], "ventana_ms" integer, "id_clave" text)
RETURNS integer
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  filas integer;
BEGIN
  filas := public."registrar_fallos_limites_plataforma"("claves", "ventana_ms");
  UPDATE public."limites_plataforma" l SET "clave_id" = "id_clave"
  WHERE l."clave_hash" = ANY ("claves") AND l."clave_id" IS DISTINCT FROM "id_clave";
  RETURN filas;
END;
$$;

-- Claves con contadores que todavía no vencen, y hasta cuándo.
CREATE FUNCTION "claves_limites_en_uso"() RETURNS TABLE ("id_clave" text, "vence_en" timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT l."clave_id", pg_catalog.max(l."vence_en")::timestamptz FROM public."limites_plataforma" l
  WHERE l."clave_id" IS NOT NULL AND l."vence_en" > pg_catalog.clock_timestamp()
  GROUP BY l."clave_id";
$$;

REVOKE ALL ON FUNCTION "contar_limite_versionado"(text, integer, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION "registrar_fallos_limites_versionados"(text[], integer, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION "claves_limites_en_uso"() FROM PUBLIC;
