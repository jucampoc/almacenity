-- Operadores de plataforma (fase 15, subfase 15b-1): tabla global, sin empresa_id ni RLS
CREATE TABLE "operadores_plataforma" (
    "id" SERIAL NOT NULL,
    "nombre" TEXT NOT NULL,
    "correo" TEXT NOT NULL,
    "correo_verificado_en" TIMESTAMPTZ(3),
    "contrasena_hash" TEXT NOT NULL,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "version_credencial" INTEGER NOT NULL DEFAULT 1,
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "operadores_plataforma_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "operadores_plataforma_correo_key" ON "operadores_plataforma"("correo");

ALTER TABLE "operadores_plataforma" ADD CONSTRAINT "operadores_plataforma_nombre_check"
  CHECK ("nombre" = btrim("nombre") AND char_length("nombre") BETWEEN 1 AND 80);
ALTER TABLE "operadores_plataforma" ADD CONSTRAINT "operadores_plataforma_correo_check"
  CHECK ("correo" = lower(btrim("correo")) AND char_length("correo") BETWEEN 3 AND 254 AND "correo" ~ '^[^@[:space:]]+@[^@[:space:]]+$');
ALTER TABLE "operadores_plataforma" ADD CONSTRAINT "operadores_plataforma_contrasena_hash_check"
  CHECK ("contrasena_hash" LIKE '$argon2id$%');
ALTER TABLE "operadores_plataforma" ADD CONSTRAINT "operadores_plataforma_version_credencial_check"
  CHECK ("version_credencial" >= 1);

-- El id es estable: lo referenciarán accesos_soporte y las columnas de autor de la fase 16
CREATE FUNCTION "operadores_plataforma_id_inmutable"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."id" <> OLD."id" THEN
    RAISE EXCEPTION 'operadores_plataforma_id_inmutable' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "operadores_plataforma_id_inmutable"
BEFORE UPDATE OF "id" ON "operadores_plataforma"
FOR EACH ROW EXECUTE FUNCTION "operadores_plataforma_id_inmutable"();

-- Los privilegios por omisión del rol de migraciones dan acceso a la api en cada tabla nueva:
-- se retiran aquí para que no exista ese acceso entre db:deploy y db:roles
DO $$
DECLARE
  concedido record;
BEGIN
  FOR concedido IN
    SELECT DISTINCT a.grantee::regrole::text AS rol
    FROM pg_class c
    CROSS JOIN LATERAL aclexplode(c.relacl) a
    WHERE c.oid IN ('"operadores_plataforma"'::regclass, '"operadores_plataforma_id_seq"'::regclass)
      AND a.grantee <> 0
      AND a.grantee <> c.relowner
  LOOP
    EXECUTE format('REVOKE ALL ON TABLE "operadores_plataforma" FROM %s', concedido.rol);
    EXECUTE format('REVOKE ALL ON SEQUENCE "operadores_plataforma_id_seq" FROM %s', concedido.rol);
  END LOOP;
END
$$;
