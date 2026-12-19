-- 20270215120000_propositos_recuperacion_cuenta y 20270215130000_recuperacion_central_cuentas (D284 a D288,
-- docs/autenticacion-centralizada.md, sección 8.30).
--
-- Solo es posible mientras nadie haya pedido una recuperación y ningún operador tenga sus permisos: borrar las tablas perdería la
-- auditoría del soporte. Si no, se detiene sin cambios. El valor recuperacion_cuenta de proposito_codigo_cuenta y de
-- proposito_enlace_cuenta se conserva sin uso, porque PostgreSQL no permite quitar valores de un enum. Se ejecuta en una sola
-- transacción, con el rol de migraciones y la api detenida; después se borra la fila de 20270215130000 en "_prisma_migrations" (la
-- de 20270215120000 se deja) y se ejecuta db:roles con la versión anterior.

DO $$
BEGIN
  ALTER TABLE "recuperaciones_cuenta" NO FORCE ROW LEVEL SECURITY;
  IF EXISTS (SELECT 1 FROM "recuperaciones_cuenta")
     OR EXISTS (SELECT 1 FROM "operadores_plataforma" o
       WHERE o."permisos" && ARRAY['plataforma.recuperaciones.ver', 'plataforma.recuperaciones.revisar',
         'plataforma.recuperaciones.aprobar']::TEXT[]) THEN
    RAISE EXCEPTION 'Hay recuperaciones registradas u operadores con sus permisos: la reversión se detiene.'
      USING ERRCODE = 'check_violation';
  END IF;
END
$$;

DROP FUNCTION "aprobar_recuperacion_operador"(text, integer, text, text, text);
DROP FUNCTION "revisar_recuperacion_operador"(text, integer, text, text);
DROP FUNCTION "consultar_recuperacion_operador"(text, integer);
DROP FUNCTION "consultar_recuperaciones_operador"(text, text, integer, integer);
DROP FUNCTION "completar_recuperacion_cuenta"(integer);
DROP FUNCTION "perfil_para_recuperar"(integer);
DROP TRIGGER "recuperaciones_cuenta_reglas" ON "recuperaciones_cuenta";
DROP FUNCTION "recuperaciones_cuenta_reglas"();
DROP FUNCTION "estado_recuperacion_cuenta"(public."recuperaciones_cuenta");
DROP FUNCTION "impedimento_recuperacion_cuenta"(public."recuperaciones_cuenta");
DROP FUNCTION "perfil_recuperacion_cuenta"(integer, integer);
DROP TABLE "aprobaciones_recuperacion_operador";
DROP TABLE "revisiones_recuperacion_operador";
DROP TABLE "recuperaciones_cuenta";
DROP FUNCTION "aprobaciones_recuperacion_operador_separacion"();
DROP FUNCTION "auditoria_recuperacion_operador_inmutable"();
DROP TYPE "decision_aprobacion_recuperacion";
DROP TYPE "decision_revision_recuperacion";

CREATE OR REPLACE FUNCTION "vigencia_enlace_cuenta"("proposito" "proposito_enlace_cuenta") RETURNS interval
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE "proposito"
    WHEN 'invitacion_primer_administrador' THEN interval '24 hours'
    WHEN 'invitacion_empleado' THEN interval '72 hours'
    WHEN 'restablecimiento_contrasena' THEN interval '1 hour'
    WHEN 'cambio_correo' THEN interval '1 hour'
    WHEN 'registro_cliente' THEN interval '30 minutes'
    WHEN 'migracion_cuenta' THEN interval '72 hours'
  END
$$;

ALTER TABLE "operadores_plataforma" DROP CONSTRAINT "operadores_plataforma_recuperacion_separada_check";
ALTER TABLE "operadores_plataforma" DROP CONSTRAINT "operadores_plataforma_permisos_check";
ALTER TABLE "operadores_plataforma" ADD CONSTRAINT "operadores_plataforma_permisos_check"
  CHECK ("permisos" <@ ARRAY[
    'plataforma.empresas.ver',
    'plataforma.empresas.crear',
    'plataforma.empresas.subdominio',
    'plataforma.empresas.suspender',
    'plataforma.empresas.suscripcion',
    'plataforma.reclamos.ver',
    'plataforma.reclamos.revisar',
    'plataforma.reclamos.aprobar',
    'plataforma.avisos_vinculo.reenviar',
    'plataforma.avisos_vinculo.cerrar',
    'plataforma.cola_correo.reanudar',
    'plataforma.rechazos_telefono.ver'
  ]::TEXT[]);
