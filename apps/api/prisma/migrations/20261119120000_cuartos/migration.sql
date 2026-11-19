-- CreateTable
CREATE TABLE "cuartos" (
    "id" SERIAL NOT NULL,
    "nombre" TEXT NOT NULL,
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "cuartos_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "cuartos_nombre_key" ON "cuartos"("nombre");

-- Los cuartos que ya existen como texto en las ubicaciones pasan a la tabla nueva
INSERT INTO "cuartos" ("nombre", "actualizado_en")
SELECT DISTINCT "cuarto", CURRENT_TIMESTAMP FROM "ubicaciones";

-- AddForeignKey
ALTER TABLE "ubicaciones" ADD CONSTRAINT "ubicaciones_cuarto_fkey" FOREIGN KEY ("cuarto") REFERENCES "cuartos"("nombre") ON DELETE RESTRICT ON UPDATE CASCADE;
