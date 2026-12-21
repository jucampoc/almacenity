-- D296 (docs/autenticacion-centralizada.md): el acceso por teléfono y la migración de cuentas
-- quedan retirados globalmente. El teléfono permanece como dato de contacto. No hay usuarios ni
-- datos reales que deban conservar los artefactos de transición eliminados aquí.

DROP TRIGGER IF EXISTS "sesiones_cuenta_cerrar_acceso_heredado" ON "sesiones_cuenta";
DROP FUNCTION IF EXISTS "sesiones_cuenta_cerrar_acceso_heredado"();
DROP TRIGGER IF EXISTS "usuarios_acceso_heredado" ON "usuarios";
DROP FUNCTION IF EXISTS "usuarios_acceso_heredado"();

ALTER TABLE "usuarios" DROP CONSTRAINT IF EXISTS "usuarios_version_minima_token_check";
ALTER TABLE "usuarios" DROP COLUMN IF EXISTS "version_minima_token";
ALTER TABLE "usuarios" DROP COLUMN IF EXISTS "acceso_heredado_cerrado_en";

DROP TABLE IF EXISTS "comprobaciones_migracion_cuentas";
DROP TABLE IF EXISTS "migraciones_cuentas_detalle";
DROP TABLE IF EXISTS "migraciones_cuentas";
DROP FUNCTION IF EXISTS "registro_migracion_cuentas_inmutable"();
DROP FUNCTION IF EXISTS "migraciones_cuentas_proteger"();
DROP TYPE IF EXISTS "momento_comprobacion_migracion";
DROP TYPE IF EXISTS "situacion_cuenta_migracion";
DROP TYPE IF EXISTS "estado_migracion_cuentas";

-- Quita solo enlaces que ya no tienen un propósito válido en el producto.
DELETE FROM "enlaces_cuenta" WHERE "proposito"::text = 'migracion_cuenta';
ALTER TABLE "enlaces_cuenta" ALTER COLUMN "proposito" TYPE TEXT USING "proposito"::text;
DROP TYPE "proposito_enlace_cuenta";
CREATE TYPE "proposito_enlace_cuenta" AS ENUM (
  'invitacion_primer_administrador',
  'invitacion_empleado',
  'restablecimiento_contrasena',
  'cambio_correo',
  'registro_cliente',
  'recuperacion_cuenta'
);
ALTER TABLE "enlaces_cuenta" ALTER COLUMN "proposito"
  TYPE "proposito_enlace_cuenta" USING "proposito"::"proposito_enlace_cuenta";
