-- D244 (docs/autenticacion-centralizada.md, sección 8.27): fallos consecutivos del conjunto de códigos de recuperación de cada
-- cuenta. Con 100 el conjunto queda deshabilitado; la cuenta y sus demás factores no cambian. Solo lo reinician el canje de un
-- código válido y la generación de una lista nueva con otro factor; el tiempo no lo reinicia. Las cuentas existentes empiezan
-- en cero, porque los fallos anteriores no se guardaban por conjunto. La api nueva no funciona sin esta columna.

ALTER TABLE "usuarios" ADD COLUMN "codigos_recuperacion_fallos" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "usuarios" ADD CONSTRAINT "usuarios_codigos_recuperacion_fallos_check"
  CHECK ("codigos_recuperacion_fallos" BETWEEN 0 AND 100);
