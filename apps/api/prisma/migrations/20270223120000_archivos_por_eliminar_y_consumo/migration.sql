-- Archivos por eliminar y consumo de almacenamiento por empresa (docs/almacenamiento-r2.md).
--
-- El consumo sigue siendo la suma de los tamaños guardados en cada foto: borrar la fila lo descuenta en la misma transacción y no
-- existe un contador aparte. Esta tabla solo recuerda qué objetos pueden seguir en el almacenamiento sin una foto que los use:
-- los de una subida sin terminar y los de una foto borrada. No tiene llave foránea a "empresas", para poder terminar de borrar los
-- archivos aunque la empresa ya no exista.
CREATE TABLE "archivos_por_eliminar" (
    "clave" TEXT NOT NULL,
    "empresa_id" INTEGER NOT NULL,
    "origen" TEXT NOT NULL,
    "intentos" INTEGER NOT NULL DEFAULT 0,
    "proximo_intento_en" TIMESTAMPTZ(3) NOT NULL,
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "archivos_por_eliminar_pkey" PRIMARY KEY ("clave"),
    CONSTRAINT "archivos_por_eliminar_origen_check" CHECK ("origen" IN ('subida', 'borrado')),
    CONSTRAINT "archivos_por_eliminar_intentos_check" CHECK ("intentos" >= 0),
    CONSTRAINT "archivos_por_eliminar_clave_check" CHECK (
      starts_with("clave", 'empresas/' || "empresa_id"::text || '/')
      OR ("empresa_id" = 1 AND (starts_with("clave", 'productos/') OR starts_with("clave", 'devoluciones/')))
    )
);

CREATE INDEX "archivos_por_eliminar_empresa_id_proximo_intento_en_idx"
  ON "archivos_por_eliminar"("empresa_id", "proximo_intento_en");

ALTER TABLE "archivos_por_eliminar" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "archivos_por_eliminar" FORCE ROW LEVEL SECURITY;
CREATE POLICY "archivos_por_eliminar_empresa" ON "archivos_por_eliminar"
  USING ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int)
  WITH CHECK ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int);

-- Claves de los archivos propios de una foto. Omite las direcciones externas y las de otra empresa, producto o devolución.
CREATE FUNCTION "claves_de_foto"("fila" jsonb, "tipo" text) RETURNS SETOF text
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT c."clave"
  FROM (
    SELECT substring(u."url" FROM '^/api/archivos/(.+)$') AS "clave",
      "tipo" || '/' || COALESCE("fila"->>'producto_id', "fila"->>'devolucion_id') || '/' AS "carpeta"
    FROM (VALUES ("fila"->>'url'), ("fila"->>'url_miniatura')) AS u("url")
  ) c
  WHERE starts_with(c."clave", 'empresas/' || ("fila"->>'empresa_id') || '/' || c."carpeta")
    OR ("fila"->>'empresa_id' = '1' AND starts_with(c."clave", c."carpeta"));
$$;
REVOKE ALL ON FUNCTION "claves_de_foto"(jsonb, text) FROM PUBLIC;

-- Al guardar la foto, sus archivos dejan de estar pendientes. Al borrarla, pasan a estarlo. Todo ocurre en la transacción de la foto.
CREATE FUNCTION "registrar_archivos_de_foto"() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    DELETE FROM public."archivos_por_eliminar" a
    WHERE a."clave" IN (SELECT public."claves_de_foto"(to_jsonb(NEW), TG_ARGV[0]));
    RETURN NULL;
  END IF;
  INSERT INTO public."archivos_por_eliminar" ("clave", "empresa_id", "origen", "proximo_intento_en")
  SELECT c."clave", OLD."empresa_id", 'borrado', pg_catalog.now() + interval '2 minutes'
  FROM public."claves_de_foto"(to_jsonb(OLD), TG_ARGV[0]) AS c("clave")
  ON CONFLICT ("clave") DO UPDATE
  SET "origen" = 'borrado', "intentos" = 0, "proximo_intento_en" = EXCLUDED."proximo_intento_en";
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION "registrar_archivos_de_foto"() FROM PUBLIC;

CREATE TRIGGER "producto_fotos_archivos" AFTER INSERT OR DELETE ON "producto_fotos"
FOR EACH ROW EXECUTE FUNCTION "registrar_archivos_de_foto"('productos');
CREATE TRIGGER "devolucion_fotos_archivos" AFTER INSERT OR DELETE ON "devolucion_fotos"
FOR EACH ROW EXECUTE FUNCTION "registrar_archivos_de_foto"('devoluciones');

-- Identificadores de las empresas con archivos por borrar. Es lo único que la api consulta sin empresa.
CREATE FUNCTION "empresas_con_archivos_por_eliminar"() RETURNS SETOF integer
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT DISTINCT a."empresa_id" FROM public."archivos_por_eliminar" a
  WHERE a."proximo_intento_en" <= pg_catalog.now()
  ORDER BY 1;
$$;
REVOKE ALL ON FUNCTION "empresas_con_archivos_por_eliminar"() FROM PUBLIC;

-- Totales de almacenamiento por empresa, para un operador con plataforma.empresas.ver. No devuelve fotos, direcciones, productos,
-- devoluciones ni clientes, y no impide subir fotos. "sin_tamano" cuenta las fotos guardadas sin tamaño, que suman cero.
CREATE FUNCTION "consumo_almacenamiento_operador"("hash_identificador" text)
RETURNS TABLE ("empresa_id" integer, "empresa" text, "fotos_productos" bigint, "bytes_productos" bigint,
  "fotos_devoluciones" bigint, "bytes_devoluciones" bigint, "sin_tamano" bigint, "archivos_por_eliminar" bigint,
  "limite_contratado_bytes" bigint)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF public."operador_con_permiso"("hash_identificador", 'plataforma.empresas.ver') IS NULL THEN
    RETURN;
  END IF;
  RETURN QUERY
  SELECT e."id", e."nombre"::text,
    COALESCE(p."fotos", 0)::bigint, COALESCE(p."bytes", 0)::bigint,
    COALESCE(d."fotos", 0)::bigint, COALESCE(d."bytes", 0)::bigint,
    (COALESCE(p."sin_tamano", 0) + COALESCE(d."sin_tamano", 0))::bigint,
    COALESCE(a."archivos", 0)::bigint,
    s."limite_almacenamiento_bytes"::bigint
  FROM public."empresas" e
  LEFT JOIN (
    SELECT f."empresa_id" AS "empresa", count(*) AS "fotos", sum(f."bytes") AS "bytes",
      count(*) FILTER (WHERE f."bytes" IS NULL) AS "sin_tamano"
    FROM public."producto_fotos" f WHERE starts_with(f."url", '/api/archivos/') GROUP BY f."empresa_id"
  ) p ON p."empresa" = e."id"
  LEFT JOIN (
    SELECT f."empresa_id" AS "empresa", count(*) AS "fotos", sum(f."bytes") AS "bytes",
      count(*) FILTER (WHERE f."bytes" IS NULL) AS "sin_tamano"
    FROM public."devolucion_fotos" f WHERE starts_with(f."url", '/api/archivos/') GROUP BY f."empresa_id"
  ) d ON d."empresa" = e."id"
  LEFT JOIN (
    SELECT x."empresa_id" AS "empresa", count(*) AS "archivos"
    FROM public."archivos_por_eliminar" x GROUP BY x."empresa_id"
  ) a ON a."empresa" = e."id"
  LEFT JOIN public."suscripciones" s ON s."empresa_id" = e."id" AND s."cerrada_en" IS NULL
  ORDER BY e."id";
END;
$$;
REVOKE ALL ON FUNCTION "consumo_almacenamiento_operador"(text) FROM PUBLIC;
