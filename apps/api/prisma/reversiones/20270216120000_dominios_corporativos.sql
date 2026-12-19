-- 20270216120000_dominios_corporativos (D289 y D290, docs/autenticacion-centralizada.md, sección 8.31).
--
-- Solo es posible mientras no haya dominios registrados y ningún operador tenga el permiso: borrar la tabla perdería su historial.
-- Si no, se detiene sin cambios. Devuelve el bloqueo anterior del Administrador único. Se ejecuta en una sola transacción, con el
-- rol de migraciones y la api detenida; después se borra su fila en "_prisma_migrations" y se ejecuta db:roles con la versión
-- anterior. Va antes que la reversión de 20270215130000_recuperacion_central_cuentas.

DO $$
BEGIN
  ALTER TABLE "dominios_empresa" NO FORCE ROW LEVEL SECURITY;
  IF EXISTS (SELECT 1 FROM "dominios_empresa")
     OR EXISTS (SELECT 1 FROM "operadores_plataforma" o
       WHERE 'plataforma.dominios.gestionar' = ANY (o."permisos")) THEN
    RAISE EXCEPTION 'Hay dominios registrados u operadores con su permiso: la reversión se detiene.'
      USING ERRCODE = 'check_violation';
  END IF;
END
$$;

DROP FUNCTION "retirar_dominio_empresa_operador"(text, integer, text);
DROP FUNCTION "verificar_dominio_empresa_operador"(text, integer, text[]);
DROP FUNCTION "dominio_por_verificar_operador"(text, integer);
DROP FUNCTION "iniciar_dominio_empresa_operador"(text, integer, text, text);
DROP FUNCTION "dominios_empresa_operador"(text, integer);
DROP FUNCTION "empresas_dominios_operador"(text, text, integer, integer);
DROP FUNCTION "condicion_correo_recuperacion"(integer, text);
DROP TRIGGER "correos_recuperacion_independencia" ON "correos_recuperacion_cuenta";
DROP FUNCTION "correos_recuperacion_independencia"();

CREATE OR REPLACE FUNCTION "impedimento_recuperacion_cuenta"("caso" public."recuperaciones_cuenta") RETURNS text
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  cuenta record;
  contacto record;
  perfil text;
BEGIN
  PERFORM 1 FROM public."empresas" e
  WHERE e."id" = "caso"."empresa_id" AND e."activa" AND e."estado_operativo" = 'activa'
    AND e."codigo_empresa" IS NOT NULL;
  IF NOT FOUND THEN
    RETURN 'empresa_no_disponible';
  END IF;
  SELECT u."version_credencial", u."correo" INTO cuenta
  FROM public."usuarios" u
  WHERE u."empresa_id" = "caso"."empresa_id" AND u."id" = "caso"."usuario_id" AND u."activo"
    AND u."activada_en" IS NOT NULL AND u."correo_verificado_en" IS NOT NULL;
  perfil := public."perfil_recuperacion_cuenta"("caso"."empresa_id", "caso"."usuario_id");
  IF cuenta."version_credencial" IS NULL OR perfil IS NULL THEN
    RETURN 'cuenta_no_disponible';
  END IF;
  IF cuenta."version_credencial" <> "caso"."version_credencial" THEN
    RETURN 'cuenta_cambiada';
  END IF;
  SELECT c."correo", c."verificado_en", c."disponible_desde", c."vigente_hasta" INTO contacto
  FROM public."correos_recuperacion_cuenta" c
  WHERE c."empresa_id" = "caso"."empresa_id" AND c."usuario_id" = "caso"."usuario_id" AND c."id" = "caso"."correo_id";
  IF contacto."verificado_en" IS NULL OR contacto."disponible_desde" > "caso"."solicitada_en"
     OR contacto."vigente_hasta" <= pg_catalog.now()
     OR contacto."correo" = pg_catalog.lower(pg_catalog.btrim(cuenta."correo")) THEN
    RETURN 'contacto_no_vigente';
  END IF;
  IF "caso"."contacto_demostrado_en" IS NULL THEN
    RETURN 'sin_prueba_de_contacto';
  END IF;
  IF perfil <> 'empleado' AND "caso"."codigo_guardado_en" IS NULL THEN
    RETURN 'sin_codigo_guardado';
  END IF;
  IF perfil = 'administrador_unico' THEN
    RETURN 'independencia_sin_regla';
  END IF;
  RETURN NULL;
END;
$$;

DROP FUNCTION "recuperacion_pendiente_cuenta"(integer, integer);
DROP FUNCTION "impedimento_dominio_recuperacion"(integer, text);
DROP FUNCTION "estado_dominio_empresa"(public."dominios_empresa");
DROP TABLE "dominios_empresa";
DROP FUNCTION "dominios_empresa_reglas"();
DROP FUNCTION "dominio_admitido"(text);

ALTER TABLE "operadores_plataforma" DROP CONSTRAINT "operadores_plataforma_dominios_exclusivo_check";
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
    'plataforma.recuperaciones.ver',
    'plataforma.recuperaciones.revisar',
    'plataforma.recuperaciones.aprobar',
    'plataforma.avisos_vinculo.reenviar',
    'plataforma.avisos_vinculo.cerrar',
    'plataforma.cola_correo.reanudar',
    'plataforma.rechazos_telefono.ver'
  ]::TEXT[]);
