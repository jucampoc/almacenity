-- Entrega 7 de la autenticación centralizada: alta por invitación al correo, restablecimiento por enlace y cambio
-- del correo de acceso (D100, D101, D116, D117, D122, D123, D124, D130, D131, D138, D145, D156 y D160).

-- Cuentas pendientes de activación. Una cuenta creada por invitación nace sin contraseña, sin teléfono obligatorio,
-- inactiva y con activada_en vacío. Se activa una sola vez, cuando la persona aceptó la invitación (correo verificado,
-- contraseña elegida y aceptaciones registradas) y, si su cuenta lo exige, configuró el MFA. Las cuentas existentes y
-- las que crean los flujos que siguen vigentes (registro heredado de clientes) quedan activadas.
ALTER TABLE "usuarios" ALTER COLUMN "contrasena_hash" DROP NOT NULL;
ALTER TABLE "usuarios" ALTER COLUMN "telefono" DROP NOT NULL;
ALTER TABLE "usuarios" ADD COLUMN "activada_en" TIMESTAMPTZ(3);
UPDATE "usuarios" SET "activada_en" = "creado_en";
ALTER TABLE "usuarios" ALTER COLUMN "activada_en" SET DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "usuarios" ADD CONSTRAINT "usuarios_activacion_check"
  CHECK ("activada_en" IS NOT NULL OR ("activo" = false AND "correo" IS NOT NULL AND "clase" IN ('dueno', 'empleado')));
ALTER TABLE "usuarios" ADD CONSTRAINT "usuarios_contrasena_activada_check"
  CHECK ("activada_en" IS NULL OR "contrasena_hash" IS NOT NULL);

-- Aceptaciones de textos legales al activar la cuenta (D138): versión del texto, fecha, empresa y finalidad. Son
-- evidencia: no se modifican. La autorización de promociones no forma parte de la activación (D138, D141).
CREATE TYPE "finalidad_aceptacion_cuenta" AS ENUM ('terminos', 'aviso_tratamiento');

CREATE TABLE "aceptaciones_cuenta" (
    "id" SERIAL NOT NULL,
    "empresa_id" INTEGER NOT NULL,
    "usuario_id" INTEGER NOT NULL,
    "finalidad" "finalidad_aceptacion_cuenta" NOT NULL,
    "version" TEXT NOT NULL,
    "aceptado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "aceptaciones_cuenta_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "aceptaciones_cuenta_empresa_id_usuario_id_idx" ON "aceptaciones_cuenta"("empresa_id", "usuario_id");
ALTER TABLE "aceptaciones_cuenta" ADD CONSTRAINT "aceptaciones_cuenta_empresa_id_fkey"
  FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "aceptaciones_cuenta" ADD CONSTRAINT "aceptaciones_cuenta_usuario_id_fkey"
  FOREIGN KEY ("empresa_id", "usuario_id") REFERENCES "usuarios"("empresa_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "aceptaciones_cuenta" ADD CONSTRAINT "aceptaciones_cuenta_version_check"
  CHECK (char_length("version") BETWEEN 1 AND 100 AND "version" = btrim("version"));

CREATE FUNCTION "aceptaciones_cuenta_inmutables"() RETURNS trigger LANGUAGE plpgsql
SET search_path = public, pg_temp AS $$
BEGIN
  RAISE EXCEPTION 'aceptaciones_cuenta_inmutables' USING ERRCODE = 'check_violation';
END;
$$;

CREATE TRIGGER "aceptaciones_cuenta_inmutables"
BEFORE UPDATE ON "aceptaciones_cuenta"
FOR EACH ROW EXECUTE FUNCTION "aceptaciones_cuenta_inmutables"();

ALTER TABLE "aceptaciones_cuenta" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "aceptaciones_cuenta" FORCE ROW LEVEL SECURITY;
CREATE POLICY "aceptaciones_cuenta_empresa" ON "aceptaciones_cuenta"
  USING ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int)
  WITH CHECK ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int);

-- La activación ocurre una sola vez y exige el correo verificado y las dos aceptaciones. Una cuenta pendiente nace
-- sin contraseña: la elige la persona al aceptar la invitación (D100, D145).
CREATE FUNCTION "usuarios_activacion"() RETURNS trigger LANGUAGE plpgsql
SET search_path = public, pg_temp AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW."activada_en" IS NULL AND NEW."contrasena_hash" IS NOT NULL THEN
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

CREATE TRIGGER "usuarios_activacion"
BEFORE INSERT OR UPDATE ON "usuarios"
FOR EACH ROW EXECUTE FUNCTION "usuarios_activacion"();

-- Invitación del primer Administrador al correo (D116, D122, D131, D145). Reemplaza la invitación ligada al teléfono
-- de la fase 15e: crea o reutiliza la cuenta pendiente del primer Administrador con el rol Dueño predeterminado,
-- invalida su invitación pendiente y guarda solo el hash del token nuevo, con 24 horas de vigencia. Reenviarla a otra
-- dirección corrige el correo de la cuenta pendiente (D123). Resultados: 'emitida' con el vencimiento, el código de
-- empresa (para el enlace) y el correo normalizado; 'inexistente', 'con_dueno', 'sin_codigo', 'invalida',
-- 'correo_en_uso' o NULL (sesión o permiso inválidos).
CREATE FUNCTION "invitar_primer_administrador"("hash_identificador" text, "empresa" integer, "nombre" text, "correo" text, "token_hash" text)
RETURNS TABLE ("resultado" text, "vence_en" timestamptz, "codigo_empresa" text, "correo_destino" text)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  operador integer;
  interna boolean;
  normalizado text;
  nombre_limpio text;
  cuenta integer;
  rol integer;
BEGIN
  operador := public."operador_con_permiso"("hash_identificador", 'plataforma.empresas.crear');
  IF operador IS NULL THEN
    RETURN;
  END IF;
  SELECT e."interna", e."codigo_empresa" INTO interna, "codigo_empresa"
  FROM public."empresas" e WHERE e."id" = "empresa" FOR UPDATE;
  IF NOT FOUND THEN
    "resultado" := 'inexistente';
    "codigo_empresa" := NULL;
    RETURN NEXT;
    RETURN;
  END IF;
  IF interna OR EXISTS (
    SELECT 1 FROM public."usuarios" u
    WHERE u."empresa_id" = "empresa" AND u."clase" = 'dueno' AND u."activada_en" IS NOT NULL
  ) THEN
    "resultado" := 'con_dueno';
    "codigo_empresa" := NULL;
    RETURN NEXT;
    RETURN;
  END IF;
  normalizado := pg_catalog.lower(pg_catalog.btrim(invitar_primer_administrador."correo"));
  nombre_limpio := pg_catalog.btrim(invitar_primer_administrador."nombre");
  IF nombre_limpio IS NULL OR pg_catalog.char_length(nombre_limpio) NOT BETWEEN 1 AND 100
     OR normalizado IS NULL OR pg_catalog.char_length(normalizado) NOT BETWEEN 3 AND 254
     OR normalizado !~ '^[^@[:space:]<>"'',;]+@[^@[:space:]<>"'',;]+$'
     OR invitar_primer_administrador."token_hash" IS NULL
     OR invitar_primer_administrador."token_hash" !~ '^[0-9a-f]{64}$' THEN
    "resultado" := 'invalida';
    "codigo_empresa" := NULL;
    RETURN NEXT;
    RETURN;
  END IF;
  IF "codigo_empresa" IS NULL THEN
    "resultado" := 'sin_codigo';
    RETURN NEXT;
    RETURN;
  END IF;
  SELECT u."id" INTO cuenta FROM public."usuarios" u
  WHERE u."empresa_id" = "empresa" AND u."clase" = 'dueno' AND u."activada_en" IS NULL
  ORDER BY u."id" LIMIT 1
  FOR UPDATE;
  IF EXISTS (
    SELECT 1 FROM public."usuarios" u
    WHERE u."empresa_id" = "empresa" AND pg_catalog.lower(pg_catalog.btrim(u."correo")) = normalizado
      AND u."id" IS DISTINCT FROM cuenta
  ) THEN
    "resultado" := 'correo_en_uso';
    "codigo_empresa" := NULL;
    RETURN NEXT;
    RETURN;
  END IF;
  BEGIN
    IF cuenta IS NULL THEN
      SELECT r."id" INTO rol FROM public."roles" r
      WHERE r."empresa_id" = "empresa" AND r."predeterminado" AND r."rol_origen" = 'dueno' AND r."clase" = 'dueno';
      IF rol IS NULL THEN
        "resultado" := 'invalida';
        "codigo_empresa" := NULL;
        RETURN NEXT;
        RETURN;
      END IF;
      INSERT INTO public."usuarios"
        ("empresa_id", "nombre", "telefono", "correo", "contrasena_hash", "clase", "rol_id", "activo", "activada_en",
         "actualizado_en")
      VALUES ("empresa", nombre_limpio, NULL, normalizado, NULL, 'dueno', rol, false, NULL, pg_catalog.now())
      RETURNING public."usuarios"."id" INTO cuenta;
    ELSE
      UPDATE public."usuarios" u SET "nombre" = nombre_limpio, "correo" = normalizado, "actualizado_en" = pg_catalog.now()
      WHERE u."id" = cuenta AND u."empresa_id" = "empresa";
    END IF;
  EXCEPTION
    WHEN unique_violation THEN
      "resultado" := 'correo_en_uso';
      "codigo_empresa" := NULL;
      RETURN NEXT;
      RETURN;
  END;
  UPDATE public."enlaces_cuenta" l SET "invalidado_en" = pg_catalog.now(), "actualizado_en" = pg_catalog.now()
  WHERE l."empresa_id" = "empresa" AND l."usuario_id" = cuenta
    AND l."proposito" = 'invitacion_primer_administrador' AND l."usado_en" IS NULL AND l."invalidado_en" IS NULL;
  INSERT INTO public."enlaces_cuenta"
    ("empresa_id", "usuario_id", "proposito", "correo", "token_hash", "creado_en", "vence_en", "actualizado_en")
  VALUES ("empresa", cuenta, 'invitacion_primer_administrador', normalizado, invitar_primer_administrador."token_hash",
    pg_catalog.now(), pg_catalog.now() + public."vigencia_enlace_cuenta"('invitacion_primer_administrador'),
    pg_catalog.now())
  RETURNING public."enlaces_cuenta"."vence_en" INTO "vence_en";
  "resultado" := 'emitida';
  "correo_destino" := normalizado;
  RETURN NEXT;
END;
$$;
REVOKE ALL ON FUNCTION "invitar_primer_administrador"(text, integer, text, text, text) FROM PUBLIC;

-- Retiro de la invitación del primer dueño ligada al teléfono (15e, D17 reemplazada en parte por D116 y D122). La
-- tabla invitaciones_dueno se conserva como historial, sin acceso para los roles de la API.
DROP FUNCTION "aceptar_invitacion_dueno"(text, integer, text, text, text);
DROP FUNCTION "emitir_invitacion_dueno"(text, integer, text, text);
