-- 20270203120000_codigos_recuperacion_con_sal (D243, docs/autenticacion-centralizada.md, sección 8.27).
--
-- Solo es posible mientras no haya códigos con el formato nuevo: la api anterior no los reconoce y borrarlos dejaría a esas
-- personas sin sus códigos. Con alguno se detiene sin cambios. Se ejecuta en una sola transacción, con el rol de migraciones
-- y la api detenida; después se borra la fila de la migración en "_prisma_migrations".

DO $$
BEGIN
  ALTER TABLE "mfa_codigos_recuperacion_cuenta" NO FORCE ROW LEVEL SECURITY;
  IF EXISTS (SELECT 1 FROM "mfa_codigos_recuperacion_cuenta" WHERE "codigo_hash" !~ '^[0-9a-f]{64}$') THEN
    RAISE EXCEPTION 'Hay códigos de recuperación con el formato nuevo: la reversión los dejaría inservibles.'
      USING ERRCODE = 'check_violation';
  END IF;
  ALTER TABLE "mfa_codigos_recuperacion_cuenta" FORCE ROW LEVEL SECURITY;
END
$$;

ALTER TABLE "mfa_codigos_recuperacion_cuenta" DROP CONSTRAINT "mfa_codigos_recuperacion_cuenta_codigo_hash_check";
ALTER TABLE "mfa_codigos_recuperacion_cuenta" ADD CONSTRAINT "mfa_codigos_recuperacion_cuenta_codigo_hash_check"
  CHECK ("codigo_hash" ~ '^[0-9a-f]{64}$');
