-- Corrección de 15b-4a: fecha de actualización y revocación irreversible de los tokens de verificación
ALTER TABLE "verificaciones_correo_operador" ADD COLUMN "actualizado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- Una revocación registrada no se deshace ni se cambia, aunque no exista otro token vigente
CREATE FUNCTION "verificaciones_correo_operador_revocacion_definitiva"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD."revocado_en" IS NOT NULL AND NEW."revocado_en" IS DISTINCT FROM OLD."revocado_en" THEN
    RAISE EXCEPTION 'verificaciones_correo_operador_revocacion_definitiva' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "verificaciones_correo_operador_revocacion_definitiva"
BEFORE UPDATE OF "revocado_en" ON "verificaciones_correo_operador"
FOR EACH ROW EXECUTE FUNCTION "verificaciones_correo_operador_revocacion_definitiva"();

-- La base mantiene actualizado_en: quien revoca solo tiene UPDATE sobre revocado_en
CREATE FUNCTION "verificaciones_correo_operador_actualizado_en"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW."actualizado_en" := CURRENT_TIMESTAMP;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "verificaciones_correo_operador_actualizado_en"
BEFORE UPDATE ON "verificaciones_correo_operador"
FOR EACH ROW EXECUTE FUNCTION "verificaciones_correo_operador_actualizado_en"();
