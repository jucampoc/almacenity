-- AlterTable
ALTER TABLE "usuarios" ADD COLUMN     "empresa_id" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "usuario_permisos" ADD COLUMN     "empresa_id" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "suscripciones_push" ADD COLUMN     "empresa_id" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "usuario_permisos_historial" ADD COLUMN     "empresa_id" INTEGER NOT NULL DEFAULT 1;

-- CreateIndex
CREATE INDEX "usuarios_empresa_id_idx" ON "usuarios"("empresa_id");

-- CreateIndex
CREATE INDEX "usuario_permisos_empresa_id_idx" ON "usuario_permisos"("empresa_id");

-- CreateIndex
CREATE INDEX "suscripciones_push_empresa_id_idx" ON "suscripciones_push"("empresa_id");

-- CreateIndex
CREATE INDEX "usuario_permisos_historial_empresa_id_idx" ON "usuario_permisos_historial"("empresa_id");

-- AddForeignKey
ALTER TABLE "usuarios" ADD CONSTRAINT "usuarios_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "usuario_permisos" ADD CONSTRAINT "usuario_permisos_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "suscripciones_push" ADD CONSTRAINT "suscripciones_push_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "usuario_permisos_historial" ADD CONSTRAINT "usuario_permisos_historial_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

