-- D252 (docs/autenticacion-centralizada.md, sección 8.28): versión de credencial mínima que debe traer un JWT del acceso heredado.
-- Vincular o desvincular Google y restablecer la contraseña la igualan a la versión nueva y así anulan también los JWT de las
-- cuentas sin MFA, cuya versión no se compara en lo demás: un cambio de rol sigue sin cerrarles el acceso. Las cuentas existentes
-- empiezan en 1, que no anula ningún JWT. La api nueva no funciona sin esta columna.

ALTER TABLE "usuarios" ADD COLUMN "version_minima_token" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "usuarios" ADD CONSTRAINT "usuarios_version_minima_token_check"
  CHECK ("version_minima_token" BETWEEN 1 AND "version_credencial");
