-- 15b-9: almacén compartido de los límites de intentos de plataforma (D28) en PostgreSQL. Cada fila es un contador
-- de una clave, guardada solo como hash SHA-256 hexadecimal; el reloj es el de la base para que todas las instancias
-- vean la misma ventana. La tabla no tiene privilegios para ningún rol: el rol de plataforma solo ejecuta las
-- funciones acotadas de abajo (D16, D33).
CREATE TABLE "limites_plataforma" (
    "clave_hash" TEXT NOT NULL,
    "fallos" INTEGER NOT NULL,
    "inicio" TIMESTAMPTZ(3) NOT NULL,
    "ultimo" TIMESTAMPTZ(3) NOT NULL,
    "vence_en" TIMESTAMPTZ(3) NOT NULL,
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "limites_plataforma_pkey" PRIMARY KEY ("clave_hash")
);

CREATE INDEX "limites_plataforma_vence_en_idx" ON "limites_plataforma"("vence_en");
ALTER TABLE "limites_plataforma" ADD CONSTRAINT "limites_plataforma_clave_hash_check"
  CHECK ("clave_hash" ~ '^[0-9a-f]{64}$');
ALTER TABLE "limites_plataforma" ADD CONSTRAINT "limites_plataforma_fallos_check" CHECK ("fallos" > 0);
ALTER TABLE "limites_plataforma" ADD CONSTRAINT "limites_plataforma_tiempos_check"
  CHECK ("inicio" <= "ultimo" AND "inicio" < "vence_en");

DO $$
DECLARE
  concedido record;
BEGIN
  FOR concedido IN
    SELECT DISTINCT a.grantee::regrole::text AS rol
    FROM pg_class c
    CROSS JOIN LATERAL aclexplode(c.relacl) a
    WHERE c.oid = '"limites_plataforma"'::regclass
      AND a.grantee <> 0
      AND a.grantee <> c.relowner
  LOOP
    EXECUTE format('REVOKE ALL ON TABLE "limites_plataforma" FROM %s', concedido.rol);
  END LOOP;
END
$$;
REVOKE ALL ON TABLE "limites_plataforma" FROM PUBLIC;

-- Devuelve una fila por cada clave pedida (de 1 a 8 hashes válidos), con los fallos de su ventana vigente (o NULL si
-- no tiene ventana vigente) y la hora de la base. Datos inválidos → invalid_parameter_value, sin leer nada.
CREATE FUNCTION "consultar_limites_plataforma"("claves" text[])
RETURNS TABLE ("clave" text, "fallos" integer, "inicio" timestamptz, "ultimo" timestamptz, "ahora" timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  momento timestamptz := pg_catalog.now();
BEGIN
  IF "claves" IS NULL OR pg_catalog.cardinality("claves") NOT BETWEEN 1 AND 8
     OR EXISTS (SELECT 1 FROM pg_catalog.unnest("claves") k WHERE k IS NULL OR k !~ '^[0-9a-f]{64}$') THEN
    RAISE EXCEPTION 'consultar_limites_plataforma' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  RETURN QUERY
  SELECT k, l."fallos", l."inicio", l."ultimo", momento
  FROM pg_catalog.unnest("claves") AS k
  LEFT JOIN public."limites_plataforma" l ON l."clave_hash" = k AND l."vence_en" > momento;
END;
$$;
REVOKE ALL ON FUNCTION "consultar_limites_plataforma"(text[]) FROM PUBLIC;

-- Suma un fallo a cada clave distinta (de 1 a 8 hashes válidos) en una sola sentencia y en orden, para que dos
-- llamadas concurrentes no se bloqueen en ciclo ni pierdan incrementos. Una clave sin ventana vigente empieza una
-- nueva de "ventana_ms" (entre 1 segundo y 1 día). Devuelve el número de claves actualizadas.
CREATE FUNCTION "registrar_fallos_limites_plataforma"("claves" text[], "ventana_ms" integer)
RETURNS integer
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  momento timestamptz := pg_catalog.now();
  ventana interval;
  filas integer;
BEGIN
  IF "claves" IS NULL OR pg_catalog.cardinality("claves") NOT BETWEEN 1 AND 8
     OR EXISTS (SELECT 1 FROM pg_catalog.unnest("claves") k WHERE k IS NULL OR k !~ '^[0-9a-f]{64}$')
     OR "ventana_ms" IS NULL OR "ventana_ms" NOT BETWEEN 1000 AND 86400000 THEN
    RAISE EXCEPTION 'registrar_fallos_limites_plataforma' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  ventana := pg_catalog.make_interval(secs => "ventana_ms" / 1000.0);
  INSERT INTO public."limites_plataforma" AS l
    ("clave_hash", "fallos", "inicio", "ultimo", "vence_en", "creado_en", "actualizado_en")
  SELECT k, 1, momento, momento, momento + ventana, momento, momento
  FROM (SELECT DISTINCT k FROM pg_catalog.unnest("claves") AS k ORDER BY k) AS distintas
  ORDER BY k
  ON CONFLICT ("clave_hash") DO UPDATE SET
    "fallos" = CASE WHEN l."vence_en" <= momento THEN 1 ELSE l."fallos" + 1 END,
    "inicio" = CASE WHEN l."vence_en" <= momento THEN momento ELSE l."inicio" END,
    "vence_en" = CASE WHEN l."vence_en" <= momento THEN momento + ventana ELSE l."vence_en" END,
    "ultimo" = momento,
    "actualizado_en" = momento;
  GET DIAGNOSTICS filas = ROW_COUNT;
  RETURN filas;
END;
$$;
REVOKE ALL ON FUNCTION "registrar_fallos_limites_plataforma"(text[], integer) FROM PUBLIC;

-- Borra el contador de una clave (un éxito limpia la clave del identificador). Devuelve las filas borradas.
CREATE FUNCTION "borrar_limite_plataforma"("clave" text)
RETURNS integer
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  filas integer;
BEGIN
  IF "clave" IS NULL OR "clave" !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'borrar_limite_plataforma' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  DELETE FROM public."limites_plataforma" l WHERE l."clave_hash" = borrar_limite_plataforma."clave";
  GET DIAGNOSTICS filas = ROW_COUNT;
  RETURN filas;
END;
$$;
REVOKE ALL ON FUNCTION "borrar_limite_plataforma"(text) FROM PUBLIC;

-- Borra hasta "limite" contadores (como máximo 10000) cuya ventana ya terminó, sin esperar filas bloqueadas por un
-- registro concurrente. Devuelve las filas borradas.
CREATE FUNCTION "purgar_limites_plataforma"("limite" integer)
RETURNS integer
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  borradas integer;
BEGIN
  IF "limite" IS NULL OR "limite" < 1 THEN
    RETURN 0;
  END IF;
  WITH candidatas AS (
    SELECT l."clave_hash"
    FROM public."limites_plataforma" l
    WHERE l."vence_en" <= pg_catalog.now()
    ORDER BY l."vence_en"
    LIMIT LEAST("limite", 10000)
    FOR UPDATE SKIP LOCKED
  )
  DELETE FROM public."limites_plataforma" l
  USING candidatas c
  WHERE l."clave_hash" = c."clave_hash";
  GET DIAGNOSTICS borradas = ROW_COUNT;
  RETURN borradas;
END;
$$;
REVOKE ALL ON FUNCTION "purgar_limites_plataforma"(integer) FROM PUBLIC;
