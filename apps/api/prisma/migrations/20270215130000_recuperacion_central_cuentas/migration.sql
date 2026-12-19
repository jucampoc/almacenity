-- Recuperación central de cuentas del personal (D284 a D288; docs/autenticacion-centralizada.md, sección 8.30).
--
-- Migración aditiva: no cambia filas, no concede permisos a ningún operador y no toca el acceso por teléfono. La base exige por
-- sí misma las pruebas, las dos personas distintas y el enlace de la aprobación: ninguna ruta puede completar una recuperación
-- sin ellas. La reversión está en prisma/reversiones/20270215130000_recuperacion_central_cuentas.sql.

-- Permisos del soporte para recuperaciones, separados de los de empresas.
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
ALTER TABLE "operadores_plataforma" ADD CONSTRAINT "operadores_plataforma_recuperacion_separada_check"
  CHECK (NOT (
    "permisos" && ARRAY['plataforma.recuperaciones.ver', 'plataforma.recuperaciones.revisar',
      'plataforma.recuperaciones.aprobar']::TEXT[]
    AND "permisos" && ARRAY['plataforma.empresas.ver', 'plataforma.empresas.crear', 'plataforma.empresas.subdominio',
      'plataforma.empresas.suspender', 'plataforma.empresas.suscripcion']::TEXT[]));

-- El enlace de una recuperación aprobada dura lo mismo que el de restablecimiento (D124). Las demás vigencias no cambian.
CREATE OR REPLACE FUNCTION "vigencia_enlace_cuenta"("proposito" "proposito_enlace_cuenta") RETURNS interval
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE "proposito"
    WHEN 'invitacion_primer_administrador' THEN interval '24 hours'
    WHEN 'invitacion_empleado' THEN interval '72 hours'
    WHEN 'restablecimiento_contrasena' THEN interval '1 hour'
    WHEN 'cambio_correo' THEN interval '1 hour'
    WHEN 'registro_cliente' THEN interval '30 minutes'
    WHEN 'migracion_cuenta' THEN interval '72 hours'
    WHEN 'recuperacion_cuenta' THEN interval '1 hour'
  END
$$;

-- Una solicitud de recuperación. No guarda la dirección, los códigos ni quién dice ser la persona: solo a qué cuenta y a qué
-- correo de recuperación corresponde, y cuándo se demostró cada prueba.
CREATE TABLE "recuperaciones_cuenta" (
    "id" SERIAL NOT NULL,
    "empresa_id" INTEGER NOT NULL,
    "usuario_id" INTEGER NOT NULL,
    "correo_id" INTEGER NOT NULL,
    "version_credencial" INTEGER NOT NULL,
    "solicitada_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "contacto_demostrado_en" TIMESTAMPTZ(3),
    "codigo_guardado_en" TIMESTAMPTZ(3),
    "anulada_en" TIMESTAMPTZ(3),
    "completada_en" TIMESTAMPTZ(3),
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "recuperaciones_cuenta_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "recuperaciones_cuenta_empresa_id_id_key" ON "recuperaciones_cuenta"("empresa_id", "id");
CREATE INDEX "recuperaciones_cuenta_empresa_id_usuario_id_idx" ON "recuperaciones_cuenta"("empresa_id", "usuario_id");
CREATE INDEX "recuperaciones_cuenta_empresa_id_correo_id_idx" ON "recuperaciones_cuenta"("empresa_id", "correo_id");
CREATE UNIQUE INDEX "recuperaciones_cuenta_abierta_key" ON "recuperaciones_cuenta"("empresa_id", "usuario_id")
  WHERE "contacto_demostrado_en" IS NULL AND "anulada_en" IS NULL;
ALTER TABLE "recuperaciones_cuenta" ADD CONSTRAINT "recuperaciones_cuenta_empresa_id_fkey"
  FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "recuperaciones_cuenta" ADD CONSTRAINT "recuperaciones_cuenta_usuario_id_fkey"
  FOREIGN KEY ("empresa_id", "usuario_id") REFERENCES "usuarios"("empresa_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "recuperaciones_cuenta" ADD CONSTRAINT "recuperaciones_cuenta_correo_id_fkey"
  FOREIGN KEY ("empresa_id", "correo_id") REFERENCES "correos_recuperacion_cuenta"("empresa_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "recuperaciones_cuenta" ADD CONSTRAINT "recuperaciones_cuenta_pruebas_check"
  CHECK (("codigo_guardado_en" IS NULL OR "codigo_guardado_en" = "contacto_demostrado_en")
    AND ("completada_en" IS NULL OR ("contacto_demostrado_en" IS NOT NULL AND "anulada_en" IS NULL)));

ALTER TABLE "recuperaciones_cuenta" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "recuperaciones_cuenta" FORCE ROW LEVEL SECURITY;
CREATE POLICY "recuperaciones_cuenta_empresa" ON "recuperaciones_cuenta"
  USING ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int)
  WITH CHECK ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int);

-- Auditoría de las dos personas del soporte: solo se agregan filas. Una revisión por solicitud y una aprobación por revisión.
CREATE TYPE "decision_revision_recuperacion" AS ENUM ('favorable', 'rechazada');
CREATE TYPE "decision_aprobacion_recuperacion" AS ENUM ('aprobada', 'rechazada');

CREATE TABLE "revisiones_recuperacion_operador" (
    "id" SERIAL NOT NULL,
    "empresa_id" INTEGER NOT NULL,
    "recuperacion_id" INTEGER NOT NULL,
    "decision" "decision_revision_recuperacion" NOT NULL,
    "motivo" TEXT NOT NULL,
    "revisada_por" INTEGER NOT NULL,
    "revisada_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "revisiones_recuperacion_operador_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "revisiones_recuperacion_operador_empresa_id_recuperacion_id_key"
  ON "revisiones_recuperacion_operador"("empresa_id", "recuperacion_id");
CREATE INDEX "revisiones_recuperacion_operador_revisada_por_idx" ON "revisiones_recuperacion_operador"("revisada_por");
ALTER TABLE "revisiones_recuperacion_operador" ADD CONSTRAINT "revisiones_recuperacion_operador_empresa_id_fkey"
  FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "revisiones_recuperacion_operador" ADD CONSTRAINT "revisiones_recuperacion_operador_recuperacion_id_fkey"
  FOREIGN KEY ("empresa_id", "recuperacion_id") REFERENCES "recuperaciones_cuenta"("empresa_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "revisiones_recuperacion_operador" ADD CONSTRAINT "revisiones_recuperacion_operador_revisada_por_fkey"
  FOREIGN KEY ("revisada_por") REFERENCES "operadores_plataforma"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "revisiones_recuperacion_operador" ADD CONSTRAINT "revisiones_recuperacion_operador_motivo_check"
  CHECK (public."motivo_soporte_admitido"("motivo"));

CREATE TABLE "aprobaciones_recuperacion_operador" (
    "id" SERIAL NOT NULL,
    "revision_id" INTEGER NOT NULL,
    "enlace_id" INTEGER,
    "decision" "decision_aprobacion_recuperacion" NOT NULL,
    "motivo" TEXT NOT NULL,
    "resuelta_por" INTEGER NOT NULL,
    "resuelta_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "aprobaciones_recuperacion_operador_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "aprobaciones_recuperacion_operador_revision_id_key" ON "aprobaciones_recuperacion_operador"("revision_id");
CREATE UNIQUE INDEX "aprobaciones_recuperacion_operador_enlace_id_key" ON "aprobaciones_recuperacion_operador"("enlace_id");
CREATE INDEX "aprobaciones_recuperacion_operador_resuelta_por_idx" ON "aprobaciones_recuperacion_operador"("resuelta_por");
ALTER TABLE "aprobaciones_recuperacion_operador" ADD CONSTRAINT "aprobaciones_recuperacion_operador_revision_id_fkey"
  FOREIGN KEY ("revision_id") REFERENCES "revisiones_recuperacion_operador"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "aprobaciones_recuperacion_operador" ADD CONSTRAINT "aprobaciones_recuperacion_operador_enlace_id_fkey"
  FOREIGN KEY ("enlace_id") REFERENCES "enlaces_cuenta"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "aprobaciones_recuperacion_operador" ADD CONSTRAINT "aprobaciones_recuperacion_operador_resuelta_por_fkey"
  FOREIGN KEY ("resuelta_por") REFERENCES "operadores_plataforma"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "aprobaciones_recuperacion_operador" ADD CONSTRAINT "aprobaciones_recuperacion_operador_datos_check"
  CHECK (public."motivo_soporte_admitido"("motivo") AND ("decision" = 'aprobada') = ("enlace_id" IS NOT NULL));

CREATE FUNCTION "auditoria_recuperacion_operador_inmutable"() RETURNS trigger LANGUAGE plpgsql
SET search_path = public, pg_temp AS $$
BEGIN
  RAISE EXCEPTION 'auditoria_recuperacion_operador_inmutable' USING ERRCODE = 'check_violation';
END;
$$;
CREATE TRIGGER "revisiones_recuperacion_operador_inmutables"
BEFORE UPDATE OR DELETE ON "revisiones_recuperacion_operador"
FOR EACH ROW EXECUTE FUNCTION "auditoria_recuperacion_operador_inmutable"();
CREATE TRIGGER "aprobaciones_recuperacion_operador_inmutables"
BEFORE UPDATE OR DELETE ON "aprobaciones_recuperacion_operador"
FOR EACH ROW EXECUTE FUNCTION "auditoria_recuperacion_operador_inmutable"();

-- La aprobación solo existe para una revisión favorable y nunca la da quien revisó.
CREATE FUNCTION "aprobaciones_recuperacion_operador_separacion"() RETURNS trigger LANGUAGE plpgsql
SET search_path = public, pg_temp AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM "revisiones_recuperacion_operador" r
    WHERE r."id" = NEW."revision_id" AND r."decision" = 'favorable' AND r."revisada_por" <> NEW."resuelta_por"
  ) THEN
    RAISE EXCEPTION 'aprobaciones_recuperacion_operador_separacion' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER "aprobaciones_recuperacion_operador_separacion"
BEFORE INSERT ON "aprobaciones_recuperacion_operador"
FOR EACH ROW EXECUTE FUNCTION "aprobaciones_recuperacion_operador_separacion"();

ALTER TABLE "revisiones_recuperacion_operador" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "revisiones_recuperacion_operador" FORCE ROW LEVEL SECURITY;
CREATE POLICY "revisiones_recuperacion_operador_empresa" ON "revisiones_recuperacion_operador"
  USING ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int)
  WITH CHECK ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int);

-- Los privilegios por omisión dan acceso a la api en cada tabla nueva: se retiran en las de operadores.
DO $$
DECLARE
  concedido record;
BEGIN
  FOR concedido IN
    SELECT DISTINCT c.relkind AS tipo, c.oid::regclass::text AS objeto, a.grantee::regrole::text AS rol
    FROM pg_class c
    CROSS JOIN LATERAL aclexplode(c.relacl) a
    WHERE c.oid IN (
        '"revisiones_recuperacion_operador"'::regclass, '"revisiones_recuperacion_operador_id_seq"'::regclass,
        '"aprobaciones_recuperacion_operador"'::regclass, '"aprobaciones_recuperacion_operador_id_seq"'::regclass)
      AND a.grantee <> 0
      AND a.grantee <> c.relowner
  LOOP
    EXECUTE format('REVOKE ALL ON %s %s FROM %s',
      CASE WHEN concedido.tipo = 'S' THEN 'SEQUENCE' ELSE 'TABLE' END, concedido.objeto, concedido.rol);
  END LOOP;
END
$$;

-- Funciones internas, sin EXECUTE para ningún rol.

-- Perfil de la matriz (D240, D284), con el estado actual de la cuenta. NULL si la cuenta no está en el alcance: clientes y
-- clase desarrollador no tienen fila en la matriz.
CREATE FUNCTION "perfil_recuperacion_cuenta"("empresa" integer, "cuenta" integer) RETURNS text
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE
    WHEN u."clase" = 'dueno' AND EXISTS (
      SELECT 1 FROM public."usuarios" o
      WHERE o."empresa_id" = u."empresa_id" AND o."id" <> u."id" AND o."clase" = 'dueno' AND o."activo"
        AND o."activada_en" IS NOT NULL) THEN 'administrador_empresa'
    WHEN u."clase" = 'dueno' THEN 'administrador_unico'
    WHEN u."clase" = 'empleado' AND EXISTS (
      SELECT 1 FROM public."rol_permisos" p
      WHERE p."empresa_id" = u."empresa_id" AND p."rol_id" = u."rol_id" AND p."permiso" = 'empleados.gestionar')
      THEN 'administrador_tienda'
    WHEN u."clase" = 'empleado' THEN 'empleado'
  END
  FROM public."usuarios" u
  WHERE u."empresa_id" = "empresa" AND u."id" = "cuenta";
$$;

-- Motivo por el que la recuperación no se puede aprobar ni completar ahora, o NULL. Se calcula con el estado actual, no con el de
-- la solicitud. 'independencia_sin_regla': ninguna decisión dice cómo se comprueba que el correo de recuperación del
-- Administrador único es independiente de la empresa (D286), así que esos casos no se aprueban.
CREATE FUNCTION "impedimento_recuperacion_cuenta"("caso" public."recuperaciones_cuenta") RETURNS text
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

-- Estado de la solicitud, deducido de sus fechas y de la auditoría.
CREATE FUNCTION "estado_recuperacion_cuenta"("caso" public."recuperaciones_cuenta") RETURNS text
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  decidida record;
BEGIN
  IF "caso"."completada_en" IS NOT NULL THEN
    RETURN 'completada';
  END IF;
  SELECT r."decision"::text AS "revision", a."decision"::text AS "aprobacion", l."usado_en", l."invalidado_en", l."vence_en"
  INTO decidida
  FROM public."revisiones_recuperacion_operador" r
  LEFT JOIN public."aprobaciones_recuperacion_operador" a ON a."revision_id" = r."id"
  LEFT JOIN public."enlaces_cuenta" l ON l."id" = a."enlace_id"
  WHERE r."empresa_id" = "caso"."empresa_id" AND r."recuperacion_id" = "caso"."id";
  IF decidida."revision" = 'rechazada' OR decidida."aprobacion" = 'rechazada' THEN
    RETURN 'rechazada';
  END IF;
  IF "caso"."anulada_en" IS NOT NULL THEN
    RETURN 'anulada';
  END IF;
  IF "caso"."contacto_demostrado_en" IS NULL THEN
    RETURN 'sin_prueba';
  END IF;
  IF decidida."revision" IS NULL THEN
    RETURN 'pendiente';
  END IF;
  IF decidida."aprobacion" IS NULL THEN
    RETURN 'por_aprobar';
  END IF;
  RETURN CASE
    WHEN decidida."usado_en" IS NULL AND decidida."invalidado_en" IS NULL AND decidida."vence_en" > pg_catalog.now()
      THEN 'aprobada'
    ELSE 'enlace_vencido'
  END;
END;
$$;

REVOKE ALL ON FUNCTION "perfil_recuperacion_cuenta"(integer, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION "impedimento_recuperacion_cuenta"(public."recuperaciones_cuenta") FROM PUBLIC;
REVOKE ALL ON FUNCTION "estado_recuperacion_cuenta"(public."recuperaciones_cuenta") FROM PUBLIC;

-- Una solicitud nace sin pruebas, para un correo que ya se había verificado y cumplido su espera, y solo admite tres cambios:
-- demostrar las pruebas con códigos usados en esa misma transacción, anularse o completarse con el enlace de su aprobación. Las
-- horas las fija la base. SECURITY DEFINER: la api no lee la auditoría de operadores.
CREATE FUNCTION "recuperaciones_cuenta_reglas"() RETURNS trigger LANGUAGE plpgsql
SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  ahora timestamptz(3) := pg_catalog.now();
  valido boolean := false;
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW."solicitada_en" := ahora;
    NEW."creado_en" := ahora;
    SELECT u."version_credencial" INTO NEW."version_credencial" FROM public."usuarios" u
    WHERE u."empresa_id" = NEW."empresa_id" AND u."id" = NEW."usuario_id";
    valido := NEW."contacto_demostrado_en" IS NULL AND NEW."codigo_guardado_en" IS NULL AND NEW."anulada_en" IS NULL
      AND NEW."completada_en" IS NULL
      AND public."impedimento_recuperacion_cuenta"(NEW) IS NOT DISTINCT FROM 'sin_prueba_de_contacto';
  ELSIF TG_OP = 'UPDATE' THEN
    IF (NEW."id", NEW."empresa_id", NEW."usuario_id", NEW."correo_id", NEW."version_credencial", NEW."solicitada_en",
        NEW."creado_en")
      IS NOT DISTINCT FROM
      (OLD."id", OLD."empresa_id", OLD."usuario_id", OLD."correo_id", OLD."version_credencial", OLD."solicitada_en",
        OLD."creado_en")
      AND OLD."anulada_en" IS NULL AND OLD."completada_en" IS NULL THEN
      IF NEW."anulada_en" IS NOT NULL THEN
        NEW."anulada_en" := ahora;
        valido := NEW."completada_en" IS NULL
          AND NEW."contacto_demostrado_en" IS NOT DISTINCT FROM OLD."contacto_demostrado_en"
          AND NEW."codigo_guardado_en" IS NOT DISTINCT FROM OLD."codigo_guardado_en";
      ELSIF OLD."contacto_demostrado_en" IS NULL AND NEW."contacto_demostrado_en" IS NOT NULL
        AND NEW."completada_en" IS NULL THEN
        NEW."contacto_demostrado_en" := ahora;
        -- Solo cuenta un código guardado con sal (D243): los SHA-256 anteriores no sirven aquí.
        NEW."codigo_guardado_en" := CASE WHEN EXISTS (
          SELECT 1 FROM public."mfa_codigos_recuperacion_cuenta" m
          WHERE m."empresa_id" = NEW."empresa_id" AND m."usuario_id" = NEW."usuario_id" AND m."usado_en" = ahora
            AND m."codigo_hash" LIKE 'pbkdf2-sha256$%') THEN ahora END;
        valido := EXISTS (
          SELECT 1 FROM public."codigos_verificacion_cuenta" v
          WHERE v."empresa_id" = NEW."empresa_id" AND v."usuario_id" = NEW."usuario_id"
            AND v."proposito" = 'recuperacion_cuenta' AND v."usado_en" = ahora AND v."creado_en" >= OLD."solicitada_en")
          AND public."impedimento_recuperacion_cuenta"(NEW) IS NULL;
      ELSIF OLD."contacto_demostrado_en" IS NOT NULL AND NEW."completada_en" IS NOT NULL THEN
        NEW."completada_en" := ahora;
        valido := NEW."contacto_demostrado_en" = OLD."contacto_demostrado_en"
          AND NEW."codigo_guardado_en" IS NOT DISTINCT FROM OLD."codigo_guardado_en"
          AND EXISTS (
            SELECT 1 FROM public."revisiones_recuperacion_operador" r
            JOIN public."aprobaciones_recuperacion_operador" a ON a."revision_id" = r."id" AND a."decision" = 'aprobada'
            JOIN public."enlaces_cuenta" l ON l."id" = a."enlace_id"
            WHERE r."empresa_id" = NEW."empresa_id" AND r."recuperacion_id" = NEW."id" AND r."decision" = 'favorable'
              AND r."revisada_por" <> a."resuelta_por" AND l."usuario_id" = NEW."usuario_id" AND l."usado_en" = ahora)
          AND public."impedimento_recuperacion_cuenta"(OLD) IS NULL;
      END IF;
    END IF;
  END IF;
  IF valido IS NOT TRUE THEN
    RAISE EXCEPTION 'recuperaciones_cuenta_reglas' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION "recuperaciones_cuenta_reglas"() FROM PUBLIC;
CREATE TRIGGER "recuperaciones_cuenta_reglas"
BEFORE INSERT OR UPDATE OR DELETE ON "recuperaciones_cuenta"
FOR EACH ROW EXECUTE FUNCTION "recuperaciones_cuenta_reglas"();

-- Para la api: perfil de la matriz de una cuenta de la empresa de la sesión.
CREATE FUNCTION "perfil_para_recuperar"("cuenta" integer) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT public."perfil_recuperacion_cuenta"(NULLIF(pg_catalog.current_setting('app.empresa_id', true), '')::int, "cuenta");
$$;
REVOKE ALL ON FUNCTION "perfil_para_recuperar"(integer) FROM PUBLIC;

-- Para la api: completa la recuperación aprobada de una cuenta de la empresa de la sesión, en la transacción que consume su
-- enlace y antes de cambiar la contraseña. Devuelve false si ya no se puede; entonces la api deshace toda la transacción.
CREATE FUNCTION "completar_recuperacion_cuenta"("cuenta" integer) RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  ahora timestamptz(3) := pg_catalog.now();
  empresa integer := NULLIF(pg_catalog.current_setting('app.empresa_id', true), '')::int;
  caso public."recuperaciones_cuenta";
BEGIN
  PERFORM 1 FROM public."usuarios" u WHERE u."empresa_id" = empresa AND u."id" = "cuenta" FOR NO KEY UPDATE;
  SELECT c.* INTO caso
  FROM public."recuperaciones_cuenta" c
  JOIN public."revisiones_recuperacion_operador" r
    ON r."empresa_id" = c."empresa_id" AND r."recuperacion_id" = c."id" AND r."decision" = 'favorable'
  JOIN public."aprobaciones_recuperacion_operador" a ON a."revision_id" = r."id" AND a."decision" = 'aprobada'
  JOIN public."enlaces_cuenta" l ON l."id" = a."enlace_id" AND l."usado_en" = ahora
  WHERE c."empresa_id" = empresa AND c."usuario_id" = "cuenta" AND c."anulada_en" IS NULL AND c."completada_en" IS NULL
  FOR UPDATE OF c;
  IF NOT FOUND OR public."impedimento_recuperacion_cuenta"(caso) IS NOT NULL THEN
    RETURN false;
  END IF;
  UPDATE public."recuperaciones_cuenta" SET "completada_en" = ahora, "actualizado_en" = ahora WHERE "id" = caso."id";
  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION "completar_recuperacion_cuenta"(integer) FROM PUBLIC;

-- Listado para el soporte: sin nombres, direcciones ni identificadores de cuentas. Las solicitudes sin prueba no aparecen.
CREATE FUNCTION "consultar_recuperaciones_operador"("hash_identificador" text, "estado_pedido" text, "limite" integer, "salto" integer)
RETURNS TABLE ("id" integer, "empresa" text, "perfil" text, "estado" text, "impedimento" text, "demostrada_en" timestamptz,
  "total" integer)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF public."operador_con_permiso"("hash_identificador", 'plataforma.recuperaciones.ver') IS NULL THEN
    RAISE EXCEPTION 'operador_sin_permiso' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN QUERY
  SELECT f."id", f."empresa", f."perfil", f."estado", f."impedimento", f."demostrada_en",
    (pg_catalog.count(*) OVER ())::integer
  FROM (
    SELECT c."id", e."nombre" AS "empresa",
      public."perfil_recuperacion_cuenta"(c."empresa_id", c."usuario_id") AS "perfil",
      public."estado_recuperacion_cuenta"(c) AS "estado",
      public."impedimento_recuperacion_cuenta"(c) AS "impedimento",
      c."contacto_demostrado_en"::timestamptz AS "demostrada_en"
    FROM public."recuperaciones_cuenta" c
    JOIN public."empresas" e ON e."id" = c."empresa_id"
    WHERE c."contacto_demostrado_en" IS NOT NULL
  ) f
  WHERE "estado_pedido" IS NULL OR f."estado" = "estado_pedido"
  ORDER BY f."demostrada_en", f."id"
  LIMIT LEAST(GREATEST("limite", 1), 100) OFFSET GREATEST("salto", 0);
END;
$$;

-- Detalle: la dirección va enmascarada y las pruebas son fechas. Devuelve también las decisiones del soporte.
CREATE FUNCTION "consultar_recuperacion_operador"("hash_identificador" text, "recuperacion" integer)
RETURNS TABLE ("id" integer, "empresa" text, "perfil" text, "estado" text, "impedimento" text, "solicitada_en" timestamptz,
  "correo_enmascarado" text, "contacto_verificado_en" timestamptz, "contacto_demostrado_en" timestamptz,
  "codigo_guardado_en" timestamptz, "completada_en" timestamptz, "enlace_vence_en" timestamptz,
  "revision" text, "motivo_revision" text, "revisada_por" text, "revisada_en" timestamptz, "revision_propia" boolean,
  "aprobacion" text, "motivo_aprobacion" text, "aprobacion_por" text, "aprobacion_en" timestamptz)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  operador integer;
BEGIN
  operador := public."operador_con_permiso"("hash_identificador", 'plataforma.recuperaciones.ver');
  IF operador IS NULL THEN
    RAISE EXCEPTION 'operador_sin_permiso' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN QUERY
  SELECT c."id", e."nombre", public."perfil_recuperacion_cuenta"(c."empresa_id", c."usuario_id"),
    public."estado_recuperacion_cuenta"(c), public."impedimento_recuperacion_cuenta"(c), c."solicitada_en"::timestamptz,
    pg_catalog.left(k."correo", 1) || '***@' || pg_catalog.split_part(k."correo", '@', 2),
    k."verificado_en"::timestamptz, c."contacto_demostrado_en"::timestamptz, c."codigo_guardado_en"::timestamptz,
    c."completada_en"::timestamptz, l."vence_en"::timestamptz, r."decision"::text, r."motivo", o."nombre",
    r."revisada_en"::timestamptz, r."revisada_por" = operador, a."decision"::text, a."motivo", s."nombre",
    a."resuelta_en"::timestamptz
  FROM public."recuperaciones_cuenta" c
  JOIN public."empresas" e ON e."id" = c."empresa_id"
  JOIN public."correos_recuperacion_cuenta" k ON k."empresa_id" = c."empresa_id" AND k."id" = c."correo_id"
  LEFT JOIN public."revisiones_recuperacion_operador" r
    ON r."empresa_id" = c."empresa_id" AND r."recuperacion_id" = c."id"
  LEFT JOIN public."operadores_plataforma" o ON o."id" = r."revisada_por"
  LEFT JOIN public."aprobaciones_recuperacion_operador" a ON a."revision_id" = r."id"
  LEFT JOIN public."operadores_plataforma" s ON s."id" = a."resuelta_por"
  LEFT JOIN public."enlaces_cuenta" l ON l."id" = a."enlace_id"
  WHERE c."id" = "recuperacion" AND c."contacto_demostrado_en" IS NOT NULL;
END;
$$;

-- Primera persona. Una revisión favorable no cambia la cuenta: solo deja el caso a la espera de otra persona. Resultado:
-- 'registrada', 'reautenticacion', 'inexistente', 'invalida', 'estado' o 'impedimento'; sin filas si la sesión o el permiso no
-- valen.
CREATE FUNCTION "revisar_recuperacion_operador"(
  "hash_identificador" text, "recuperacion" integer, "decision_pedida" text, "motivo_pedido" text
) RETURNS TABLE ("resultado" text, "impedimento" text, "estado" text)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  operador integer;
  caso public."recuperaciones_cuenta";
  texto text := pg_catalog.btrim("motivo_pedido");
BEGIN
  operador := public."operador_con_permiso"("hash_identificador", 'plataforma.recuperaciones.revisar');
  IF operador IS NULL THEN
    RETURN;
  END IF;
  IF NOT public."sesion_operador_reautenticada"("hash_identificador") THEN
    "resultado" := 'reautenticacion';
    RETURN NEXT;
    RETURN;
  END IF;
  IF "decision_pedida" IS NULL OR "decision_pedida" NOT IN ('favorable', 'rechazada')
     OR NOT public."motivo_soporte_admitido"(texto) THEN
    "resultado" := 'invalida';
    RETURN NEXT;
    RETURN;
  END IF;
  PERFORM 1 FROM public."usuarios" u
  JOIN public."recuperaciones_cuenta" c ON c."empresa_id" = u."empresa_id" AND c."usuario_id" = u."id"
  WHERE c."id" = "recuperacion"
  FOR NO KEY UPDATE OF u;
  SELECT c.* INTO caso FROM public."recuperaciones_cuenta" c
  WHERE c."id" = "recuperacion" AND c."contacto_demostrado_en" IS NOT NULL
  FOR NO KEY UPDATE;
  IF NOT FOUND THEN
    "resultado" := 'inexistente';
    RETURN NEXT;
    RETURN;
  END IF;
  "estado" := public."estado_recuperacion_cuenta"(caso);
  IF "estado" <> 'pendiente' THEN
    "resultado" := 'estado';
    RETURN NEXT;
    RETURN;
  END IF;
  IF "decision_pedida" = 'favorable' THEN
    "impedimento" := public."impedimento_recuperacion_cuenta"(caso);
    IF "impedimento" IS NOT NULL THEN
      "resultado" := 'impedimento';
      RETURN NEXT;
      RETURN;
    END IF;
  END IF;
  INSERT INTO public."revisiones_recuperacion_operador"
    ("empresa_id", "recuperacion_id", "decision", "motivo", "revisada_por", "revisada_en")
  VALUES (caso."empresa_id", caso."id", "decision_pedida"::public."decision_revision_recuperacion", texto, operador,
    pg_catalog.now());
  UPDATE public."sesiones_operador" SET "reautenticada_en" = NULL WHERE "identificador_hash" = "hash_identificador";
  "resultado" := 'registrada';
  "estado" := public."estado_recuperacion_cuenta"(caso);
  RETURN NEXT;
END;
$$;

-- Segunda persona, siempre distinta de la primera. Aprobar vuelve a comprobar todo bajo bloqueo y emite el enlace hacia el mismo
-- correo de recuperación cuyo control se demostró. Tampoco cambia la cuenta: eso ocurre cuando la persona usa el enlace. La
-- dirección completa vuelve solo a la api, para enviar el correo. Resultados como en la revisión, más 'misma_persona'.
CREATE FUNCTION "aprobar_recuperacion_operador"(
  "hash_identificador" text, "recuperacion" integer, "decision_pedida" text, "motivo_pedido" text, "token_hash" text
) RETURNS TABLE ("resultado" text, "impedimento" text, "estado" text, "vence_en" timestamptz, "codigo_empresa" text,
  "correo_destino" text)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  operador integer;
  caso public."recuperaciones_cuenta";
  previa record;
  enlace integer;
  texto text := pg_catalog.btrim("motivo_pedido");
BEGIN
  operador := public."operador_con_permiso"("hash_identificador", 'plataforma.recuperaciones.aprobar');
  IF operador IS NULL THEN
    RETURN;
  END IF;
  IF NOT public."sesion_operador_reautenticada"("hash_identificador") THEN
    "resultado" := 'reautenticacion';
    RETURN NEXT;
    RETURN;
  END IF;
  IF "decision_pedida" IS NULL OR "decision_pedida" NOT IN ('aprobada', 'rechazada')
     OR NOT public."motivo_soporte_admitido"(texto)
     OR ("decision_pedida" = 'aprobada' AND COALESCE("token_hash" !~ '^[0-9a-f]{64}$', true)) THEN
    "resultado" := 'invalida';
    RETURN NEXT;
    RETURN;
  END IF;
  PERFORM 1 FROM public."usuarios" u
  JOIN public."recuperaciones_cuenta" c ON c."empresa_id" = u."empresa_id" AND c."usuario_id" = u."id"
  WHERE c."id" = "recuperacion"
  FOR NO KEY UPDATE OF u;
  SELECT c.* INTO caso FROM public."recuperaciones_cuenta" c
  WHERE c."id" = "recuperacion" AND c."contacto_demostrado_en" IS NOT NULL
  FOR NO KEY UPDATE;
  IF NOT FOUND THEN
    "resultado" := 'inexistente';
    RETURN NEXT;
    RETURN;
  END IF;
  "estado" := public."estado_recuperacion_cuenta"(caso);
  IF "estado" <> 'por_aprobar' THEN
    "resultado" := 'estado';
    RETURN NEXT;
    RETURN;
  END IF;
  SELECT r."id", r."revisada_por" INTO previa FROM public."revisiones_recuperacion_operador" r
  WHERE r."empresa_id" = caso."empresa_id" AND r."recuperacion_id" = caso."id";
  IF previa."revisada_por" = operador THEN
    "resultado" := 'misma_persona';
    RETURN NEXT;
    RETURN;
  END IF;
  IF "decision_pedida" = 'aprobada' THEN
    "impedimento" := public."impedimento_recuperacion_cuenta"(caso);
    IF "impedimento" IS NOT NULL THEN
      "resultado" := 'impedimento';
      RETURN NEXT;
      RETURN;
    END IF;
    SELECT k."correo" INTO "correo_destino" FROM public."correos_recuperacion_cuenta" k
    WHERE k."empresa_id" = caso."empresa_id" AND k."id" = caso."correo_id";
    SELECT e."codigo_empresa" INTO "codigo_empresa" FROM public."empresas" e WHERE e."id" = caso."empresa_id";
    UPDATE public."enlaces_cuenta" l SET "invalidado_en" = pg_catalog.now(), "actualizado_en" = pg_catalog.now()
    WHERE l."empresa_id" = caso."empresa_id" AND l."usuario_id" = caso."usuario_id"
      AND l."proposito" = 'recuperacion_cuenta' AND l."usado_en" IS NULL AND l."invalidado_en" IS NULL;
    INSERT INTO public."enlaces_cuenta" AS n
      ("empresa_id", "usuario_id", "proposito", "correo", "token_hash", "creado_en", "vence_en", "actualizado_en")
    VALUES (caso."empresa_id", caso."usuario_id", 'recuperacion_cuenta', "correo_destino",
      aprobar_recuperacion_operador."token_hash", pg_catalog.now(),
      pg_catalog.now() + public."vigencia_enlace_cuenta"('recuperacion_cuenta'), pg_catalog.now())
    RETURNING n."id", n."vence_en" INTO enlace, "vence_en";
  END IF;
  INSERT INTO public."aprobaciones_recuperacion_operador"
    ("revision_id", "enlace_id", "decision", "motivo", "resuelta_por", "resuelta_en")
  VALUES (previa."id", enlace, "decision_pedida"::public."decision_aprobacion_recuperacion", texto, operador,
    pg_catalog.now());
  UPDATE public."sesiones_operador" SET "reautenticada_en" = NULL WHERE "identificador_hash" = "hash_identificador";
  "resultado" := 'registrada';
  "estado" := public."estado_recuperacion_cuenta"(caso);
  RETURN NEXT;
END;
$$;

REVOKE ALL ON FUNCTION "consultar_recuperaciones_operador"(text, text, integer, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION "consultar_recuperacion_operador"(text, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION "revisar_recuperacion_operador"(text, integer, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION "aprobar_recuperacion_operador"(text, integer, text, text, text) FROM PUBLIC;
