-- Fase 25: corte de la autorización a los roles por empresa (docs/arquitectura-multiempresa.md, sección 5.9).

-- Hasta aquí la autorización salía de "usuarios"."rol" y de "usuario_permisos". Antes de retirar la
-- sincronización, se vuelven a derivar los roles para que cada usuario conserve sus permisos
-- efectivos, también si sus ajustes cambiaron después de la fase 24. Primero, sin cambiar nada,
-- se verifica que todos los casos se puedan migrar. Catálogo y permisos por defecto copiados de
-- packages/tipos/src/permisos.ts.
CREATE TEMP TABLE "migracion_corte_catalogo" (
  "permiso" TEXT PRIMARY KEY,
  "exclusivo_de" TEXT,
  "ambito" TEXT NOT NULL
);

INSERT INTO "migracion_corte_catalogo" ("permiso", "exclusivo_de", "ambito") VALUES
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

CREATE TEMP TABLE "migracion_corte_por_defecto" (
  "rol" TEXT NOT NULL,
  "permiso" TEXT NOT NULL,
  PRIMARY KEY ("rol", "permiso")
);

INSERT INTO "migracion_corte_por_defecto" ("rol", "permiso") VALUES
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

CREATE TEMP TABLE "migracion_corte_efectivos" AS
WITH "base" AS (
  SELECT u."id", u."empresa_id", u."rol"::text AS "rol"
  FROM "usuarios" u
  WHERE u."rol" <> 'desarrollador'
),
"candidatos" AS (
  SELECT b."id", d."permiso"
  FROM "base" b
  JOIN "migracion_corte_por_defecto" d ON d."rol" = b."rol"
  UNION
  SELECT b."id", p."permiso"
  FROM "base" b
  JOIN "usuario_permisos" p ON p."usuario_id" = b."id" AND p."tipo" = 'concedido'
  JOIN "migracion_corte_catalogo" k ON k."permiso" = p."permiso"
    AND (k."exclusivo_de" IS NULL OR k."exclusivo_de" = b."rol")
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
  b."id" AS "usuario_id",
  b."empresa_id",
  b."rol",
  EXISTS (SELECT 1 FROM "usuario_permisos" p WHERE p."usuario_id" = b."id") AS "con_ajustes",
  coalesce(
    (SELECT array_agg(e."permiso" ORDER BY e."permiso" COLLATE "C") FROM "efectivos" e WHERE e."id" = b."id"),
    '{}'::text[]
  ) AS "efectivos",
  coalesce(
    (SELECT array_agg(rp."permiso" ORDER BY rp."permiso" COLLATE "C")
     FROM "usuarios" u JOIN "rol_permisos" rp ON rp."rol_id" = u."rol_id" AND rp."empresa_id" = u."empresa_id"
     WHERE u."id" = b."id"),
    '{}'::text[]
  ) AS "actuales"
FROM "base" b;

CREATE TEMP TABLE "migracion_corte_bloqueos" AS
SELECT e."empresa_id", e."usuario_id",
  CASE
    WHEN e."rol" = 'cliente' AND e."con_ajustes" THEN 'cliente_con_ajustes'
    WHEN e."rol" IN ('dueno', 'cliente') THEN 'rol_protegido_distinto'
    ELSE 'empleado_con_permiso_de_dueno'
  END AS "tipo"
FROM "migracion_corte_efectivos" e
WHERE (e."rol" = 'cliente' AND e."con_ajustes")
  OR (e."rol" IN ('dueno', 'cliente') AND e."efectivos" <> e."actuales")
  OR (
    e."rol" IN ('encargada', 'empacador', 'distribuidor')
    AND EXISTS (
      SELECT 1 FROM "migracion_corte_catalogo" k
      WHERE k."ambito" = 'dueno' AND k."permiso" = ANY (e."efectivos")
    )
  );

DO $$
DECLARE
  "v_total" INTEGER;
  "v_resumen" TEXT;
  "v_casos" TEXT;
BEGIN
  SELECT count(*) INTO "v_total" FROM "migracion_corte_bloqueos";
  IF "v_total" > 0 THEN
    SELECT string_agg("tipo" || ': ' || "cantidad", ', ' ORDER BY "tipo")
    INTO "v_resumen"
    FROM (SELECT "tipo", count(*) AS "cantidad" FROM "migracion_corte_bloqueos" GROUP BY "tipo") t;
    SELECT string_agg(
      'empresa ' || "empresa_id" || ' usuario ' || "usuario_id" || ' (' || "tipo" || ')', '; '
      ORDER BY "empresa_id", "usuario_id"
    )
    INTO "v_casos"
    FROM (SELECT * FROM "migracion_corte_bloqueos" ORDER BY "empresa_id", "usuario_id" LIMIT 50) t;
    RAISE EXCEPTION 'migracion_roles_requiere_resolucion: % casos, sin cambios en la base (%). %. Ejecuta npm run roles:verificar sobre una copia, resuelve los casos y vuelve a aplicar la migración.',
      "v_total", "v_resumen", "v_casos"
      USING ERRCODE = 'check_violation';
  END IF;
END
$$;

-- Empleados cuyo rol ya no coincide con sus permisos efectivos, agrupados por empresa, rol base y conjunto
CREATE TEMP TABLE "migracion_corte_roles" AS
SELECT r."id", r."empresa_id", r."rol_origen"::text AS "rol", r."predeterminado",
  coalesce(
    (SELECT array_agg(rp."permiso" ORDER BY rp."permiso" COLLATE "C") FROM "rol_permisos" rp WHERE rp."rol_id" = r."id"),
    '{}'::text[]
  ) AS "permisos"
FROM "roles" r
WHERE r."clase" = 'empleado' AND r."rol_origen" IS NOT NULL;

CREATE TEMP TABLE "migracion_corte_grupos" AS
SELECT
  e."empresa_id",
  e."rol",
  e."efectivos",
  array_agg(e."usuario_id" ORDER BY e."usuario_id") AS "usuarios",
  (
    SELECT r."id" FROM "migracion_corte_roles" r
    WHERE r."empresa_id" = e."empresa_id" AND r."rol" = e."rol" AND r."permisos" = e."efectivos"
    ORDER BY r."predeterminado" DESC, r."id"
    LIMIT 1
  ) AS "rol_id",
  NULL::BIGINT AS "numero",
  NULL::TEXT AS "nombre"
FROM "migracion_corte_efectivos" e
WHERE e."rol" IN ('encargada', 'empacador', 'distribuidor') AND e."efectivos" <> e."actuales"
GROUP BY e."empresa_id", e."rol", e."efectivos";

UPDATE "migracion_corte_grupos" g SET "numero" = n."numero", "nombre" = n."nombre"
FROM (
  SELECT g2."empresa_id", g2."rol", g2."efectivos",
    b."nombre" || ' (personalizado ' || (
      coalesce((
        SELECT max(substring(r."nombre" FROM '\(personalizado ([0-9]+)\)$')::int)
        FROM "roles" r
        WHERE r."empresa_id" = g2."empresa_id" AND r."nombre" LIKE b."nombre" || ' (personalizado %)'
      ), 0)
      + row_number() OVER (PARTITION BY g2."empresa_id", g2."rol" ORDER BY g2."usuarios"[1])
    ) || ')' AS "nombre",
    row_number() OVER (PARTITION BY g2."empresa_id", g2."rol" ORDER BY g2."usuarios"[1]) AS "numero"
  FROM "migracion_corte_grupos" g2
  JOIN "roles" b ON b."empresa_id" = g2."empresa_id" AND b."predeterminado" AND b."rol_origen" = g2."rol"::"rol"
  WHERE g2."rol_id" IS NULL
) n
WHERE g."empresa_id" = n."empresa_id" AND g."rol" = n."rol" AND g."efectivos" = n."efectivos";

INSERT INTO "roles" ("empresa_id", "nombre", "clase", "protegido", "predeterminado", "rol_origen", "actualizado_en")
SELECT g."empresa_id", g."nombre", 'empleado', false, false, g."rol"::"rol", now()
FROM "migracion_corte_grupos" g
WHERE g."rol_id" IS NULL
ORDER BY g."empresa_id", g."rol", g."numero";

UPDATE "migracion_corte_grupos" g SET "rol_id" = r."id"
FROM "roles" r
WHERE g."rol_id" IS NULL AND r."empresa_id" = g."empresa_id" AND r."nombre" = g."nombre";

INSERT INTO "rol_permisos" ("empresa_id", "rol_id", "permiso", "actualizado_en")
SELECT g."empresa_id", g."rol_id", p."permiso", now()
FROM "migracion_corte_grupos" g, unnest(g."efectivos") AS p("permiso")
WHERE g."nombre" IS NOT NULL;

INSERT INTO "roles_historial" ("empresa_id", "rol_id", "nombre_rol", "accion", "por_plataforma", "actualizado_en")
SELECT g."empresa_id", g."rol_id", g."nombre", 'creado', true, now()
FROM "migracion_corte_grupos" g
WHERE g."nombre" IS NOT NULL;

INSERT INTO "roles_historial" ("empresa_id", "rol_id", "nombre_rol", "accion", "permiso", "por_plataforma", "actualizado_en")
SELECT g."empresa_id", g."rol_id", g."nombre", 'permiso_agregado', p."permiso", true, now()
FROM "migracion_corte_grupos" g, unnest(g."efectivos") AS p("permiso")
WHERE g."nombre" IS NOT NULL;

UPDATE "usuarios" u SET "rol_id" = g."rol_id"
FROM "migracion_corte_grupos" g
WHERE u."id" = ANY (g."usuarios");

-- Desde aquí la api escribe la clase y el rol de forma explícita
DROP TRIGGER "usuarios_clase_desde_rol" ON "usuarios";
DROP FUNCTION "usuarios_clase_desde_rol"();

DROP TABLE "migracion_corte_grupos";
DROP TABLE "migracion_corte_roles";
DROP TABLE "migracion_corte_bloqueos";
DROP TABLE "migracion_corte_efectivos";
DROP TABLE "migracion_corte_por_defecto";
DROP TABLE "migracion_corte_catalogo";
