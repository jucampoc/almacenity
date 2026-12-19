-- D294 (docs/autenticacion-centralizada.md, sección 8.33): cierre del inicio por teléfono después del primer acceso central completo.
-- La fecha la fija la base en la misma transacción que crea la primera sesión central, cuando ya se comprobaron el correo, la
-- contraseña, las aceptaciones y el MFA que exija la cuenta. Si esa transacción no se confirma, la cuenta conserva el teléfono.
-- No se llena en las cuentas existentes y no toca el teléfono, que sigue como contacto. La api nueva no funciona sin esta columna.

ALTER TABLE "usuarios" ADD COLUMN "acceso_heredado_cerrado_en" TIMESTAMPTZ(3);

-- Se fija una sola vez, con el correo verificado y una sesión central de la cuenta, y no se quita
CREATE FUNCTION "usuarios_acceso_heredado"() RETURNS trigger LANGUAGE plpgsql
SET search_path = public, pg_temp AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW."acceso_heredado_cerrado_en" IS NOT NULL THEN
      RAISE EXCEPTION 'usuarios_acceso_heredado' USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
  END IF;
  IF NEW."acceso_heredado_cerrado_en" IS NOT DISTINCT FROM OLD."acceso_heredado_cerrado_en" THEN
    RETURN NEW;
  END IF;
  IF OLD."acceso_heredado_cerrado_en" IS NOT NULL
     OR NEW."correo_verificado_en" IS NULL
     OR NOT EXISTS (
       SELECT 1 FROM "sesiones_cuenta" s
       WHERE s."empresa_id" = NEW."empresa_id" AND s."usuario_id" = NEW."id"
     ) THEN
    RAISE EXCEPTION 'usuarios_acceso_heredado' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "usuarios_acceso_heredado"
BEFORE INSERT OR UPDATE ON "usuarios"
FOR EACH ROW EXECUTE FUNCTION "usuarios_acceso_heredado"();

-- El alta de la sesión ya bloqueó la fila de la cuenta (sesiones_cuenta_proteger): dos accesos simultáneos se ordenan y solo el
-- primero fija la fecha
CREATE FUNCTION "sesiones_cuenta_cerrar_acceso_heredado"() RETURNS trigger LANGUAGE plpgsql
SET search_path = public, pg_temp AS $$
BEGIN
  UPDATE "usuarios" u SET "acceso_heredado_cerrado_en" = CURRENT_TIMESTAMP
  WHERE u."empresa_id" = NEW."empresa_id" AND u."id" = NEW."usuario_id"
    AND u."acceso_heredado_cerrado_en" IS NULL AND u."correo_verificado_en" IS NOT NULL;
  RETURN NULL;
END;
$$;

CREATE TRIGGER "sesiones_cuenta_cerrar_acceso_heredado"
AFTER INSERT ON "sesiones_cuenta"
FOR EACH ROW EXECUTE FUNCTION "sesiones_cuenta_cerrar_acceso_heredado"();
