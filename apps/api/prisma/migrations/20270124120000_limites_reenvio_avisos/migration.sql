-- Permiso propio, límites y destinatario verificado del reenvío de avisos de vinculación (D190 a D192). Migración aditiva:
-- no cambia filas. El permiso nuevo no se concede a ningún operador: se asigna con operadores:aprovisionar.

-- Reenviar es una función del soporte central: tampoco se combina con la administración de empresas (D170, D190).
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
    'plataforma.rechazos_telefono.ver'
  ]::TEXT[]);
ALTER TABLE "operadores_plataforma" ADD CONSTRAINT "operadores_plataforma_avisos_separado_check"
  CHECK (NOT (
    "permisos" @> ARRAY['plataforma.avisos_vinculo.reenviar']::TEXT[]
    AND "permisos" && ARRAY['plataforma.empresas.ver', 'plataforma.empresas.crear', 'plataforma.empresas.subdominio',
      'plataforma.empresas.suspender']::TEXT[]));

-- El único destinatario posible es el correo de acceso verificado de la cuenta del aviso (D192).
CREATE FUNCTION "destinatario_aviso_verificado"("empresa" integer, "usuario" integer) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (
    SELECT 1 FROM public."usuarios" u
    WHERE u."empresa_id" = "empresa" AND u."id" = "usuario"
      AND u."correo" IS NOT NULL AND u."correo_verificado_en" IS NOT NULL);
$$;

-- Desde cuándo admite otro reenvío manual (D191): 15 minutos después del último y, con tres en 24 horas, cuando el más
-- antiguo de los tres sale de esa ventana. Nula si nunca se ha reenviado.
CREATE FUNCTION "reenvio_aviso_disponible_en"("aviso" integer) RETURNS timestamptz
LANGUAGE sql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
  SELECT GREATEST(
    (SELECT r."solicitado_en" + interval '15 minutes' FROM public."reenvios_aviso_vinculo" r
     WHERE r."aviso_id" = "aviso" ORDER BY r."solicitado_en" DESC, r."id" DESC LIMIT 1),
    (SELECT r."solicitado_en" + interval '24 hours' FROM public."reenvios_aviso_vinculo" r
     WHERE r."aviso_id" = "aviso" ORDER BY r."solicitado_en" DESC, r."id" DESC OFFSET 2 LIMIT 1));
$$;

-- Condiciones para reenviar los avisos de una corrección o de un caso. No devuelve el correo ni la cuenta.
CREATE FUNCTION "condiciones_reenvio_aviso_operador"("hash_identificador" text, "correccion" integer, "reclamo" integer)
RETURNS TABLE ("id" integer, "destinatario_verificado" boolean, "reenvio_disponible_en" timestamptz)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF public."operador_con_permiso"("hash_identificador", 'plataforma.reclamos.ver') IS NULL THEN
    RAISE EXCEPTION 'operador_sin_permiso' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN QUERY
  SELECT a."id", public."destinatario_aviso_verificado"(a."empresa_id", a."usuario_id"), d."desde"
  FROM public."avisos_correccion_vinculo" a
  LEFT JOIN LATERAL (SELECT public."reenvio_aviso_disponible_en"(a."id") AS "desde") d
    ON d."desde" > pg_catalog.clock_timestamp()
  WHERE a."correccion_id" = "correccion" OR a."reclamo_id" = "reclamo";
END;
$$;

-- Igual que antes, con el permiso propio de D190 y dos resultados más: 'sin_correo' (D192) y 'limite' (D191). La fila del
-- aviso queda bloqueada antes de contar, así que dos operadores no pueden exceder el límite.
CREATE OR REPLACE FUNCTION "reenviar_aviso_operador"(
  "hash_identificador" text, "aviso" integer, "generacion_vista" integer, "motivo_pedido" text
) RETURNS TABLE ("resultado" text, "generacion" integer)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  operador integer;
  previo record;
  texto text := pg_catalog.btrim("motivo_pedido");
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
  IF texto IS NULL OR pg_catalog.char_length(texto) NOT BETWEEN 10 AND 500 THEN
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
  IF previo."estado" <> 'no_entregado' OR previo."generacion" IS DISTINCT FROM "generacion_vista" THEN
    "resultado" := 'estado';
    RETURN NEXT;
    RETURN;
  END IF;
  IF NOT public."destinatario_aviso_verificado"(previo."empresa_id", previo."usuario_id") THEN
    "resultado" := 'sin_correo';
    RETURN NEXT;
    RETURN;
  END IF;
  IF public."reenvio_aviso_disponible_en"(previo."id") > pg_catalog.clock_timestamp() THEN
    "resultado" := 'limite';
    RETURN NEXT;
    RETURN;
  END IF;
  "generacion" := previo."generacion" + 1;
  INSERT INTO public."reenvios_aviso_vinculo"
    ("empresa_id", "aviso_id", "generacion", "motivo", "solicitado_por", "solicitado_en", "intentos_anteriores",
     "fallo_anterior", "resuelto_anterior_en")
  VALUES (previo."empresa_id", previo."id", previo."generacion" + 1, texto, operador, pg_catalog.clock_timestamp(), previo."intentos",
    previo."ultimo_fallo", previo."resuelto_en");
  UPDATE public."avisos_correccion_vinculo" a
  SET "generacion" = previo."generacion" + 1, "estado" = 'pendiente', "intentos" = 0, "ultimo_fallo" = NULL,
    "resuelto_en" = NULL, "proximo_intento_en" = pg_catalog.now(), "actualizado_en" = pg_catalog.now()
  WHERE a."id" = previo."id";
  UPDATE public."sesiones_operador" SET "reautenticada_en" = NULL WHERE "identificador_hash" = "hash_identificador";
  "resultado" := 'registrada';
  RETURN NEXT;
END;
$$;

REVOKE ALL ON FUNCTION "destinatario_aviso_verificado"(integer, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION "reenvio_aviso_disponible_en"(integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION "condiciones_reenvio_aviso_operador"(text, integer, integer) FROM PUBLIC;
