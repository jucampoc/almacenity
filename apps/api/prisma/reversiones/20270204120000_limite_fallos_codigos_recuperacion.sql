-- 20270204120000_limite_fallos_codigos_recuperacion (D244, docs/autenticacion-centralizada.md, sección 8.27).
--
-- Solo es posible mientras ninguna cuenta tenga fallos registrados: borrar el contador volvería a habilitar los conjuntos
-- deshabilitados y perdería los fallos de los demás. Con alguno se detiene sin cambios. Se ejecuta en una sola transacción,
-- con el rol de migraciones y la api detenida; después se borra la fila de la migración en "_prisma_migrations".

DO $$
BEGIN
  ALTER TABLE "usuarios" NO FORCE ROW LEVEL SECURITY;
  IF EXISTS (SELECT 1 FROM "usuarios" WHERE "codigos_recuperacion_fallos" > 0) THEN
    RAISE EXCEPTION 'Hay fallos de códigos de recuperación registrados: la reversión los borraría.'
      USING ERRCODE = 'check_violation';
  END IF;
  ALTER TABLE "usuarios" FORCE ROW LEVEL SECURITY;
END
$$;

ALTER TABLE "usuarios" DROP COLUMN "codigos_recuperacion_fallos";
