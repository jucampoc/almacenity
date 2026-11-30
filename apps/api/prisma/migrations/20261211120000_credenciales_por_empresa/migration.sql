-- Fase 6b (D1, opción 1): teléfono y correo únicos por empresa (docs/arquitectura-multiempresa.md, sección 5.4).
-- La unicidad global anterior implica la nueva, así que ningún dato existente puede violarla. Los índices
-- conservan su nombre para que los conflictos se sigan reconociendo como de teléfono y de correo. Se crean
-- primero con un nombre temporal y se reemplazan en la misma transacción, sin un intervalo sin unicidad.
CREATE UNIQUE INDEX "usuarios_telefono_por_empresa_key" ON "usuarios"("empresa_id", "telefono");
CREATE UNIQUE INDEX "usuarios_correo_por_empresa_key" ON "usuarios"("empresa_id", "correo");

DROP INDEX "usuarios_telefono_key";
DROP INDEX "usuarios_correo_key";

ALTER INDEX "usuarios_telefono_por_empresa_key" RENAME TO "usuarios_telefono_key";
ALTER INDEX "usuarios_correo_por_empresa_key" RENAME TO "usuarios_correo_key";
