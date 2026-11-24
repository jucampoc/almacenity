-- DropForeignKey
ALTER TABLE "usuario_permisos" DROP CONSTRAINT "usuario_permisos_usuario_id_fkey";

-- DropForeignKey
ALTER TABLE "suscripciones_push" DROP CONSTRAINT "suscripciones_push_usuario_id_fkey";

-- DropForeignKey
ALTER TABLE "usuario_permisos_historial" DROP CONSTRAINT "usuario_permisos_historial_usuario_id_fkey";

-- CreateIndex
CREATE UNIQUE INDEX "usuarios_empresa_id_id_key" ON "usuarios"("empresa_id", "id");

-- CreateIndex
CREATE INDEX "usuario_permisos_empresa_id_usuario_id_idx" ON "usuario_permisos"("empresa_id", "usuario_id");

-- CreateIndex
CREATE INDEX "suscripciones_push_empresa_id_usuario_id_idx" ON "suscripciones_push"("empresa_id", "usuario_id");

-- CreateIndex
CREATE INDEX "usuario_permisos_historial_empresa_id_usuario_id_idx" ON "usuario_permisos_historial"("empresa_id", "usuario_id");

-- AddForeignKey
ALTER TABLE "usuario_permisos" ADD CONSTRAINT "usuario_permisos_usuario_id_fkey" FOREIGN KEY ("empresa_id", "usuario_id") REFERENCES "usuarios"("empresa_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "suscripciones_push" ADD CONSTRAINT "suscripciones_push_usuario_id_fkey" FOREIGN KEY ("empresa_id", "usuario_id") REFERENCES "usuarios"("empresa_id", "id") ON DELETE CASCADE ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "usuario_permisos_historial" ADD CONSTRAINT "usuario_permisos_historial_usuario_id_fkey" FOREIGN KEY ("empresa_id", "usuario_id") REFERENCES "usuarios"("empresa_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;


-- La empresa de un usuario no cambia después de creado
CREATE FUNCTION "usuarios_empresa_inmutable"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."empresa_id" IS DISTINCT FROM OLD."empresa_id" THEN
    RAISE EXCEPTION 'usuarios_empresa_inmutable' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "usuarios_empresa_inmutable"
BEFORE UPDATE OF "empresa_id" ON "usuarios"
FOR EACH ROW EXECUTE FUNCTION "usuarios_empresa_inmutable"();
