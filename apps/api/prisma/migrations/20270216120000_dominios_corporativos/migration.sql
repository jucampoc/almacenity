-- Dominios corporativos verificados por DNS e independencia del correo del Administrador único (D289 y D290;
-- docs/autenticacion-centralizada.md, sección 8.31).
--
-- Migración aditiva: no cambia filas, no registra dominios y no concede el permiso nuevo a ningún operador. Un dominio solo queda
-- verificado si el valor publicado en su DNS coincide con un desafío vigente; no hay otra forma de marcarlo. La reversión está en
-- prisma/reversiones/20270216120000_dominios_corporativos.sql.

-- Permiso exclusivo: quien administra dominios no tiene ningún permiso de soporte, de empresas ni comercial.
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
    'plataforma.rechazos_telefono.ver',
    'plataforma.dominios.gestionar'
  ]::TEXT[]);
ALTER TABLE "operadores_plataforma" ADD CONSTRAINT "operadores_plataforma_dominios_exclusivo_check"
  CHECK (NOT ("permisos" @> ARRAY['plataforma.dominios.gestionar']::TEXT[]
    AND NOT "permisos" <@ ARRAY['plataforma.dominios.gestionar']::TEXT[]));

-- Forma canónica: ASCII en minúsculas (los nombres internacionales, en punycode), al menos dos etiquetas, sin punto final. 228
-- caracteres dejan sitio para el nombre del registro TXT dentro de los 253 del DNS.
CREATE FUNCTION "dominio_admitido"("dominio" text) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT COALESCE(pg_catalog.char_length("dominio") <= 228
    AND "dominio" ~ '^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?[.])+[a-z][a-z0-9-]{0,61}[a-z0-9]$', false);
$$;
REVOKE ALL ON FUNCTION "dominio_admitido"(text) FROM PUBLIC;

-- Cada fila es un desafío y, si se cumple, un dominio verificado. Las filas no se borran ni se reabren: son el historial. El
-- desafío no es secreto, porque se publica en el DNS.
CREATE TABLE "dominios_empresa" (
    "id" SERIAL NOT NULL,
    "empresa_id" INTEGER NOT NULL,
    "dominio" TEXT NOT NULL,
    "desafio" TEXT NOT NULL,
    "iniciado_por" INTEGER NOT NULL,
    "iniciado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "vence_en" TIMESTAMPTZ(3) NOT NULL,
    "verificado_por" INTEGER,
    "verificado_en" TIMESTAMPTZ(3),
    "retirado_por" INTEGER,
    "retirado_en" TIMESTAMPTZ(3),
    "motivo_retiro" TEXT,
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "dominios_empresa_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "dominios_empresa_desafio_key" ON "dominios_empresa"("desafio");
CREATE INDEX "dominios_empresa_empresa_id_idx" ON "dominios_empresa"("empresa_id");
CREATE INDEX "dominios_empresa_iniciado_por_idx" ON "dominios_empresa"("iniciado_por");
CREATE INDEX "dominios_empresa_verificado_por_idx" ON "dominios_empresa"("verificado_por");
CREATE INDEX "dominios_empresa_retirado_por_idx" ON "dominios_empresa"("retirado_por");
CREATE UNIQUE INDEX "dominios_empresa_pendiente_key" ON "dominios_empresa"("empresa_id", "dominio")
  WHERE "verificado_en" IS NULL AND "retirado_en" IS NULL;
CREATE UNIQUE INDEX "dominios_empresa_verificado_key" ON "dominios_empresa"("empresa_id", "dominio")
  WHERE "verificado_en" IS NOT NULL AND "retirado_en" IS NULL;
ALTER TABLE "dominios_empresa" ADD CONSTRAINT "dominios_empresa_empresa_id_fkey"
  FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "dominios_empresa" ADD CONSTRAINT "dominios_empresa_iniciado_por_fkey"
  FOREIGN KEY ("iniciado_por") REFERENCES "operadores_plataforma"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "dominios_empresa" ADD CONSTRAINT "dominios_empresa_verificado_por_fkey"
  FOREIGN KEY ("verificado_por") REFERENCES "operadores_plataforma"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "dominios_empresa" ADD CONSTRAINT "dominios_empresa_retirado_por_fkey"
  FOREIGN KEY ("retirado_por") REFERENCES "operadores_plataforma"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "dominios_empresa" ADD CONSTRAINT "dominios_empresa_datos_check"
  CHECK (public."dominio_admitido"("dominio") AND "desafio" ~ '^[A-Za-z0-9_-]{43}$'
    AND "vence_en" = "iniciado_en" + interval '72 hours'
    AND ("verificado_en" IS NULL) = ("verificado_por" IS NULL)
    AND ("verificado_en" IS NULL OR "verificado_en" < "vence_en")
    AND ("retirado_en" IS NULL) = ("retirado_por" IS NULL)
    AND ("retirado_en" IS NULL) = ("motivo_retiro" IS NULL)
    AND ("motivo_retiro" IS NULL OR public."motivo_soporte_admitido"("motivo_retiro")));

-- Un desafío se verifica como máximo una vez y antes de vencer, y un dominio se retira una sola vez. Las horas las fija la base.
CREATE FUNCTION "dominios_empresa_reglas"() RETURNS trigger LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  ahora timestamptz(3) := pg_catalog.now();
  valido boolean := false;
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW."iniciado_en" := ahora;
    NEW."creado_en" := ahora;
    NEW."vence_en" := ahora + interval '72 hours';
    valido := NEW."verificado_en" IS NULL AND NEW."retirado_en" IS NULL;
  ELSIF TG_OP = 'UPDATE' THEN
    IF OLD."retirado_en" IS NULL
      AND (NEW."id", NEW."empresa_id", NEW."dominio", NEW."desafio", NEW."iniciado_por", NEW."iniciado_en", NEW."vence_en",
        NEW."creado_en")
      IS NOT DISTINCT FROM
      (OLD."id", OLD."empresa_id", OLD."dominio", OLD."desafio", OLD."iniciado_por", OLD."iniciado_en", OLD."vence_en",
        OLD."creado_en")
    THEN
      IF NEW."retirado_en" IS NOT NULL THEN
        NEW."retirado_en" := ahora;
        valido := (NEW."verificado_en", NEW."verificado_por") IS NOT DISTINCT FROM (OLD."verificado_en", OLD."verificado_por");
      ELSIF OLD."verificado_en" IS NULL AND NEW."verificado_en" IS NOT NULL THEN
        NEW."verificado_en" := ahora;
        valido := ahora < OLD."vence_en";
      END IF;
    END IF;
  END IF;
  IF NOT valido THEN
    RAISE EXCEPTION 'dominios_empresa_reglas' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION "dominios_empresa_reglas"() FROM PUBLIC;
CREATE TRIGGER "dominios_empresa_reglas"
BEFORE INSERT OR UPDATE OR DELETE ON "dominios_empresa"
FOR EACH ROW EXECUTE FUNCTION "dominios_empresa_reglas"();

ALTER TABLE "dominios_empresa" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "dominios_empresa" FORCE ROW LEVEL SECURITY;
CREATE POLICY "dominios_empresa_empresa" ON "dominios_empresa"
  USING ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int)
  WITH CHECK ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int);

-- Los privilegios por omisión dan acceso a la api en cada tabla nueva: se retiran.
DO $$
DECLARE
  concedido record;
BEGIN
  FOR concedido IN
    SELECT DISTINCT c.relkind AS tipo, c.oid::regclass::text AS objeto, a.grantee::regrole::text AS rol
    FROM pg_class c
    CROSS JOIN LATERAL aclexplode(c.relacl) a
    WHERE c.oid IN ('"dominios_empresa"'::regclass, '"dominios_empresa_id_seq"'::regclass)
      AND a.grantee <> 0
      AND a.grantee <> c.relowner
  LOOP
    EXECUTE format('REVOKE ALL ON %s %s FROM %s',
      CASE WHEN concedido.tipo = 'S' THEN 'SEQUENCE' ELSE 'TABLE' END, concedido.objeto, concedido.rol);
  END LOOP;
END
$$;

-- Funciones internas, sin EXECUTE para ningún rol.

CREATE FUNCTION "estado_dominio_empresa"("fila" public."dominios_empresa") RETURNS text
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE
    WHEN ("fila")."retirado_en" IS NOT NULL THEN 'retirado'
    WHEN ("fila")."verificado_en" IS NOT NULL THEN 'verificado'
    WHEN ("fila")."vence_en" > pg_catalog.now() THEN 'pendiente'
    ELSE 'vencido'
  END;
$$;
REVOKE ALL ON FUNCTION "estado_dominio_empresa"(public."dominios_empresa") FROM PUBLIC;

-- Por qué una dirección no cumple el criterio del Administrador único, o NULL si lo cumple. Compara etiquetas completas: un dominio
-- verificado incluye sus subdominios, pero no otro nombre que solo termine igual. Una dirección cuyo dominio no tiene la forma
-- canónica no se puede comparar sin ambigüedad y no se admite.
CREATE FUNCTION "impedimento_dominio_recuperacion"("empresa" integer, "correo" text) RETURNS text
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  propio text := pg_catalog.lower(pg_catalog.substring("correo", '@([^@]*)$'));
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public."dominios_empresa" d
    WHERE d."empresa_id" = "empresa" AND d."verificado_en" IS NOT NULL AND d."retirado_en" IS NULL
  ) THEN
    RETURN 'sin_dominio_verificado';
  END IF;
  IF NOT public."dominio_admitido"(propio) THEN
    RETURN 'dominio_no_admitido';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public."dominios_empresa" d
    WHERE d."empresa_id" = "empresa" AND d."verificado_en" IS NOT NULL AND d."retirado_en" IS NULL
      AND (propio = d."dominio"
        OR pg_catalog.right(propio, pg_catalog.char_length(d."dominio") + 1) = '.' || d."dominio")
  ) THEN
    RETURN 'dominio_corporativo';
  END IF;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION "impedimento_dominio_recuperacion"(integer, text) FROM PUBLIC;

-- Una recuperación está pendiente desde que se dan las pruebas hasta que se rechaza, se anula, se completa o vence su enlace. Si la
-- credencial cambió después, ya no puede completarse y no cuenta como pendiente.
CREATE FUNCTION "recuperacion_pendiente_cuenta"("empresa" integer, "cuenta" integer) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (
    SELECT 1 FROM public."recuperaciones_cuenta" c
    JOIN public."usuarios" u ON u."empresa_id" = c."empresa_id" AND u."id" = c."usuario_id"
      AND u."version_credencial" = c."version_credencial"
    WHERE c."empresa_id" = "empresa" AND c."usuario_id" = "cuenta" AND c."contacto_demostrado_en" IS NOT NULL
      AND public."estado_recuperacion_cuenta"(c) IN ('pendiente', 'por_aprobar', 'aprobada'));
$$;
REVOKE ALL ON FUNCTION "recuperacion_pendiente_cuenta"(integer, integer) FROM PUBLIC;

-- Igual que antes, salvo para el Administrador único: en lugar de rechazarlo siempre, exige que su correo cumpla el criterio. Se
-- comprueba antes que las pruebas, así que tampoco se puede abrir una solicitud con un correo que no lo cumple.
CREATE OR REPLACE FUNCTION "impedimento_recuperacion_cuenta"("caso" public."recuperaciones_cuenta") RETURNS text
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  cuenta record;
  contacto record;
  perfil text;
  independencia text;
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
  IF perfil = 'administrador_unico' THEN
    independencia := public."impedimento_dominio_recuperacion"("caso"."empresa_id", contacto."correo");
    IF independencia IS NOT NULL THEN
      RETURN independencia;
    END IF;
  END IF;
  IF "caso"."contacto_demostrado_en" IS NULL THEN
    RETURN 'sin_prueba_de_contacto';
  END IF;
  IF perfil <> 'empleado' AND "caso"."codigo_guardado_en" IS NULL THEN
    RETURN 'sin_codigo_guardado';
  END IF;
  RETURN NULL;
END;
$$;

-- El Administrador único no registra ni verifica un correo de un dominio corporativo, ni cambia los suyos con una recuperación
-- pendiente. Sin un dominio verificado puede registrarlo, porque también recibe avisos de seguridad, pero no le sirve para
-- recuperar la cuenta. SECURITY DEFINER: la api no lee los dominios ni la auditoría de operadores.
CREATE FUNCTION "correos_recuperacion_independencia"() RETURNS trigger LANGUAGE plpgsql
SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  nueva boolean := TG_OP = 'INSERT';
  reemplaza boolean;
BEGIN
  IF public."perfil_recuperacion_cuenta"(NEW."empresa_id", NEW."usuario_id") IS DISTINCT FROM 'administrador_unico' THEN
    RETURN NEW;
  END IF;
  reemplaza := nueva AND NEW."reemplaza_id" IS NOT NULL;
  IF TG_OP = 'UPDATE' THEN
    nueva := OLD."verificado_en" IS NULL AND NEW."verificado_en" IS NOT NULL;
    reemplaza := (nueva AND NEW."reemplaza_id" IS NOT NULL)
      OR NEW."reemplazado_por_id" IS DISTINCT FROM OLD."reemplazado_por_id";
  END IF;
  IF (nueva AND public."impedimento_dominio_recuperacion"(NEW."empresa_id", NEW."correo")
        IN ('dominio_no_admitido', 'dominio_corporativo'))
     OR (reemplaza AND public."recuperacion_pendiente_cuenta"(NEW."empresa_id", NEW."usuario_id")) THEN
    RAISE EXCEPTION 'correos_recuperacion_independencia' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION "correos_recuperacion_independencia"() FROM PUBLIC;
CREATE TRIGGER "correos_recuperacion_independencia"
BEFORE INSERT OR UPDATE ON "correos_recuperacion_cuenta"
FOR EACH ROW EXECUTE FUNCTION "correos_recuperacion_independencia"();

-- Para la api: condiciones de una dirección para una cuenta de la empresa de la sesión. Fuera del Administrador único no hay
-- impedimentos. Solo depende de la cuenta y del dominio: no dice si otra cuenta usa la dirección.
CREATE FUNCTION "condicion_correo_recuperacion"("cuenta" integer, "correo" text)
RETURNS TABLE ("administrador_unico" boolean, "impedimento" text, "recuperacion_pendiente" boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  empresa integer := NULLIF(pg_catalog.current_setting('app.empresa_id', true), '')::int;
BEGIN
  "administrador_unico" := public."perfil_recuperacion_cuenta"(empresa, "cuenta") IS NOT DISTINCT FROM 'administrador_unico';
  "recuperacion_pendiente" := false;
  IF "administrador_unico" THEN
    "impedimento" := public."impedimento_dominio_recuperacion"(empresa, "correo");
    "recuperacion_pendiente" := public."recuperacion_pendiente_cuenta"(empresa, "cuenta");
  END IF;
  RETURN NEXT;
END;
$$;
REVOKE ALL ON FUNCTION "condicion_correo_recuperacion"(integer, text) FROM PUBLIC;

-- Para la plataforma. Las consultas fallan sin el permiso; las acciones devuelven NULL.

CREATE FUNCTION "empresas_dominios_operador"("hash_identificador" text, "nombre_buscado" text, "limite" integer, "salto" integer)
RETURNS TABLE ("id" integer, "nombre" text, "verificados" integer, "total" integer)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF public."operador_con_permiso"("hash_identificador", 'plataforma.dominios.gestionar') IS NULL THEN
    RAISE EXCEPTION 'operador_sin_permiso' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN QUERY
  SELECT e."id", e."nombre",
    (SELECT pg_catalog.count(*) FROM public."dominios_empresa" d
     WHERE d."empresa_id" = e."id" AND d."verificado_en" IS NOT NULL AND d."retirado_en" IS NULL)::integer,
    (pg_catalog.count(*) OVER ())::integer
  FROM public."empresas" e
  WHERE pg_catalog.strpos(pg_catalog.lower(e."nombre"), pg_catalog.lower("nombre_buscado")) > 0
  ORDER BY e."nombre", e."id"
  LIMIT LEAST(GREATEST("limite", 1), 100) OFFSET GREATEST("salto", 0);
END;
$$;

-- Historial completo de una empresa. El desafío solo se devuelve mientras sirve.
CREATE FUNCTION "dominios_empresa_operador"("hash_identificador" text, "empresa" integer)
RETURNS TABLE ("id" integer, "dominio" text, "estado" text, "desafio" text, "iniciado_por" text, "iniciado_en" timestamptz,
  "vence_en" timestamptz, "verificado_por" text, "verificado_en" timestamptz, "retirado_por" text, "retirado_en" timestamptz,
  "motivo_retiro" text)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF public."operador_con_permiso"("hash_identificador", 'plataforma.dominios.gestionar') IS NULL THEN
    RAISE EXCEPTION 'operador_sin_permiso' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN QUERY
  SELECT d."id", d."dominio", public."estado_dominio_empresa"(d),
    CASE WHEN public."estado_dominio_empresa"(d) = 'pendiente' THEN d."desafio" END,
    i."nombre", d."iniciado_en"::timestamptz, d."vence_en"::timestamptz, v."nombre", d."verificado_en"::timestamptz,
    r."nombre", d."retirado_en"::timestamptz, d."motivo_retiro"
  FROM public."dominios_empresa" d
  JOIN public."operadores_plataforma" i ON i."id" = d."iniciado_por"
  LEFT JOIN public."operadores_plataforma" v ON v."id" = d."verificado_por"
  LEFT JOIN public."operadores_plataforma" r ON r."id" = d."retirado_por"
  WHERE d."empresa_id" = "empresa"
  ORDER BY d."id" DESC;
END;
$$;

-- Crea un desafío para una empresa y un dominio exactos. Si había otro sin usar, lo retira. Resultado: 'iniciado', 'invalido',
-- 'inexistente' o 'ya_verificado'.
CREATE FUNCTION "iniciar_dominio_empresa_operador"(
  "hash_identificador" text, "empresa" integer, "dominio_pedido" text, "desafio_nuevo" text
) RETURNS TABLE ("resultado" text, "id" integer)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  operador integer;
BEGIN
  operador := public."operador_con_permiso"("hash_identificador", 'plataforma.dominios.gestionar');
  IF operador IS NULL THEN
    RETURN;
  END IF;
  IF NOT public."dominio_admitido"("dominio_pedido") OR COALESCE("desafio_nuevo" !~ '^[A-Za-z0-9_-]{43}$', true) THEN
    "resultado" := 'invalido';
    RETURN NEXT;
    RETURN;
  END IF;
  PERFORM 1 FROM public."empresas" e WHERE e."id" = "empresa" FOR NO KEY UPDATE;
  IF NOT FOUND THEN
    "resultado" := 'inexistente';
    RETURN NEXT;
    RETURN;
  END IF;
  IF EXISTS (
    SELECT 1 FROM public."dominios_empresa" d
    WHERE d."empresa_id" = "empresa" AND d."dominio" = "dominio_pedido" AND d."verificado_en" IS NOT NULL
      AND d."retirado_en" IS NULL
  ) THEN
    "resultado" := 'ya_verificado';
    RETURN NEXT;
    RETURN;
  END IF;
  UPDATE public."dominios_empresa" d
  SET "retirado_en" = pg_catalog.now(), "retirado_por" = operador, "motivo_retiro" = 'Reemplazado por un desafío nuevo.',
    "actualizado_en" = pg_catalog.now()
  WHERE d."empresa_id" = "empresa" AND d."dominio" = "dominio_pedido" AND d."verificado_en" IS NULL AND d."retirado_en" IS NULL;
  INSERT INTO public."dominios_empresa" AS n ("empresa_id", "dominio", "desafio", "iniciado_por", "vence_en")
  VALUES ("empresa", "dominio_pedido", "desafio_nuevo", operador, pg_catalog.now())
  RETURNING n."id" INTO "id";
  "resultado" := 'iniciado';
  RETURN NEXT;
END;
$$;

-- Qué nombre debe consultar la api en el DNS. Sin filas si la sesión, el permiso o el dominio no valen.
CREATE FUNCTION "dominio_por_verificar_operador"("hash_identificador" text, "registro" integer)
RETURNS TABLE ("dominio" text, "estado" text)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF public."operador_con_permiso"("hash_identificador", 'plataforma.dominios.gestionar') IS NULL THEN
    RETURN;
  END IF;
  RETURN QUERY
  SELECT d."dominio", public."estado_dominio_empresa"(d) FROM public."dominios_empresa" d WHERE d."id" = "registro";
END;
$$;

-- Marca el dominio verificado solo si alguno de los valores publicados es exactamente el de su desafío, todavía vigente. La
-- comparación la hace la base, bajo bloqueo. Si no coincide, nada cambia y se puede volver a intentar hasta que venza. Resultado:
-- 'verificado', 'inexistente', 'estado' o 'sin_coincidencia'.
CREATE FUNCTION "verificar_dominio_empresa_operador"("hash_identificador" text, "registro" integer, "publicados" text[])
RETURNS text
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  operador integer;
  fila public."dominios_empresa";
BEGIN
  operador := public."operador_con_permiso"("hash_identificador", 'plataforma.dominios.gestionar');
  IF operador IS NULL THEN
    RETURN NULL;
  END IF;
  SELECT d.* INTO fila FROM public."dominios_empresa" d WHERE d."id" = "registro" FOR UPDATE;
  IF NOT FOUND THEN
    RETURN 'inexistente';
  END IF;
  IF public."estado_dominio_empresa"(fila) <> 'pendiente' THEN
    RETURN 'estado';
  END IF;
  IF ('almacenity-verificacion=' || fila."desafio") = ANY ("publicados") THEN
    UPDATE public."dominios_empresa"
    SET "verificado_en" = pg_catalog.now(), "verificado_por" = operador, "actualizado_en" = pg_catalog.now()
    WHERE "id" = fila."id";
    RETURN 'verificado';
  END IF;
  RETURN 'sin_coincidencia';
END;
$$;

-- Retira un dominio verificado o un desafío sin usar, con motivo y reautenticación reciente. Resultado: 'retirado',
-- 'reautenticacion', 'invalido', 'inexistente' o 'estado'.
CREATE FUNCTION "retirar_dominio_empresa_operador"("hash_identificador" text, "registro" integer, "motivo_pedido" text)
RETURNS text
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  operador integer;
  fila public."dominios_empresa";
  texto text := pg_catalog.btrim("motivo_pedido");
BEGIN
  operador := public."operador_con_permiso"("hash_identificador", 'plataforma.dominios.gestionar');
  IF operador IS NULL THEN
    RETURN NULL;
  END IF;
  IF NOT public."sesion_operador_reautenticada"("hash_identificador") THEN
    RETURN 'reautenticacion';
  END IF;
  IF NOT public."motivo_soporte_admitido"(texto) THEN
    RETURN 'invalido';
  END IF;
  SELECT d.* INTO fila FROM public."dominios_empresa" d WHERE d."id" = "registro" FOR UPDATE;
  IF NOT FOUND THEN
    RETURN 'inexistente';
  END IF;
  IF fila."retirado_en" IS NOT NULL THEN
    RETURN 'estado';
  END IF;
  UPDATE public."dominios_empresa"
  SET "retirado_en" = pg_catalog.now(), "retirado_por" = operador, "motivo_retiro" = texto,
    "actualizado_en" = pg_catalog.now()
  WHERE "id" = fila."id";
  UPDATE public."sesiones_operador" SET "reautenticada_en" = NULL WHERE "identificador_hash" = "hash_identificador";
  RETURN 'retirado';
END;
$$;

REVOKE ALL ON FUNCTION "empresas_dominios_operador"(text, text, integer, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION "dominios_empresa_operador"(text, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION "iniciar_dominio_empresa_operador"(text, integer, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION "dominio_por_verificar_operador"(text, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION "verificar_dominio_empresa_operador"(text, integer, text[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION "retirar_dominio_empresa_operador"(text, integer, text) FROM PUBLIC;
