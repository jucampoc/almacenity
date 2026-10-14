-- CreateIndex
CREATE UNIQUE INDEX "categorias_nombre_minusculas_key" ON "categorias" (lower("nombre"));
