-- Entrega 8: compra desde el catálogo en el dominio central (D58, D64, D73, D83, D102, D143), registro de cuentas de
-- clientes con correo verificado (D102, D138), reclamo de perfiles creados por la empresa (D137, D151, D161) y
-- autorización opcional de promociones por correo (D79, D141).

-- El teléfono del perfil de cliente es un contacto opcional (D110): el perfil exige nombre y dirección de entrega.
ALTER TABLE "clientes" ALTER COLUMN "telefono" DROP NOT NULL;

-- Una cuenta de cliente registrada desde el catálogo queda pendiente (inactiva y sin activar) hasta verificar su
-- correo con un código; a diferencia de las invitaciones, la persona elige su contraseña al registrarse.
ALTER TABLE "usuarios" DROP CONSTRAINT "usuarios_activacion_check";
ALTER TABLE "usuarios" ADD CONSTRAINT "usuarios_activacion_check"
  CHECK ("activada_en" IS NOT NULL OR ("activo" = false AND "correo" IS NOT NULL AND "clase" IN ('dueno', 'empleado', 'cliente')));

CREATE OR REPLACE FUNCTION "usuarios_activacion"() RETURNS trigger LANGUAGE plpgsql
SET search_path = public, pg_temp AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW."activada_en" IS NULL AND NEW."contrasena_hash" IS NOT NULL AND NEW."clase" <> 'cliente' THEN
      RAISE EXCEPTION 'usuarios_activacion' USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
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

-- Traspaso del carrito de la tienda al dominio central (D58, D83): un solo uso, 5 minutos, solo el hash del token.
CREATE TABLE "traspasos_compra" (
    "id" SERIAL NOT NULL,
    "empresa_id" INTEGER NOT NULL,
    "token_hash" TEXT NOT NULL,
    "lineas" JSONB NOT NULL,
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "vence_en" TIMESTAMPTZ(3) NOT NULL,
    "usado_en" TIMESTAMPTZ(3),
    "actualizado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "traspasos_compra_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "traspasos_compra_token_hash_key" ON "traspasos_compra"("token_hash");
CREATE INDEX "traspasos_compra_empresa_id_idx" ON "traspasos_compra"("empresa_id");
ALTER TABLE "traspasos_compra" ADD CONSTRAINT "traspasos_compra_empresa_id_fkey"
  FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "traspasos_compra" ADD CONSTRAINT "traspasos_compra_token_hash_check"
  CHECK ("token_hash" ~ '^[0-9a-f]{64}$');
ALTER TABLE "traspasos_compra" ADD CONSTRAINT "traspasos_compra_vigencia_check"
  CHECK ("vence_en" > "creado_en" AND "vence_en" <= "creado_en" + interval '5 minutes');
ALTER TABLE "traspasos_compra" ADD CONSTRAINT "traspasos_compra_lineas_check"
  CHECK (jsonb_typeof("lineas") = 'array' AND jsonb_array_length("lineas") BETWEEN 1 AND 100);

-- Códigos de verificación de correo del registro de clientes (D83): 10 minutos, un solo uso, solo el hash, con
-- intentos contados; uno pendiente por cuenta y propósito.
CREATE TYPE "proposito_codigo_cuenta" AS ENUM ('registro_cliente');

CREATE TABLE "codigos_verificacion_cuenta" (
    "id" SERIAL NOT NULL,
    "empresa_id" INTEGER NOT NULL,
    "usuario_id" INTEGER NOT NULL,
    "proposito" "proposito_codigo_cuenta" NOT NULL,
    "codigo_hash" TEXT NOT NULL,
    "intentos" INTEGER NOT NULL DEFAULT 0,
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "vence_en" TIMESTAMPTZ(3) NOT NULL,
    "usado_en" TIMESTAMPTZ(3),
    "invalidado_en" TIMESTAMPTZ(3),
    "actualizado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "codigos_verificacion_cuenta_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "codigos_verificacion_cuenta_empresa_id_usuario_id_idx" ON "codigos_verificacion_cuenta"("empresa_id", "usuario_id");
CREATE UNIQUE INDEX "codigos_verificacion_cuenta_pendiente_key" ON "codigos_verificacion_cuenta"("empresa_id", "usuario_id", "proposito")
  WHERE "usado_en" IS NULL AND "invalidado_en" IS NULL;
ALTER TABLE "codigos_verificacion_cuenta" ADD CONSTRAINT "codigos_verificacion_cuenta_empresa_id_fkey"
  FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "codigos_verificacion_cuenta" ADD CONSTRAINT "codigos_verificacion_cuenta_usuario_id_fkey"
  FOREIGN KEY ("empresa_id", "usuario_id") REFERENCES "usuarios"("empresa_id", "id") ON DELETE CASCADE ON UPDATE RESTRICT;
ALTER TABLE "codigos_verificacion_cuenta" ADD CONSTRAINT "codigos_verificacion_cuenta_codigo_hash_check"
  CHECK ("codigo_hash" ~ '^[0-9a-f]{64}$');
ALTER TABLE "codigos_verificacion_cuenta" ADD CONSTRAINT "codigos_verificacion_cuenta_vigencia_check"
  CHECK ("vence_en" > "creado_en" AND "vence_en" <= "creado_en" + interval '10 minutes');
ALTER TABLE "codigos_verificacion_cuenta" ADD CONSTRAINT "codigos_verificacion_cuenta_intentos_check"
  CHECK ("intentos" BETWEEN 0 AND 5);
ALTER TABLE "codigos_verificacion_cuenta" ADD CONSTRAINT "codigos_verificacion_cuenta_cierre_check"
  CHECK ("usado_en" IS NULL OR "invalidado_en" IS NULL);

-- Código de resultado de la compra para volver a la tienda (D73, D143): 10 minutos, un solo uso, asociado a la
-- tienda (empresa) y al pedido; emitir otro invalida el anterior sin duplicar el pedido.
CREATE TABLE "codigos_resultado_compra" (
    "id" SERIAL NOT NULL,
    "empresa_id" INTEGER NOT NULL,
    "pedido_id" INTEGER NOT NULL,
    "usuario_id" INTEGER NOT NULL,
    "codigo_hash" TEXT NOT NULL,
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "vence_en" TIMESTAMPTZ(3) NOT NULL,
    "usado_en" TIMESTAMPTZ(3),
    "invalidado_en" TIMESTAMPTZ(3),
    "actualizado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "codigos_resultado_compra_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "codigos_resultado_compra_codigo_hash_key" ON "codigos_resultado_compra"("codigo_hash");
CREATE INDEX "codigos_resultado_compra_empresa_id_pedido_id_idx" ON "codigos_resultado_compra"("empresa_id", "pedido_id");
CREATE INDEX "codigos_resultado_compra_empresa_id_usuario_id_idx" ON "codigos_resultado_compra"("empresa_id", "usuario_id");
CREATE UNIQUE INDEX "codigos_resultado_compra_pendiente_key" ON "codigos_resultado_compra"("empresa_id", "pedido_id")
  WHERE "usado_en" IS NULL AND "invalidado_en" IS NULL;
ALTER TABLE "codigos_resultado_compra" ADD CONSTRAINT "codigos_resultado_compra_empresa_id_fkey"
  FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "codigos_resultado_compra" ADD CONSTRAINT "codigos_resultado_compra_pedido_id_fkey"
  FOREIGN KEY ("empresa_id", "pedido_id") REFERENCES "pedidos"("empresa_id", "id") ON DELETE CASCADE ON UPDATE RESTRICT;
ALTER TABLE "codigos_resultado_compra" ADD CONSTRAINT "codigos_resultado_compra_usuario_id_fkey"
  FOREIGN KEY ("empresa_id", "usuario_id") REFERENCES "usuarios"("empresa_id", "id") ON DELETE CASCADE ON UPDATE RESTRICT;
ALTER TABLE "codigos_resultado_compra" ADD CONSTRAINT "codigos_resultado_compra_codigo_hash_check"
  CHECK ("codigo_hash" ~ '^[0-9a-f]{64}$');
ALTER TABLE "codigos_resultado_compra" ADD CONSTRAINT "codigos_resultado_compra_vigencia_check"
  CHECK ("vence_en" > "creado_en" AND "vence_en" <= "creado_en" + interval '10 minutes');
ALTER TABLE "codigos_resultado_compra" ADD CONSTRAINT "codigos_resultado_compra_cierre_check"
  CHECK ("usado_en" IS NULL OR "invalidado_en" IS NULL);

-- Autorización de promociones (D79, D138, D141): opcional, por empresa y canal (solo correo), con la versión del texto
-- y la fecha; retirarla solo fija retirada_en una vez. Crear el perfil o comprar no la crea.
CREATE TYPE "canal_promociones" AS ENUM ('correo');

CREATE TABLE "autorizaciones_promociones" (
    "id" SERIAL NOT NULL,
    "empresa_id" INTEGER NOT NULL,
    "usuario_id" INTEGER NOT NULL,
    "canal" "canal_promociones" NOT NULL,
    "version" TEXT NOT NULL,
    "otorgada_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "retirada_en" TIMESTAMPTZ(3),
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "autorizaciones_promociones_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "autorizaciones_promociones_empresa_id_usuario_id_idx" ON "autorizaciones_promociones"("empresa_id", "usuario_id");
CREATE UNIQUE INDEX "autorizaciones_promociones_vigente_key" ON "autorizaciones_promociones"("empresa_id", "usuario_id", "canal")
  WHERE "retirada_en" IS NULL;
ALTER TABLE "autorizaciones_promociones" ADD CONSTRAINT "autorizaciones_promociones_empresa_id_fkey"
  FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "autorizaciones_promociones" ADD CONSTRAINT "autorizaciones_promociones_usuario_id_fkey"
  FOREIGN KEY ("empresa_id", "usuario_id") REFERENCES "usuarios"("empresa_id", "id") ON DELETE CASCADE ON UPDATE RESTRICT;
ALTER TABLE "autorizaciones_promociones" ADD CONSTRAINT "autorizaciones_promociones_version_check"
  CHECK (char_length("version") BETWEEN 1 AND 100 AND "version" = btrim("version"));
ALTER TABLE "autorizaciones_promociones" ADD CONSTRAINT "autorizaciones_promociones_retiro_check"
  CHECK ("retirada_en" IS NULL OR "retirada_en" >= "otorgada_en");

CREATE FUNCTION "autorizaciones_promociones_retiro"() RETURNS trigger LANGUAGE plpgsql
SET search_path = public, pg_temp AS $$
BEGIN
  IF OLD."retirada_en" IS NOT NULL
     OR NEW."retirada_en" IS NULL
     OR NEW."empresa_id" <> OLD."empresa_id"
     OR NEW."usuario_id" <> OLD."usuario_id"
     OR NEW."canal" <> OLD."canal"
     OR NEW."version" <> OLD."version"
     OR NEW."otorgada_en" <> OLD."otorgada_en"
     OR NEW."creado_en" <> OLD."creado_en" THEN
    RAISE EXCEPTION 'autorizaciones_promociones_retiro' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "autorizaciones_promociones_retiro"
BEFORE UPDATE ON "autorizaciones_promociones"
FOR EACH ROW EXECUTE FUNCTION "autorizaciones_promociones_retiro"();

-- Casos de reclamo de perfiles creados por la empresa que pasan a revisión (D137, D151, D161). Ningún caso vincula
-- la cuenta al perfil ni fusiona historiales; el procedimiento de revisión no está definido y estos registros no se
-- modifican.
CREATE TYPE "motivo_reclamo_perfil" AS ENUM ('contacto_no_verificable', 'conflicto', 'sin_coincidencia');
CREATE TYPE "origen_reclamo_perfil" AS ENUM ('compra', 'registro_heredado');

CREATE TABLE "reclamos_perfil_cliente" (
    "id" SERIAL NOT NULL,
    "empresa_id" INTEGER NOT NULL,
    "usuario_id" INTEGER NOT NULL,
    "cliente_id" INTEGER,
    "telefono_declarado" TEXT NOT NULL,
    "motivo" "motivo_reclamo_perfil" NOT NULL,
    "origen" "origen_reclamo_perfil" NOT NULL,
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "reclamos_perfil_cliente_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "reclamos_perfil_cliente_declaracion_key" ON "reclamos_perfil_cliente"("empresa_id", "usuario_id", "telefono_declarado");
CREATE INDEX "reclamos_perfil_cliente_empresa_id_cliente_id_idx" ON "reclamos_perfil_cliente"("empresa_id", "cliente_id");
CREATE INDEX "reclamos_perfil_cliente_empresa_id_usuario_id_idx" ON "reclamos_perfil_cliente"("empresa_id", "usuario_id");
ALTER TABLE "reclamos_perfil_cliente" ADD CONSTRAINT "reclamos_perfil_cliente_empresa_id_fkey"
  FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "reclamos_perfil_cliente" ADD CONSTRAINT "reclamos_perfil_cliente_usuario_id_fkey"
  FOREIGN KEY ("empresa_id", "usuario_id") REFERENCES "usuarios"("empresa_id", "id") ON DELETE CASCADE ON UPDATE RESTRICT;
ALTER TABLE "reclamos_perfil_cliente" ADD CONSTRAINT "reclamos_perfil_cliente_cliente_id_fkey"
  FOREIGN KEY ("empresa_id", "cliente_id") REFERENCES "clientes"("empresa_id", "id") ON DELETE CASCADE ON UPDATE RESTRICT;
ALTER TABLE "reclamos_perfil_cliente" ADD CONSTRAINT "reclamos_perfil_cliente_telefono_check"
  CHECK ("telefono_declarado" ~ '^[0-9]{7,15}$');
ALTER TABLE "reclamos_perfil_cliente" ADD CONSTRAINT "reclamos_perfil_cliente_motivo_check"
  CHECK (("motivo" = 'sin_coincidencia') = ("cliente_id" IS NULL));

CREATE FUNCTION "reclamos_perfil_cliente_inmutables"() RETURNS trigger LANGUAGE plpgsql
SET search_path = public, pg_temp AS $$
BEGIN
  RAISE EXCEPTION 'reclamos_perfil_cliente_inmutables' USING ERRCODE = 'check_violation';
END;
$$;

CREATE TRIGGER "reclamos_perfil_cliente_inmutables"
BEFORE UPDATE ON "reclamos_perfil_cliente"
FOR EACH ROW EXECUTE FUNCTION "reclamos_perfil_cliente_inmutables"();

ALTER TABLE "traspasos_compra" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "traspasos_compra" FORCE ROW LEVEL SECURITY;
CREATE POLICY "traspasos_compra_empresa" ON "traspasos_compra"
  USING ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int)
  WITH CHECK ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int);

ALTER TABLE "codigos_verificacion_cuenta" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "codigos_verificacion_cuenta" FORCE ROW LEVEL SECURITY;
CREATE POLICY "codigos_verificacion_cuenta_empresa" ON "codigos_verificacion_cuenta"
  USING ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int)
  WITH CHECK ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int);

ALTER TABLE "codigos_resultado_compra" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "codigos_resultado_compra" FORCE ROW LEVEL SECURITY;
CREATE POLICY "codigos_resultado_compra_empresa" ON "codigos_resultado_compra"
  USING ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int)
  WITH CHECK ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int);

ALTER TABLE "autorizaciones_promociones" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "autorizaciones_promociones" FORCE ROW LEVEL SECURITY;
CREATE POLICY "autorizaciones_promociones_empresa" ON "autorizaciones_promociones"
  USING ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int)
  WITH CHECK ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int);

ALTER TABLE "reclamos_perfil_cliente" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "reclamos_perfil_cliente" FORCE ROW LEVEL SECURITY;
CREATE POLICY "reclamos_perfil_cliente_empresa" ON "reclamos_perfil_cliente"
  USING ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int)
  WITH CHECK ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int);
