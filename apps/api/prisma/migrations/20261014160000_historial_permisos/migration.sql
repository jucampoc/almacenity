-- CreateEnum
CREATE TYPE "accion_permiso_usuario" AS ENUM ('conceder', 'quitar', 'restablecer');

-- CreateTable
CREATE TABLE "usuario_permisos_historial" (
    "id" SERIAL NOT NULL,
    "usuario_id" INTEGER NOT NULL,
    "permiso" TEXT NOT NULL,
    "accion" "accion_permiso_usuario" NOT NULL,
    "realizado_por" INTEGER NOT NULL,
    "fecha" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "usuario_permisos_historial_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "usuario_permisos_historial_usuario_id_fecha_idx" ON "usuario_permisos_historial"("usuario_id", "fecha");

-- CreateIndex
CREATE INDEX "usuario_permisos_historial_realizado_por_idx" ON "usuario_permisos_historial"("realizado_por");

-- AddForeignKey
ALTER TABLE "usuario_permisos_historial" ADD CONSTRAINT "usuario_permisos_historial_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "usuario_permisos_historial" ADD CONSTRAINT "usuario_permisos_historial_realizado_por_fkey" FOREIGN KEY ("realizado_por") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

