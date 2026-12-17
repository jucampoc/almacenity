-- D246 (docs/autenticacion-centralizada.md, sección 8.27): dentro de una empresa, una dirección de recuperación pertenece a una
-- sola cuenta y no coincide con el correo de acceso de ninguna. Entre empresas puede repetirse.
--
-- Un índice único solo cubre una tabla, y aquí chocan dos: usuarios y correos_recuperacion_cuenta. Por eso cada dirección en
-- uso ocupa una fila de direcciones_correo_empresa, cuya llave primaria es (empresa_id, correo). La escriben solo los triggers
-- de esas dos tablas. La llave la garantiza el índice, también entre transacciones simultáneas y con cualquier nivel de
-- aislamiento; y, como empresa_id forma parte de ella, dos empresas nunca se comparan.
--
-- No borra, fusiona ni reasigna direcciones: si ya hay conflictos, se detiene sin cambios y solo informa cuántos hay de cada
-- tipo. Es derivada: no cambia filas de las tablas existentes.

DO $$
DECLARE
  repetidas bigint;
  iguales_a_acceso bigint;
BEGIN
  -- Con row_security desactivado, un rol al que RLS le ocultaría filas recibe un error en vez de no ver los conflictos.
  PERFORM set_config('row_security', 'off', true);
  LOCK TABLE "usuarios", "correos_recuperacion_cuenta" IN SHARE ROW EXCLUSIVE MODE;
  SELECT count(*) INTO repetidas FROM (
    SELECT 1 FROM "correos_recuperacion_cuenta" c
    WHERE c."verificado_en" IS NOT NULL AND (c."vigente_hasta" IS NULL OR c."vigente_hasta" > now())
    GROUP BY c."empresa_id", c."correo"
    HAVING count(DISTINCT c."usuario_id") > 1
  ) r;
  SELECT count(*) INTO iguales_a_acceso FROM (
    SELECT DISTINCT c."empresa_id", c."correo" FROM "correos_recuperacion_cuenta" c
    JOIN "usuarios" u ON u."empresa_id" = c."empresa_id" AND lower(btrim(u."correo")) = c."correo"
    WHERE c."verificado_en" IS NOT NULL AND (c."vigente_hasta" IS NULL OR c."vigente_hasta" > now())
  ) a;
  IF repetidas > 0 OR iguales_a_acceso > 0 THEN
    RAISE EXCEPTION
      'unicidad_correos_recuperacion_migracion: hay direcciones en conflicto dentro de una empresa (recuperacion_repetida: %, recuperacion_igual_a_acceso: %)',
      repetidas, iguales_a_acceso
      USING ERRCODE = 'unique_violation';
  END IF;
END
$$;

CREATE TYPE "uso_direccion_correo" AS ENUM ('acceso', 'recuperacion');

CREATE TABLE "direcciones_correo_empresa" (
    "empresa_id" INTEGER NOT NULL,
    "correo" TEXT NOT NULL,
    "usuario_id" INTEGER NOT NULL,
    "uso" "uso_direccion_correo" NOT NULL,
    "libre_desde" TIMESTAMPTZ(3),
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "direcciones_correo_empresa_pkey" PRIMARY KEY ("empresa_id", "correo")
);

CREATE INDEX "direcciones_correo_empresa_empresa_id_usuario_id_idx" ON "direcciones_correo_empresa"("empresa_id", "usuario_id");
ALTER TABLE "direcciones_correo_empresa" ADD CONSTRAINT "direcciones_correo_empresa_empresa_id_fkey"
  FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "direcciones_correo_empresa" ADD CONSTRAINT "direcciones_correo_empresa_usuario_id_fkey"
  FOREIGN KEY ("empresa_id", "usuario_id") REFERENCES "usuarios"("empresa_id", "id") ON DELETE CASCADE ON UPDATE RESTRICT;
ALTER TABLE "direcciones_correo_empresa" ADD CONSTRAINT "direcciones_correo_empresa_correo_check"
  CHECK ("correo" = lower(btrim("correo")));
ALTER TABLE "direcciones_correo_empresa" ADD CONSTRAINT "direcciones_correo_empresa_libre_check"
  CHECK ("libre_desde" IS NULL OR "uso" = 'recuperacion');

INSERT INTO "direcciones_correo_empresa" ("empresa_id", "correo", "usuario_id", "uso")
SELECT u."empresa_id", lower(btrim(u."correo")), u."id", 'acceso' FROM "usuarios" u
WHERE u."correo" IS NOT NULL;

INSERT INTO "direcciones_correo_empresa" ("empresa_id", "correo", "usuario_id", "uso", "libre_desde")
SELECT c."empresa_id", c."correo", c."usuario_id", 'recuperacion',
  CASE WHEN bool_or(c."vigente_hasta" IS NULL) THEN NULL ELSE max(c."vigente_hasta") END
FROM "correos_recuperacion_cuenta" c
WHERE c."verificado_en" IS NOT NULL AND (c."vigente_hasta" IS NULL OR c."vigente_hasta" > now())
GROUP BY c."empresa_id", c."correo", c."usuario_id";

ALTER TABLE "direcciones_correo_empresa" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "direcciones_correo_empresa" FORCE ROW LEVEL SECURITY;
CREATE POLICY "direcciones_correo_empresa_empresa" ON "direcciones_correo_empresa"
  USING ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int)
  WITH CHECK ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int);

-- Los privilegios por omisión dan acceso a la api en cada tabla nueva: se retiran, porque solo la escriben los triggers.
DO $$
DECLARE
  concedido record;
BEGIN
  FOR concedido IN
    SELECT DISTINCT a.grantee::regrole::text AS rol
    FROM pg_class c
    CROSS JOIN LATERAL aclexplode(c.relacl) a
    WHERE c.oid = '"direcciones_correo_empresa"'::regclass AND a.grantee <> 0 AND a.grantee <> c.relowner
  LOOP
    EXECUTE format('REVOKE ALL ON TABLE "direcciones_correo_empresa" FROM %s', concedido.rol);
  END LOOP;
END
$$;

-- Ocupa una dirección. Solo toma una fila existente si es de recuperación y ya quedó libre, o si es la misma dirección de
-- recuperación de la misma cuenta. El error no lleva la dirección ni la cuenta que la tiene.
CREATE FUNCTION "ocupar_direccion_correo"("empresa" integer, "cuenta" integer, "direccion" text, "uso_nuevo" "uso_direccion_correo", "libre" timestamptz)
RETURNS void LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  INSERT INTO "direcciones_correo_empresa" AS d ("empresa_id", "correo", "usuario_id", "uso", "libre_desde")
  VALUES ("empresa", "direccion", "cuenta", "uso_nuevo", "libre")
  ON CONFLICT ("empresa_id", "correo") DO UPDATE
  SET "usuario_id" = EXCLUDED."usuario_id", "uso" = EXCLUDED."uso", "libre_desde" = EXCLUDED."libre_desde",
    "actualizado_en" = now()
  WHERE d."uso" = 'recuperacion'
    AND (d."libre_desde" <= now() OR (EXCLUDED."uso" = 'recuperacion' AND d."usuario_id" = EXCLUDED."usuario_id"));
  IF NOT FOUND THEN
    RAISE EXCEPTION 'direcciones_correo_empresa: la dirección ya está en uso en la empresa'
      USING ERRCODE = 'unique_violation', TABLE = 'direcciones_correo_empresa',
        CONSTRAINT = 'direcciones_correo_empresa_pkey';
  END IF;
END;
$$;

-- Todo correo de acceso cuenta, también el de una cuenta inactiva, pendiente o con el correo sin verificar.
CREATE FUNCTION "usuarios_ocupar_correo"() RETURNS trigger LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF lower(btrim(NEW."correo")) IS NOT DISTINCT FROM lower(btrim(OLD."correo")) THEN
      RETURN NULL;
    END IF;
    DELETE FROM "direcciones_correo_empresa" d
    WHERE d."empresa_id" = NEW."empresa_id" AND d."usuario_id" = NEW."id" AND d."uso" = 'acceso';
  END IF;
  IF NEW."correo" IS NOT NULL THEN
    PERFORM "ocupar_direccion_correo"(NEW."empresa_id", NEW."id", lower(btrim(NEW."correo")), 'acceso', NULL);
  END IF;
  RETURN NULL;
END;
$$;
CREATE TRIGGER "usuarios_ocupar_correo"
AFTER INSERT OR UPDATE OF "correo" ON "usuarios"
FOR EACH ROW EXECUTE FUNCTION "usuarios_ocupar_correo"();

-- Una dirección de recuperación se ocupa al verificarla, no al pedirla: sin demostrar control, nadie puede apartar la de otra
-- persona. Al reemplazarla queda libre cuando deja de servir. La fila se bloquea antes de calcular esa hora.
CREATE FUNCTION "correos_recuperacion_cuenta_ocupar"() RETURNS trigger LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  libre timestamptz;
BEGIN
  PERFORM 1 FROM "direcciones_correo_empresa" d
  WHERE d."empresa_id" = NEW."empresa_id" AND d."correo" = NEW."correo" FOR UPDATE;
  SELECT CASE WHEN bool_or(c."vigente_hasta" IS NULL) THEN NULL ELSE max(c."vigente_hasta") END INTO libre
  FROM "correos_recuperacion_cuenta" c
  WHERE c."empresa_id" = NEW."empresa_id" AND c."usuario_id" = NEW."usuario_id" AND c."correo" = NEW."correo"
    AND c."verificado_en" IS NOT NULL;
  PERFORM "ocupar_direccion_correo"(NEW."empresa_id", NEW."usuario_id", NEW."correo", 'recuperacion', libre);
  RETURN NULL;
END;
$$;
CREATE TRIGGER "correos_recuperacion_cuenta_ocupar"
AFTER INSERT OR UPDATE ON "correos_recuperacion_cuenta"
FOR EACH ROW WHEN (NEW."verificado_en" IS NOT NULL)
EXECUTE FUNCTION "correos_recuperacion_cuenta_ocupar"();

REVOKE ALL ON FUNCTION "ocupar_direccion_correo"(integer, integer, text, "uso_direccion_correo", timestamptz) FROM PUBLIC;
REVOKE ALL ON FUNCTION "usuarios_ocupar_correo"() FROM PUBLIC;
REVOKE ALL ON FUNCTION "correos_recuperacion_cuenta_ocupar"() FROM PUBLIC;
