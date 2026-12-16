-- D231: el enlace de registro de clientes vence a los 30 minutos. Las demás vigencias no cambian.
--
-- No cambia filas. Los enlaces ya emitidos conservan sus 10 minutos, así que la restricción admite los dos plazos solo para
-- este propósito. Sin eso, esas filas no se podrían usar ni reemplazar, ni restaurar desde una copia.

CREATE OR REPLACE FUNCTION "vigencia_enlace_cuenta"("proposito" "proposito_enlace_cuenta") RETURNS interval
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE "proposito"
    WHEN 'invitacion_primer_administrador' THEN interval '24 hours'
    WHEN 'invitacion_empleado' THEN interval '72 hours'
    WHEN 'restablecimiento_contrasena' THEN interval '1 hour'
    WHEN 'cambio_correo' THEN interval '1 hour'
    WHEN 'registro_cliente' THEN interval '30 minutes'
  END
$$;

ALTER TABLE "enlaces_cuenta" DROP CONSTRAINT "enlaces_cuenta_vigencia_check";
ALTER TABLE "enlaces_cuenta" ADD CONSTRAINT "enlaces_cuenta_vigencia_check" CHECK (
  "vence_en" = "creado_en" + "vigencia_enlace_cuenta"("proposito")
  OR ("proposito" = 'registro_cliente' AND "vence_en" = "creado_en" + interval '10 minutes'));
