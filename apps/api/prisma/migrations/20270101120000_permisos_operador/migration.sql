-- Permisos de operador (15c): catálogo propio de la plataforma, separado del de empresas.
-- Sin permisos por omisión: la API deniega toda ruta administrativa que no declare un permiso que el operador tenga.
ALTER TABLE "operadores_plataforma" ADD COLUMN "permisos" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

ALTER TABLE "operadores_plataforma" ADD CONSTRAINT "operadores_plataforma_permisos_check"
  CHECK ("permisos" <@ ARRAY[
    'plataforma.empresas.ver',
    'plataforma.empresas.crear',
    'plataforma.empresas.subdominio',
    'plataforma.empresas.suspender'
  ]::TEXT[]);
