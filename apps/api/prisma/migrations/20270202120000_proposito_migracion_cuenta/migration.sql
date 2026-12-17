-- Entrega 9 (D134, D147): propósito nuevo para invitar a una cuenta que ya existía a verificar su correo.
--
-- Va en una migración aparte porque PostgreSQL no deja usar un valor nuevo de un enum en la misma transacción que lo agrega.
ALTER TYPE "proposito_enlace_cuenta" ADD VALUE 'migracion_cuenta';
