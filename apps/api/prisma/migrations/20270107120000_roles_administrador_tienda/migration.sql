-- Entrega 1 de docs/autenticacion-centralizada.md, sección 8: roles predeterminados «Empleado» (D119, D128) y
-- «Administrador de tienda» (D106, D113, D120, D127) y permisos empleados.gestionar y clientes.gestionar, que
-- también recibe el rol Administrador de la empresa (D12). Las claves técnicas y el nombre guardado del rol
-- «Dueño» no cambian (D118).

-- Si una empresa ya tiene un rol con el nombre de uno de los roles nuevos, la migración se detiene sin cambiar nada.
DO $$
DECLARE
  "v_empresas" TEXT;
BEGIN
  SELECT string_agg(DISTINCT r."empresa_id"::text, ', ')
  INTO "v_empresas"
  FROM "roles" r
  WHERE lower(r."nombre") IN ('empleado', 'administrador de tienda');
  IF "v_empresas" IS NOT NULL THEN
    RAISE EXCEPTION 'migracion_roles_nombre_ocupado'
      USING ERRCODE = 'unique_violation',
        DETAIL = format('Empresas con un rol llamado Empleado o Administrador de tienda: %s', "v_empresas");
  END IF;
END;
$$;

ALTER TABLE "roles" DROP CONSTRAINT "roles_rol_origen_check";
ALTER TABLE "roles" ADD CONSTRAINT "roles_rol_origen_check" CHECK (
  ("rol_origen" IS NULL OR "rol_origen" IN (
    'dueno', 'encargada', 'empacador', 'distribuidor', 'cliente', 'empleado', 'administrador_tienda'
  ))
  AND (NOT "predeterminado" OR "rol_origen" IS NOT NULL)
);

-- Permisos de los roles predeterminados (copia de PERMISOS_ROL_PREDETERMINADO). «Empleado» no tiene ninguno.
CREATE OR REPLACE FUNCTION "roles_permisos_predeterminados"() RETURNS TABLE ("rol_origen" TEXT, "permiso" TEXT)
LANGUAGE sql IMMUTABLE SET search_path = public, pg_temp AS $$
  VALUES
    ('dueno', 'usuarios.gestionar'),
    ('dueno', 'roles.administrar'),
    ('dueno', 'empleados.gestionar'),
    ('dueno', 'productos.ver'),
    ('dueno', 'productos.gestionar'),
    ('dueno', 'costos.ver'),
    ('dueno', 'ubicaciones.administrar'),
    ('dueno', 'movimientos.historial'),
    ('dueno', 'alertas.ver'),
    ('dueno', 'clientes.gestionar'),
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
    ('cliente', 'mis_pedidos.gestionar'),
    ('administrador_tienda', 'empleados.gestionar'),
    ('administrador_tienda', 'clientes.gestionar')

$$;

CREATE OR REPLACE FUNCTION "roles_crear_predeterminados"("p_empresa" INTEGER) RETURNS void
LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  INSERT INTO "roles" ("empresa_id", "nombre", "clase", "protegido", "predeterminado", "rol_origen", "actualizado_en")
  SELECT "p_empresa", p."nombre", p."clase", p."clase" IN ('dueno', 'cliente'), true, p."rol_origen", now()
  FROM (VALUES
    ('dueno', 'Dueño', 'dueno'::"clase_usuario", 1),
    ('encargada', 'Encargada', 'empleado'::"clase_usuario", 2),
    ('empacador', 'Empacador', 'empleado'::"clase_usuario", 3),
    ('distribuidor', 'Distribuidor', 'empleado'::"clase_usuario", 4),
    ('cliente', 'Cliente', 'cliente'::"clase_usuario", 5),
    ('empleado', 'Empleado', 'empleado'::"clase_usuario", 6),
    ('administrador_tienda', 'Administrador de tienda', 'empleado'::"clase_usuario", 7)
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

-- Empresas existentes: los dos roles nuevos, con sus permisos y su historial
INSERT INTO "roles" ("empresa_id", "nombre", "clase", "protegido", "predeterminado", "rol_origen", "actualizado_en")
SELECT e."id", p."nombre", 'empleado', false, true, p."rol_origen", now()
FROM "empresas" e
CROSS JOIN (VALUES
  ('empleado', 'Empleado', 1),
  ('administrador_tienda', 'Administrador de tienda', 2)
) AS p("rol_origen", "nombre", "orden")
ORDER BY e."id", p."orden";

INSERT INTO "rol_permisos" ("empresa_id", "rol_id", "permiso", "actualizado_en")
SELECT r."empresa_id", r."id", d."permiso", now()
FROM "roles" r
JOIN "roles_permisos_predeterminados"() d ON d."rol_origen" = r."rol_origen"
WHERE r."predeterminado" AND r."rol_origen" IN ('empleado', 'administrador_tienda');

INSERT INTO "roles_historial" ("empresa_id", "rol_id", "nombre_rol", "accion", "por_plataforma", "actualizado_en")
SELECT r."empresa_id", r."id", r."nombre", 'creado', true, now()
FROM "roles" r
WHERE r."predeterminado" AND r."rol_origen" IN ('empleado', 'administrador_tienda');

INSERT INTO "roles_historial" ("empresa_id", "rol_id", "nombre_rol", "accion", "permiso", "por_plataforma", "actualizado_en")
SELECT r."empresa_id", r."id", r."nombre", 'permiso_agregado', rp."permiso", true, now()
FROM "rol_permisos" rp
JOIN "roles" r ON r."id" = rp."rol_id" AND r."empresa_id" = rp."empresa_id"
WHERE r."predeterminado" AND r."rol_origen" IN ('empleado', 'administrador_tienda');

-- D12: el rol Administrador de la empresa (protegido, clase dueno) recibe los permisos nuevos
WITH "agregados" AS (
  INSERT INTO "rol_permisos" ("empresa_id", "rol_id", "permiso", "actualizado_en")
  SELECT r."empresa_id", r."id", n."permiso", now()
  FROM "roles" r
  CROSS JOIN (VALUES ('empleados.gestionar'), ('clientes.gestionar')) AS n("permiso")
  WHERE r."clase" = 'dueno' AND r."protegido"
    AND NOT EXISTS (
      SELECT 1 FROM "rol_permisos" rp WHERE rp."rol_id" = r."id" AND rp."permiso" = n."permiso"
    )
  RETURNING "empresa_id", "rol_id", "permiso"
)
INSERT INTO "roles_historial" ("empresa_id", "rol_id", "nombre_rol", "accion", "permiso", "por_plataforma", "actualizado_en")
SELECT a."empresa_id", a."rol_id", r."nombre", 'permiso_agregado', a."permiso", true, now()
FROM "agregados" a
JOIN "roles" r ON r."id" = a."rol_id" AND r."empresa_id" = a."empresa_id";
