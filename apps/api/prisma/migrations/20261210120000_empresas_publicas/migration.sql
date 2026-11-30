-- Fase 13, primera parte: datos públicos de cada empresa (docs/arquitectura-multiempresa.md, sección 6.1).
-- "activa" decide si el subdominio de la empresa responde en las rutas públicas. "whatsapp" reemplaza,
-- empresa por empresa, la variable WHATSAPP_BODEGA; mientras esté vacío en la empresa 1, la API sigue
-- usando esa variable. Solo agrega columnas con un valor constante por defecto: no reescribe filas.
ALTER TABLE "empresas" ADD COLUMN "activa" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "empresas" ADD COLUMN "whatsapp" TEXT;
