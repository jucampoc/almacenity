-- CreateEnum
CREATE TYPE "tipo_permiso_usuario" AS ENUM ('concedido', 'quitado');

-- AlterEnum
ALTER TYPE "rol" ADD VALUE 'desarrollador';

-- CreateTable
CREATE TABLE "usuario_permisos" (
    "id" SERIAL NOT NULL,
    "usuario_id" INTEGER NOT NULL,
    "permiso" TEXT NOT NULL,
    "tipo" "tipo_permiso_usuario" NOT NULL,
    "asignado_por" INTEGER NOT NULL,
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "usuario_permisos_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "usuario_permisos_asignado_por_idx" ON "usuario_permisos"("asignado_por");

-- CreateIndex
CREATE UNIQUE INDEX "usuario_permisos_usuario_id_permiso_key" ON "usuario_permisos"("usuario_id", "permiso");

-- AddForeignKey
ALTER TABLE "usuario_permisos" ADD CONSTRAINT "usuario_permisos_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "usuario_permisos" ADD CONSTRAINT "usuario_permisos_asignado_por_fkey" FOREIGN KEY ("asignado_por") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

