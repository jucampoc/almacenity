-- D109 (docs/autenticacion-centralizada.md, sección 8.28): Google como método opcional de las cuentas de empresa. Migración
-- aditiva: no cambia filas. La api nueva no funciona sin estas tablas.

CREATE TYPE "proposito_intento_google" AS ENUM ('entrada', 'vinculo');

-- Vínculo de una cuenta de empresa con una identidad de Google, identificada solo por el "sub" de OpenID Connect. No guarda
-- correo, nombre ni tokens de Google. La unicidad es por empresa: la misma identidad puede vincularse en otra. Es material
-- de credencial, como las passkeys: si se borra la cuenta, se borra con ella.
CREATE TABLE "vinculos_google_cuenta" (
    "id" SERIAL NOT NULL,
    "empresa_id" INTEGER NOT NULL,
    "usuario_id" INTEGER NOT NULL,
    "sujeto" TEXT NOT NULL,
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "vinculos_google_cuenta_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "vinculos_google_cuenta_empresa_id_sujeto_key" ON "vinculos_google_cuenta"("empresa_id", "sujeto");
CREATE UNIQUE INDEX "vinculos_google_cuenta_empresa_id_usuario_id_key" ON "vinculos_google_cuenta"("empresa_id", "usuario_id");
ALTER TABLE "vinculos_google_cuenta" ADD CONSTRAINT "vinculos_google_cuenta_empresa_id_fkey"
  FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "vinculos_google_cuenta" ADD CONSTRAINT "vinculos_google_cuenta_usuario_id_fkey"
  FOREIGN KEY ("empresa_id", "usuario_id") REFERENCES "usuarios"("empresa_id", "id") ON DELETE CASCADE ON UPDATE RESTRICT;
ALTER TABLE "vinculos_google_cuenta" ADD CONSTRAINT "vinculos_google_cuenta_sujeto_check"
  CHECK (char_length("sujeto") BETWEEN 1 AND 255);

-- Ida y vuelta a Google, de diez minutos. Guarda el hash del "state" y el del secreto que solo tiene el navegador que la
-- empezó; el "nonce" y el verificador de PKCE se derivan de ese secreto y no se guardan. "recibido_en" consume el "state"
-- una sola vez y "completado_en" consume el resultado, que borra el "sub".
CREATE TABLE "intentos_google_cuenta" (
    "id" SERIAL NOT NULL,
    "empresa_id" INTEGER NOT NULL,
    "proposito" "proposito_intento_google" NOT NULL,
    "estado_hash" TEXT NOT NULL,
    "navegador_hash" TEXT NOT NULL,
    "usuario_id" INTEGER,
    "version_credencial" INTEGER,
    "sujeto" TEXT,
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "vence_en" TIMESTAMPTZ(3) NOT NULL,
    "recibido_en" TIMESTAMPTZ(3),
    "completado_en" TIMESTAMPTZ(3),
    "actualizado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "intentos_google_cuenta_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "intentos_google_cuenta_estado_hash_key" ON "intentos_google_cuenta"("estado_hash");
CREATE INDEX "intentos_google_cuenta_empresa_id_usuario_id_idx" ON "intentos_google_cuenta"("empresa_id", "usuario_id");
CREATE INDEX "intentos_google_cuenta_empresa_id_vence_en_idx" ON "intentos_google_cuenta"("empresa_id", "vence_en");
ALTER TABLE "intentos_google_cuenta" ADD CONSTRAINT "intentos_google_cuenta_empresa_id_fkey"
  FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "intentos_google_cuenta" ADD CONSTRAINT "intentos_google_cuenta_usuario_id_fkey"
  FOREIGN KEY ("empresa_id", "usuario_id") REFERENCES "usuarios"("empresa_id", "id") ON DELETE CASCADE ON UPDATE RESTRICT;
ALTER TABLE "intentos_google_cuenta" ADD CONSTRAINT "intentos_google_cuenta_hash_check"
  CHECK ("estado_hash" ~ '^[0-9a-f]{64}$' AND "navegador_hash" ~ '^[0-9a-f]{64}$');
ALTER TABLE "intentos_google_cuenta" ADD CONSTRAINT "intentos_google_cuenta_cuenta_check"
  CHECK (("proposito" = 'vinculo') = ("usuario_id" IS NOT NULL)
    AND ("proposito" = 'vinculo') = ("version_credencial" IS NOT NULL));
ALTER TABLE "intentos_google_cuenta" ADD CONSTRAINT "intentos_google_cuenta_vigencia_check"
  CHECK ("vence_en" = "creado_en" + interval '10 minutes');
ALTER TABLE "intentos_google_cuenta" ADD CONSTRAINT "intentos_google_cuenta_sujeto_check"
  CHECK ("sujeto" IS NULL
    OR (char_length("sujeto") BETWEEN 1 AND 255 AND "recibido_en" IS NOT NULL AND "completado_en" IS NULL));

-- Un vínculo no cambia de cuenta ni de identidad. Un intento nace sin resultado, recibe uno solo y se completa una vez.
CREATE FUNCTION "google_cuenta_proteger"() RETURNS trigger LANGUAGE plpgsql
SET search_path = public, pg_temp AS $$
DECLARE
  valido boolean := false;
BEGIN
  IF TG_TABLE_NAME = 'intentos_google_cuenta' THEN
    IF TG_OP = 'INSERT' THEN
      valido := NEW."recibido_en" IS NULL AND NEW."completado_en" IS NULL;
    ELSE
      valido := (NEW."id", NEW."empresa_id", NEW."proposito", NEW."estado_hash", NEW."navegador_hash", NEW."usuario_id",
          NEW."version_credencial", NEW."creado_en", NEW."vence_en")
        IS NOT DISTINCT FROM
        (OLD."id", OLD."empresa_id", OLD."proposito", OLD."estado_hash", OLD."navegador_hash", OLD."usuario_id",
          OLD."version_credencial", OLD."creado_en", OLD."vence_en")
        AND OLD."completado_en" IS NULL
        AND (OLD."recibido_en" IS NULL OR NEW."recibido_en" = OLD."recibido_en")
        AND (OLD."sujeto" IS NULL OR NEW."sujeto" = OLD."sujeto" OR NEW."completado_en" IS NOT NULL);
    END IF;
  END IF;
  IF NOT valido THEN
    RAISE EXCEPTION 'google_cuenta_proteger' USING ERRCODE = 'check_violation';
  END IF;
  NEW."actualizado_en" := CURRENT_TIMESTAMP;
  RETURN NEW;
END;
$$;
CREATE TRIGGER "vinculos_google_cuenta_proteger" BEFORE UPDATE ON "vinculos_google_cuenta"
FOR EACH ROW EXECUTE FUNCTION "google_cuenta_proteger"();
CREATE TRIGGER "intentos_google_cuenta_proteger" BEFORE INSERT OR UPDATE ON "intentos_google_cuenta"
FOR EACH ROW EXECUTE FUNCTION "google_cuenta_proteger"();

ALTER TABLE "vinculos_google_cuenta" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "vinculos_google_cuenta" FORCE ROW LEVEL SECURITY;
CREATE POLICY "vinculos_google_cuenta_empresa" ON "vinculos_google_cuenta"
  USING ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int)
  WITH CHECK ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int);

ALTER TABLE "intentos_google_cuenta" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "intentos_google_cuenta" FORCE ROW LEVEL SECURITY;
CREATE POLICY "intentos_google_cuenta_empresa" ON "intentos_google_cuenta"
  USING ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int)
  WITH CHECK ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int);
