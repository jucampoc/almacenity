-- Reversión del esquema de la entrega 9: migraciones 20270202120000_proposito_migracion_cuenta y
-- 20270202130000_migracion_cuentas_empresa (D147, docs/autenticacion-centralizada.md, sección 8.27).
--
-- Solo es posible antes de usarla. Con alguna migración registrada o alguna invitación emitida se detiene sin cambios, porque
-- borraría su evidencia: en ese caso se revierte cada empresa con «npm run cuentas:migrar -- revertir» y el esquema se deja.
-- Se ejecuta en una sola transacción, con el rol de migraciones y la api detenida; después se borran las filas de las dos
-- migraciones en "_prisma_migrations".

DO $$
DECLARE
  forzadas text[] := ARRAY['enlaces_cuenta', 'migraciones_cuentas'];
  tabla text;
BEGIN
  FOREACH tabla IN ARRAY forzadas LOOP
    EXECUTE format('ALTER TABLE %I NO FORCE ROW LEVEL SECURITY', tabla);
  END LOOP;
  IF EXISTS (SELECT 1 FROM "migraciones_cuentas")
     OR EXISTS (SELECT 1 FROM "enlaces_cuenta" WHERE "proposito"::text = 'migracion_cuenta') THEN
    RAISE EXCEPTION 'La reversión del esquema de la entrega 9 solo es posible antes de usarla.'
      USING ERRCODE = 'check_violation';
  END IF;
  ALTER TABLE "enlaces_cuenta" FORCE ROW LEVEL SECURITY;
END
$$;

DROP TABLE "comprobaciones_migracion_cuentas";
DROP TABLE "migraciones_cuentas_detalle";
DROP TABLE "migraciones_cuentas";
DROP FUNCTION "registro_migracion_cuentas_inmutable"();
DROP FUNCTION "migraciones_cuentas_proteger"();
DROP TYPE "momento_comprobacion_migracion";
DROP TYPE "situacion_cuenta_migracion";
DROP TYPE "estado_migracion_cuentas";

ALTER TABLE "enlaces_cuenta" DROP CONSTRAINT "enlaces_cuenta_vigencia_check";
DROP FUNCTION "vigencia_enlace_cuenta"("proposito_enlace_cuenta");
ALTER TYPE "proposito_enlace_cuenta" RENAME TO "proposito_enlace_cuenta_entrega_9";
CREATE TYPE "proposito_enlace_cuenta" AS ENUM (
  'invitacion_primer_administrador',
  'invitacion_empleado',
  'restablecimiento_contrasena',
  'cambio_correo',
  'registro_cliente'
);
ALTER TABLE "enlaces_cuenta" ALTER COLUMN "proposito" TYPE "proposito_enlace_cuenta"
  USING "proposito"::text::"proposito_enlace_cuenta";
DROP TYPE "proposito_enlace_cuenta_entrega_9";

CREATE FUNCTION "vigencia_enlace_cuenta"("proposito" "proposito_enlace_cuenta") RETURNS interval
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE "proposito"
    WHEN 'invitacion_primer_administrador' THEN interval '24 hours'
    WHEN 'invitacion_empleado' THEN interval '72 hours'
    WHEN 'restablecimiento_contrasena' THEN interval '1 hour'
    WHEN 'cambio_correo' THEN interval '1 hour'
    WHEN 'registro_cliente' THEN interval '30 minutes'
  END
$$;
ALTER TABLE "enlaces_cuenta" ADD CONSTRAINT "enlaces_cuenta_vigencia_check" CHECK (
  "vence_en" = "creado_en" + "vigencia_enlace_cuenta"("proposito")
  OR ("proposito" = 'registro_cliente' AND "vence_en" = "creado_en" + interval '10 minutes'));
