-- Sesiones de operadores de plataforma (fase 15, tarea 15b-5a): tabla global, sin empresa_id ni RLS.
-- Solo se guarda el hash SHA-256 del identificador (D34) y ningún metadato del dispositivo (D38)
CREATE TYPE "motivo_cierre_sesion_operador" AS ENUM ('cierre', 'revocacion', 'rotacion');

CREATE TABLE "sesiones_operador" (
    "id" SERIAL NOT NULL,
    "operador_id" INTEGER NOT NULL,
    "identificador_hash" TEXT NOT NULL,
    "version_credencial" INTEGER NOT NULL,
    "creada_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ultima_actividad_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "vence_en" TIMESTAMPTZ(3) NOT NULL,
    "cerrada_en" TIMESTAMPTZ(3),
    "motivo_cierre" "motivo_cierre_sesion_operador",
    "mfa_completado_en" TIMESTAMPTZ(3),
    "actualizado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sesiones_operador_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "sesiones_operador_identificador_hash_key" ON "sesiones_operador"("identificador_hash");

-- Sesiones abiertas por operador, para revocarlas todas. Prisma no representa índices parciales
CREATE INDEX "sesiones_operador_abiertas_idx" ON "sesiones_operador"("operador_id") WHERE "cerrada_en" IS NULL;

ALTER TABLE "sesiones_operador" ADD CONSTRAINT "sesiones_operador_operador_id_fkey"
  FOREIGN KEY ("operador_id") REFERENCES "operadores_plataforma"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "sesiones_operador" ADD CONSTRAINT "sesiones_operador_identificador_hash_check"
  CHECK ("identificador_hash" ~ '^[0-9a-f]{64}$');
ALTER TABLE "sesiones_operador" ADD CONSTRAINT "sesiones_operador_version_credencial_check"
  CHECK ("version_credencial" >= 1);
ALTER TABLE "sesiones_operador" ADD CONSTRAINT "sesiones_operador_cierre_check"
  CHECK (("cerrada_en" IS NULL) = ("motivo_cierre" IS NULL));
-- El vencimiento absoluto lo fija quien crea la sesión: con la rotación de D42 la sesión nueva conserva el de
-- la original, así que no se compara con su propia fecha de creación
ALTER TABLE "sesiones_operador" ADD CONSTRAINT "sesiones_operador_ultima_actividad_en_check"
  CHECK ("ultima_actividad_en" >= "creada_en" AND "ultima_actividad_en" <= "vence_en");

-- Un cierre registrado no se deshace ni cambia de fecha o de motivo
CREATE FUNCTION "sesiones_operador_cierre_definitivo"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD."cerrada_en" IS NOT NULL
     AND (NEW."cerrada_en" IS DISTINCT FROM OLD."cerrada_en"
          OR NEW."motivo_cierre" IS DISTINCT FROM OLD."motivo_cierre") THEN
    RAISE EXCEPTION 'sesiones_operador_cierre_definitivo' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "sesiones_operador_cierre_definitivo"
BEFORE UPDATE ON "sesiones_operador"
FOR EACH ROW EXECUTE FUNCTION "sesiones_operador_cierre_definitivo"();

-- Operador, identificador, versión de credencial, creación y vencimiento absoluto no cambian
CREATE FUNCTION "sesiones_operador_columnas_inmutables"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."operador_id" IS DISTINCT FROM OLD."operador_id"
     OR NEW."identificador_hash" IS DISTINCT FROM OLD."identificador_hash"
     OR NEW."version_credencial" IS DISTINCT FROM OLD."version_credencial"
     OR NEW."creada_en" IS DISTINCT FROM OLD."creada_en"
     OR NEW."vence_en" IS DISTINCT FROM OLD."vence_en" THEN
    RAISE EXCEPTION 'sesiones_operador_columnas_inmutables' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "sesiones_operador_columnas_inmutables"
BEFORE UPDATE ON "sesiones_operador"
FOR EACH ROW EXECUTE FUNCTION "sesiones_operador_columnas_inmutables"();

CREATE FUNCTION "sesiones_operador_actualizado_en"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW."actualizado_en" := CURRENT_TIMESTAMP;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "sesiones_operador_actualizado_en"
BEFORE UPDATE ON "sesiones_operador"
FOR EACH ROW EXECUTE FUNCTION "sesiones_operador_actualizado_en"();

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
    WHERE c.oid IN ('"sesiones_operador"'::regclass, '"sesiones_operador_id_seq"'::regclass)
      AND a.grantee <> 0
      AND a.grantee <> c.relowner
  LOOP
    EXECUTE format('REVOKE ALL ON TABLE "sesiones_operador" FROM %s', concedido.rol);
    EXECUTE format('REVOKE ALL ON SEQUENCE "sesiones_operador_id_seq" FROM %s', concedido.rol);
  END LOOP;
END
$$;
