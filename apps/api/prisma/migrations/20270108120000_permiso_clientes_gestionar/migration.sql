-- Entrega 1 de docs/autenticacion-centralizada.md, sección 8.1: permiso clientes.gestionar (crear y actualizar
-- perfiles de clientes, D106, D120, D127) para el rol Administrador de la empresa (D12) y el rol predeterminado
-- «Administrador de tienda», que conserva clientes.registrar. Deja el mismo estado tanto después de la versión
-- comprometida de 20270107120000_roles_administrador_tienda como después de una versión que ya traía
-- clientes.gestionar en lugar de clientes.registrar. No vuelve a agregar un permiso que una persona haya quitado
-- del rol (permiso_quitado en roles_historial).

-- Permisos de los roles predeterminados (copia de PERMISOS_ROL_PREDETERMINADO), para las empresas nuevas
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
    ('administrador_tienda', 'clientes.registrar'),
    ('administrador_tienda', 'clientes.gestionar')

$$;

-- Empresas existentes: permisos que faltan en el rol Administrador de la empresa (protegido, clase dueno) y en el
-- rol predeterminado «Administrador de tienda», con su historial y sin duplicar
WITH "faltantes" AS (
  SELECT r."empresa_id", r."id" AS "rol_id", r."nombre", n."permiso"
  FROM "roles" r
  JOIN (VALUES
    ('dueno', 'clientes.gestionar'),
    ('administrador_tienda', 'clientes.registrar'),
    ('administrador_tienda', 'clientes.gestionar')
  ) AS n("rol_origen", "permiso")
    ON (n."rol_origen" = 'dueno' AND r."clase" = 'dueno' AND r."protegido")
    OR (n."rol_origen" = 'administrador_tienda' AND r."predeterminado" AND r."rol_origen" = 'administrador_tienda')
  WHERE NOT EXISTS (
      SELECT 1 FROM "rol_permisos" rp
      WHERE rp."empresa_id" = r."empresa_id" AND rp."rol_id" = r."id" AND rp."permiso" = n."permiso"
    )
    AND NOT EXISTS (
      SELECT 1 FROM "roles_historial" h
      WHERE h."empresa_id" = r."empresa_id" AND h."rol_id" = r."id" AND h."permiso" = n."permiso"
        AND h."accion" = 'permiso_quitado'
    )
),
"agregados" AS (
  INSERT INTO "rol_permisos" ("empresa_id", "rol_id", "permiso", "actualizado_en")
  SELECT f."empresa_id", f."rol_id", f."permiso", now()
  FROM "faltantes" f
  RETURNING "empresa_id", "rol_id", "permiso"
)
INSERT INTO "roles_historial" ("empresa_id", "rol_id", "nombre_rol", "accion", "permiso", "por_plataforma", "actualizado_en")
SELECT a."empresa_id", a."rol_id", f."nombre", 'permiso_agregado', a."permiso", true, now()
FROM "agregados" a
JOIN "faltantes" f ON f."empresa_id" = a."empresa_id" AND f."rol_id" = a."rol_id" AND f."permiso" = a."permiso";
