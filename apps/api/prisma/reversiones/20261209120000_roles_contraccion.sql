-- Reversión de la migración 20261209120000_roles_contraccion (fase 27, docs/arquitectura-multiempresa.md, sección 5.11).
-- Restaura el esquema de la fase 25: la columna "usuarios"."rol", la tabla vacía "usuario_permisos" y el
-- origen de los roles como enum. Los ajustes individuales que se borraron no vuelven; su historial sigue
-- en "usuario_permisos_historial". El rol de cada usuario se deduce del origen de su rol de empresa y, en
-- un rol sin origen, de su clase (empacador para los empleados). Se ejecuta con el rol de migraciones,
-- con la api detenida, y después se borra la fila de la migración en "_prisma_migrations".

DROP TRIGGER "usuario_permisos_historial_sin_vaciar" ON "usuario_permisos_historial";
DROP TRIGGER "usuario_permisos_historial_solo_lectura" ON "usuario_permisos_historial";
DROP FUNCTION "usuario_permisos_historial_solo_lectura"();

CREATE TYPE "rol" AS ENUM ('dueno', 'encargada', 'empacador', 'distribuidor', 'cliente', 'desarrollador');

DROP FUNCTION "roles_permisos_predeterminados"();
ALTER TABLE "roles" DROP CONSTRAINT "roles_rol_origen_check";
ALTER TABLE "roles" ALTER COLUMN "rol_origen" TYPE "rol" USING "rol_origen"::"rol";
ALTER TABLE "roles" ADD CONSTRAINT "roles_rol_origen_check" CHECK (
  ("rol_origen" IS NULL OR "rol_origen" <> 'desarrollador') AND (NOT "predeterminado" OR "rol_origen" IS NOT NULL)
);

CREATE FUNCTION "roles_permisos_predeterminados"() RETURNS TABLE ("rol" "rol", "permiso" TEXT)
LANGUAGE sql IMMUTABLE AS $$
  VALUES
    ('dueno'::"rol", 'usuarios.gestionar'),
    ('dueno'::"rol", 'roles.administrar'),
    ('dueno'::"rol", 'productos.ver'),
    ('dueno'::"rol", 'productos.gestionar'),
    ('dueno'::"rol", 'costos.ver'),
    ('dueno'::"rol", 'ubicaciones.administrar'),
    ('dueno'::"rol", 'movimientos.historial'),
    ('dueno'::"rol", 'alertas.ver'),
    ('dueno'::"rol", 'pedidos.ver_todos'),
    ('dueno'::"rol", 'pedidos.gestionar_todos'),
    ('dueno'::"rol", 'facturas.emitir'),
    ('dueno'::"rol", 'facturas.ver'),
    ('dueno'::"rol", 'facturas.anular'),
    ('dueno'::"rol", 'entregas.asignar'),
    ('dueno'::"rol", 'cobros.ver_todos'),
    ('dueno'::"rol", 'cobros.registrar_todos'),
    ('dueno'::"rol", 'pagos.confirmar'),
    ('dueno'::"rol", 'pagos.resolver_anulados'),
    ('dueno'::"rol", 'reportes.ver'),
    ('dueno'::"rol", 'auditoria.ver'),
    ('encargada'::"rol", 'productos.ver'),
    ('encargada'::"rol", 'productos.gestionar'),
    ('encargada'::"rol", 'costos.ver'),
    ('encargada'::"rol", 'categorias.gestionar'),
    ('encargada'::"rol", 'ubicaciones.gestionar'),
    ('encargada'::"rol", 'ubicaciones.administrar'),
    ('encargada'::"rol", 'movimientos.registrar'),
    ('encargada'::"rol", 'movimientos.historial'),
    ('encargada'::"rol", 'alertas.ver'),
    ('encargada'::"rol", 'clientes.registrar'),
    ('encargada'::"rol", 'pedidos.crear_por_cliente'),
    ('encargada'::"rol", 'pedidos.ver_todos'),
    ('encargada'::"rol", 'pedidos.gestionar_todos'),
    ('encargada'::"rol", 'facturas.emitir'),
    ('encargada'::"rol", 'facturas.ver'),
    ('encargada'::"rol", 'facturas.anular'),
    ('encargada'::"rol", 'entregas.asignar'),
    ('encargada'::"rol", 'cobros.ver_todos'),
    ('encargada'::"rol", 'cobros.registrar_todos'),
    ('encargada'::"rol", 'pagos.confirmar'),
    ('encargada'::"rol", 'pagos.resolver_anulados'),
    ('encargada'::"rol", 'devoluciones.gestionar'),
    ('empacador'::"rol", 'productos.ver'),
    ('empacador'::"rol", 'ubicaciones.gestionar'),
    ('empacador'::"rol", 'empaque.gestionar'),
    ('distribuidor'::"rol", 'clientes.registrar'),
    ('distribuidor'::"rol", 'pedidos.crear_por_cliente'),
    ('distribuidor'::"rol", 'pedidos.ver_propios'),
    ('distribuidor'::"rol", 'pedidos.gestionar_propios'),
    ('distribuidor'::"rol", 'entregas.gestionar'),
    ('distribuidor'::"rol", 'cobros.registrar'),
    ('cliente'::"rol", 'mis_pedidos.crear'),
    ('cliente'::"rol", 'mis_pedidos.ver'),
    ('cliente'::"rol", 'mis_pedidos.gestionar')
$$;

CREATE OR REPLACE FUNCTION "roles_crear_predeterminados"("p_empresa" INTEGER) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO "roles" ("empresa_id", "nombre", "clase", "protegido", "predeterminado", "rol_origen", "actualizado_en")
  SELECT "p_empresa", p."nombre", p."clase", p."clase" IN ('dueno', 'cliente'), true, p."rol_origen", now()
  FROM (VALUES
    ('dueno'::"rol", 'Dueño', 'dueno'::"clase_usuario", 1),
    ('encargada'::"rol", 'Encargada', 'empleado'::"clase_usuario", 2),
    ('empacador'::"rol", 'Empacador', 'empleado'::"clase_usuario", 3),
    ('distribuidor'::"rol", 'Distribuidor', 'empleado'::"clase_usuario", 4),
    ('cliente'::"rol", 'Cliente', 'cliente'::"clase_usuario", 5)
  ) AS p("rol_origen", "nombre", "clase", "orden")
  ORDER BY p."orden";

  INSERT INTO "rol_permisos" ("empresa_id", "rol_id", "permiso", "actualizado_en")
  SELECT "p_empresa", r."id", d."permiso", now()
  FROM "roles" r
  JOIN "roles_permisos_predeterminados"() d ON d."rol" = r."rol_origen"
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

ALTER TABLE "usuarios" ADD COLUMN "rol" "rol";
UPDATE "usuarios" u SET "rol" = (
  CASE
    WHEN u."clase" = 'desarrollador' THEN 'desarrollador'
    ELSE coalesce(
      (SELECT r."rol_origen"::text FROM "roles" r WHERE r."id" = u."rol_id" AND r."empresa_id" = u."empresa_id"),
      CASE u."clase" WHEN 'dueno' THEN 'dueno' WHEN 'cliente' THEN 'cliente' ELSE 'empacador' END
    )
  END
)::"rol";
ALTER TABLE "usuarios" ALTER COLUMN "rol" SET NOT NULL;

DROP TRIGGER "usuarios_proteger_desarrollador" ON "usuarios";
CREATE TRIGGER "usuarios_proteger_desarrollador"
BEFORE INSERT OR UPDATE OF "clase", "rol", "rol_id" ON "usuarios"
FOR EACH ROW EXECUTE FUNCTION "usuarios_proteger_desarrollador"();

CREATE TYPE "tipo_permiso_usuario" AS ENUM ('concedido', 'quitado');

CREATE TABLE "usuario_permisos" (
    "id" SERIAL NOT NULL,
    "usuario_id" INTEGER NOT NULL,
    "permiso" TEXT NOT NULL,
    "tipo" "tipo_permiso_usuario" NOT NULL,
    "asignado_por" INTEGER NOT NULL,
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(3) NOT NULL,
    "empresa_id" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "usuario_permisos_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "usuario_permisos_asignado_por_idx" ON "usuario_permisos"("asignado_por");
CREATE UNIQUE INDEX "usuario_permisos_usuario_id_permiso_key" ON "usuario_permisos"("usuario_id", "permiso");
CREATE INDEX "usuario_permisos_empresa_id_idx" ON "usuario_permisos"("empresa_id");
CREATE INDEX "usuario_permisos_empresa_id_usuario_id_idx" ON "usuario_permisos"("empresa_id", "usuario_id");

ALTER TABLE "usuario_permisos" ADD CONSTRAINT "usuario_permisos_usuario_id_fkey" FOREIGN KEY ("empresa_id", "usuario_id") REFERENCES "usuarios"("empresa_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "usuario_permisos" ADD CONSTRAINT "usuario_permisos_asignado_por_fkey" FOREIGN KEY ("asignado_por") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "usuario_permisos" ADD CONSTRAINT "usuario_permisos_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
