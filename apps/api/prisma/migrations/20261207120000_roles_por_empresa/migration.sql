-- Fase 24: roles por empresa (docs/arquitectura-multiempresa.md, secciones 5.5 a 5.8).

-- Verificación previa, antes de cualquier cambio. Usa la misma regla que `npm run roles:verificar`
-- (fase 23) y se detiene sin modificar datos si un usuario no se puede migrar conservando sus
-- permisos efectivos. Catálogo y permisos por defecto copiados de packages/tipos/src/permisos.ts.
CREATE TEMP TABLE "migracion_roles_catalogo" (
  "permiso" TEXT PRIMARY KEY,
  "exclusivo_de" TEXT,
  "ambito" TEXT NOT NULL
);

INSERT INTO "migracion_roles_catalogo" ("permiso", "exclusivo_de", "ambito") VALUES
    ('usuarios.gestionar', NULL, 'dueno'),
    ('roles.administrar', 'dueno', 'dueno'),
    ('permisos.administrar', 'desarrollador', 'plataforma'),
    ('productos.ver', NULL, 'negocio'),
    ('productos.gestionar', NULL, 'negocio'),
    ('costos.ver', NULL, 'negocio'),
    ('categorias.gestionar', NULL, 'negocio'),
    ('ubicaciones.gestionar', NULL, 'negocio'),
    ('ubicaciones.administrar', NULL, 'negocio'),
    ('movimientos.registrar', NULL, 'negocio'),
    ('movimientos.historial', NULL, 'negocio'),
    ('alertas.ver', NULL, 'negocio'),
    ('mis_pedidos.crear', 'cliente', 'cliente'),
    ('mis_pedidos.ver', 'cliente', 'cliente'),
    ('mis_pedidos.gestionar', 'cliente', 'cliente'),
    ('clientes.registrar', NULL, 'negocio'),
    ('pedidos.crear_por_cliente', NULL, 'negocio'),
    ('pedidos.ver_propios', NULL, 'negocio'),
    ('pedidos.ver_todos', NULL, 'negocio'),
    ('pedidos.gestionar_propios', NULL, 'negocio'),
    ('pedidos.gestionar_todos', NULL, 'negocio'),
    ('facturas.emitir', NULL, 'negocio'),
    ('facturas.ver', NULL, 'negocio'),
    ('facturas.anular', NULL, 'negocio'),
    ('empaque.gestionar', NULL, 'negocio'),
    ('entregas.gestionar', NULL, 'negocio'),
    ('entregas.asignar', NULL, 'negocio'),
    ('cobros.registrar', NULL, 'negocio'),
    ('cobros.ver_todos', NULL, 'negocio'),
    ('cobros.registrar_todos', NULL, 'negocio'),
    ('pagos.confirmar', NULL, 'negocio'),
    ('pagos.resolver_anulados', NULL, 'negocio'),
    ('devoluciones.gestionar', NULL, 'negocio'),
    ('reportes.ver', NULL, 'negocio'),
    ('auditoria.ver', NULL, 'negocio');

CREATE TEMP TABLE "migracion_roles_por_defecto" (
  "rol" TEXT NOT NULL,
  "permiso" TEXT NOT NULL,
  PRIMARY KEY ("rol", "permiso")
);

INSERT INTO "migracion_roles_por_defecto" ("rol", "permiso") VALUES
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
    ('cliente', 'mis_pedidos.gestionar');

CREATE TEMP TABLE "migracion_roles_efectivos" AS
WITH "con_ajustes" AS (
  SELECT DISTINCT u."id", u."empresa_id", u."rol"::text AS "rol"
  FROM "usuarios" u
  JOIN "usuario_permisos" p ON p."usuario_id" = u."id"
  WHERE u."rol" <> 'desarrollador'
),
"candidatos" AS (
  SELECT c."id", d."permiso"
  FROM "con_ajustes" c
  JOIN "migracion_roles_por_defecto" d ON d."rol" = c."rol"
  UNION
  SELECT c."id", p."permiso"
  FROM "con_ajustes" c
  JOIN "usuario_permisos" p ON p."usuario_id" = c."id" AND p."tipo" = 'concedido'
  JOIN "migracion_roles_catalogo" k ON k."permiso" = p."permiso"
    AND (k."exclusivo_de" IS NULL OR k."exclusivo_de" = c."rol")
),
"efectivos" AS (
  SELECT x."id", x."permiso"
  FROM "candidatos" x
  WHERE NOT EXISTS (
    SELECT 1 FROM "usuario_permisos" q
    WHERE q."usuario_id" = x."id" AND q."permiso" = x."permiso" AND q."tipo" = 'quitado'
  )
)
SELECT
  c."id" AS "usuario_id",
  c."empresa_id",
  c."rol",
  coalesce(
    (SELECT array_agg(e."permiso" ORDER BY e."permiso" COLLATE "C") FROM "efectivos" e WHERE e."id" = c."id"),
    '{}'::text[]
  ) AS "efectivos",
  coalesce(
    (SELECT array_agg(d."permiso" ORDER BY d."permiso" COLLATE "C") FROM "migracion_roles_por_defecto" d WHERE d."rol" = c."rol"),
    '{}'::text[]
  ) AS "por_defecto"
FROM "con_ajustes" c;

CREATE TEMP TABLE "migracion_roles_bloqueos" AS
SELECT e."empresa_id", e."usuario_id",
  CASE
    WHEN e."rol" = 'cliente' THEN 'cliente_con_ajustes'
    WHEN e."rol" = 'dueno' THEN 'dueno_con_ajustes'
    ELSE 'empleado_con_permiso_de_dueno'
  END AS "tipo"
FROM "migracion_roles_efectivos" e
WHERE e."rol" = 'cliente'
  OR (e."rol" = 'dueno' AND e."efectivos" <> e."por_defecto")
  OR (
    e."rol" IN ('encargada', 'empacador', 'distribuidor')
    AND EXISTS (
      SELECT 1 FROM "migracion_roles_catalogo" k
      WHERE k."ambito" = 'dueno' AND k."permiso" = ANY (e."efectivos")
    )
  );

DO $$
DECLARE
  "v_total" INTEGER;
  "v_resumen" TEXT;
  "v_casos" TEXT;
BEGIN
  SELECT count(*) INTO "v_total" FROM "migracion_roles_bloqueos";
  IF "v_total" > 0 THEN
    SELECT string_agg("tipo" || ': ' || "cantidad", ', ' ORDER BY "tipo")
    INTO "v_resumen"
    FROM (SELECT "tipo", count(*) AS "cantidad" FROM "migracion_roles_bloqueos" GROUP BY "tipo") t;
    SELECT string_agg(
      'empresa ' || "empresa_id" || ' usuario ' || "usuario_id" || ' (' || "tipo" || ')', '; '
      ORDER BY "empresa_id", "usuario_id"
    )
    INTO "v_casos"
    FROM (SELECT * FROM "migracion_roles_bloqueos" ORDER BY "empresa_id", "usuario_id" LIMIT 50) t;
    RAISE EXCEPTION 'migracion_roles_requiere_resolucion: % casos, sin cambios en la base (%). %. Ejecuta npm run roles:verificar sobre una copia, resuelve los casos y vuelve a aplicar la migración.',
      "v_total", "v_resumen", "v_casos"
      USING ERRCODE = 'check_violation';
  END IF;
END
$$;

-- CreateEnum
CREATE TYPE "clase_usuario" AS ENUM ('desarrollador', 'dueno', 'empleado', 'cliente');

-- CreateEnum
CREATE TYPE "accion_rol" AS ENUM ('creado', 'renombrado', 'permiso_agregado', 'permiso_quitado', 'eliminado');

-- AlterTable
ALTER TABLE "usuarios" ADD COLUMN     "clase" "clase_usuario" NOT NULL DEFAULT 'empleado',
ADD COLUMN     "rol_id" INTEGER;

-- CreateTable
CREATE TABLE "roles" (
    "id" SERIAL NOT NULL,
    "empresa_id" INTEGER NOT NULL,
    "nombre" TEXT NOT NULL,
    "clase" "clase_usuario" NOT NULL,
    "protegido" BOOLEAN NOT NULL DEFAULT false,
    "predeterminado" BOOLEAN NOT NULL DEFAULT false,
    "rol_origen" "rol",
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "roles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rol_permisos" (
    "id" SERIAL NOT NULL,
    "empresa_id" INTEGER NOT NULL,
    "rol_id" INTEGER NOT NULL,
    "permiso" TEXT NOT NULL,
    "asignado_por" INTEGER,
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "rol_permisos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "roles_historial" (
    "id" SERIAL NOT NULL,
    "empresa_id" INTEGER NOT NULL,
    "rol_id" INTEGER NOT NULL,
    "nombre_rol" TEXT NOT NULL,
    "accion" "accion_rol" NOT NULL,
    "permiso" TEXT,
    "realizado_por" INTEGER,
    "por_plataforma" BOOLEAN NOT NULL DEFAULT false,
    "fecha" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "roles_historial_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "roles_empresa_id_idx" ON "roles"("empresa_id");

-- CreateIndex
CREATE UNIQUE INDEX "roles_empresa_id_id_key" ON "roles"("empresa_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "roles_empresa_id_id_clase_key" ON "roles"("empresa_id", "id", "clase");

-- CreateIndex
CREATE INDEX "rol_permisos_empresa_id_rol_id_idx" ON "rol_permisos"("empresa_id", "rol_id");

-- CreateIndex
CREATE INDEX "rol_permisos_asignado_por_idx" ON "rol_permisos"("asignado_por");

-- CreateIndex
CREATE UNIQUE INDEX "rol_permisos_rol_id_permiso_key" ON "rol_permisos"("rol_id", "permiso");

-- CreateIndex
CREATE INDEX "roles_historial_empresa_id_rol_id_fecha_idx" ON "roles_historial"("empresa_id", "rol_id", "fecha");

-- CreateIndex
CREATE INDEX "roles_historial_realizado_por_idx" ON "roles_historial"("realizado_por");

-- CreateIndex
CREATE INDEX "usuarios_empresa_id_rol_id_clase_idx" ON "usuarios"("empresa_id", "rol_id", "clase");

-- AddForeignKey
ALTER TABLE "usuarios" ADD CONSTRAINT "usuarios_rol_id_fkey" FOREIGN KEY ("empresa_id", "rol_id", "clase") REFERENCES "roles"("empresa_id", "id", "clase") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "roles" ADD CONSTRAINT "roles_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "rol_permisos" ADD CONSTRAINT "rol_permisos_rol_id_fkey" FOREIGN KEY ("empresa_id", "rol_id") REFERENCES "roles"("empresa_id", "id") ON DELETE CASCADE ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "rol_permisos" ADD CONSTRAINT "rol_permisos_asignado_por_fkey" FOREIGN KEY ("asignado_por") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rol_permisos" ADD CONSTRAINT "rol_permisos_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "roles_historial" ADD CONSTRAINT "roles_historial_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "roles_historial" ADD CONSTRAINT "roles_historial_realizado_por_fkey" FOREIGN KEY ("realizado_por") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Restricciones de roles
ALTER TABLE "roles" ADD CONSTRAINT "roles_clase_de_empresa_check" CHECK ("clase" <> 'desarrollador');
ALTER TABLE "roles" ADD CONSTRAINT "roles_protegido_check" CHECK ("protegido" = ("clase" IN ('dueno', 'cliente')));
ALTER TABLE "roles" ADD CONSTRAINT "roles_rol_origen_check" CHECK (
  ("rol_origen" IS NULL OR "rol_origen" <> 'desarrollador') AND (NOT "predeterminado" OR "rol_origen" IS NOT NULL)
);
ALTER TABLE "roles" ADD CONSTRAINT "roles_nombre_check" CHECK (btrim("nombre") <> '');
CREATE UNIQUE INDEX "roles_empresa_id_nombre_key" ON "roles" ("empresa_id", lower("nombre"));
CREATE UNIQUE INDEX "roles_empresa_id_clase_protegida_key" ON "roles" ("empresa_id", "clase")
  WHERE "clase" IN ('dueno', 'cliente');
CREATE UNIQUE INDEX "roles_empresa_id_rol_origen_predeterminado_key" ON "roles" ("empresa_id", "rol_origen")
  WHERE "predeterminado";
ALTER TABLE "rol_permisos" ADD CONSTRAINT "rol_permisos_permiso_check" CHECK (btrim("permiso") <> '');
ALTER TABLE "roles_historial" ADD CONSTRAINT "roles_historial_autor_check" CHECK (
  "realizado_por" IS NOT NULL OR "por_plataforma"
);

-- Plataforma: el rol de migraciones (BYPASSRLS) o un superusuario. El rol de la api nunca lo es.
CREATE FUNCTION "es_rol_de_plataforma"() RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT coalesce((SELECT "rolsuper" OR "rolbypassrls" FROM pg_roles WHERE "rolname" = current_user), false)
$$;

-- Permisos de los roles predeterminados (copia de PERMISOS_POR_ROL)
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

CREATE FUNCTION "roles_crear_predeterminados"("p_empresa" INTEGER) RETURNS void LANGUAGE plpgsql AS $$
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

-- Roles predeterminados de cada empresa existente
SELECT "roles_crear_predeterminados"("id") FROM "empresas" ORDER BY "id";

-- Clase y rol predeterminado de cada usuario según su rol actual
UPDATE "usuarios" u SET
  "clase" = CASE u."rol"
    WHEN 'desarrollador' THEN 'desarrollador'::"clase_usuario"
    WHEN 'dueno' THEN 'dueno'::"clase_usuario"
    WHEN 'cliente' THEN 'cliente'::"clase_usuario"
    ELSE 'empleado'::"clase_usuario"
  END,
  "rol_id" = (
    SELECT r."id" FROM "roles" r
    WHERE r."empresa_id" = u."empresa_id" AND r."predeterminado" AND r."rol_origen" = u."rol"
  );

-- Roles derivados (D14): empleados de la misma empresa y rol base con el mismo conjunto efectivo
CREATE TEMP TABLE "migracion_roles_derivados" AS
SELECT
  e."empresa_id",
  e."rol",
  e."efectivos",
  array_agg(e."usuario_id" ORDER BY e."usuario_id") AS "usuarios",
  row_number() OVER (PARTITION BY e."empresa_id", e."rol" ORDER BY min(e."usuario_id")) AS "numero",
  NULL::INTEGER AS "rol_id"
FROM "migracion_roles_efectivos" e
WHERE e."rol" IN ('encargada', 'empacador', 'distribuidor') AND e."efectivos" <> e."por_defecto"
GROUP BY e."empresa_id", e."rol", e."efectivos";

INSERT INTO "roles" ("empresa_id", "nombre", "clase", "protegido", "predeterminado", "rol_origen", "actualizado_en")
SELECT d."empresa_id", b."nombre" || ' (personalizado ' || d."numero" || ')', 'empleado', false, false, d."rol"::"rol", now()
FROM "migracion_roles_derivados" d
JOIN "roles" b ON b."empresa_id" = d."empresa_id" AND b."predeterminado" AND b."rol_origen" = d."rol"::"rol"
ORDER BY d."empresa_id", d."rol", d."numero";

UPDATE "migracion_roles_derivados" d SET "rol_id" = r."id"
FROM "roles" b, "roles" r
WHERE b."empresa_id" = d."empresa_id" AND b."predeterminado" AND b."rol_origen" = d."rol"::"rol"
  AND r."empresa_id" = d."empresa_id"
  AND r."nombre" = b."nombre" || ' (personalizado ' || d."numero" || ')';

INSERT INTO "rol_permisos" ("empresa_id", "rol_id", "permiso", "actualizado_en")
SELECT d."empresa_id", d."rol_id", p."permiso", now()
FROM "migracion_roles_derivados" d, unnest(d."efectivos") AS p("permiso");

INSERT INTO "roles_historial" ("empresa_id", "rol_id", "nombre_rol", "accion", "por_plataforma", "actualizado_en")
SELECT r."empresa_id", r."id", r."nombre", 'creado', true, now()
FROM "migracion_roles_derivados" d JOIN "roles" r ON r."id" = d."rol_id";

INSERT INTO "roles_historial" ("empresa_id", "rol_id", "nombre_rol", "accion", "permiso", "por_plataforma", "actualizado_en")
SELECT r."empresa_id", r."id", r."nombre", 'permiso_agregado', rp."permiso", true, now()
FROM "migracion_roles_derivados" d
JOIN "roles" r ON r."id" = d."rol_id"
JOIN "rol_permisos" rp ON rp."rol_id" = r."id";

UPDATE "usuarios" u SET "rol_id" = d."rol_id"
FROM "migracion_roles_derivados" d
WHERE u."id" = ANY (d."usuarios");

-- Un usuario sin rol de empresa es solo un desarrollador
ALTER TABLE "usuarios" ADD CONSTRAINT "usuarios_rol_segun_clase_check" CHECK (("clase" = 'desarrollador') = ("rol_id" IS NULL));

-- Transición hasta la fase 25: la api sigue escribiendo "rol"; la clase y el rol predeterminado se derivan de él
CREATE FUNCTION "usuarios_clase_desde_rol"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW."rol" IS NOT DISTINCT FROM OLD."rol" THEN
    RETURN NEW;
  END IF;
  NEW."clase" := CASE NEW."rol"
    WHEN 'desarrollador' THEN 'desarrollador'::"clase_usuario"
    WHEN 'dueno' THEN 'dueno'::"clase_usuario"
    WHEN 'cliente' THEN 'cliente'::"clase_usuario"
    ELSE 'empleado'::"clase_usuario"
  END;
  IF NEW."clase" = 'desarrollador' THEN
    NEW."rol_id" := NULL;
  ELSIF TG_OP = 'UPDATE' OR NEW."rol_id" IS NULL THEN
    SELECT r."id" INTO NEW."rol_id" FROM "roles" r
    WHERE r."empresa_id" = NEW."empresa_id" AND r."predeterminado" AND r."rol_origen" = NEW."rol";
    IF NEW."rol_id" IS NULL THEN
      RAISE EXCEPTION 'usuarios_sin_rol_predeterminado' USING ERRCODE = 'foreign_key_violation';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "usuarios_clase_desde_rol"
BEFORE INSERT OR UPDATE OF "rol" ON "usuarios"
FOR EACH ROW EXECUTE FUNCTION "usuarios_clase_desde_rol"();

-- La clase desarrollador solo la pone o la quita la plataforma
CREATE FUNCTION "usuarios_proteger_desarrollador"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF "es_rol_de_plataforma"() THEN
    RETURN NEW;
  END IF;
  IF (TG_OP = 'INSERT' AND NEW."clase" = 'desarrollador')
    OR (TG_OP = 'UPDATE' AND (OLD."clase" = 'desarrollador') <> (NEW."clase" = 'desarrollador')) THEN
    RAISE EXCEPTION 'usuarios_clase_desarrollador' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "usuarios_proteger_desarrollador"
BEFORE INSERT OR UPDATE OF "clase", "rol", "rol_id" ON "usuarios"
FOR EACH ROW EXECUTE FUNCTION "usuarios_proteger_desarrollador"();

-- Roles protegidos (D12, D13): fuera de la plataforma solo se cambia el nombre, y Dueño y Cliente no se borran
CREATE FUNCTION "roles_proteger"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF "es_rol_de_plataforma"() THEN
    IF TG_OP = 'DELETE' THEN
      RETURN OLD;
    END IF;
    RETURN NEW;
  END IF;
  IF TG_OP = 'DELETE' THEN
    IF OLD."protegido" THEN
      RAISE EXCEPTION 'roles_protegido' USING ERRCODE = 'check_violation';
    END IF;
    RETURN OLD;
  END IF;
  IF NEW."empresa_id" <> OLD."empresa_id" OR NEW."clase" <> OLD."clase" OR NEW."protegido" <> OLD."protegido"
    OR NEW."predeterminado" <> OLD."predeterminado" OR NEW."rol_origen" IS DISTINCT FROM OLD."rol_origen" THEN
    RAISE EXCEPTION 'roles_protegido' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "roles_proteger"
BEFORE UPDATE OR DELETE ON "roles"
FOR EACH ROW EXECUTE FUNCTION "roles_proteger"();

-- Permisos de cada rol según su clase (D12, D13, D15)
CREATE FUNCTION "rol_permisos_validar"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  "v_clase" "clase_usuario";
  "v_ambito" TEXT;
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF "es_rol_de_plataforma"() THEN
      RETURN OLD;
    END IF;
    SELECT r."clase" INTO "v_clase" FROM "roles" r WHERE r."id" = OLD."rol_id" AND r."empresa_id" = OLD."empresa_id";
    IF "v_clase" = 'cliente'
      OR ("v_clase" = 'dueno' AND OLD."permiso" IN ('usuarios.gestionar', 'roles.administrar')) THEN
      RAISE EXCEPTION 'rol_permisos_protegido' USING ERRCODE = 'check_violation';
    END IF;
    RETURN OLD;
  END IF;
  IF TG_OP = 'UPDATE' AND NOT "es_rol_de_plataforma"() THEN
    RAISE EXCEPTION 'rol_permisos_inmutable' USING ERRCODE = 'check_violation';
  END IF;
  SELECT r."clase" INTO "v_clase" FROM "roles" r WHERE r."id" = NEW."rol_id" AND r."empresa_id" = NEW."empresa_id";
  "v_ambito" := CASE
    WHEN NEW."permiso" = 'permisos.administrar' THEN 'plataforma'
    WHEN NEW."permiso" IN ('usuarios.gestionar', 'roles.administrar') THEN 'dueno'
    WHEN NEW."permiso" LIKE 'mis\_pedidos.%' THEN 'cliente'
    ELSE 'negocio'
  END;
  IF "v_ambito" = 'plataforma'
    OR ("v_ambito" = 'dueno' AND "v_clase" IS DISTINCT FROM 'dueno')
    OR ("v_ambito" = 'cliente' AND "v_clase" IS DISTINCT FROM 'cliente')
    OR ("v_clase" = 'cliente' AND "v_ambito" <> 'cliente') THEN
    RAISE EXCEPTION 'rol_permisos_ambito' USING ERRCODE = 'check_violation';
  END IF;
  IF "v_clase" = 'cliente' AND NOT "es_rol_de_plataforma"() THEN
    RAISE EXCEPTION 'rol_permisos_protegido' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "rol_permisos_validar"
BEFORE INSERT OR UPDATE OR DELETE ON "rol_permisos"
FOR EACH ROW EXECUTE FUNCTION "rol_permisos_validar"();

-- El historial de roles no se modifica ni se borra
CREATE TRIGGER "roles_historial_inmutable"
BEFORE UPDATE OR DELETE ON "roles_historial"
FOR EACH ROW EXECUTE FUNCTION "historial_pagos_inmutable"();

-- Cada empresa nueva nace con sus roles predeterminados
CREATE FUNCTION "empresas_crear_roles"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM "roles_crear_predeterminados"(NEW."id");
  RETURN NEW;
END;
$$;

CREATE TRIGGER "empresas_crear_roles"
AFTER INSERT ON "empresas"
FOR EACH ROW EXECUTE FUNCTION "empresas_crear_roles"();

-- RLS de roles
ALTER TABLE "roles" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "roles" FORCE ROW LEVEL SECURITY;
CREATE POLICY "roles_empresa" ON "roles"
  USING ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int)
  WITH CHECK ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int);

-- RLS de rol_permisos
ALTER TABLE "rol_permisos" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "rol_permisos" FORCE ROW LEVEL SECURITY;
CREATE POLICY "rol_permisos_empresa" ON "rol_permisos"
  USING ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int)
  WITH CHECK ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int);

-- RLS de roles_historial
ALTER TABLE "roles_historial" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "roles_historial" FORCE ROW LEVEL SECURITY;
CREATE POLICY "roles_historial_empresa" ON "roles_historial"
  USING ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int)
  WITH CHECK ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int);

DROP TABLE "migracion_roles_derivados";
DROP TABLE "migracion_roles_bloqueos";
DROP TABLE "migracion_roles_efectivos";
DROP TABLE "migracion_roles_por_defecto";
DROP TABLE "migracion_roles_catalogo";
