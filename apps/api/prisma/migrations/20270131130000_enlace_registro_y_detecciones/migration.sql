-- D227, D228 y D230: vigencia del enlace de registro y totales diarios de lo que detecta la api en los intentos de acceso.
--
-- No cambia filas. El enlace de registro conserva los 10 minutos que tenía el código que reemplaza; las demás vigencias no
-- cambian. El valor registro_cliente de proposito_codigo_cuenta queda sin uso: los códigos ya emitidos vencen solos.

CREATE OR REPLACE FUNCTION "vigencia_enlace_cuenta"("proposito" "proposito_enlace_cuenta") RETURNS interval
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE "proposito"
    WHEN 'invitacion_primer_administrador' THEN interval '24 hours'
    WHEN 'invitacion_empleado' THEN interval '72 hours'
    WHEN 'restablecimiento_contrasena' THEN interval '1 hour'
    WHEN 'cambio_correo' THEN interval '1 hour'
    WHEN 'registro_cliente' THEN interval '10 minutes'
  END
$$;

-- Totales por día (UTC), tipo y operación. Solo cuenta: no guarda cuentas, correos, direcciones IP, empresas ni sus huellas, así
-- que las filas están acotadas por la cantidad de tipos y operaciones.
CREATE TYPE "tipo_deteccion_acceso" AS ENUM (
  'bloqueo_cuenta',
  'bloqueos_repetidos',
  'identificadores_por_origen',
  'origenes_por_empresa'
);

CREATE TABLE "detecciones_acceso" (
    "tipo" "tipo_deteccion_acceso" NOT NULL,
    "operacion" TEXT NOT NULL,
    "dia" DATE NOT NULL,
    "total" BIGINT NOT NULL,

    CONSTRAINT "detecciones_acceso_pkey" PRIMARY KEY ("tipo", "operacion", "dia")
);
ALTER TABLE "detecciones_acceso" ADD CONSTRAINT "detecciones_acceso_datos_check" CHECK (
  "total" > 0
  AND "operacion" IN ('inicio_sesion', 'reautenticacion', 'verificacion_mfa', 'verificacion_correo'));

CREATE FUNCTION "detecciones_acceso_reglas"() RETURNS trigger LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW."total" = OLD."total" + 1
     AND (NEW."tipo", NEW."operacion", NEW."dia") = (OLD."tipo", OLD."operacion", OLD."dia") THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'detecciones_acceso_reglas' USING ERRCODE = 'check_violation';
END;
$$;
CREATE TRIGGER "detecciones_acceso_reglas" BEFORE UPDATE OR DELETE ON "detecciones_acceso"
FOR EACH ROW EXECUTE FUNCTION "detecciones_acceso_reglas"();

-- Los privilegios por omisión dan acceso a la api en cada tabla nueva: se retiran.
DO $$
DECLARE
  concedido record;
BEGIN
  FOR concedido IN
    SELECT DISTINCT c.oid::regclass::text AS objeto, a.grantee::regrole::text AS rol
    FROM pg_class c
    CROSS JOIN LATERAL aclexplode(c.relacl) a
    WHERE c.oid = '"detecciones_acceso"'::regclass AND a.grantee <> 0 AND a.grantee <> c.relowner
  LOOP
    EXECUTE format('REVOKE ALL ON TABLE %s FROM %s', concedido.objeto, concedido.rol);
  END LOOP;
END
$$;

CREATE FUNCTION "sumar_deteccion_acceso"("tipo_detectado" text, "operacion_detectada" text) RETURNS void
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  INSERT INTO public."detecciones_acceso" AS d ("tipo", "operacion", "dia", "total")
  VALUES ("tipo_detectado"::public."tipo_deteccion_acceso", "operacion_detectada",
    (pg_catalog.now() AT TIME ZONE 'UTC')::date, 1)
  ON CONFLICT ("tipo", "operacion", "dia") DO UPDATE SET "total" = d."total" + 1;
$$;

CREATE FUNCTION "metricas_detecciones_acceso"("hash_identificador" text, "dias" integer)
RETURNS TABLE ("dia" text, "tipo" text, "operacion" text, "total" integer)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF public."operador_con_permiso"("hash_identificador", 'plataforma.reclamos.ver') IS NULL THEN
    RAISE EXCEPTION 'operador_sin_permiso' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF ("dias" BETWEEN 1 AND 31) IS NOT TRUE THEN
    RAISE EXCEPTION 'metricas_detecciones_acceso' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  RETURN QUERY
  SELECT pg_catalog.to_char(d."dia", 'YYYY-MM-DD'), d."tipo"::text, d."operacion", LEAST(d."total", 2147483647)::integer
  FROM public."detecciones_acceso" d
  WHERE d."dia" > (pg_catalog.now() AT TIME ZONE 'UTC')::date - "dias"
  ORDER BY d."dia", d."tipo", d."operacion";
END;
$$;

REVOKE ALL ON FUNCTION "detecciones_acceso_reglas"() FROM PUBLIC;
REVOKE ALL ON FUNCTION "sumar_deteccion_acceso"(text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION "metricas_detecciones_acceso"(text, integer) FROM PUBLIC;
