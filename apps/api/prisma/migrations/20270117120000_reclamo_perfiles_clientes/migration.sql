-- Precisiones de la entrega 8 (D164 a D168): correo de contacto del perfil de cliente y reclamo con prueba de control,
-- casos que exigen revisión central, promociones por perfil, rechazos por teléfono duplicado y registro pendiente sin
-- contraseña.

-- Correo de contacto del perfil (D164): opcional, separado del correo de acceso y sin verificar hasta que la persona
-- demuestre control con un código. Cambiarlo quita la verificación.
ALTER TABLE "clientes" ADD COLUMN "correo_contacto" TEXT;
ALTER TABLE "clientes" ADD COLUMN "correo_contacto_verificado_en" TIMESTAMPTZ(3);
ALTER TABLE "clientes" ADD CONSTRAINT "clientes_correo_contacto_check"
  CHECK ("correo_contacto" IS NULL OR ("correo_contacto" = lower(btrim("correo_contacto")) AND char_length("correo_contacto") BETWEEN 3 AND 254));
ALTER TABLE "clientes" ADD CONSTRAINT "clientes_correo_contacto_verificado_check"
  CHECK ("correo_contacto_verificado_en" IS NULL OR "correo_contacto" IS NOT NULL);
CREATE INDEX "clientes_empresa_id_correo_contacto_idx" ON "clientes"("empresa_id", "correo_contacto");

CREATE FUNCTION "clientes_correo_contacto"() RETURNS trigger LANGUAGE plpgsql
SET search_path = public, pg_temp AS $$
BEGIN
  IF NEW."correo_contacto" IS DISTINCT FROM OLD."correo_contacto" THEN
    NEW."correo_contacto_verificado_en" := NULL;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "clientes_correo_contacto"
BEFORE UPDATE OF "correo_contacto" ON "clientes"
FOR EACH ROW EXECUTE FUNCTION "clientes_correo_contacto"();

-- Un perfil existente solo se vincula a una cuenta con el contacto verificado (D151, D164) y ninguna ruta puede cambiar
-- ni quitar un vínculo ya hecho: revincular exige la segunda aprobación de D96 y D165, sin procedimiento todavía.
CREATE FUNCTION "clientes_vinculo"() RETURNS trigger LANGUAGE plpgsql
SET search_path = public, pg_temp AS $$
BEGIN
  IF NEW."usuario_id" IS DISTINCT FROM OLD."usuario_id"
     AND (OLD."usuario_id" IS NOT NULL OR NEW."correo_contacto_verificado_en" IS NULL) THEN
    RAISE EXCEPTION 'clientes_vinculo' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "clientes_vinculo"
BEFORE UPDATE OF "usuario_id" ON "clientes"
FOR EACH ROW EXECUTE FUNCTION "clientes_vinculo"();

-- Código para demostrar control del correo de contacto (D151, D164): mismo mecanismo del registro, atado al perfil y al
-- correo que constaba en él al pedirlo.
ALTER TYPE "proposito_codigo_cuenta" ADD VALUE 'reclamo_perfil';
ALTER TABLE "codigos_verificacion_cuenta" ADD COLUMN "cliente_id" INTEGER;
ALTER TABLE "codigos_verificacion_cuenta" ADD COLUMN "correo" TEXT;
CREATE INDEX "codigos_verificacion_cuenta_empresa_id_cliente_id_idx" ON "codigos_verificacion_cuenta"("empresa_id", "cliente_id");
ALTER TABLE "codigos_verificacion_cuenta" ADD CONSTRAINT "codigos_verificacion_cuenta_cliente_id_fkey"
  FOREIGN KEY ("empresa_id", "cliente_id") REFERENCES "clientes"("empresa_id", "id") ON DELETE CASCADE ON UPDATE RESTRICT;
ALTER TABLE "codigos_verificacion_cuenta" ADD CONSTRAINT "codigos_verificacion_cuenta_reclamo_check"
  CHECK (("proposito"::text = 'reclamo_perfil') = ("cliente_id" IS NOT NULL)
    AND ("cliente_id" IS NULL) = ("correo" IS NULL));

-- Casos de reclamo (D165): se declaran con un teléfono o con un correo de contacto. Los que implicarían revincular
-- cuentas o perfiles con historiales distintos quedan marcados para la segunda aprobación interna de D96.
ALTER TABLE "reclamos_perfil_cliente" ALTER COLUMN "telefono_declarado" DROP NOT NULL;
ALTER TABLE "reclamos_perfil_cliente" ADD COLUMN "correo_declarado" TEXT;
ALTER TABLE "reclamos_perfil_cliente" ADD COLUMN "requiere_segunda_aprobacion" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "reclamos_perfil_cliente" ADD CONSTRAINT "reclamos_perfil_cliente_declarado_check"
  CHECK (("telefono_declarado" IS NULL) <> ("correo_declarado" IS NULL));
ALTER TABLE "reclamos_perfil_cliente" ADD CONSTRAINT "reclamos_perfil_cliente_correo_check"
  CHECK ("correo_declarado" IS NULL OR ("correo_declarado" = lower(btrim("correo_declarado")) AND char_length("correo_declarado") BETWEEN 3 AND 254));
ALTER TABLE "reclamos_perfil_cliente" ADD CONSTRAINT "reclamos_perfil_cliente_aprobacion_check"
  CHECK (NOT "requiere_segunda_aprobacion" OR "motivo" = 'conflicto');
CREATE UNIQUE INDEX "reclamos_perfil_cliente_correo_key" ON "reclamos_perfil_cliente"("empresa_id", "usuario_id", "correo_declarado", "motivo");

-- Promociones por perfil (D166). Una autorización vigente sin perfil no identifica de qué cliente es y se retira.
ALTER TABLE "autorizaciones_promociones" DISABLE TRIGGER "autorizaciones_promociones_retiro";
ALTER TABLE "autorizaciones_promociones" ADD COLUMN "cliente_id" INTEGER;
UPDATE "autorizaciones_promociones" a SET "cliente_id" = c."id"
  FROM "clientes" c WHERE c."empresa_id" = a."empresa_id" AND c."usuario_id" = a."usuario_id";
UPDATE "autorizaciones_promociones" SET "retirada_en" = now() WHERE "cliente_id" IS NULL AND "retirada_en" IS NULL;
ALTER TABLE "autorizaciones_promociones" ENABLE TRIGGER "autorizaciones_promociones_retiro";
ALTER TABLE "autorizaciones_promociones" ADD CONSTRAINT "autorizaciones_promociones_perfil_check"
  CHECK ("cliente_id" IS NOT NULL OR "retirada_en" IS NOT NULL);
ALTER TABLE "autorizaciones_promociones" ADD CONSTRAINT "autorizaciones_promociones_cliente_id_fkey"
  FOREIGN KEY ("empresa_id", "cliente_id") REFERENCES "clientes"("empresa_id", "id") ON DELETE CASCADE ON UPDATE RESTRICT;
DROP INDEX "autorizaciones_promociones_vigente_key";
CREATE UNIQUE INDEX "autorizaciones_promociones_vigente_key" ON "autorizaciones_promociones"("empresa_id", "cliente_id", "canal")
  WHERE "retirada_en" IS NULL;
CREATE INDEX "autorizaciones_promociones_empresa_id_cliente_id_idx" ON "autorizaciones_promociones"("empresa_id", "cliente_id");

CREATE OR REPLACE FUNCTION "autorizaciones_promociones_retiro"() RETURNS trigger LANGUAGE plpgsql
SET search_path = public, pg_temp AS $$
BEGIN
  IF OLD."retirada_en" IS NOT NULL
     OR NEW."retirada_en" IS NULL
     OR NEW."empresa_id" <> OLD."empresa_id"
     OR NEW."usuario_id" <> OLD."usuario_id"
     OR NEW."cliente_id" IS DISTINCT FROM OLD."cliente_id"
     OR NEW."canal" <> OLD."canal"
     OR NEW."version" <> OLD."version"
     OR NEW."otorgada_en" <> OLD."otorgada_en"
     OR NEW."creado_en" <> OLD."creado_en" THEN
    RAISE EXCEPTION 'autorizaciones_promociones_retiro' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

-- Detalle interno de los rechazos por teléfono duplicado (D167): la respuesta es genérica y la causa solo queda aquí.
-- Sin cliente_id, el teléfono era de una cuenta del personal.
CREATE TYPE "operacion_rechazo_telefono" AS ENUM ('alta', 'edicion', 'reactivacion', 'compra', 'registro_heredado');

CREATE TABLE "rechazos_telefono_cliente" (
    "id" SERIAL NOT NULL,
    "empresa_id" INTEGER NOT NULL,
    "telefono" TEXT NOT NULL,
    "cliente_id" INTEGER,
    "operacion" "operacion_rechazo_telefono" NOT NULL,
    "realizado_por" INTEGER,
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "rechazos_telefono_cliente_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "rechazos_telefono_cliente_empresa_id_creado_en_idx" ON "rechazos_telefono_cliente"("empresa_id", "creado_en");
CREATE INDEX "rechazos_telefono_cliente_empresa_id_cliente_id_idx" ON "rechazos_telefono_cliente"("empresa_id", "cliente_id");
CREATE INDEX "rechazos_telefono_cliente_empresa_id_realizado_por_idx" ON "rechazos_telefono_cliente"("empresa_id", "realizado_por");
ALTER TABLE "rechazos_telefono_cliente" ADD CONSTRAINT "rechazos_telefono_cliente_empresa_id_fkey"
  FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "rechazos_telefono_cliente" ADD CONSTRAINT "rechazos_telefono_cliente_cliente_id_fkey"
  FOREIGN KEY ("empresa_id", "cliente_id") REFERENCES "clientes"("empresa_id", "id") ON DELETE CASCADE ON UPDATE RESTRICT;
ALTER TABLE "rechazos_telefono_cliente" ADD CONSTRAINT "rechazos_telefono_cliente_realizado_por_fkey"
  FOREIGN KEY ("empresa_id", "realizado_por") REFERENCES "usuarios"("empresa_id", "id") ON DELETE CASCADE ON UPDATE RESTRICT;
ALTER TABLE "rechazos_telefono_cliente" ADD CONSTRAINT "rechazos_telefono_cliente_telefono_check"
  CHECK ("telefono" ~ '^[0-9]{1,20}$');

CREATE FUNCTION "rechazos_telefono_cliente_inmutables"() RETURNS trigger LANGUAGE plpgsql
SET search_path = public, pg_temp AS $$
BEGIN
  RAISE EXCEPTION 'rechazos_telefono_cliente_inmutables' USING ERRCODE = 'check_violation';
END;
$$;

CREATE TRIGGER "rechazos_telefono_cliente_inmutables"
BEFORE UPDATE ON "rechazos_telefono_cliente"
FOR EACH ROW EXECUTE FUNCTION "rechazos_telefono_cliente_inmutables"();

ALTER TABLE "rechazos_telefono_cliente" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "rechazos_telefono_cliente" FORCE ROW LEVEL SECURITY;
CREATE POLICY "rechazos_telefono_cliente_empresa" ON "rechazos_telefono_cliente"
  USING ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int)
  WITH CHECK ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int);

-- Registro pendiente de clientes (D168): la contraseña solo se guarda después de demostrar control del correo. Las
-- contraseñas de registros sin verificar se descartan.
UPDATE "usuarios" SET "contrasena_hash" = NULL
  WHERE "clase" = 'cliente' AND "activada_en" IS NULL AND "correo_verificado_en" IS NULL AND "contrasena_hash" IS NOT NULL;

CREATE OR REPLACE FUNCTION "usuarios_activacion"() RETURNS trigger LANGUAGE plpgsql
SET search_path = public, pg_temp AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW."activada_en" IS NULL AND NEW."contrasena_hash" IS NOT NULL THEN
      RAISE EXCEPTION 'usuarios_activacion' USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
  END IF;
  IF NEW."activada_en" IS NULL AND NEW."clase" = 'cliente' AND NEW."correo_verificado_en" IS NULL
     AND NEW."contrasena_hash" IS NOT NULL THEN
    RAISE EXCEPTION 'usuarios_activacion' USING ERRCODE = 'check_violation';
  END IF;
  IF OLD."activada_en" IS NOT NULL AND NEW."activada_en" IS DISTINCT FROM OLD."activada_en" THEN
    RAISE EXCEPTION 'usuarios_activacion' USING ERRCODE = 'check_violation';
  END IF;
  IF OLD."activada_en" IS NULL AND NEW."activada_en" IS NOT NULL THEN
    IF NEW."correo_verificado_en" IS NULL
       OR NOT EXISTS (
         SELECT 1 FROM "aceptaciones_cuenta" a
         WHERE a."empresa_id" = NEW."empresa_id" AND a."usuario_id" = NEW."id" AND a."finalidad" = 'terminos'
       )
       OR NOT EXISTS (
         SELECT 1 FROM "aceptaciones_cuenta" a
         WHERE a."empresa_id" = NEW."empresa_id" AND a."usuario_id" = NEW."id"
           AND a."finalidad" = 'aviso_tratamiento'
       ) THEN
      RAISE EXCEPTION 'usuarios_activacion' USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
