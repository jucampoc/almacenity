-- 20270217120000_cierre_telefono_primer_acceso (D294, docs/autenticacion-centralizada.md, sección 8.33).
--
-- Solo es posible mientras ninguna cuenta haya cerrado su inicio por teléfono de esta forma: quitar la columna lo reabriría. Si no,
-- se detiene sin cambios. Se ejecuta en una sola transacción, con el rol de migraciones y la api detenida; después se borra su fila
-- en "_prisma_migrations" y se ejecuta db:roles con la versión anterior.

DO $$
DECLARE
  cerradas boolean;
BEGIN
  LOCK TABLE "usuarios" IN ACCESS EXCLUSIVE MODE;
  ALTER TABLE "usuarios" NO FORCE ROW LEVEL SECURITY;
  SELECT EXISTS (SELECT 1 FROM "usuarios" u WHERE u."acceso_heredado_cerrado_en" IS NOT NULL) INTO cerradas;
  ALTER TABLE "usuarios" FORCE ROW LEVEL SECURITY;
  IF cerradas THEN
    RAISE EXCEPTION 'Hay cuentas que ya cerraron su inicio por teléfono: la reversión se detiene.'
      USING ERRCODE = 'check_violation';
  END IF;
END
$$;

DROP TRIGGER "sesiones_cuenta_cerrar_acceso_heredado" ON "sesiones_cuenta";
DROP FUNCTION "sesiones_cuenta_cerrar_acceso_heredado"();
DROP TRIGGER "usuarios_acceso_heredado" ON "usuarios";
DROP FUNCTION "usuarios_acceso_heredado"();
ALTER TABLE "usuarios" DROP COLUMN "acceso_heredado_cerrado_en";
