-- D203 a D205: cierre de un aviso con resultado incierto sin reenviarlo, reanudación conjunta de la cola que dejó en
-- revisión un plazo del proveedor de más de 24 horas, y cupo por minuto de los avisos de un mismo ámbito.
--
-- Es aditiva: ninguna función existente cambia de firma y las filas solo reciben el ámbito que las dejó en revisión. El
-- permiso nuevo no se concede a ningún operador (D195). Los valores nuevos de los tipos solo se usan dentro de funciones.

ALTER TYPE "estado_aviso_vinculo" ADD VALUE 'cerrado';

ALTER TABLE "operadores_plataforma" DROP CONSTRAINT "operadores_plataforma_permisos_check";
ALTER TABLE "operadores_plataforma" ADD CONSTRAINT "operadores_plataforma_permisos_check"
  CHECK ("permisos" <@ ARRAY[
    'plataforma.empresas.ver',
    'plataforma.empresas.crear',
    'plataforma.empresas.subdominio',
    'plataforma.empresas.suspender',
    'plataforma.reclamos.ver',
    'plataforma.reclamos.revisar',
    'plataforma.reclamos.aprobar',
    'plataforma.avisos_vinculo.reenviar',
    'plataforma.cola_correo.reanudar',
    'plataforma.rechazos_telefono.ver'
  ]::TEXT[]);
ALTER TABLE "operadores_plataforma" ADD CONSTRAINT "operadores_plataforma_cola_separada_check"
  CHECK (NOT (
    "permisos" @> ARRAY['plataforma.cola_correo.reanudar']::TEXT[]
    AND "permisos" && ARRAY['plataforma.empresas.ver', 'plataforma.empresas.crear', 'plataforma.empresas.subdominio',
      'plataforma.empresas.suspender']::TEXT[]));

-- Longitud de siempre y, además, sin lo que se reconoce como dato sensible: correos, enlaces, seis o más dígitos seguidos
-- (códigos y teléfonos), teléfonos separados en grupos y cadenas largas como un token. Es un filtro de formas conocidas: no
-- detecta nombres ni direcciones.
CREATE FUNCTION "motivo_soporte_admitido"("texto" text) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT COALESCE(
    "texto" = pg_catalog.btrim("texto") AND pg_catalog.char_length("texto") BETWEEN 10 AND 500
    AND "texto" !~ '[^[:space:]]@[^[:space:]]'
    AND "texto" !~ '://'
    AND "texto" !~ '[0-9]{6}'
    AND "texto" !~ '[0-9]{3}[-. ()]+[0-9]{3}[-. ()]*[0-9]{2}'
    AND "texto" !~ '[A-Za-z0-9_-]{32}', false);
$$;

-- Cierre sin reenvío de un aviso incierto. Solo dice que la entrega se confirmó si el proveedor lo respondió al consultarlo.
CREATE TYPE "resultado_cierre_aviso" AS ENUM ('entrega_confirmada', 'entrega_no_confirmada');
CREATE TYPE "evidencia_cierre_aviso" AS ENUM ('estado_proveedor');

CREATE TABLE "cierres_aviso_vinculo" (
    "id" SERIAL NOT NULL,
    "empresa_id" INTEGER NOT NULL,
    "aviso_id" INTEGER NOT NULL,
    "generacion" INTEGER NOT NULL,
    "intento" INTEGER NOT NULL,
    "resultado" "resultado_cierre_aviso" NOT NULL,
    "evidencia" "evidencia_cierre_aviso",
    "evidencia_en" TIMESTAMPTZ(3),
    "motivo" TEXT NOT NULL,
    "cerrado_por" INTEGER NOT NULL,
    "cerrado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "cierres_aviso_vinculo_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "cierres_aviso_vinculo_aviso_id_key" ON "cierres_aviso_vinculo"("aviso_id");
CREATE UNIQUE INDEX "cierres_aviso_vinculo_empresa_id_aviso_id_key" ON "cierres_aviso_vinculo"("empresa_id", "aviso_id");
CREATE INDEX "cierres_aviso_vinculo_cerrado_por_idx" ON "cierres_aviso_vinculo"("cerrado_por");
ALTER TABLE "cierres_aviso_vinculo" ADD CONSTRAINT "cierres_aviso_vinculo_empresa_id_fkey"
  FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "cierres_aviso_vinculo" ADD CONSTRAINT "cierres_aviso_vinculo_aviso_id_fkey"
  FOREIGN KEY ("empresa_id", "aviso_id") REFERENCES "avisos_correccion_vinculo"("empresa_id", "id")
  ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "cierres_aviso_vinculo" ADD CONSTRAINT "cierres_aviso_vinculo_cerrado_por_fkey"
  FOREIGN KEY ("cerrado_por") REFERENCES "operadores_plataforma"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "cierres_aviso_vinculo" ADD CONSTRAINT "cierres_aviso_vinculo_datos_check" CHECK (
  "generacion" > 0 AND "intento" > 0 AND public."motivo_soporte_admitido"("motivo")
  AND ("resultado" = 'entrega_confirmada') = ("evidencia" IS NOT NULL)
  AND ("evidencia" IS NULL) = ("evidencia_en" IS NULL));

ALTER TABLE "cierres_aviso_vinculo" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "cierres_aviso_vinculo" FORCE ROW LEVEL SECURITY;
CREATE POLICY "cierres_aviso_vinculo_empresa" ON "cierres_aviso_vinculo"
  USING ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int)
  WITH CHECK ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int);

-- Cada ámbito con plazo recibe un identificador opaco: el panel no ve la huella.
ALTER TABLE "plazos_proveedor_correo" ADD COLUMN "identificador" UUID NOT NULL DEFAULT gen_random_uuid();
CREATE UNIQUE INDEX "plazos_proveedor_correo_identificador_key" ON "plazos_proveedor_correo"("identificador");

-- Quién reanudó la cola de un ámbito, cuándo, por qué y cuántos avisos volvieron a ella. No es de una empresa: el ámbito es
-- del proveedor y lo comparten todas.
CREATE TABLE "reanudaciones_cola_correo" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "ambito_hash" TEXT NOT NULL,
    "motivo" TEXT NOT NULL,
    "avisos_afectados" INTEGER NOT NULL,
    "reanudada_por" INTEGER NOT NULL,
    "reanudada_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "reanudaciones_cola_correo_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "reanudaciones_cola_correo_ambito_hash_reanudada_en_idx"
  ON "reanudaciones_cola_correo"("ambito_hash", "reanudada_en");
CREATE INDEX "reanudaciones_cola_correo_reanudada_por_idx" ON "reanudaciones_cola_correo"("reanudada_por");
ALTER TABLE "reanudaciones_cola_correo" ADD CONSTRAINT "reanudaciones_cola_correo_ambito_hash_fkey"
  FOREIGN KEY ("ambito_hash") REFERENCES "plazos_proveedor_correo"("ambito_hash") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "reanudaciones_cola_correo" ADD CONSTRAINT "reanudaciones_cola_correo_reanudada_por_fkey"
  FOREIGN KEY ("reanudada_por") REFERENCES "operadores_plataforma"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "reanudaciones_cola_correo" ADD CONSTRAINT "reanudaciones_cola_correo_datos_check" CHECK (
  "avisos_afectados" > 0 AND public."motivo_soporte_admitido"("motivo"));

CREATE FUNCTION "registro_soporte_avisos_inmutable"() RETURNS trigger LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  RAISE EXCEPTION 'registro_soporte_avisos_inmutable' USING ERRCODE = 'check_violation';
END;
$$;
CREATE TRIGGER "cierres_aviso_vinculo_inmutables" BEFORE UPDATE OR DELETE ON "cierres_aviso_vinculo"
FOR EACH ROW EXECUTE FUNCTION "registro_soporte_avisos_inmutable"();
CREATE TRIGGER "reanudaciones_cola_correo_inmutables" BEFORE UPDATE OR DELETE ON "reanudaciones_cola_correo"
FOR EACH ROW EXECUTE FUNCTION "registro_soporte_avisos_inmutable"();

-- Los privilegios por omisión dan acceso a la api en cada tabla nueva: se retiran, porque las dos son auditoría de operadores.
DO $$
DECLARE
  concedido record;
BEGIN
  FOR concedido IN
    SELECT DISTINCT c.relkind AS tipo, c.oid::regclass::text AS objeto, a.grantee::regrole::text AS rol
    FROM pg_class c
    CROSS JOIN LATERAL aclexplode(c.relacl) a
    WHERE c.oid IN ('"cierres_aviso_vinculo"'::regclass, '"cierres_aviso_vinculo_id_seq"'::regclass,
                    '"reanudaciones_cola_correo"'::regclass)
      AND a.grantee <> 0
      AND a.grantee <> c.relowner
  LOOP
    EXECUTE format('REVOKE ALL ON %s %s FROM %s',
      CASE WHEN concedido.tipo = 'S' THEN 'SEQUENCE' ELSE 'TABLE' END, concedido.objeto, concedido.rol);
  END LOOP;
END
$$;

-- Ámbito cuyo plazo dejó el aviso en revisión, y última reanudación conjunta que lo devolvió a la cola. Los que ya estaban en
-- revisión toman el ámbito de su último intento; sin intentos registrados quedan sin él y se resuelven uno a uno.
ALTER TABLE "avisos_correccion_vinculo" ADD COLUMN "revision_ambito" TEXT;
ALTER TABLE "avisos_correccion_vinculo" ADD COLUMN "reanudacion_id" UUID;
CREATE INDEX "avisos_correccion_vinculo_revision_ambito_idx" ON "avisos_correccion_vinculo"("revision_ambito");
CREATE INDEX "intentos_aviso_vinculo_ambito_hash_iniciado_en_idx"
  ON "intentos_aviso_vinculo"("ambito_hash", "iniciado_en");
ALTER TABLE "avisos_correccion_vinculo" ADD CONSTRAINT "avisos_correccion_vinculo_reanudacion_id_fkey"
  FOREIGN KEY ("reanudacion_id") REFERENCES "reanudaciones_cola_correo"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
UPDATE "avisos_correccion_vinculo" a SET "revision_ambito" = (
  SELECT i."ambito_hash" FROM "intentos_aviso_vinculo" i WHERE i."aviso_id" = a."id"
  ORDER BY i."generacion" DESC, i."intento" DESC LIMIT 1)
WHERE a."estado" = 'pendiente' AND a."revision_desde" IS NOT NULL AND NOT a."resultado_incierto";
ALTER TABLE "avisos_correccion_vinculo" ADD CONSTRAINT "avisos_correccion_vinculo_revision_ambito_check" CHECK (
  "revision_ambito" IS NULL OR (
    "revision_ambito" ~ '^[0-9a-f]{64}$' AND "revision_desde" IS NOT NULL AND NOT "resultado_incierto"));

-- Igual que antes, y además: un aviso incierto se puede cerrar con su registro de cierre, y uno en revisión por un plazo puede
-- volver a la cola con la reanudación conjunta de su ámbito, hecha en la misma transacción. Un aviso cerrado no cambia más.
CREATE OR REPLACE FUNCTION "avisos_correccion_vinculo_reglas"() RETURNS trigger LANGUAGE plpgsql
SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  valido boolean := false;
  disponible boolean;
  reanudado boolean;
  ultimo text;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW."revision_desde" IS NULL OR NEW."resultado_incierto" OR NEW."estado" <> 'pendiente' THEN
      NEW."revision_ambito" := NULL;
    END IF;
    disponible := COALESCE(OLD."no_reintentar_antes_de" <= pg_catalog.clock_timestamp(), true);
    reanudado := NEW."reanudacion_id" IS DISTINCT FROM OLD."reanudacion_id";
    SELECT i."estado"::text INTO ultimo FROM public."intentos_aviso_vinculo" i
    WHERE i."aviso_id" = OLD."id" AND i."generacion" = OLD."generacion" AND i."intento" = OLD."intentos";
    ultimo := COALESCE(ultimo, 'ninguno');
    valido := (NEW."id", NEW."empresa_id", NEW."correccion_id", NEW."reclamo_id", NEW."usuario_id", NEW."tipo",
               NEW."identificador", NEW."creado_en")
      IS NOT DISTINCT FROM
        (OLD."id", OLD."empresa_id", OLD."correccion_id", OLD."reclamo_id", OLD."usuario_id", OLD."tipo",
         OLD."identificador", OLD."creado_en")
      AND COALESCE(NEW."no_reintentar_antes_de" >= OLD."no_reintentar_antes_de", OLD."no_reintentar_antes_de" IS NULL);
    IF valido AND reanudado THEN
      valido := OLD."estado" = 'pendiente' AND OLD."revision_desde" IS NOT NULL AND NOT OLD."resultado_incierto"
        AND disponible AND NEW."estado" = 'pendiente' AND NEW."revision_desde" IS NULL AND NOT NEW."resultado_incierto"
        AND NEW."intentos" = 0 AND NEW."ultimo_fallo" IS NULL
        AND NEW."generacion" = OLD."generacion" + CASE WHEN OLD."intentos" = 0 THEN 0 ELSE 1 END
        AND ultimo NOT IN ('en_curso', 'incierto')
        AND EXISTS (
          SELECT 1 FROM public."reanudaciones_cola_correo" r
          WHERE r."id" = NEW."reanudacion_id" AND r."ambito_hash" = OLD."revision_ambito"
            AND r."reanudada_en" = pg_catalog.now()::timestamptz(3));
    ELSIF valido AND NEW."generacion" = OLD."generacion" AND OLD."estado" = 'pendiente' THEN
      valido := CASE
        WHEN NEW."intentos" = OLD."intentos" + 1 THEN
          OLD."revision_desde" IS NULL AND NEW."revision_desde" IS NULL AND disponible
          AND ultimo NOT IN ('en_curso', 'incierto')
        WHEN NEW."intentos" <> OLD."intentos" THEN false
        WHEN NEW."estado" = 'cerrado' THEN
          OLD."resultado_incierto" AND NOT NEW."resultado_incierto" AND NEW."revision_desde" IS NULL AND EXISTS (
            SELECT 1 FROM public."cierres_aviso_vinculo" c
            WHERE c."empresa_id" = OLD."empresa_id" AND c."aviso_id" = OLD."id" AND c."generacion" = OLD."generacion"
              AND c."intento" = OLD."intentos")
        WHEN NEW."estado" = 'no_entregado' AND ultimo IN ('en_curso', 'incierto') THEN false
        WHEN OLD."resultado_incierto" AND NEW."resultado_incierto" THEN NEW."revision_desde" = OLD."revision_desde"
        WHEN OLD."resultado_incierto" THEN
          ultimo = CASE WHEN NEW."estado" = 'enviado' THEN 'aceptado' ELSE 'rechazado' END
        WHEN NEW."resultado_incierto" THEN
          ultimo = 'incierto' AND NEW."revision_desde" = COALESCE(OLD."revision_desde", NEW."revision_desde")
        WHEN OLD."revision_desde" IS NOT NULL THEN
          NEW."estado" <> 'no_entregado' AND NEW."revision_desde" = OLD."revision_desde"
        ELSE true END;
    ELSIF valido AND NEW."generacion" = OLD."generacion" THEN
      valido := OLD."estado" = 'no_entregado'
        AND NEW."no_reintentar_antes_de" IS DISTINCT FROM OLD."no_reintentar_antes_de"
        AND (NEW."estado", NEW."intentos", NEW."ultimo_fallo", NEW."resuelto_en", NEW."revision_desde",
             NEW."resultado_incierto")
          IS NOT DISTINCT FROM
            (OLD."estado", OLD."intentos", OLD."ultimo_fallo", OLD."resuelto_en", OLD."revision_desde",
             OLD."resultado_incierto");
    ELSIF valido THEN
      valido := (OLD."estado" = 'no_entregado' OR (OLD."estado" = 'pendiente' AND OLD."revision_desde" IS NOT NULL))
        AND disponible AND NEW."estado" = 'pendiente' AND NEW."intentos" = 0 AND NEW."ultimo_fallo" IS NULL
        AND NEW."revision_desde" IS NULL AND NOT NEW."resultado_incierto"
        AND NEW."generacion" = OLD."generacion" + 1
        AND EXISTS (
          SELECT 1 FROM public."reenvios_aviso_vinculo" r
          WHERE r."empresa_id" = NEW."empresa_id" AND r."aviso_id" = NEW."id" AND r."generacion" = NEW."generacion"
            AND (r."acepto_duplicado" OR NOT OLD."resultado_incierto"));
    END IF;
  END IF;
  IF valido IS NOT TRUE THEN
    RAISE EXCEPTION 'avisos_correccion_vinculo_reglas' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

-- Cuántos avisos se pueden empezar todavía en este minuto móvil en un ámbito, sumando todas las empresas y todos los procesos
-- de la api. El bloqueo se mantiene hasta que quien pregunta confirma su intento.
CREATE FUNCTION "cupo_avisos_disponible"("ambito" text, "maximo" integer) RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  PERFORM pg_catalog.pg_advisory_xact_lock(7304, pg_catalog.hashtext("ambito"));
  RETURN (
    SELECT pg_catalog.count(*) < "maximo" FROM public."intentos_aviso_vinculo" i
    WHERE i."ambito_hash" = "ambito" AND i."iniciado_en" > pg_catalog.clock_timestamp() - interval '1 minute');
END;
$$;

-- Comprueba quién pide el cierre antes de preguntar al proveedor, y devuelve la clave del envío incierto. No cambia nada.
CREATE FUNCTION "preparar_cierre_aviso_operador"("hash_identificador" text, "aviso" integer, "generacion_vista" integer)
RETURNS TABLE ("resultado" text, "identificador" text, "ambito" text)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF public."operador_con_permiso"("hash_identificador", 'plataforma.avisos_vinculo.reenviar') IS NULL THEN
    RETURN;
  END IF;
  IF NOT public."sesion_operador_reautenticada"("hash_identificador") THEN
    "resultado" := 'reautenticacion';
    RETURN NEXT;
    RETURN;
  END IF;
  SELECT CASE WHEN a."estado" = 'pendiente' AND a."resultado_incierto" AND a."generacion" = "generacion_vista"
      THEN 'lista' ELSE 'estado' END, a."identificador"::text, i."ambito_hash"
    INTO "resultado", "identificador", "ambito"
  FROM public."avisos_correccion_vinculo" a
  LEFT JOIN public."intentos_aviso_vinculo" i
    ON i."aviso_id" = a."id" AND i."generacion" = a."generacion" AND i."intento" = a."intentos"
  WHERE a."id" = "aviso";
  "resultado" := COALESCE("resultado", 'inexistente');
  RETURN NEXT;
END;
$$;

-- Cierra un aviso incierto sin enviar nada. «evidencia» solo la pasa la api cuando el proveedor acaba de responder que entregó
-- ese envío. No toca el perfil, la cuenta, el vínculo ni los pedidos.
CREATE FUNCTION "cerrar_aviso_incierto_operador"(
  "hash_identificador" text, "aviso" integer, "generacion_vista" integer, "motivo_pedido" text, "evidencia_pedida" text
) RETURNS TABLE ("resultado" text)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  operador integer;
  previo record;
  texto text := pg_catalog.btrim("motivo_pedido");
  ahora timestamptz := pg_catalog.clock_timestamp();
BEGIN
  operador := public."operador_con_permiso"("hash_identificador", 'plataforma.avisos_vinculo.reenviar');
  IF operador IS NULL THEN
    RETURN;
  END IF;
  IF NOT public."sesion_operador_reautenticada"("hash_identificador") THEN
    "resultado" := 'reautenticacion';
    RETURN NEXT;
    RETURN;
  END IF;
  IF NOT public."motivo_soporte_admitido"(texto) THEN
    "resultado" := 'invalida';
    RETURN NEXT;
    RETURN;
  END IF;
  SELECT a.* INTO previo FROM public."avisos_correccion_vinculo" a WHERE a."id" = "aviso" FOR UPDATE;
  IF NOT FOUND THEN
    "resultado" := 'inexistente';
    RETURN NEXT;
    RETURN;
  END IF;
  IF previo."estado" <> 'pendiente' OR NOT previo."resultado_incierto"
     OR previo."generacion" IS DISTINCT FROM "generacion_vista" THEN
    "resultado" := 'estado';
    RETURN NEXT;
    RETURN;
  END IF;
  INSERT INTO public."cierres_aviso_vinculo"
    ("empresa_id", "aviso_id", "generacion", "intento", "resultado", "evidencia", "evidencia_en", "motivo", "cerrado_por",
     "cerrado_en")
  VALUES (previo."empresa_id", previo."id", previo."generacion", previo."intentos",
    CASE WHEN "evidencia_pedida" IS NULL THEN 'entrega_no_confirmada' ELSE 'entrega_confirmada'
      END::public."resultado_cierre_aviso",
    "evidencia_pedida"::public."evidencia_cierre_aviso", CASE WHEN "evidencia_pedida" IS NOT NULL THEN ahora END, texto,
    operador, ahora);
  IF "evidencia_pedida" IS NOT NULL THEN
    UPDATE public."intentos_aviso_vinculo" i
    SET "estado" = 'aceptado', "resuelto_en" = ahora, "proxima_consulta_en" = NULL
    WHERE i."aviso_id" = previo."id" AND i."generacion" = previo."generacion" AND i."intento" = previo."intentos"
      AND i."estado" = 'incierto';
  END IF;
  UPDATE public."avisos_correccion_vinculo" a
  SET "estado" = 'cerrado', "resultado_incierto" = false, "revision_desde" = NULL, "resuelto_en" = ahora,
    "actualizado_en" = ahora
  WHERE a."id" = previo."id";
  UPDATE public."sesiones_operador" SET "reautenticada_en" = NULL WHERE "identificador_hash" = "hash_identificador";
  "resultado" := 'registrada';
  RETURN NEXT;
END;
$$;

-- Cierre y última reanudación de los avisos de una corrección o de un caso, y ámbito del último intento para saber si el canal
-- actual puede responder por él.
CREATE FUNCTION "resoluciones_avisos_operador"("hash_identificador" text, "correccion" integer, "reclamo" integer)
RETURNS TABLE ("id" integer, "cierre" jsonb, "reanudado_en" timestamptz, "ambito_intento" text)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF public."operador_con_permiso"("hash_identificador", 'plataforma.reclamos.ver') IS NULL THEN
    RAISE EXCEPTION 'operador_sin_permiso' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN QUERY
  SELECT a."id",
    (SELECT pg_catalog.jsonb_build_object('resultado', c."resultado", 'motivo', c."motivo", 'cerradoPor', o."nombre",
       'cerradoEn', c."cerrado_en", 'evidencia', c."evidencia", 'evidenciaEn', c."evidencia_en")
     FROM public."cierres_aviso_vinculo" c
     JOIN public."operadores_plataforma" o ON o."id" = c."cerrado_por" WHERE c."aviso_id" = a."id"),
    (SELECT r."reanudada_en"::timestamptz FROM public."reanudaciones_cola_correo" r WHERE r."id" = a."reanudacion_id"),
    (SELECT i."ambito_hash" FROM public."intentos_aviso_vinculo" i WHERE i."aviso_id" = a."id"
     ORDER BY i."generacion" DESC, i."intento" DESC LIMIT 1)
  FROM public."avisos_correccion_vinculo" a
  WHERE a."correccion_id" = "correccion" OR a."reclamo_id" = "reclamo";
END;
$$;

-- Ámbitos con avisos en revisión por un plazo. «reanudables» son los que ya no tienen un plazo propio vigente.
CREATE FUNCTION "colas_correo_operador"("hash_identificador" text, "ambito_actual" text)
RETURNS TABLE ("id" text, "tipo" text, "actual" boolean, "plazo_en" timestamptz, "avisos" integer, "reanudables" integer,
  "ultima_reanudacion" jsonb)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF public."operador_con_permiso"("hash_identificador", 'plataforma.reclamos.ver') IS NULL THEN
    RAISE EXCEPTION 'operador_sin_permiso' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN QUERY
  SELECT p."identificador"::text, p."tipo"::text, p."ambito_hash" = "ambito_actual",
    CASE WHEN p."no_enviar_antes_de" > pg_catalog.clock_timestamp() THEN p."no_enviar_antes_de"::timestamptz END,
    q."avisos", q."reanudables",
    (SELECT pg_catalog.jsonb_build_object('reanudadaPor', o."nombre", 'reanudadaEn', r."reanudada_en", 'motivo', r."motivo",
       'avisosAfectados', r."avisos_afectados")
     FROM public."reanudaciones_cola_correo" r JOIN public."operadores_plataforma" o ON o."id" = r."reanudada_por"
     WHERE r."ambito_hash" = p."ambito_hash" ORDER BY r."reanudada_en" DESC LIMIT 1)
  FROM public."plazos_proveedor_correo" p
  CROSS JOIN LATERAL (
    SELECT pg_catalog.count(*)::integer AS "avisos",
      (pg_catalog.count(*) FILTER (
        WHERE COALESCE(a."no_reintentar_antes_de" <= pg_catalog.clock_timestamp(), true)))::integer AS "reanudables"
    FROM public."avisos_correccion_vinculo" a
    WHERE a."revision_ambito" = p."ambito_hash" AND a."estado" = 'pendiente') q
  WHERE q."avisos" > 0 OR p."no_enviar_antes_de" > pg_catalog.clock_timestamp()
  ORDER BY p."no_enviar_antes_de" DESC, p."identificador";
END;
$$;

-- Devuelve a la cola, de una vez, los avisos que el plazo de un ámbito dejó en revisión. No envía nada: el trabajador los toma
-- después, con el cupo por minuto. No admite adelantarse al plazo. Los avisos inciertos no se tocan. Uno que ya gastó intentos
-- abre otra generación, con su propia clave: el intento anterior lo rechazó el proveedor. Salta los avisos que otra operación
-- tenga bloqueados: siguen en revisión y entran en la siguiente reanudación.
CREATE FUNCTION "reanudar_cola_correo_operador"("hash_identificador" text, "cola" text, "motivo_pedido" text)
RETURNS TABLE ("resultado" text, "afectados" integer)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  operador integer;
  plazo record;
  elegidos integer[];
  registro uuid;
  texto text := pg_catalog.btrim("motivo_pedido");
BEGIN
  operador := public."operador_con_permiso"("hash_identificador", 'plataforma.cola_correo.reanudar');
  IF operador IS NULL THEN
    RETURN;
  END IF;
  IF NOT public."sesion_operador_reautenticada"("hash_identificador") THEN
    "resultado" := 'reautenticacion';
    RETURN NEXT;
    RETURN;
  END IF;
  IF NOT public."motivo_soporte_admitido"(texto) THEN
    "resultado" := 'invalida';
    RETURN NEXT;
    RETURN;
  END IF;
  SELECT p.* INTO plazo FROM public."plazos_proveedor_correo" p WHERE p."identificador"::text = "cola" FOR UPDATE;
  IF NOT FOUND THEN
    "resultado" := 'inexistente';
    RETURN NEXT;
    RETURN;
  END IF;
  IF plazo."no_enviar_antes_de" > pg_catalog.clock_timestamp() THEN
    "resultado" := 'plazo';
    RETURN NEXT;
    RETURN;
  END IF;
  SELECT pg_catalog.array_agg(e."id") INTO elegidos FROM (
    SELECT a."id" FROM public."avisos_correccion_vinculo" a
    WHERE a."revision_ambito" = plazo."ambito_hash" AND a."estado" = 'pendiente' AND NOT a."resultado_incierto"
      AND COALESCE(a."no_reintentar_antes_de" <= pg_catalog.clock_timestamp(), true)
    FOR UPDATE SKIP LOCKED) e;
  IF elegidos IS NULL THEN
    "resultado" := 'vacia';
    RETURN NEXT;
    RETURN;
  END IF;
  "afectados" := pg_catalog.cardinality(elegidos);
  INSERT INTO public."reanudaciones_cola_correo"
    ("ambito_hash", "motivo", "avisos_afectados", "reanudada_por", "reanudada_en")
  VALUES (plazo."ambito_hash", texto, "afectados", operador, pg_catalog.now())
  RETURNING "id" INTO registro;
  UPDATE public."avisos_correccion_vinculo" a
  SET "reanudacion_id" = registro, "revision_desde" = NULL, "ultimo_fallo" = NULL, "intentos" = 0,
    "generacion" = a."generacion" + CASE WHEN a."intentos" = 0 THEN 0 ELSE 1 END,
    "proximo_intento_en" = pg_catalog.now(), "actualizado_en" = pg_catalog.now()
  WHERE a."id" = ANY (elegidos);
  UPDATE public."sesiones_operador" SET "reautenticada_en" = NULL WHERE "identificador_hash" = "hash_identificador";
  "resultado" := 'registrada';
  RETURN NEXT;
END;
$$;

REVOKE ALL ON FUNCTION "motivo_soporte_admitido"(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION "registro_soporte_avisos_inmutable"() FROM PUBLIC;
REVOKE ALL ON FUNCTION "cupo_avisos_disponible"(text, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION "preparar_cierre_aviso_operador"(text, integer, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION "cerrar_aviso_incierto_operador"(text, integer, integer, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION "resoluciones_avisos_operador"(text, integer, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION "colas_correo_operador"(text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION "reanudar_cola_correo_operador"(text, text, text) FROM PUBLIC;
