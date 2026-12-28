-- Página de bienvenida de cada empresa y cambio del subdominio por su propio Administrador (D304 y D306).
CREATE TABLE "paginas_bienvenida" (
    "empresa_id" INTEGER NOT NULL,
    "color" TEXT NOT NULL,
    "mostrar_catalogo" BOOLEAN NOT NULL DEFAULT true,
    "enlaces" JSONB NOT NULL DEFAULT '[]',
    "logo_url" TEXT,
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "paginas_bienvenida_pkey" PRIMARY KEY ("empresa_id"),
    CONSTRAINT "paginas_bienvenida_color_check" CHECK ("color" ~ '^#[0-9a-f]{6}$'),
    CONSTRAINT "paginas_bienvenida_enlaces_check" CHECK (
      CASE WHEN jsonb_typeof("enlaces") = 'array' THEN jsonb_array_length("enlaces") <= 10 ELSE false END
    ),
    CONSTRAINT "paginas_bienvenida_logo_check" CHECK (
      starts_with("logo_url", '/api/archivos/empresas/' || "empresa_id"::text || '/logos/' || "empresa_id"::text || '/')
    )
);

ALTER TABLE "paginas_bienvenida" ADD CONSTRAINT "paginas_bienvenida_empresa_id_fkey"
  FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE RESTRICT;

ALTER TABLE "paginas_bienvenida" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "paginas_bienvenida" FORCE ROW LEVEL SECURITY;
CREATE POLICY "paginas_bienvenida_empresa" ON "paginas_bienvenida"
  USING ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int)
  WITH CHECK ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int);

-- El logo guardado deja de estar pendiente de borrar; el reemplazado o quitado pasa a estarlo, en la misma transacción.
CREATE FUNCTION "registrar_archivo_de_logo"() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF TG_OP <> 'DELETE' THEN
    DELETE FROM public."archivos_por_eliminar" a
    WHERE a."clave" = substring(NEW."logo_url" FROM '^/api/archivos/(.+)$');
  END IF;
  IF TG_OP = 'DELETE' OR (TG_OP = 'UPDATE' AND OLD."logo_url" IS DISTINCT FROM NEW."logo_url") THEN
    INSERT INTO public."archivos_por_eliminar" ("clave", "empresa_id", "origen", "proximo_intento_en")
    SELECT substring(OLD."logo_url" FROM '^/api/archivos/(.+)$'), OLD."empresa_id", 'borrado',
      pg_catalog.now() + interval '2 minutes'
    WHERE OLD."logo_url" IS NOT NULL
    ON CONFLICT ("clave") DO UPDATE
    SET "origen" = 'borrado', "intentos" = 0, "proximo_intento_en" = EXCLUDED."proximo_intento_en";
  END IF;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION "registrar_archivo_de_logo"() FROM PUBLIC;

CREATE TRIGGER "paginas_bienvenida_archivos" AFTER INSERT OR UPDATE OR DELETE ON "paginas_bienvenida"
FOR EACH ROW EXECUTE FUNCTION "registrar_archivo_de_logo"();

-- La auditoría del subdominio admite como autor a un operador o al Administrador de la empresa, nunca a los dos.
ALTER TABLE "cambios_subdominio_empresa" ALTER COLUMN "operador_id" DROP NOT NULL;
ALTER TABLE "cambios_subdominio_empresa" ADD COLUMN "usuario_id" INTEGER;
ALTER TABLE "cambios_subdominio_empresa" ADD CONSTRAINT "cambios_subdominio_empresa_autor_check"
  CHECK (num_nonnulls("operador_id", "usuario_id") = 1);
ALTER TABLE "cambios_subdominio_empresa" ADD CONSTRAINT "cambios_subdominio_empresa_usuario_id_fkey"
  FOREIGN KEY ("empresa_id", "usuario_id") REFERENCES "usuarios"("empresa_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;
CREATE INDEX "cambios_subdominio_empresa_empresa_id_usuario_id_idx"
  ON "cambios_subdominio_empresa"("empresa_id", "usuario_id");

-- Cambia el subdominio de la empresa del contexto. Un subdominio que usó otra empresa cuenta como ocupado, para que sus
-- enlaces y códigos QR antiguos no lleven a una tienda ajena.
-- Devuelve 'cambiado', 'sin_cambios', 'invalido', 'ocupado' o NULL (la cuenta no es un Administrador activo de la empresa).
CREATE FUNCTION "cambiar_subdominio_propio"("usuario" integer, "solicitado" text) RETURNS text
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  actual integer := NULLIF(current_setting('app.empresa_id', true), '')::integer;
  anterior text;
BEGIN
  PERFORM 1 FROM public."usuarios" u
  WHERE u."id" = "usuario" AND u."empresa_id" = actual AND u."clase" = 'dueno' AND u."activo";
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;
  SELECT e."subdominio" INTO anterior FROM public."empresas" e WHERE e."id" = actual FOR UPDATE;
  IF "solicitado" IS NULL OR "solicitado" !~ '^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$'
     OR "solicitado" = ANY (ARRAY['www', 'api', 'admin', 'app', 'mail', 'status']) THEN
    RETURN 'invalido';
  END IF;
  IF "solicitado" = anterior THEN
    RETURN 'sin_cambios';
  END IF;
  PERFORM 1 FROM public."cambios_subdominio_empresa" c
  WHERE c."anterior" = "solicitado" AND c."empresa_id" <> actual;
  IF FOUND THEN
    RETURN 'ocupado';
  END IF;
  BEGIN
    UPDATE public."empresas" SET "subdominio" = "solicitado", "actualizado_en" = pg_catalog.now() WHERE "id" = actual;
  EXCEPTION WHEN unique_violation THEN
    RETURN 'ocupado';
  END;
  INSERT INTO public."cambios_subdominio_empresa" ("empresa_id", "usuario_id", "anterior", "nuevo")
  VALUES (actual, "usuario", anterior, "solicitado");
  RETURN 'cambiado';
END;
$$;
REVOKE ALL ON FUNCTION "cambiar_subdominio_propio"(integer, text) FROM PUBLIC;
