-- 20270210120000_planes_suscripciones (D4 y D8, docs/arquitectura-multiempresa.md, sección 10.3).
--
-- Se detiene sin cambiar nada si hay planes o suscripciones, porque borrarlos perdería lo que cada empresa contrató, o si algún
-- operador tiene plataforma.empresas.suscripcion: retíralo antes con operadores:aprovisionar. Se ejecuta en una sola
-- transacción, con el rol de migraciones y después de volver a la versión anterior de la api; después se borra la fila de la
-- migración en "_prisma_migrations".

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "planes") OR EXISTS (SELECT 1 FROM "suscripciones")
     OR EXISTS (SELECT 1 FROM "operadores_plataforma" WHERE 'plataforma.empresas.suscripcion' = ANY ("permisos")) THEN
    RAISE EXCEPTION 'reversion_planes_suscripciones' USING ERRCODE = 'check_violation';
  END IF;
END
$$;

DROP FUNCTION "registrar_suscripcion_empresa"(text, integer, integer);
DROP TABLE "suscripciones";
DROP FUNCTION "suscripciones_reglas"();
DROP TABLE "planes";
ALTER TABLE "operadores_plataforma" DROP CONSTRAINT "operadores_plataforma_suscripcion_separada_check";
ALTER TABLE "operadores_plataforma" DROP CONSTRAINT "operadores_plataforma_permisos_check";
ALTER TABLE "operadores_plataforma" ADD CONSTRAINT "operadores_plataforma_permisos_check"
  CHECK ("permisos" <@ ARRAY[
    'plataforma.empresas.ver',
    'plataforma.empresas.crear',
    'plataforma.empresas.subdominio',
    'plataforma.empresas.suspender',
    'plataforma.reclamos.ver',
    'plataforma.reclamos.revisar',
    'plataforma.reclamos.aprobar',
    'plataforma.avisos_vinculo.reenviar',
    'plataforma.avisos_vinculo.cerrar',
    'plataforma.cola_correo.reanudar',
    'plataforma.rechazos_telefono.ver'
  ]::TEXT[]);
