-- 20270205120000_correos_recuperacion_cuenta (D245, docs/autenticacion-centralizada.md, sección 8.27).
--
-- Solo es posible mientras nadie haya pedido registrar un correo de recuperación: borrar las tablas perdería las direcciones
-- verificadas y su historial. Con alguno se detiene sin cambios. El valor correo_recuperacion de proposito_codigo_cuenta se
-- conserva sin uso, porque PostgreSQL no permite quitar valores de un enum. Se ejecuta en una sola transacción, con el rol de
-- migraciones y la api detenida; después se borra la fila de la migración en "_prisma_migrations".

DO $$
BEGIN
  ALTER TABLE "correos_recuperacion_cuenta" NO FORCE ROW LEVEL SECURITY;
  IF EXISTS (SELECT 1 FROM "correos_recuperacion_cuenta") THEN
    RAISE EXCEPTION 'Hay correos de recuperación registrados: la reversión los borraría.'
      USING ERRCODE = 'check_violation';
  END IF;
END
$$;

DROP TRIGGER "usuarios_correo_distinto_recuperacion" ON "usuarios";
DROP FUNCTION "usuarios_correo_distinto_recuperacion"();
DROP TABLE "correos_recuperacion_historial";
DROP TABLE "correos_recuperacion_cuenta";
DROP FUNCTION "correos_recuperacion_cuenta_registrar"();
DROP FUNCTION "correos_recuperacion_cuenta_reglas"();
DROP FUNCTION "correos_recuperacion_historial_inmutable"();
DROP TYPE "accion_correo_recuperacion";
