-- 20270206120000_unicidad_correos_recuperacion (D246, docs/autenticacion-centralizada.md, sección 8.27).
--
-- No pierde datos: la tabla solo repite direcciones de usuarios y correos_recuperacion_cuenta. Pero la regla deja de cumplirse
-- desde ese momento, y volver a aplicar la migración se detendrá si entretanto aparecieron conflictos. Se ejecuta antes de la
-- reversión de 20270205120000_correos_recuperacion_cuenta, en una sola transacción, con el rol de migraciones y la api
-- detenida; después se borra la fila de la migración en "_prisma_migrations".

DROP TRIGGER "correos_recuperacion_cuenta_ocupar" ON "correos_recuperacion_cuenta";
DROP TRIGGER "usuarios_ocupar_correo" ON "usuarios";
DROP FUNCTION "correos_recuperacion_cuenta_ocupar"();
DROP FUNCTION "usuarios_ocupar_correo"();
DROP FUNCTION "ocupar_direccion_correo"(integer, integer, text, "uso_direccion_correo", timestamptz);
DROP TABLE "direcciones_correo_empresa";
DROP TYPE "uso_direccion_correo";
