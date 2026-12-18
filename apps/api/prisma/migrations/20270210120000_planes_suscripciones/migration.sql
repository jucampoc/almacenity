-- Fase 18 (D4 y D8), primera parte: planes y suscripciones, separados del estado operativo de la empresa (D20).
--
-- Es aditiva: no cambia filas. No crea planes, porque sus nombres, precios y límites no están aprobados, ni concede el permiso
-- nuevo a nadie. Una suscripción solo registra qué empresa contrató qué plan, quién la registró y cuándo: no tiene estados,
-- periodos ni vencimientos, que tampoco están aprobados.

CREATE TABLE "planes" (
    "id" SERIAL NOT NULL,
    "nombre" TEXT NOT NULL,
    "precio_mensual_cop" DECIMAL(12,2) NOT NULL,
    "limite_usuarios" INTEGER NOT NULL,
    "limite_productos_activos" INTEGER NOT NULL,
    "limite_almacenamiento_bytes" BIGINT NOT NULL,
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "planes_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "planes_nombre_key" ON "planes"("nombre");
ALTER TABLE "planes" ADD CONSTRAINT "planes_nombre_check"
  CHECK ("nombre" = btrim("nombre") AND char_length("nombre") BETWEEN 1 AND 80);
ALTER TABLE "planes" ADD CONSTRAINT "planes_precio_check" CHECK ("precio_mensual_cop" > 0);
ALTER TABLE "planes" ADD CONSTRAINT "planes_limites_check"
  CHECK ("limite_usuarios" > 0 AND "limite_productos_activos" > 0 AND "limite_almacenamiento_bytes" > 0);

CREATE TABLE "suscripciones" (
    "id" SERIAL NOT NULL,
    "empresa_id" INTEGER NOT NULL,
    "plan_id" INTEGER NOT NULL,
    "registrada_por" INTEGER NOT NULL,
    "registrada_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "suscripciones_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "suscripciones_empresa_id_key" ON "suscripciones"("empresa_id");
CREATE INDEX "suscripciones_plan_id_idx" ON "suscripciones"("plan_id");
CREATE INDEX "suscripciones_registrada_por_idx" ON "suscripciones"("registrada_por");
ALTER TABLE "suscripciones" ADD CONSTRAINT "suscripciones_empresa_id_fkey"
  FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "suscripciones" ADD CONSTRAINT "suscripciones_plan_id_fkey"
  FOREIGN KEY ("plan_id") REFERENCES "planes"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "suscripciones" ADD CONSTRAINT "suscripciones_registrada_por_fkey"
  FOREIGN KEY ("registrada_por") REFERENCES "operadores_plataforma"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- La empresa interna no es facturable (D8). Cambiar de plan o cancelar no está definido: una suscripción no cambia ni se borra.
CREATE FUNCTION "suscripciones_reglas"() RETURNS trigger LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF TG_OP <> 'INSERT'
     OR EXISTS (SELECT 1 FROM public."empresas" e WHERE e."id" = NEW."empresa_id" AND e."interna") THEN
    RAISE EXCEPTION 'suscripciones_reglas' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION "suscripciones_reglas"() FROM PUBLIC;

CREATE TRIGGER "suscripciones_reglas"
BEFORE INSERT OR UPDATE OR DELETE ON "suscripciones"
FOR EACH ROW EXECUTE FUNCTION "suscripciones_reglas"();

CREATE TRIGGER "suscripciones_sin_vaciar"
BEFORE TRUNCATE ON "suscripciones"
FOR EACH STATEMENT EXECUTE FUNCTION "suscripciones_reglas"();

DO $$
DECLARE
  concedido record;
BEGIN
  FOR concedido IN
    SELECT DISTINCT c.oid::regclass::text AS objeto, c.relkind AS tipo, a.grantee::regrole::text AS rol
    FROM pg_class c
    CROSS JOIN LATERAL aclexplode(c.relacl) a
    WHERE c.oid IN ('"planes"'::regclass, '"planes_id_seq"'::regclass,
                    '"suscripciones"'::regclass, '"suscripciones_id_seq"'::regclass)
      AND a.grantee <> 0
      AND a.grantee <> c.relowner
  LOOP
    EXECUTE format('REVOKE ALL ON %s %s FROM %s',
      CASE WHEN concedido.tipo = 'S' THEN 'SEQUENCE' ELSE 'TABLE' END, concedido.objeto, concedido.rol);
  END LOOP;
END
$$;
REVOKE ALL ON TABLE "planes", "suscripciones" FROM PUBLIC;
REVOKE ALL ON SEQUENCE "planes_id_seq", "suscripciones_id_seq" FROM PUBLIC;

-- Permiso propio para registrar suscripciones, separado del soporte central como los demás de empresas (D170, D195).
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
    'plataforma.avisos_vinculo.reenviar',
    'plataforma.avisos_vinculo.cerrar',
    'plataforma.cola_correo.reanudar',
    'plataforma.rechazos_telefono.ver'
  ]::TEXT[]);
ALTER TABLE "operadores_plataforma" ADD CONSTRAINT "operadores_plataforma_suscripcion_separada_check"
  CHECK (NOT (
    "permisos" @> ARRAY['plataforma.empresas.suscripcion']::TEXT[]
    AND "permisos" && ARRAY['plataforma.reclamos.ver', 'plataforma.reclamos.revisar', 'plataforma.reclamos.aprobar',
      'plataforma.avisos_vinculo.reenviar', 'plataforma.avisos_vinculo.cerrar',
      'plataforma.cola_correo.reanudar']::TEXT[]));

-- Registra qué plan contrató una empresa, con plataforma.empresas.suscripcion. No cambia el estado operativo ni depende de él.
-- Devuelve 'registrada', 'sin_cambios' (ya tenía ese plan), 'con_otro_plan', 'interna', 'plan_inexistente', 'inexistente' o
-- NULL (sesión o permiso inválidos).
CREATE FUNCTION "registrar_suscripcion_empresa"("hash_identificador" text, "empresa" integer, "plan" integer)
RETURNS text
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  operador integer;
  es_interna boolean;
  plan_actual integer;
BEGIN
  operador := public."operador_con_permiso"("hash_identificador", 'plataforma.empresas.suscripcion');
  IF operador IS NULL THEN
    RETURN NULL;
  END IF;
  SELECT e."interna" INTO es_interna FROM public."empresas" e WHERE e."id" = "empresa" FOR UPDATE;
  IF NOT FOUND THEN
    RETURN 'inexistente';
  END IF;
  IF es_interna THEN
    RETURN 'interna';
  END IF;
  PERFORM 1 FROM public."planes" p WHERE p."id" = "plan";
  IF NOT FOUND THEN
    RETURN 'plan_inexistente';
  END IF;
  SELECT s."plan_id" INTO plan_actual FROM public."suscripciones" s WHERE s."empresa_id" = "empresa";
  IF FOUND THEN
    RETURN CASE WHEN plan_actual = "plan" THEN 'sin_cambios' ELSE 'con_otro_plan' END;
  END IF;
  INSERT INTO public."suscripciones" ("empresa_id", "plan_id", "registrada_por") VALUES ("empresa", "plan", operador);
  RETURN 'registrada';
END;
$$;
REVOKE ALL ON FUNCTION "registrar_suscripcion_empresa"(text, integer, integer) FROM PUBLIC;
