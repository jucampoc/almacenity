-- 15h: estado operativo de las empresas (D20), separado de "activa" (publicada), con suspensión y reactivación
-- por funciones acotadas (D16), motivo, versión e idempotencia, y eventos inmutables.
ALTER TABLE "empresas" ADD COLUMN "estado_operativo" TEXT NOT NULL DEFAULT 'activa';
ALTER TABLE "empresas" ADD COLUMN "version_estado" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "empresas" ADD CONSTRAINT "empresas_estado_operativo_check"
  CHECK ("estado_operativo" IN ('activa', 'suspendida'));
ALTER TABLE "empresas" ADD CONSTRAINT "empresas_version_estado_check" CHECK ("version_estado" >= 0);
ALTER TABLE "empresas" ADD CONSTRAINT "empresas_interna_no_suspendida_check"
  CHECK (NOT ("interna" AND "estado_operativo" = 'suspendida'));

-- Una empresa nace activa con versión 0; cambiar el estado exige subir la versión en uno, y la versión no cambia
-- sin un cambio de estado.
CREATE FUNCTION "empresas_proteger_estado"() RETURNS trigger LANGUAGE plpgsql
SET search_path = public, pg_temp AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW."estado_operativo" <> 'activa' OR NEW."version_estado" <> 0 THEN
      RAISE EXCEPTION 'empresas_proteger_estado' USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
  END IF;
  IF (NEW."estado_operativo" IS DISTINCT FROM OLD."estado_operativo")
     <> (NEW."version_estado" IS DISTINCT FROM OLD."version_estado")
     OR (NEW."version_estado" IS DISTINCT FROM OLD."version_estado"
         AND NEW."version_estado" <> OLD."version_estado" + 1) THEN
    RAISE EXCEPTION 'empresas_proteger_estado' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "empresas_proteger_estado"
BEFORE INSERT OR UPDATE ON "empresas"
FOR EACH ROW EXECUTE FUNCTION "empresas_proteger_estado"();

CREATE TABLE "eventos_estado_empresa" (
    "id" SERIAL NOT NULL,
    "empresa_id" INTEGER NOT NULL,
    "operador_id" INTEGER NOT NULL,
    "accion" TEXT NOT NULL,
    "motivo" TEXT NOT NULL,
    "estado_anterior" TEXT NOT NULL,
    "estado_nuevo" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "clave_idempotencia" TEXT NOT NULL,
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "eventos_estado_empresa_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "eventos_estado_empresa_clave_idempotencia_key" ON "eventos_estado_empresa"("clave_idempotencia");
CREATE UNIQUE INDEX "eventos_estado_empresa_empresa_id_version_key" ON "eventos_estado_empresa"("empresa_id", "version");
CREATE INDEX "eventos_estado_empresa_operador_id_idx" ON "eventos_estado_empresa"("operador_id");
ALTER TABLE "eventos_estado_empresa" ADD CONSTRAINT "eventos_estado_empresa_empresa_id_fkey"
  FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "eventos_estado_empresa" ADD CONSTRAINT "eventos_estado_empresa_operador_id_fkey"
  FOREIGN KEY ("operador_id") REFERENCES "operadores_plataforma"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "eventos_estado_empresa" ADD CONSTRAINT "eventos_estado_empresa_transicion_check"
  CHECK (("accion" = 'suspendida' AND "estado_anterior" = 'activa' AND "estado_nuevo" = 'suspendida')
    OR ("accion" = 'reactivada' AND "estado_anterior" = 'suspendida' AND "estado_nuevo" = 'activa'));
ALTER TABLE "eventos_estado_empresa" ADD CONSTRAINT "eventos_estado_empresa_motivo_check"
  CHECK ("motivo" = btrim("motivo") AND char_length("motivo") BETWEEN 1 AND 500);
ALTER TABLE "eventos_estado_empresa" ADD CONSTRAINT "eventos_estado_empresa_version_check" CHECK ("version" > 0);
ALTER TABLE "eventos_estado_empresa" ADD CONSTRAINT "eventos_estado_empresa_clave_check"
  CHECK ("clave_idempotencia" ~ '^[A-Za-z0-9_-]{16,100}$');

CREATE FUNCTION "eventos_estado_empresa_inmutables"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'eventos_estado_empresa_inmutables' USING ERRCODE = 'check_violation';
END;
$$;

CREATE TRIGGER "eventos_estado_empresa_inmutables"
BEFORE UPDATE OR DELETE ON "eventos_estado_empresa"
FOR EACH ROW EXECUTE FUNCTION "eventos_estado_empresa_inmutables"();

CREATE TRIGGER "eventos_estado_empresa_sin_vaciar"
BEFORE TRUNCATE ON "eventos_estado_empresa"
FOR EACH STATEMENT EXECUTE FUNCTION "eventos_estado_empresa_inmutables"();

DO $$
DECLARE
  concedido record;
BEGIN
  FOR concedido IN
    SELECT DISTINCT a.grantee::regrole::text AS rol
    FROM pg_class c
    CROSS JOIN LATERAL aclexplode(c.relacl) a
    WHERE c.oid IN ('"eventos_estado_empresa"'::regclass, '"eventos_estado_empresa_id_seq"'::regclass)
      AND a.grantee <> 0
      AND a.grantee <> c.relowner
  LOOP
    EXECUTE format('REVOKE ALL ON TABLE "eventos_estado_empresa" FROM %s', concedido.rol);
    EXECUTE format('REVOKE ALL ON SEQUENCE "eventos_estado_empresa_id_seq" FROM %s', concedido.rol);
  END LOOP;
END
$$;
REVOKE ALL ON TABLE "eventos_estado_empresa" FROM PUBLIC;
REVOKE ALL ON SEQUENCE "eventos_estado_empresa_id_seq" FROM PUBLIC;

-- Suspende ('suspendida') o reactiva ('activa') una empresa con plataforma.empresas.suspender. Bloquea la empresa,
-- aplica la idempotencia por clave, la versión esperada y la transición, y escribe el estado y su evento en la
-- misma transacción. Resultados, con el estado y la versión vigentes (o los del evento, si se repite):
-- 'cambiado', 'repetido', 'clave_en_uso', 'version', 'transicion', 'interna', 'invalido', 'inexistente' o NULL.
CREATE FUNCTION "cambiar_estado_empresa"("hash_identificador" text, "empresa" integer, "nuevo" text,
  "motivo" text, "version_esperada" integer, "clave" text)
RETURNS TABLE ("resultado" text, "estado" text, "version" integer)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  operador integer;
  actual record;
  previo record;
  motivo_limpio text;
BEGIN
  operador := public."operador_con_permiso"("hash_identificador", 'plataforma.empresas.suspender');
  IF operador IS NULL THEN
    RETURN;
  END IF;
  motivo_limpio := pg_catalog.btrim(cambiar_estado_empresa."motivo");
  IF "nuevo" IS NULL OR "nuevo" NOT IN ('activa', 'suspendida')
     OR motivo_limpio IS NULL OR pg_catalog.char_length(motivo_limpio) NOT BETWEEN 1 AND 500
     OR "version_esperada" IS NULL OR "version_esperada" < 0
     OR "clave" IS NULL OR "clave" !~ '^[A-Za-z0-9_-]{16,100}$' THEN
    "resultado" := 'invalido';
    RETURN NEXT;
    RETURN;
  END IF;
  SELECT e."estado_operativo", e."version_estado", e."interna" INTO actual
  FROM public."empresas" e WHERE e."id" = "empresa" FOR UPDATE;
  IF NOT FOUND THEN
    "resultado" := 'inexistente';
    RETURN NEXT;
    RETURN;
  END IF;
  SELECT v."empresa_id", v."estado_nuevo", v."motivo", v."version" INTO previo
  FROM public."eventos_estado_empresa" v WHERE v."clave_idempotencia" = "clave";
  IF FOUND THEN
    IF previo."empresa_id" = "empresa" AND previo."estado_nuevo" = "nuevo" AND previo."motivo" = motivo_limpio THEN
      "resultado" := 'repetido';
      "estado" := previo."estado_nuevo";
      "version" := previo."version";
    ELSE
      "resultado" := 'clave_en_uso';
      "estado" := actual."estado_operativo";
      "version" := actual."version_estado";
    END IF;
    RETURN NEXT;
    RETURN;
  END IF;
  "estado" := actual."estado_operativo";
  "version" := actual."version_estado";
  IF actual."interna" AND "nuevo" = 'suspendida' THEN
    "resultado" := 'interna';
  ELSIF actual."version_estado" <> "version_esperada" THEN
    "resultado" := 'version';
  ELSIF actual."estado_operativo" = "nuevo" THEN
    "resultado" := 'transicion';
  END IF;
  IF "resultado" IS NOT NULL THEN
    RETURN NEXT;
    RETURN;
  END IF;
  UPDATE public."empresas" SET "estado_operativo" = "nuevo", "version_estado" = actual."version_estado" + 1,
    "actualizado_en" = pg_catalog.now()
  WHERE "id" = "empresa";
  INSERT INTO public."eventos_estado_empresa"
    ("empresa_id", "operador_id", "accion", "motivo", "estado_anterior", "estado_nuevo", "version", "clave_idempotencia")
  VALUES ("empresa", operador, CASE WHEN "nuevo" = 'suspendida' THEN 'suspendida' ELSE 'reactivada' END,
    motivo_limpio, actual."estado_operativo", "nuevo", actual."version_estado" + 1, "clave");
  "resultado" := 'cambiado';
  "estado" := "nuevo";
  "version" := actual."version_estado" + 1;
  RETURN NEXT;
END;
$$;
REVOKE ALL ON FUNCTION "cambiar_estado_empresa"(text, integer, text, text, integer, text) FROM PUBLIC;
