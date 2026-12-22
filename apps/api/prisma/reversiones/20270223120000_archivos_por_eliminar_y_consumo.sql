-- 20270223120000_archivos_por_eliminar_y_consumo (docs/almacenamiento-r2.md).
--
-- Se detiene sin cambiar nada si quedan archivos por borrar: se perdería el registro de los que siguen en el almacenamiento. Se
-- ejecuta en una sola transacción, con el rol de migraciones y después de volver a la versión anterior de la api; después se borra
-- la fila de la migración en "_prisma_migrations" y se ejecuta db:roles.

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "archivos_por_eliminar") THEN
    RAISE EXCEPTION 'reversion_archivos_por_eliminar' USING ERRCODE = 'check_violation';
  END IF;
END
$$;

DROP TRIGGER "producto_fotos_archivos" ON "producto_fotos";
DROP TRIGGER "devolucion_fotos_archivos" ON "devolucion_fotos";
DROP FUNCTION "consumo_almacenamiento_operador"(text);
DROP FUNCTION "empresas_con_archivos_por_eliminar"();
DROP FUNCTION "registrar_archivos_de_foto"();
DROP FUNCTION "claves_de_foto"(jsonb, text);
DROP TABLE "archivos_por_eliminar";
