-- Correcciones de vínculos precisadas (D175 a D178): separar un vínculo solo a solicitud confirmada de la cuenta
-- vinculada, revincular a otra cuenta solo por el soporte central y en una sola operación, segunda aprobación siempre que
-- el perfil tenga pedidos, e historial inmutable de los cambios del correo de contacto. Migración aditiva: no cambia
-- vínculos, pedidos ni contactos. Las correcciones de D174 que esperaban aprobación solo se pueden rechazar.

ALTER TYPE "proposito_codigo_cuenta" ADD VALUE 'separacion_perfil';

-- Solicitud de la cuenta vinculada (D177). La cuenta se reautentica al pedirla y la confirma con un código enviado a su
-- correo de acceso verificado. Solo admite esa confirmación, una vez; no se edita ni se borra.
CREATE TABLE "solicitudes_separacion_perfil" (
    "id" SERIAL NOT NULL,
    "empresa_id" INTEGER NOT NULL,
    "usuario_id" INTEGER NOT NULL,
    "cliente_id" INTEGER NOT NULL,
    "reautenticada_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "confirmada_en" TIMESTAMPTZ(3),
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "solicitudes_separacion_perfil_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "solicitudes_separacion_perfil_empresa_id_id_key" ON "solicitudes_separacion_perfil"("empresa_id", "id");
CREATE INDEX "solicitudes_separacion_perfil_empresa_id_usuario_id_idx" ON "solicitudes_separacion_perfil"("empresa_id", "usuario_id");
CREATE INDEX "solicitudes_separacion_perfil_empresa_id_cliente_id_idx" ON "solicitudes_separacion_perfil"("empresa_id", "cliente_id");
ALTER TABLE "solicitudes_separacion_perfil" ADD CONSTRAINT "solicitudes_separacion_perfil_empresa_id_fkey"
  FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "solicitudes_separacion_perfil" ADD CONSTRAINT "solicitudes_separacion_perfil_usuario_id_fkey"
  FOREIGN KEY ("empresa_id", "usuario_id") REFERENCES "usuarios"("empresa_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "solicitudes_separacion_perfil" ADD CONSTRAINT "solicitudes_separacion_perfil_cliente_id_fkey"
  FOREIGN KEY ("empresa_id", "cliente_id") REFERENCES "clientes"("empresa_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "solicitudes_separacion_perfil" ADD CONSTRAINT "solicitudes_separacion_perfil_confirmada_check"
  CHECK ("confirmada_en" IS NULL OR "confirmada_en" >= "reautenticada_en");

CREATE FUNCTION "solicitudes_separacion_perfil_reglas"() RETURNS trigger LANGUAGE plpgsql
SET search_path = public, pg_temp AS $$
DECLARE
  valido boolean := false;
BEGIN
  IF TG_OP = 'INSERT' THEN
    valido := NEW."confirmada_en" IS NULL;
  ELSIF TG_OP = 'UPDATE' THEN
    valido := OLD."confirmada_en" IS NULL
      AND NEW."confirmada_en" = now()::timestamptz(3)
      AND NEW."id" = OLD."id"
      AND NEW."empresa_id" = OLD."empresa_id"
      AND NEW."usuario_id" = OLD."usuario_id"
      AND NEW."cliente_id" = OLD."cliente_id"
      AND NEW."reautenticada_en" = OLD."reautenticada_en"
      AND NEW."creado_en" = OLD."creado_en"
      AND EXISTS (
        SELECT 1 FROM "codigos_verificacion_cuenta" v
        WHERE v."empresa_id" = NEW."empresa_id" AND v."usuario_id" = NEW."usuario_id"
          AND v."proposito"::text = 'separacion_perfil' AND v."usado_en" = now()::timestamptz(3)
          AND v."creado_en" >= OLD."creado_en");
  END IF;
  IF NOT valido THEN
    RAISE EXCEPTION 'solicitudes_separacion_perfil_reglas' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER "solicitudes_separacion_perfil_reglas"
BEFORE INSERT OR UPDATE OR DELETE ON "solicitudes_separacion_perfil"
FOR EACH ROW EXECUTE FUNCTION "solicitudes_separacion_perfil_reglas"();

ALTER TABLE "solicitudes_separacion_perfil" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "solicitudes_separacion_perfil" FORCE ROW LEVEL SECURITY;
CREATE POLICY "solicitudes_separacion_perfil_empresa" ON "solicitudes_separacion_perfil"
  USING ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int)
  WITH CHECK ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int);

-- Historial de cambios del correo de contacto (D178): quién, cuándo y los dos correos enmascarados, nunca completos. Lo
-- escribe un trigger, así que ninguna ruta puede cambiar el contacto sin dejar rastro. Sin cambiado_por, el cambio no
-- pasó por la api.
CREATE TYPE "autor_cambio_contacto" AS ENUM ('titular', 'personal', 'desconocido');

CREATE TABLE "cambios_correo_contacto" (
    "id" SERIAL NOT NULL,
    "empresa_id" INTEGER NOT NULL,
    "cliente_id" INTEGER NOT NULL,
    "autor" "autor_cambio_contacto" NOT NULL,
    "cambiado_por" INTEGER,
    "anterior_enmascarado" TEXT,
    "nuevo_enmascarado" TEXT,
    "durante_reclamo" BOOLEAN NOT NULL,
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "cambios_correo_contacto_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "cambios_correo_contacto_empresa_id_cliente_id_idx" ON "cambios_correo_contacto"("empresa_id", "cliente_id");
CREATE INDEX "cambios_correo_contacto_empresa_id_cambiado_por_idx" ON "cambios_correo_contacto"("empresa_id", "cambiado_por");
ALTER TABLE "cambios_correo_contacto" ADD CONSTRAINT "cambios_correo_contacto_empresa_id_fkey"
  FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "cambios_correo_contacto" ADD CONSTRAINT "cambios_correo_contacto_cliente_id_fkey"
  FOREIGN KEY ("empresa_id", "cliente_id") REFERENCES "clientes"("empresa_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "cambios_correo_contacto" ADD CONSTRAINT "cambios_correo_contacto_cambiado_por_fkey"
  FOREIGN KEY ("empresa_id", "cambiado_por") REFERENCES "usuarios"("empresa_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "cambios_correo_contacto" ADD CONSTRAINT "cambios_correo_contacto_autor_check"
  CHECK (("autor" = 'desconocido') = ("cambiado_por" IS NULL));
ALTER TABLE "cambios_correo_contacto" ADD CONSTRAINT "cambios_correo_contacto_enmascarado_check"
  CHECK (("anterior_enmascarado" IS NULL OR "anterior_enmascarado" ~ '^.?\*\*\*@')
    AND ("nuevo_enmascarado" IS NULL OR "nuevo_enmascarado" ~ '^.?\*\*\*@'));

CREATE FUNCTION "cambios_correo_contacto_inmutables"() RETURNS trigger LANGUAGE plpgsql
SET search_path = public, pg_temp AS $$
BEGIN
  RAISE EXCEPTION 'cambios_correo_contacto_inmutables' USING ERRCODE = 'check_violation';
END;
$$;
CREATE TRIGGER "cambios_correo_contacto_inmutables"
BEFORE UPDATE OR DELETE ON "cambios_correo_contacto"
FOR EACH ROW EXECUTE FUNCTION "cambios_correo_contacto_inmutables"();

ALTER TABLE "cambios_correo_contacto" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "cambios_correo_contacto" FORCE ROW LEVEL SECURITY;
CREATE POLICY "cambios_correo_contacto_empresa" ON "cambios_correo_contacto"
  USING ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int)
  WITH CHECK ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int);

-- Las correcciones distinguen su operación. Las filas existentes son separaciones de D174 con la prueba de otra persona,
-- una operación que D177 retira.
CREATE TYPE "operacion_correccion_vinculo" AS ENUM ('separacion_con_prueba', 'separacion_solicitada', 'revinculacion');

ALTER TABLE "correcciones_vinculo_operador"
  ADD COLUMN "operacion" "operacion_correccion_vinculo" NOT NULL DEFAULT 'separacion_con_prueba';
ALTER TABLE "correcciones_vinculo_operador" ALTER COLUMN "operacion" DROP DEFAULT;
ALTER TABLE "correcciones_vinculo_operador" ADD COLUMN "solicitud_id" INTEGER;
ALTER TABLE "correcciones_vinculo_operador" ADD COLUMN "cuenta_destino_id" INTEGER;
ALTER TABLE "correcciones_vinculo_operador" ALTER COLUMN "reclamo_id" DROP NOT NULL;
ALTER TABLE "correcciones_vinculo_operador" ALTER COLUMN "evidencia_id" DROP NOT NULL;
ALTER TABLE "correcciones_vinculo_operador" ALTER COLUMN "cuenta_separada_id" DROP NOT NULL;
CREATE INDEX "correcciones_vinculo_operador_empresa_id_solicitud_id_idx"
  ON "correcciones_vinculo_operador"("empresa_id", "solicitud_id");
ALTER TABLE "correcciones_vinculo_operador" ADD CONSTRAINT "correcciones_vinculo_operador_solicitud_id_fkey"
  FOREIGN KEY ("empresa_id", "solicitud_id") REFERENCES "solicitudes_separacion_perfil"("empresa_id", "id")
  ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "correcciones_vinculo_operador" ADD CONSTRAINT "correcciones_vinculo_operador_operacion_check" CHECK (
  CASE "operacion"
    WHEN 'separacion_solicitada' THEN "solicitud_id" IS NOT NULL AND "cuenta_separada_id" IS NOT NULL
      AND "reclamo_id" IS NULL AND "evidencia_id" IS NULL AND "cuenta_destino_id" IS NULL
    WHEN 'revinculacion' THEN "reclamo_id" IS NOT NULL AND "evidencia_id" IS NOT NULL
      AND "cuenta_destino_id" IS NOT NULL AND "cuenta_destino_id" IS DISTINCT FROM "cuenta_separada_id"
      AND "solicitud_id" IS NULL
    ELSE "reclamo_id" IS NOT NULL AND "evidencia_id" IS NOT NULL AND "cuenta_separada_id" IS NOT NULL
      AND "solicitud_id" IS NULL AND "cuenta_destino_id" IS NULL
  END);

-- Con pedidos siempre decide otra persona (D176, D177), y la operación retirada no admite filas nuevas.
CREATE FUNCTION "correcciones_vinculo_operador_alta"() RETURNS trigger LANGUAGE plpgsql
SET search_path = public, pg_temp AS $$
BEGIN
  IF NEW."operacion" = 'separacion_con_prueba' OR (NOT NEW."requiere_segunda_aprobacion" AND EXISTS (
    SELECT 1 FROM "pedidos" p WHERE p."empresa_id" = NEW."empresa_id" AND p."cliente_id" = NEW."cliente_id"
  )) THEN
    RAISE EXCEPTION 'correcciones_vinculo_operador_alta' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER "correcciones_vinculo_operador_alta"
BEFORE INSERT ON "correcciones_vinculo_operador"
FOR EACH ROW EXECUTE FUNCTION "correcciones_vinculo_operador_alta"();

-- Cambios de vínculo admitidos en un perfil existente:
--   sin cuenta -> cuenta: con el contacto verificado; si el soporte lo separó antes, solo con una revinculación completa
--     hacia esa cuenta (D175); si el contacto cambió durante un reclamo, solo con una revisión completa del soporte (D178);
--   cuenta -> sin cuenta: solo al completar una separación solicitada o una revinculación de ese mismo vínculo;
--   cuenta -> otra cuenta: nunca en un solo paso.
CREATE OR REPLACE FUNCTION "clientes_vinculo"() RETURNS trigger LANGUAGE plpgsql
SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  valido boolean;
  ahora timestamptz(3) := pg_catalog.now();
BEGIN
  IF NEW."usuario_id" IS NOT DISTINCT FROM OLD."usuario_id"
     AND NEW."vinculo_separado_en" IS NOT DISTINCT FROM OLD."vinculo_separado_en" THEN
    RETURN NEW;
  END IF;
  IF OLD."usuario_id" IS NULL THEN
    valido := NEW."usuario_id" IS NOT NULL
      AND NEW."correo_contacto_verificado_en" IS NOT NULL
      AND NEW."vinculo_separado_en" IS NOT DISTINCT FROM OLD."vinculo_separado_en";
    IF valido AND OLD."vinculo_separado_en" IS NOT NULL THEN
      valido := EXISTS (
        SELECT 1
        FROM public."correcciones_vinculo_operador" c
        LEFT JOIN public."aprobaciones_correccion_operador" a ON a."correccion_id" = c."id"
        WHERE c."empresa_id" = NEW."empresa_id" AND c."cliente_id" = NEW."id" AND c."operacion" = 'revinculacion'
          AND c."cuenta_destino_id" = NEW."usuario_id"
          AND ((NOT c."requiere_segunda_aprobacion" AND c."propuesta_en" = ahora)
            OR (c."requiere_segunda_aprobacion" AND a."decision" = 'aprobada' AND a."resuelta_en" = ahora)));
    ELSIF valido AND EXISTS (
      SELECT 1 FROM public."cambios_correo_contacto" h
      WHERE h."empresa_id" = NEW."empresa_id" AND h."cliente_id" = NEW."id" AND h."durante_reclamo"
    ) THEN
      valido := EXISTS (
        SELECT 1
        FROM public."revisiones_reclamo_operador" r
        JOIN public."reclamos_perfil_cliente" c ON c."empresa_id" = r."empresa_id" AND c."id" = r."reclamo_id"
        LEFT JOIN public."aprobaciones_reclamo_operador" a ON a."revision_id" = r."id"
        WHERE r."empresa_id" = NEW."empresa_id" AND r."cliente_id" = NEW."id" AND r."decision" = 'vincular'
          AND c."usuario_id" = NEW."usuario_id"
          AND ((NOT r."requiere_segunda_aprobacion" AND r."revisada_en" = ahora)
            OR (r."requiere_segunda_aprobacion" AND a."decision" = 'aprobada' AND a."resuelta_en" = ahora)));
    END IF;
  ELSE
    valido := NEW."usuario_id" IS NULL
      AND NEW."correo_contacto_verificado_en" IS NULL
      AND NEW."vinculo_separado_en" IS NOT DISTINCT FROM ahora
      AND EXISTS (
        SELECT 1
        FROM public."correcciones_vinculo_operador" c
        LEFT JOIN public."aprobaciones_correccion_operador" a ON a."correccion_id" = c."id"
        WHERE c."empresa_id" = NEW."empresa_id" AND c."cliente_id" = NEW."id"
          AND c."operacion" IN ('separacion_solicitada', 'revinculacion')
          AND c."cuenta_separada_id" = OLD."usuario_id"
          AND ((NOT c."requiere_segunda_aprobacion" AND c."propuesta_en" = ahora)
            OR (c."requiere_segunda_aprobacion" AND a."decision" = 'aprobada' AND a."resuelta_en" = ahora)));
  END IF;
  IF NOT valido THEN
    RAISE EXCEPTION 'clientes_vinculo' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

-- Funciones internas, sin EXECUTE para ningún rol.

CREATE FUNCTION "enmascarar_correo"("correo" text) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT pg_catalog.left("correo", 1) || '***@' || pg_catalog.split_part("correo", '@', 2);
$$;

-- Deja rastro del cambio y, si hay un reclamo en curso sobre el perfil, invalida sus códigos y registra el conflicto
-- para el soporte (D178). Un código vencido se invalida, pero ya no es un reclamo en curso.
CREATE FUNCTION "registrar_cambio_correo_contacto"() RETURNS trigger LANGUAGE plpgsql
SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  codigo record;
  actor integer := NULLIF(pg_catalog.current_setting('app.actor_id', true), '')::integer;
  en_curso boolean;
  segunda boolean;
BEGIN
  IF NEW."correo_contacto" IS NOT DISTINCT FROM OLD."correo_contacto" THEN
    RETURN NULL;
  END IF;
  en_curso := EXISTS (
    SELECT 1 FROM public."reclamos_perfil_cliente" r
    WHERE r."empresa_id" = NEW."empresa_id" AND r."usuario_id" IS DISTINCT FROM NEW."usuario_id"
      AND (r."cliente_id" = NEW."id" OR EXISTS (
        SELECT 1 FROM public."evidencias_reclamo_perfil" e WHERE e."reclamo_id" = r."id" AND e."cliente_id" = NEW."id"))
      AND public."estado_reclamo_operador"(r."id") IN ('pendiente', 'por_aprobar'));
  segunda := (NEW."usuario_id" IS NOT NULL OR NEW."vinculo_separado_en" IS NOT NULL) AND EXISTS (
    SELECT 1 FROM public."pedidos" p WHERE p."empresa_id" = NEW."empresa_id" AND p."cliente_id" = NEW."id");
  FOR codigo IN
    UPDATE public."codigos_verificacion_cuenta" v
    SET "invalidado_en" = pg_catalog.now(), "actualizado_en" = pg_catalog.now()
    WHERE v."empresa_id" = NEW."empresa_id" AND v."cliente_id" = NEW."id" AND v."proposito"::text = 'reclamo_perfil'
      AND v."usado_en" IS NULL AND v."invalidado_en" IS NULL
    RETURNING v."usuario_id", v."correo", v."vence_en"
  LOOP
    CONTINUE WHEN codigo."vence_en" <= pg_catalog.now();
    en_curso := true;
    INSERT INTO public."reclamos_perfil_cliente"
      ("empresa_id", "usuario_id", "cliente_id", "correo_declarado", "motivo", "requiere_segunda_aprobacion", "origen")
    VALUES (NEW."empresa_id", codigo."usuario_id", NEW."id", codigo."correo", 'conflicto', segunda, 'compra')
    ON CONFLICT DO NOTHING;
  END LOOP;
  INSERT INTO public."cambios_correo_contacto"
    ("empresa_id", "cliente_id", "autor", "cambiado_por", "anterior_enmascarado", "nuevo_enmascarado", "durante_reclamo",
     "creado_en", "actualizado_en")
  VALUES (NEW."empresa_id", NEW."id",
    (CASE WHEN actor IS NULL THEN 'desconocido' WHEN actor = NEW."usuario_id" THEN 'titular' ELSE 'personal' END)
      ::public."autor_cambio_contacto",
    actor, public."enmascarar_correo"(OLD."correo_contacto"), public."enmascarar_correo"(NEW."correo_contacto"),
    en_curso, pg_catalog.now(), pg_catalog.now());
  RETURN NULL;
END;
$$;
CREATE TRIGGER "clientes_cambio_correo_contacto"
AFTER UPDATE OF "correo_contacto" ON "clientes"
FOR EACH ROW EXECUTE FUNCTION "registrar_cambio_correo_contacto"();

CREATE FUNCTION "perfil_con_pedidos"("empresa" integer, "perfil" integer) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (SELECT 1 FROM public."pedidos" p WHERE p."empresa_id" = "empresa" AND p."cliente_id" = "perfil");
$$;

-- Igual que antes, pero el vínculo previo se mira al final: un perfil de otra cuenta o separado por el soporte solo se
-- vincula con una revinculación (D175). Una prueba anterior al último cambio del contacto ya no vale (D178).
CREATE OR REPLACE FUNCTION "impedimento_vinculo_reclamo"("empresa" integer, "cuenta" integer, "perfil" integer, "correo" text)
RETURNS text
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  destino record;
BEGIN
  PERFORM 1 FROM public."empresas" e
  WHERE e."id" = "empresa" AND e."activa" AND e."estado_operativo" = 'activa';
  IF NOT FOUND THEN
    RETURN 'empresa_no_disponible';
  END IF;
  PERFORM 1 FROM public."usuarios" u
  WHERE u."empresa_id" = "empresa" AND u."id" = "cuenta" AND u."clase" = 'cliente' AND u."activo"
    AND u."activada_en" IS NOT NULL AND u."correo_verificado_en" IS NOT NULL;
  IF NOT FOUND THEN
    RETURN 'cuenta_no_disponible';
  END IF;
  SELECT c."usuario_id", c."activo", c."correo_contacto", c."vinculo_separado_en" INTO destino
  FROM public."clientes" c WHERE c."empresa_id" = "empresa" AND c."id" = "perfil";
  IF NOT FOUND OR NOT destino."activo" THEN
    RETURN 'perfil_no_disponible';
  END IF;
  IF destino."usuario_id" = "cuenta" THEN
    RETURN 'ya_vinculado';
  END IF;
  PERFORM 1 FROM public."clientes" c WHERE c."empresa_id" = "empresa" AND c."usuario_id" = "cuenta";
  IF FOUND THEN
    RETURN 'cuenta_con_perfil';
  END IF;
  IF "correo" IS NULL OR destino."correo_contacto" IS DISTINCT FROM "correo" OR EXISTS (
    SELECT 1 FROM public."cambios_correo_contacto" h
    WHERE h."empresa_id" = "empresa" AND h."cliente_id" = "perfil" AND h."creado_en" >= (
      SELECT pg_catalog.max(v."demostrada_en")
      FROM public."evidencias_reclamo_perfil" v
      JOIN public."reclamos_perfil_cliente" c ON c."empresa_id" = v."empresa_id" AND c."id" = v."reclamo_id"
      WHERE v."empresa_id" = "empresa" AND v."cliente_id" = "perfil" AND c."usuario_id" = "cuenta"
        AND c."correo_declarado" = "correo")
  ) THEN
    RETURN 'contacto_cambiado';
  END IF;
  PERFORM 1 FROM public."clientes" c
  WHERE c."empresa_id" = "empresa" AND c."correo_contacto" = "correo" AND c."id" <> "perfil";
  IF FOUND THEN
    RETURN 'contacto_repetido';
  END IF;
  IF destino."usuario_id" IS NOT NULL THEN
    RETURN 'perfil_de_otra_cuenta';
  END IF;
  IF destino."vinculo_separado_en" IS NOT NULL THEN
    RETURN 'perfil_separado';
  END IF;
  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION "estado_correccion_vinculo"("correccion" integer) RETURNS text
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE
    WHEN NOT c."requiere_segunda_aprobacion" OR a."decision" = 'aprobada'
      THEN CASE WHEN c."operacion" = 'revinculacion' THEN 'revinculado' ELSE 'separado' END
    WHEN a."decision" = 'rechazada' THEN 'rechazada'
    ELSE 'por_aprobar' END
  FROM public."correcciones_vinculo_operador" c
  LEFT JOIN public."aprobaciones_correccion_operador" a ON a."correccion_id" = c."id"
  WHERE c."id" = "correccion";
$$;

-- Igual que antes, pero una revinculación completa también cierra el caso como vinculado.
CREATE OR REPLACE FUNCTION "estado_reclamo_operador"("reclamo" integer) RETURNS text
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  ultima record;
  revinculada timestamptz;
  probada timestamptz;
  cerrado text;
BEGIN
  SELECT pg_catalog.max(e."demostrada_en") INTO probada
  FROM public."evidencias_reclamo_perfil" e WHERE e."reclamo_id" = "reclamo";
  SELECT pg_catalog.max(COALESCE(a."resuelta_en", c."propuesta_en")) INTO revinculada
  FROM public."correcciones_vinculo_operador" c
  LEFT JOIN public."aprobaciones_correccion_operador" a ON a."correccion_id" = c."id"
  WHERE c."reclamo_id" = "reclamo" AND public."estado_correccion_vinculo"(c."id") = 'revinculado';
  IF revinculada >= probada THEN
    RETURN 'vinculado';
  END IF;
  SELECT r."decision", r."requiere_segunda_aprobacion", COALESCE(a."resuelta_en", r."revisada_en") AS "decidida_en",
    a."decision" AS "aprobacion" INTO ultima
  FROM public."revisiones_reclamo_operador" r
  LEFT JOIN public."aprobaciones_reclamo_operador" a ON a."revision_id" = r."id"
  WHERE r."reclamo_id" = "reclamo"
  ORDER BY r."id" DESC LIMIT 1;
  IF NOT FOUND THEN
    RETURN 'pendiente';
  END IF;
  IF ultima."decision" = 'no_resuelto' THEN
    cerrado := 'no_resuelto';
  ELSIF NOT ultima."requiere_segunda_aprobacion" OR ultima."aprobacion" = 'aprobada' THEN
    cerrado := 'vinculado';
  ELSE
    RETURN CASE WHEN ultima."aprobacion" IS NULL THEN 'por_aprobar' ELSE 'pendiente' END;
  END IF;
  RETURN CASE WHEN probada > ultima."decidida_en" THEN 'pendiente' ELSE cerrado END;
END;
$$;

-- Estado de la solicitud, deducido de la auditoría. Solo vale para el vínculo que existía al pedirla.
CREATE FUNCTION "estado_solicitud_separacion"("solicitud" integer) RETURNS text
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  pedida record;
  resuelta text;
BEGIN
  SELECT s.*, c."usuario_id" = s."usuario_id" AND COALESCE(c."vinculo_separado_en" < s."creado_en", true) AS "vigente"
  INTO pedida
  FROM public."solicitudes_separacion_perfil" s
  JOIN public."clientes" c ON c."empresa_id" = s."empresa_id" AND c."id" = s."cliente_id"
  WHERE s."id" = "solicitud";
  SELECT public."estado_correccion_vinculo"(c."id") INTO resuelta
  FROM public."correcciones_vinculo_operador" c WHERE c."solicitud_id" = "solicitud" ORDER BY c."id" DESC LIMIT 1;
  IF resuelta IN ('separado', 'por_aprobar') THEN
    RETURN resuelta;
  END IF;
  IF pedida."vigente" IS NOT TRUE THEN
    RETURN 'sin_efecto';
  END IF;
  PERFORM 1 FROM public."solicitudes_separacion_perfil" s
  WHERE s."empresa_id" = pedida."empresa_id" AND s."usuario_id" = pedida."usuario_id"
    AND s."cliente_id" = pedida."cliente_id" AND s."id" > pedida."id";
  IF FOUND THEN
    RETURN 'sin_efecto';
  END IF;
  RETURN CASE WHEN pedida."confirmada_en" IS NULL THEN 'sin_confirmar' ELSE 'confirmada' END;
END;
$$;

-- Motivo por el que la solicitud no permite separar ahora el perfil de su cuenta, o NULL.
CREATE FUNCTION "impedimento_separacion_solicitada"("solicitud" integer) RETURNS text
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  pedida record;
BEGIN
  SELECT s."confirmada_en", e."activa" AND e."estado_operativo" = 'activa' AS "disponible",
    c."usuario_id" = s."usuario_id" AND COALESCE(c."vinculo_separado_en" < s."creado_en", true) AS "vigente"
  INTO pedida
  FROM public."solicitudes_separacion_perfil" s
  JOIN public."clientes" c ON c."empresa_id" = s."empresa_id" AND c."id" = s."cliente_id"
  JOIN public."empresas" e ON e."id" = s."empresa_id"
  WHERE s."id" = "solicitud";
  IF pedida."vigente" IS NOT TRUE THEN
    RETURN 'vinculo_cambiado';
  END IF;
  IF NOT pedida."disponible" THEN
    RETURN 'empresa_no_disponible';
  END IF;
  IF pedida."confirmada_en" IS NULL THEN
    RETURN 'sin_confirmar';
  END IF;
  RETURN NULL;
END;
$$;

-- Motivo por el que la prueba no permite revincular ahora el perfil a quien reclama, o NULL.
CREATE FUNCTION "impedimento_revinculacion"("reclamo" integer, "evidencia" integer) RETURNS text
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  caso record;
  motivo text;
BEGIN
  SELECT c."empresa_id", c."usuario_id", c."correo_declarado", v."cliente_id" INTO caso
  FROM public."evidencias_reclamo_perfil" v
  JOIN public."reclamos_perfil_cliente" c ON c."empresa_id" = v."empresa_id" AND c."id" = v."reclamo_id"
  WHERE v."id" = "evidencia" AND v."reclamo_id" = "reclamo";
  IF NOT FOUND THEN
    RETURN 'caso_cambiado';
  END IF;
  PERFORM 1 FROM public."correcciones_vinculo_operador" c
  WHERE c."evidencia_id" = "evidencia" AND public."estado_correccion_vinculo"(c."id") = 'revinculado';
  IF FOUND THEN
    RETURN 'prueba_usada';
  END IF;
  motivo := public."impedimento_vinculo_reclamo"(
    caso."empresa_id", caso."usuario_id", caso."cliente_id", caso."correo_declarado");
  IF motivo IS NULL THEN
    RETURN 'sin_vinculo_previo';
  END IF;
  RETURN CASE WHEN motivo IN ('perfil_de_otra_cuenta', 'perfil_separado') THEN NULL ELSE motivo END;
END;
$$;

DROP FUNCTION "proponer_correccion_vinculo_operador"(text, integer, integer, text);
DROP FUNCTION "consultar_correcciones_vinculo_operador"(text, integer, integer, text, integer, integer);
DROP FUNCTION "impedimento_correccion_vinculo"(integer, integer);

-- Bloquea en el orden de la api: cuentas por identificador y después el perfil.
CREATE FUNCTION "bloquear_correccion_operador"("empresa" integer, "cuentas" integer[], "perfil" integer) RETURNS void
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  PERFORM 1 FROM public."usuarios" u
  WHERE u."empresa_id" = "empresa" AND u."id" = ANY ("cuentas") ORDER BY u."id" FOR NO KEY UPDATE;
  PERFORM 1 FROM public."clientes" c WHERE c."empresa_id" = "empresa" AND c."id" = "perfil" FOR UPDATE;
END;
$$;

-- Ejecuta la corrección autorizada. La revinculación separa y vincula en la misma transacción: el perfil nunca queda sin
-- cuenta por una prueba ajena. Los pedidos siguen en el perfil.
CREATE FUNCTION "ejecutar_correccion_operador"("correccion" integer) RETURNS void
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  previa record;
BEGIN
  SELECT c.* INTO previa FROM public."correcciones_vinculo_operador" c WHERE c."id" = "correccion";
  IF previa."cuenta_separada_id" IS NOT NULL THEN
    PERFORM public."separar_perfil_operador"(previa."empresa_id", previa."cuenta_separada_id", previa."cliente_id");
  END IF;
  IF previa."operacion" = 'revinculacion' THEN
    PERFORM public."vincular_reclamo_operador"(previa."empresa_id", previa."cuenta_destino_id", previa."cliente_id");
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION "enmascarar_correo"(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION "registrar_cambio_correo_contacto"() FROM PUBLIC;
REVOKE ALL ON FUNCTION "perfil_con_pedidos"(integer, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION "estado_solicitud_separacion"(integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION "impedimento_separacion_solicitada"(integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION "impedimento_revinculacion"(integer, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION "bloquear_correccion_operador"(integer, integer[], integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION "ejecutar_correccion_operador"(integer) FROM PUBLIC;

-- Cambios del contacto del perfil de un caso: quién (titular o personal), cuándo y los correos enmascarados.
CREATE FUNCTION "cambios_contacto_reclamo_operador"("hash_identificador" text, "reclamo" integer)
RETURNS TABLE ("id" integer, "autor" text, "anterior" text, "nuevo" text, "durante_reclamo" boolean, "cambiado_en" timestamptz)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF public."operador_con_permiso"("hash_identificador", 'plataforma.reclamos.ver') IS NULL THEN
    RAISE EXCEPTION 'operador_sin_permiso' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN QUERY
  SELECT h."id", h."autor"::text, h."anterior_enmascarado", h."nuevo_enmascarado", h."durante_reclamo",
    h."creado_en"::timestamptz
  FROM public."reclamos_perfil_cliente" c
  JOIN public."cambios_correo_contacto" h ON h."empresa_id" = c."empresa_id" AND h."cliente_id" = COALESCE((
    SELECT v."cliente_id" FROM public."evidencias_reclamo_perfil" v
    WHERE v."reclamo_id" = c."id" ORDER BY v."id" DESC LIMIT 1), c."cliente_id")
  WHERE c."id" = "reclamo"
  ORDER BY h."id" DESC
  LIMIT 20;
END;
$$;

-- Solicitudes de separación, sin contactos ni identificadores de cuentas o perfiles.
CREATE FUNCTION "consultar_solicitudes_separacion_operador"(
  "hash_identificador" text, "solicitud" integer, "estado_pedido" text, "limite" integer, "salto" integer
) RETURNS TABLE ("id" integer, "empresa" text, "estado" text, "solicitada_en" timestamptz, "reautenticada_en" timestamptz,
  "confirmada_en" timestamptz, "con_pedidos" boolean, "impedimento" text, "total" integer)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF public."operador_con_permiso"("hash_identificador", 'plataforma.reclamos.ver') IS NULL THEN
    RAISE EXCEPTION 'operador_sin_permiso' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN QUERY
  SELECT s."id", e."nombre", f."estado", s."creado_en"::timestamptz, s."reautenticada_en"::timestamptz,
    s."confirmada_en"::timestamptz, public."perfil_con_pedidos"(s."empresa_id", s."cliente_id"),
    CASE WHEN f."estado" <> 'separado' THEN public."impedimento_separacion_solicitada"(s."id") END,
    (pg_catalog.count(*) OVER ())::integer
  FROM public."solicitudes_separacion_perfil" s
  CROSS JOIN LATERAL (SELECT public."estado_solicitud_separacion"(s."id") AS "estado") f
  JOIN public."empresas" e ON e."id" = s."empresa_id"
  WHERE ("solicitud" IS NULL OR s."id" = "solicitud")
    AND ("estado_pedido" IS NULL OR f."estado" = "estado_pedido")
  ORDER BY s."creado_en", s."id"
  LIMIT LEAST(GREATEST("limite", 1), 100) OFFSET GREATEST("salto", 0);
END;
$$;

CREATE FUNCTION "consultar_correcciones_vinculo_operador"(
  "hash_identificador" text, "correccion" integer, "reclamo" integer, "solicitud" integer, "operacion_pedida" text,
  "estado_pedido" text, "limite" integer, "salto" integer
) RETURNS TABLE ("id" integer, "operacion" text, "reclamo_id" integer, "solicitud_id" integer, "empresa" text,
  "estado" text, "motivo" text, "evidencia_tipo" text, "evidencia_en" timestamptz, "solicitada_en" timestamptz,
  "reautenticada_en" timestamptz, "confirmada_en" timestamptz, "requiere_segunda_aprobacion" boolean, "propuesta_por" text,
  "propuesta_en" timestamptz, "propia" boolean, "impedimento" text, "aprobacion" text, "motivo_aprobacion" text,
  "aprobacion_por" text, "aprobacion_en" timestamptz, "total" integer)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  operador integer;
BEGIN
  operador := public."operador_con_permiso"("hash_identificador", 'plataforma.reclamos.ver');
  IF operador IS NULL THEN
    RAISE EXCEPTION 'operador_sin_permiso' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN QUERY
  SELECT c."id", c."operacion"::text, c."reclamo_id", c."solicitud_id", e."nombre", s."estado", c."motivo",
    v."tipo"::text, v."demostrada_en"::timestamptz, p."creado_en"::timestamptz, p."reautenticada_en"::timestamptz,
    p."confirmada_en"::timestamptz, c."requiere_segunda_aprobacion", o."nombre", c."propuesta_en"::timestamptz,
    c."propuesta_por" = operador,
    CASE WHEN s."estado" = 'por_aprobar' THEN
      CASE c."operacion"
        WHEN 'revinculacion' THEN public."impedimento_revinculacion"(c."reclamo_id", c."evidencia_id")
        WHEN 'separacion_solicitada' THEN public."impedimento_separacion_solicitada"(c."solicitud_id")
        ELSE 'operacion_retirada' END END,
    a."decision"::text, a."motivo", q."nombre", a."resuelta_en"::timestamptz, (pg_catalog.count(*) OVER ())::integer
  FROM public."correcciones_vinculo_operador" c
  CROSS JOIN LATERAL (SELECT public."estado_correccion_vinculo"(c."id") AS "estado") s
  JOIN public."empresas" e ON e."id" = c."empresa_id"
  JOIN public."operadores_plataforma" o ON o."id" = c."propuesta_por"
  LEFT JOIN public."evidencias_reclamo_perfil" v ON v."id" = c."evidencia_id"
  LEFT JOIN public."solicitudes_separacion_perfil" p ON p."id" = c."solicitud_id"
  LEFT JOIN public."aprobaciones_correccion_operador" a ON a."correccion_id" = c."id"
  LEFT JOIN public."operadores_plataforma" q ON q."id" = a."resuelta_por"
  WHERE ("correccion" IS NULL OR c."id" = "correccion")
    AND ("reclamo" IS NULL OR c."reclamo_id" = "reclamo")
    AND ("solicitud" IS NULL OR c."solicitud_id" = "solicitud")
    AND ("operacion_pedida" IS NULL OR c."operacion"::text = "operacion_pedida")
    AND ("estado_pedido" IS NULL OR s."estado" = "estado_pedido")
  ORDER BY c."propuesta_en" DESC, c."id" DESC
  LIMIT LEAST(GREATEST("limite", 1), 100) OFFSET GREATEST("salto", 0);
END;
$$;

-- Operación 1 (D177): separa el perfil de la cuenta que lo pidió y lo confirmó. Sin la confirmación no cambia nada. Con
-- pedidos espera a otra persona.
CREATE FUNCTION "proponer_separacion_perfil_operador"(
  "hash_identificador" text, "solicitud" integer, "motivo_pedido" text
) RETURNS TABLE ("resultado" text, "impedimento" text, "correccion" integer, "estado" text)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  operador integer;
  pedida record;
  segunda boolean;
  texto text := pg_catalog.btrim("motivo_pedido");
BEGIN
  operador := public."operador_con_permiso"("hash_identificador", 'plataforma.reclamos.revisar');
  IF operador IS NULL THEN
    RETURN;
  END IF;
  IF NOT public."sesion_operador_reautenticada"("hash_identificador") THEN
    "resultado" := 'reautenticacion';
    RETURN NEXT;
    RETURN;
  END IF;
  IF texto IS NULL OR pg_catalog.char_length(texto) NOT BETWEEN 10 AND 500 THEN
    "resultado" := 'invalida';
    RETURN NEXT;
    RETURN;
  END IF;
  SELECT s.* INTO pedida FROM public."solicitudes_separacion_perfil" s WHERE s."id" = "solicitud";
  IF NOT FOUND THEN
    "resultado" := 'inexistente';
    RETURN NEXT;
    RETURN;
  END IF;
  PERFORM public."bloquear_correccion_operador"(
    pedida."empresa_id", ARRAY[pedida."usuario_id"], pedida."cliente_id");
  IF public."estado_solicitud_separacion"(pedida."id") NOT IN ('confirmada', 'sin_confirmar') OR EXISTS (
    SELECT 1 FROM public."correcciones_vinculo_operador" c
    WHERE c."cliente_id" = pedida."cliente_id" AND public."estado_correccion_vinculo"(c."id") = 'por_aprobar'
  ) THEN
    "resultado" := 'estado';
    RETURN NEXT;
    RETURN;
  END IF;
  "impedimento" := public."impedimento_separacion_solicitada"(pedida."id");
  IF "impedimento" IS NOT NULL THEN
    "resultado" := 'impedimento';
    RETURN NEXT;
    RETURN;
  END IF;
  segunda := public."perfil_con_pedidos"(pedida."empresa_id", pedida."cliente_id");
  INSERT INTO public."correcciones_vinculo_operador"
    ("empresa_id", "operacion", "solicitud_id", "cliente_id", "cuenta_separada_id", "motivo",
     "requiere_segunda_aprobacion", "propuesta_por", "propuesta_en")
  VALUES (pedida."empresa_id", 'separacion_solicitada', pedida."id", pedida."cliente_id", pedida."usuario_id", texto,
    segunda, operador, pg_catalog.now())
  RETURNING "correcciones_vinculo_operador"."id" INTO "correccion";
  IF NOT segunda THEN
    PERFORM public."ejecutar_correccion_operador"("correccion");
  END IF;
  UPDATE public."sesiones_operador" SET "reautenticada_en" = NULL WHERE "identificador_hash" = "hash_identificador";
  "resultado" := 'registrada';
  "estado" := public."estado_correccion_vinculo"("correccion");
  RETURN NEXT;
END;
$$;

-- Operación 2 (D174 a D176): pasa el perfil a la cuenta que demostró control de su contacto. Con pedidos espera a otra
-- persona y, mientras tanto, el vínculo actual no cambia.
CREATE FUNCTION "proponer_revinculacion_operador"(
  "hash_identificador" text, "reclamo" integer, "evidencia" integer, "motivo_pedido" text
) RETURNS TABLE ("resultado" text, "impedimento" text, "correccion" integer, "estado" text)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  operador integer;
  caso record;
  prueba record;
  cuenta integer;
  segunda boolean;
  texto text := pg_catalog.btrim("motivo_pedido");
BEGIN
  operador := public."operador_con_permiso"("hash_identificador", 'plataforma.reclamos.revisar');
  IF operador IS NULL THEN
    RETURN;
  END IF;
  IF NOT public."sesion_operador_reautenticada"("hash_identificador") THEN
    "resultado" := 'reautenticacion';
    RETURN NEXT;
    RETURN;
  END IF;
  IF "evidencia" IS NULL OR texto IS NULL OR pg_catalog.char_length(texto) NOT BETWEEN 10 AND 500 THEN
    "resultado" := 'invalida';
    RETURN NEXT;
    RETURN;
  END IF;
  SELECT c."id", c."empresa_id", c."usuario_id" INTO caso
  FROM public."reclamos_perfil_cliente" c WHERE c."id" = "reclamo" FOR NO KEY UPDATE;
  IF NOT FOUND THEN
    "resultado" := 'inexistente';
    RETURN NEXT;
    RETURN;
  END IF;
  IF public."estado_reclamo_operador"(caso."id") <> 'pendiente' THEN
    "resultado" := 'estado';
    RETURN NEXT;
    RETURN;
  END IF;
  SELECT v."id", v."cliente_id" INTO prueba
  FROM public."evidencias_reclamo_perfil" v WHERE v."reclamo_id" = caso."id" ORDER BY v."id" DESC LIMIT 1;
  IF prueba."id" IS DISTINCT FROM "evidencia" THEN
    "resultado" := 'evidencia';
    RETURN NEXT;
    RETURN;
  END IF;
  SELECT c."usuario_id" INTO cuenta FROM public."clientes" c
  WHERE c."empresa_id" = caso."empresa_id" AND c."id" = prueba."cliente_id";
  PERFORM public."bloquear_correccion_operador"(
    caso."empresa_id", ARRAY[caso."usuario_id", cuenta], prueba."cliente_id");
  PERFORM 1 FROM public."clientes" c
  WHERE c."empresa_id" = caso."empresa_id" AND c."id" = prueba."cliente_id" AND c."usuario_id" IS NOT DISTINCT FROM cuenta;
  IF NOT FOUND OR EXISTS (
    SELECT 1 FROM public."correcciones_vinculo_operador" c
    WHERE c."cliente_id" = prueba."cliente_id" AND public."estado_correccion_vinculo"(c."id") = 'por_aprobar'
  ) THEN
    "resultado" := 'estado';
    RETURN NEXT;
    RETURN;
  END IF;
  "impedimento" := public."impedimento_revinculacion"(caso."id", prueba."id");
  IF "impedimento" IS NOT NULL THEN
    "resultado" := 'impedimento';
    RETURN NEXT;
    RETURN;
  END IF;
  segunda := public."perfil_con_pedidos"(caso."empresa_id", prueba."cliente_id");
  INSERT INTO public."correcciones_vinculo_operador"
    ("empresa_id", "operacion", "reclamo_id", "evidencia_id", "cliente_id", "cuenta_separada_id", "cuenta_destino_id",
     "motivo", "requiere_segunda_aprobacion", "propuesta_por", "propuesta_en")
  VALUES (caso."empresa_id", 'revinculacion', caso."id", prueba."id", prueba."cliente_id", cuenta, caso."usuario_id",
    texto, segunda, operador, pg_catalog.now())
  RETURNING "correcciones_vinculo_operador"."id" INTO "correccion";
  IF NOT segunda THEN
    PERFORM public."ejecutar_correccion_operador"("correccion");
  END IF;
  UPDATE public."sesiones_operador" SET "reautenticada_en" = NULL WHERE "identificador_hash" = "hash_identificador";
  "resultado" := 'registrada';
  "estado" := public."estado_correccion_vinculo"("correccion");
  RETURN NEXT;
END;
$$;

-- Segunda aprobación de cualquiera de las dos operaciones, por una persona distinta. Aprobar vuelve a comprobar todo bajo
-- bloqueo. Rechazar no toca ningún vínculo. Las separaciones con prueba de D174 solo admiten el rechazo.
CREATE OR REPLACE FUNCTION "aprobar_correccion_vinculo_operador"(
  "hash_identificador" text, "correccion_pedida" integer, "decision_pedida" text, "motivo_pedido" text
) RETURNS TABLE ("resultado" text, "impedimento" text, "correccion" integer, "estado" text)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  operador integer;
  previa record;
  cuenta integer;
  prueba integer;
  texto text := pg_catalog.btrim("motivo_pedido");
BEGIN
  operador := public."operador_con_permiso"("hash_identificador", 'plataforma.reclamos.aprobar');
  IF operador IS NULL THEN
    RETURN;
  END IF;
  IF NOT public."sesion_operador_reautenticada"("hash_identificador") THEN
    "resultado" := 'reautenticacion';
    RETURN NEXT;
    RETURN;
  END IF;
  IF "decision_pedida" IS NULL OR "decision_pedida" NOT IN ('aprobada', 'rechazada')
     OR texto IS NULL OR pg_catalog.char_length(texto) NOT BETWEEN 10 AND 500 THEN
    "resultado" := 'invalida';
    RETURN NEXT;
    RETURN;
  END IF;
  SELECT c.* INTO previa FROM public."correcciones_vinculo_operador" c WHERE c."id" = "correccion_pedida";
  IF NOT FOUND THEN
    "resultado" := 'inexistente';
    RETURN NEXT;
    RETURN;
  END IF;
  "correccion" := previa."id";
  PERFORM 1 FROM public."reclamos_perfil_cliente" c WHERE c."id" = previa."reclamo_id" FOR NO KEY UPDATE;
  PERFORM public."bloquear_correccion_operador"(
    previa."empresa_id", ARRAY[previa."cuenta_separada_id", previa."cuenta_destino_id"], previa."cliente_id");
  "estado" := public."estado_correccion_vinculo"(previa."id");
  IF "estado" <> 'por_aprobar' THEN
    "resultado" := 'estado';
    RETURN NEXT;
    RETURN;
  END IF;
  IF previa."propuesta_por" = operador THEN
    "resultado" := 'misma_persona';
    RETURN NEXT;
    RETURN;
  END IF;
  IF "decision_pedida" = 'aprobada' THEN
    SELECT c."usuario_id" INTO cuenta FROM public."clientes" c
    WHERE c."empresa_id" = previa."empresa_id" AND c."id" = previa."cliente_id";
    IF previa."operacion" = 'revinculacion' THEN
      "impedimento" := public."impedimento_revinculacion"(previa."reclamo_id", previa."evidencia_id");
      SELECT pg_catalog.max(v."id") INTO prueba
      FROM public."evidencias_reclamo_perfil" v WHERE v."reclamo_id" = previa."reclamo_id";
      IF "impedimento" IS NULL AND (cuenta IS DISTINCT FROM previa."cuenta_separada_id"
         OR prueba IS DISTINCT FROM previa."evidencia_id"
         OR public."estado_reclamo_operador"(previa."reclamo_id") <> 'pendiente') THEN
        "impedimento" := 'caso_cambiado';
      END IF;
    ELSIF previa."operacion" = 'separacion_solicitada' THEN
      "impedimento" := public."impedimento_separacion_solicitada"(previa."solicitud_id");
    ELSE
      "impedimento" := 'operacion_retirada';
    END IF;
    IF "impedimento" IS NOT NULL THEN
      "resultado" := 'impedimento';
      RETURN NEXT;
      RETURN;
    END IF;
  END IF;
  INSERT INTO public."aprobaciones_correccion_operador" ("correccion_id", "decision", "motivo", "resuelta_por", "resuelta_en")
  VALUES (previa."id", "decision_pedida"::public."decision_aprobacion_reclamo", texto, operador, pg_catalog.now());
  IF "decision_pedida" = 'aprobada' THEN
    PERFORM public."ejecutar_correccion_operador"(previa."id");
  END IF;
  UPDATE public."sesiones_operador" SET "reautenticada_en" = NULL WHERE "identificador_hash" = "hash_identificador";
  "resultado" := 'registrada';
  "estado" := public."estado_correccion_vinculo"(previa."id");
  RETURN NEXT;
END;
$$;

REVOKE ALL ON FUNCTION "cambios_contacto_reclamo_operador"(text, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION "consultar_solicitudes_separacion_operador"(text, integer, text, integer, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION "consultar_correcciones_vinculo_operador"(text, integer, integer, integer, text, text, integer, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION "proponer_separacion_perfil_operador"(text, integer, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION "proponer_revinculacion_operador"(text, integer, integer, text) FROM PUBLIC;
