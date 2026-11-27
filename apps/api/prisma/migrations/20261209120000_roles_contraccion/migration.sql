-- Fase 27: contracción de los roles por empresa (docs/arquitectura-multiempresa.md, sección 5.11).

-- Desde la fase 25 la autorización sale solo de "usuarios"."rol_id" y de "rol_permisos". Esta migración
-- retira el rol fijo de los usuarios y la tabla de ajustes individuales, y deja el historial de
-- permisos como registro de solo lectura. Primero, sin cambiar nada, verifica que cada ajuste que se
-- va a borrar tenga su acción en el historial: si alguno no la tiene, se detiene y no cambia nada.
DO $$
DECLARE
  "v_casos" INTEGER;
  "v_detalle" TEXT;
BEGIN
  SELECT count(*), string_agg(s."caso", ', ' ORDER BY s."empresa_id", s."usuario_id", s."permiso")
    FILTER (WHERE s."orden" <= 50)
  INTO "v_casos", "v_detalle"
  FROM (
    SELECT p."empresa_id", p."usuario_id", p."permiso",
      format('empresa %s usuario %s permiso %s', p."empresa_id", p."usuario_id", p."permiso") AS "caso",
      row_number() OVER (ORDER BY p."empresa_id", p."usuario_id", p."permiso") AS "orden"
    FROM "usuario_permisos" p
    WHERE NOT EXISTS (
      SELECT 1 FROM "usuario_permisos_historial" h
      WHERE h."empresa_id" = p."empresa_id"
        AND h."usuario_id" = p."usuario_id"
        AND h."permiso" = p."permiso"
        AND h."accion" = CASE p."tipo"
          WHEN 'concedido' THEN 'conceder'::"accion_permiso_usuario"
          ELSE 'quitar'::"accion_permiso_usuario"
        END
    )
  ) s;
  IF "v_casos" > 0 THEN
    RAISE EXCEPTION 'migracion_ajustes_sin_historial'
      USING ERRCODE = 'check_violation',
        DETAIL = format('%s ajustes sin su acción en el historial: %s', "v_casos", "v_detalle");
  END IF;
END;
$$;

-- El trigger de la clase desarrollador ya no mira la columna "rol"
DROP TRIGGER "usuarios_proteger_desarrollador" ON "usuarios";

CREATE TRIGGER "usuarios_proteger_desarrollador"
BEFORE INSERT OR UPDATE OF "clase", "rol_id" ON "usuarios"
FOR EACH ROW EXECUTE FUNCTION "usuarios_proteger_desarrollador"();

-- Ajustes individuales (D14): retirados desde la fase 25
DROP TABLE "usuario_permisos";
DROP TYPE "tipo_permiso_usuario";

-- Rol fijo de los usuarios
ALTER TABLE "usuarios" DROP COLUMN "rol";

-- El origen de los roles predeterminados se conserva como texto, con los mismos valores
DROP FUNCTION "roles_permisos_predeterminados"();

ALTER TABLE "roles" DROP CONSTRAINT "roles_rol_origen_check";
ALTER TABLE "roles" ALTER COLUMN "rol_origen" TYPE TEXT USING "rol_origen"::text;
ALTER TABLE "roles" ADD CONSTRAINT "roles_rol_origen_check" CHECK (
  ("rol_origen" IS NULL OR "rol_origen" IN ('dueno', 'encargada', 'empacador', 'distribuidor', 'cliente'))
  AND (NOT "predeterminado" OR "rol_origen" IS NOT NULL)
);

DROP TYPE "rol";

-- Permisos de los roles predeterminados (copia de PERMISOS_ROL_PREDETERMINADO)
CREATE FUNCTION "roles_permisos_predeterminados"() RETURNS TABLE ("rol_origen" TEXT, "permiso" TEXT)
LANGUAGE sql IMMUTABLE AS $$
  VALUES
    ('dueno', 'usuarios.gestionar'),
    ('dueno', 'roles.administrar'),
    ('dueno', 'productos.ver'),
    ('dueno', 'productos.gestionar'),
    ('dueno', 'costos.ver'),
    ('dueno', 'ubicaciones.administrar'),
    ('dueno', 'movimientos.historial'),
    ('dueno', 'alertas.ver'),
    ('dueno', 'pedidos.ver_todos'),
    ('dueno', 'pedidos.gestionar_todos'),
    ('dueno', 'facturas.emitir'),
    ('dueno', 'facturas.ver'),
    ('dueno', 'facturas.anular'),
    ('dueno', 'entregas.asignar'),
    ('dueno', 'cobros.ver_todos'),
    ('dueno', 'cobros.registrar_todos'),
    ('dueno', 'pagos.confirmar'),
    ('dueno', 'pagos.resolver_anulados'),
    ('dueno', 'reportes.ver'),
    ('dueno', 'auditoria.ver'),
    ('encargada', 'productos.ver'),
    ('encargada', 'productos.gestionar'),
    ('encargada', 'costos.ver'),
    ('encargada', 'categorias.gestionar'),
    ('encargada', 'ubicaciones.gestionar'),
    ('encargada', 'ubicaciones.administrar'),
    ('encargada', 'movimientos.registrar'),
    ('encargada', 'movimientos.historial'),
    ('encargada', 'alertas.ver'),
    ('encargada', 'clientes.registrar'),
    ('encargada', 'pedidos.crear_por_cliente'),
    ('encargada', 'pedidos.ver_todos'),
    ('encargada', 'pedidos.gestionar_todos'),
    ('encargada', 'facturas.emitir'),
    ('encargada', 'facturas.ver'),
    ('encargada', 'facturas.anular'),
    ('encargada', 'entregas.asignar'),
    ('encargada', 'cobros.ver_todos'),
    ('encargada', 'cobros.registrar_todos'),
    ('encargada', 'pagos.confirmar'),
    ('encargada', 'pagos.resolver_anulados'),
    ('encargada', 'devoluciones.gestionar'),
    ('empacador', 'productos.ver'),
    ('empacador', 'ubicaciones.gestionar'),
    ('empacador', 'empaque.gestionar'),
    ('distribuidor', 'clientes.registrar'),
    ('distribuidor', 'pedidos.crear_por_cliente'),
    ('distribuidor', 'pedidos.ver_propios'),
    ('distribuidor', 'pedidos.gestionar_propios'),
    ('distribuidor', 'entregas.gestionar'),
    ('distribuidor', 'cobros.registrar'),
    ('cliente', 'mis_pedidos.crear'),
    ('cliente', 'mis_pedidos.ver'),
    ('cliente', 'mis_pedidos.gestionar')
$$;

CREATE OR REPLACE FUNCTION "roles_crear_predeterminados"("p_empresa" INTEGER) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO "roles" ("empresa_id", "nombre", "clase", "protegido", "predeterminado", "rol_origen", "actualizado_en")
  SELECT "p_empresa", p."nombre", p."clase", p."clase" IN ('dueno', 'cliente'), true, p."rol_origen", now()
  FROM (VALUES
    ('dueno', 'Dueño', 'dueno'::"clase_usuario", 1),
    ('encargada', 'Encargada', 'empleado'::"clase_usuario", 2),
    ('empacador', 'Empacador', 'empleado'::"clase_usuario", 3),
    ('distribuidor', 'Distribuidor', 'empleado'::"clase_usuario", 4),
    ('cliente', 'Cliente', 'cliente'::"clase_usuario", 5)
  ) AS p("rol_origen", "nombre", "clase", "orden")
  ORDER BY p."orden";

  INSERT INTO "rol_permisos" ("empresa_id", "rol_id", "permiso", "actualizado_en")
  SELECT "p_empresa", r."id", d."permiso", now()
  FROM "roles" r
  JOIN "roles_permisos_predeterminados"() d ON d."rol_origen" = r."rol_origen"
  WHERE r."empresa_id" = "p_empresa" AND r."predeterminado";

  INSERT INTO "roles_historial" ("empresa_id", "rol_id", "nombre_rol", "accion", "por_plataforma", "actualizado_en")
  SELECT "p_empresa", r."id", r."nombre", 'creado', true, now()
  FROM "roles" r
  WHERE r."empresa_id" = "p_empresa" AND r."predeterminado";

  INSERT INTO "roles_historial" ("empresa_id", "rol_id", "nombre_rol", "accion", "permiso", "por_plataforma", "actualizado_en")
  SELECT "p_empresa", r."id", r."nombre", 'permiso_agregado', rp."permiso", true, now()
  FROM "rol_permisos" rp
  JOIN "roles" r ON r."id" = rp."rol_id" AND r."empresa_id" = rp."empresa_id"
  WHERE r."empresa_id" = "p_empresa" AND r."predeterminado";
END;
$$;

-- Historial de permisos individuales: registro de solo lectura. Nadie lo modifica ni lo borra, y
-- solo la plataforma puede agregarle filas.
CREATE FUNCTION "usuario_permisos_historial_solo_lectura"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' AND "es_rol_de_plataforma"() THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'usuario_permisos_historial_inmutable' USING ERRCODE = 'insufficient_privilege';
END;
$$;

CREATE TRIGGER "usuario_permisos_historial_solo_lectura"
BEFORE INSERT OR UPDATE OR DELETE ON "usuario_permisos_historial"
FOR EACH ROW EXECUTE FUNCTION "usuario_permisos_historial_solo_lectura"();

CREATE TRIGGER "usuario_permisos_historial_sin_vaciar"
BEFORE TRUNCATE ON "usuario_permisos_historial"
FOR EACH STATEMENT EXECUTE FUNCTION "usuario_permisos_historial_solo_lectura"();
