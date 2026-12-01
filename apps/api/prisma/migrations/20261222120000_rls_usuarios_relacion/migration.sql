-- Fase 11c (docs/arquitectura-multiempresa.md, sección 7): RLS en las tablas de relación con usuarios. Las
-- políticas usan la misma expresión que las demás tablas: sin app.empresa_id no se lee ni se escribe ninguna
-- fila. Los triggers existentes, incluido el de solo lectura del historial de permisos, no cambian.

-- RLS de usuarios
ALTER TABLE "usuarios" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "usuarios" FORCE ROW LEVEL SECURITY;
CREATE POLICY "usuarios_empresa" ON "usuarios"
  USING ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int)
  WITH CHECK ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int);

-- RLS de usuario_permisos_historial
ALTER TABLE "usuario_permisos_historial" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "usuario_permisos_historial" FORCE ROW LEVEL SECURITY;
CREATE POLICY "usuario_permisos_historial_empresa" ON "usuario_permisos_historial"
  USING ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int)
  WITH CHECK ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int);

-- RLS de suscripciones_push
ALTER TABLE "suscripciones_push" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "suscripciones_push" FORCE ROW LEVEL SECURITY;
CREATE POLICY "suscripciones_push_empresa" ON "suscripciones_push"
  USING ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int)
  WITH CHECK ("empresa_id" = NULLIF(current_setting('app.empresa_id', true), '')::int);

-- Regla del último desarrollador activo: el rol de desarrollador es de plataforma hasta la fase 16 y la regla
-- es global. Esta función solo devuelve el número de desarrolladores activos de todas las empresas, sin filas
-- ni datos. Se ejecuta con los privilegios de su dueño, el rol de migraciones, que salta RLS. Solo el rol de
-- la API puede ejecutarla (npm run db:roles).
CREATE FUNCTION "contar_desarrolladores_activos"() RETURNS integer
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT count(*)::int FROM public."usuarios" WHERE "clase" = 'desarrollador' AND "activo"
$$;
REVOKE ALL ON FUNCTION "contar_desarrolladores_activos"() FROM PUBLIC;
