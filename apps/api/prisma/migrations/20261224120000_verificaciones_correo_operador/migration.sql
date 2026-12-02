-- Tokens de verificación del correo de operadores (fase 15, tarea 15b-4a): tabla global, sin empresa_id ni RLS
CREATE TABLE "verificaciones_correo_operador" (
    "id" SERIAL NOT NULL,
    "operador_id" INTEGER NOT NULL,
    "token_hash" TEXT NOT NULL,
    "vence_en" TIMESTAMPTZ(3) NOT NULL,
    "usado_en" TIMESTAMPTZ(3),
    "revocado_en" TIMESTAMPTZ(3),
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "verificaciones_correo_operador_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "verificaciones_correo_operador_token_hash_key" ON "verificaciones_correo_operador"("token_hash");

CREATE INDEX "verificaciones_correo_operador_operador_id_idx" ON "verificaciones_correo_operador"("operador_id");

-- Como máximo un token vigente (sin usar ni revocar) por operador. Prisma no representa índices parciales
CREATE UNIQUE INDEX "verificaciones_correo_operador_vigente_key" ON "verificaciones_correo_operador"("operador_id")
  WHERE "usado_en" IS NULL AND "revocado_en" IS NULL;

ALTER TABLE "verificaciones_correo_operador" ADD CONSTRAINT "verificaciones_correo_operador_operador_id_fkey"
  FOREIGN KEY ("operador_id") REFERENCES "operadores_plataforma"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- Solo se guarda el hash SHA-256 del token, en hexadecimal
ALTER TABLE "verificaciones_correo_operador" ADD CONSTRAINT "verificaciones_correo_operador_token_hash_check"
  CHECK ("token_hash" ~ '^[0-9a-f]{64}$');
ALTER TABLE "verificaciones_correo_operador" ADD CONSTRAINT "verificaciones_correo_operador_vence_en_check"
  CHECK ("vence_en" > "creado_en");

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
    WHERE c.oid IN ('"verificaciones_correo_operador"'::regclass, '"verificaciones_correo_operador_id_seq"'::regclass)
      AND a.grantee <> 0
      AND a.grantee <> c.relowner
  LOOP
    EXECUTE format('REVOKE ALL ON TABLE "verificaciones_correo_operador" FROM %s', concedido.rol);
    EXECUTE format('REVOKE ALL ON SEQUENCE "verificaciones_correo_operador_id_seq" FROM %s', concedido.rol);
  END LOOP;
END
$$;
